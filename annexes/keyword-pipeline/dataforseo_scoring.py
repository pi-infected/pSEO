"""
Client DataForSEO pour récupérer volume de recherche et difficulté des keywords.
Utilise le SDK Python officiel `dataforseo-client`.

Configuration via variables d'environnement :
  - DATAFORSEO_USERNAME : identifiant du compte DataForSEO
  - DATAFORSEO_PASSWORD : mot de passe API DataForSEO
  - DATAFORSEO_LOCATION_CODE : code zone géographique (défaut 2840 = United States)
  - DATAFORSEO_LANGUAGE_CODE : code langue (défaut "en")

Ce fichier a été renommé depuis `dataforseo_client.py` pour éviter tout conflit de
nom avec le package du SDK officiel (`import dataforseo_client`).
"""
import os
import logging
import asyncio
from typing import Dict, Any, List, Optional

logger = logging.getLogger(__name__)

# Credentials et paramètres, chargés depuis l'environnement.
DATAFORSEO_USERNAME = os.getenv("DATAFORSEO_USERNAME", "")
DATAFORSEO_PASSWORD = os.getenv("DATAFORSEO_PASSWORD", "")
DATAFORSEO_LOCATION_CODE = int(os.getenv("DATAFORSEO_LOCATION_CODE", "2840"))
DATAFORSEO_LANGUAGE_CODE = os.getenv("DATAFORSEO_LANGUAGE_CODE", "en")

from dataforseo_client import configuration as dfs_config, api_client as dfs_api_provider
from dataforseo_client.api.keywords_data_api import KeywordsDataApi
from dataforseo_client.api.dataforseo_labs_api import DataforseoLabsApi
from dataforseo_client.models.keywords_data_google_ads_keywords_for_keywords_live_request_info import KeywordsDataGoogleAdsKeywordsForKeywordsLiveRequestInfo
from dataforseo_client.models.dataforseo_labs_google_bulk_keyword_difficulty_live_request_info import DataforseoLabsGoogleBulkKeywordDifficultyLiveRequestInfo
from dataforseo_client.exceptions import ApiException


def get_configuration():
  """Retourne la configuration DataForSEO."""
  if not DATAFORSEO_USERNAME or not DATAFORSEO_PASSWORD:
    raise Exception("DATAFORSEO_USERNAME et DATAFORSEO_PASSWORD doivent être configurés")
  return dfs_config.Configuration(
    username=DATAFORSEO_USERNAME,
    password=DATAFORSEO_PASSWORD
  )


async def get_keyword_metrics(keywords: List[str]) -> List[Dict[str, Any]]:
  """
  Récupère les métriques (volume, difficulté) pour une liste de keywords via DataForSEO.

  Args:
    keywords: Liste de keywords à analyser

  Returns:
    Liste de dictionnaires avec:
    - keyword: str
    - search_volume: int (ou None si indisponible)
    - keyword_difficulty: float (0-100, ou None si indisponible)
    - opportunity_score: float (volume / difficulty, ou None si calcul impossible)
  """
  if not keywords:
    return []

  results = []

  try:
    config = get_configuration()
    logger.info(f"[dataforseo] Début récupération métriques pour {len(keywords)} keywords")

    # Endpoint Google Keywords Data API (keywords_for_keywords) — limite 20 keywords par requête.
    batch_size = 20

    for i in range(0, len(keywords), batch_size):
      batch = keywords[i:i + batch_size]
      logger.info(f"[dataforseo] Traitement batch {i//batch_size + 1} avec {len(batch)} keywords (exemples: {batch[:3]})")

      loop = asyncio.get_event_loop()
      try:
        response = await loop.run_in_executor(
          None,
          _call_dataforseo_api,
          config,
          batch
        )
        logger.info(f"[dataforseo] Batch {i//batch_size + 1}: réponse reçue, type={type(response)}")
      except ApiException as api_error:
        status_code = getattr(api_error, "status", None)
        reason = getattr(api_error, "reason", "Unknown error")
        if status_code == 402:
          logger.warning(f"[dataforseo] Batch {i//batch_size + 1}: Payment Required (402) - crédits DataForSEO épuisés, batch ignoré")
        else:
          logger.warning(f"[dataforseo] Batch {i//batch_size + 1}: Erreur API DataForSEO (status={status_code}, reason={reason})")
        continue
      except Exception as api_error:
        error_msg = getattr(api_error, "reason", None) or getattr(api_error, "message", None) or type(api_error).__name__
        logger.error(f"[dataforseo] Erreur inattendue lors de l'appel API pour batch {i//batch_size + 1}: {error_msg}")
        continue

      if response:
        status_code = getattr(response, "status_code", None)
        logger.info(f"[dataforseo] Réponse API batch {i//batch_size + 1}: status_code={status_code}")

        if status_code == 20000:
          tasks = response.tasks or []
          logger.info(f"[dataforseo] Batch {i//batch_size + 1}: {len(tasks)} tâches dans la réponse")

          for task_idx, task in enumerate(tasks):
            task_status_code = getattr(task, "status_code", None)
            logger.info(f"[dataforseo] Batch {i//batch_size + 1}, tâche {task_idx + 1}: status_code={task_status_code}")

            if task_status_code == 20000:
              task_result = task.result or []
              logger.info(f"[dataforseo] Batch {i//batch_size + 1}, tâche {task_idx + 1}: {len(task_result)} résultats")

              for item in task_result:
                keyword = getattr(item, "keyword", "") or ""
                search_volume = getattr(item, "search_volume", None)

                if not keyword:
                  logger.debug(f"[dataforseo] Keyword vide ignoré")
                  continue

                if search_volume is None:
                  logger.debug(f"[dataforseo] Keyword '{keyword}' ignoré: pas de search_volume")
                  continue

                # keyword_difficulty sera récupéré via l'API Bulk Keyword Difficulty (appel séparé)
                results.append({
                  "keyword": keyword,
                  "search_volume": search_volume,
                  "keyword_difficulty": None,
                  "opportunity_score": None,
                })
            else:
              task_status_message = getattr(task, "status_message", "Unknown error")
              logger.warning(f"[dataforseo] Batch {i//batch_size + 1}, tâche {task_idx + 1}: erreur status_code={task_status_code}, message={task_status_message}")
        else:
          status_message = getattr(response, "status_message", "Unknown error")
          logger.warning(f"[dataforseo] Erreur API pour batch {i//batch_size + 1}: status_code={status_code}, message={status_message}")
      else:
        logger.warning(f"[dataforseo] Aucune réponse pour batch {i//batch_size + 1}")

  except Exception as e:
    logger.error(f"[dataforseo] Erreur lors de la récupération des métriques: {str(e)}")
    return []

  if not results:
    logger.warning(f"[dataforseo] Aucun résultat retourné pour {len(keywords)} keywords")
    return []

  logger.info(f"[dataforseo] {len(results)} keywords avec search_volume récupérés, récupération de keyword_difficulty...")

  if results:
    keywords_to_fetch = [r["keyword"] for r in results]
    logger.info(f"[dataforseo] Récupération de keyword_difficulty pour {len(keywords_to_fetch)} keywords...")
    keyword_difficulties = await get_keyword_difficulties(keywords_to_fetch)
    logger.info(f"[dataforseo] API Bulk Keyword Difficulty a retourné {len(keyword_difficulties)} difficultés")

    difficulty_map = {d["keyword"]: d["keyword_difficulty"] for d in keyword_difficulties}

    keywords_with_volume = {r["keyword"] for r in results}
    keywords_with_difficulty = set(difficulty_map.keys())
    missing_keywords = keywords_with_volume - keywords_with_difficulty
    if missing_keywords:
      logger.warning(f"[dataforseo] {len(missing_keywords)} keywords n'ont pas de keyword_difficulty dans la réponse (seront marqués avec score 0)")

    for result in results:
      keyword = result["keyword"]
      keyword_difficulty = difficulty_map.get(keyword)
      search_volume = result.get("search_volume")

      result["keyword_difficulty"] = keyword_difficulty

      # opportunity_score = volume / difficulty ; 0 si données manquantes.
      if (keyword_difficulty is None or
          search_volume is None or
          search_volume == 0 or
          keyword_difficulty == 0):
        logger.debug(f"[dataforseo] Keyword '{keyword}' marqué avec score 0 (search_volume={search_volume}, keyword_difficulty={keyword_difficulty})")
        result["opportunity_score"] = 0
      else:
        result["opportunity_score"] = search_volume / keyword_difficulty

  return results


def _call_dataforseo_api(config, keywords: List[str]):
  """Appel synchrone à l'API DataForSEO (exécuté dans un thread pool)."""
  with dfs_api_provider.ApiClient(config) as api_client:
    keywords_data_api = KeywordsDataApi(api_client)

    task_request = KeywordsDataGoogleAdsKeywordsForKeywordsLiveRequestInfo(
      keywords=keywords,
      location_code=DATAFORSEO_LOCATION_CODE,
      language_code=DATAFORSEO_LANGUAGE_CODE,
    )

    try:
      response = keywords_data_api.google_ads_keywords_for_keywords_live([task_request])
      return response
    except AttributeError:
      logger.info("[dataforseo] Utilisation de l'endpoint task_post (pas de live disponible)")
      post_response = keywords_data_api.google_ads_keywords_for_keywords_task_post([task_request])
      return post_response


async def get_keyword_difficulties(keywords: List[str]) -> List[Dict[str, Any]]:
  """
  Récupère keyword_difficulty pour une liste de keywords via l'API Bulk Keyword Difficulty.

  Args:
    keywords: Liste de keywords à analyser

  Returns:
    Liste de dictionnaires avec:
    - keyword: str
    - keyword_difficulty: int (0-100)
  """
  if not keywords:
    return []

  results = []

  try:
    config = get_configuration()

    batch_size = 20

    for i in range(0, len(keywords), batch_size):
      batch = keywords[i:i + batch_size]

      loop = asyncio.get_event_loop()
      try:
        response = await loop.run_in_executor(
          None,
          _call_keyword_difficulty_api,
          config,
          batch
        )
      except ApiException as api_error:
        status_code = getattr(api_error, "status", None)
        reason = getattr(api_error, "reason", "Unknown error")
        if status_code == 402:
          logger.warning(f"[dataforseo] Batch {i//batch_size + 1} (keyword_difficulty): Payment Required (402) - crédits DataForSEO épuisés, batch ignoré")
        else:
          logger.warning(f"[dataforseo] Batch {i//batch_size + 1} (keyword_difficulty): Erreur API DataForSEO (status={status_code}, reason={reason})")
        continue
      except Exception as api_error:
        error_msg = getattr(api_error, "reason", None) or getattr(api_error, "message", None) or type(api_error).__name__
        logger.error(f"[dataforseo] Erreur inattendue lors de l'appel API keyword_difficulty pour batch {i//batch_size + 1}: {error_msg}")
        continue

      if response:
        status_code = getattr(response, "status_code", None)

        if status_code == 20000:
          tasks = response.tasks or []
          for task in tasks:
            task_status_code = getattr(task, "status_code", None)

            if task_status_code == 20000:
              task_result = task.result or []
              for result_info in task_result:
                items = getattr(result_info, "items", None) or []
                logger.debug(f"[dataforseo] API Bulk Keyword Difficulty a retourné {len(items)} items pour ce batch")
                for item in items:
                  keyword = getattr(item, "keyword", "") or ""
                  keyword_difficulty = getattr(item, "keyword_difficulty", None)

                  if keyword_difficulty is None:
                    logger.warning(f"[dataforseo] keyword_difficulty manquant pour keyword '{keyword}' - sera marqué avec score 0")

                  results.append({
                    "keyword": keyword,
                    "keyword_difficulty": keyword_difficulty,
                  })
        else:
          status_message = getattr(response, "status_message", "Unknown error")
          logger.warning(f"[dataforseo] Erreur API Bulk Keyword Difficulty pour batch {i//batch_size + 1}: {status_message}")
      else:
        logger.warning(f"[dataforseo] Aucune réponse pour batch {i//batch_size + 1}")

  except Exception as e:
    logger.error(f"[dataforseo] Erreur lors de la récupération des keyword_difficulty: {str(e)}")
    logger.warning(f"[dataforseo] Retour des résultats partiels pour keyword_difficulty: {len(results)} résultats")

  return results


def _call_keyword_difficulty_api(config, keywords: List[str]):
  """Appel synchrone à l'API DataForSEO Bulk Keyword Difficulty (exécuté dans un thread pool)."""
  with dfs_api_provider.ApiClient(config) as api_client:
    labs_api = DataforseoLabsApi(api_client)

    task_request = DataforseoLabsGoogleBulkKeywordDifficultyLiveRequestInfo(
      keywords=keywords,
      location_code=DATAFORSEO_LOCATION_CODE,
      language_code=DATAFORSEO_LANGUAGE_CODE,
    )

    response = labs_api.google_bulk_keyword_difficulty_live([task_request])
    return response


async def enrich_keywords_with_metrics(keywords: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
  """
  Enrichit une liste de keywords (depuis KeywordsExpand) avec les métriques DataForSEO.
  Retourne TOUS les keywords, même ceux sans métriques DataForSEO (avec score à 0).

  Args:
    keywords: Liste de KeywordExpansion (avec .keyword, .sources, .score)

  Returns:
    Liste enrichie avec search_volume, keyword_difficulty, opportunity_score.
    Tous les keywords sont retournés, même ceux sans métriques (avec score à 0).
  """
  if not keywords:
    return []

  keyword_strings = [kw.keyword if hasattr(kw, 'keyword') else kw.get('keyword', '') for kw in keywords]
  keyword_strings = [k for k in keyword_strings if k]

  if not keyword_strings:
    return []

  logger.info(f"[enrich_keywords] Appel DataForSEO pour {len(keyword_strings)} keywords...")
  metrics = await get_keyword_metrics(keyword_strings)
  logger.info(f"[enrich_keywords] DataForSEO a retourné {len(metrics)} métriques")

  metrics_map = {m["keyword"]: m for m in metrics} if metrics else {}

  enriched = []
  for kw in keywords:
    keyword_str = kw.keyword if hasattr(kw, 'keyword') else kw.get('keyword', '')
    if not keyword_str:
      continue

    metric = metrics_map.get(keyword_str)

    if hasattr(kw, 'to_dict'):
      result = kw.to_dict()
    else:
      result = dict(kw) if isinstance(kw, dict) else {"keyword": keyword_str}

    if metric:
      result["search_volume"] = metric.get("search_volume")
      result["keyword_difficulty"] = metric.get("keyword_difficulty")
      result["opportunity_score"] = metric.get("opportunity_score")

      opportunity_score = result.get("opportunity_score")
      search_volume = result.get("search_volume")
      keyword_difficulty = result.get("keyword_difficulty")

      if (opportunity_score is None or
          opportunity_score == 0 or
          search_volume is None or
          search_volume == 0 or
          keyword_difficulty is None or
          keyword_difficulty == 0):
        result["score"] = 0
        logger.debug(f"[enrich_keywords] Keyword '{keyword_str}' marqué avec score 0 (opportunity_score={opportunity_score}, search_volume={search_volume}, keyword_difficulty={keyword_difficulty})")
      else:
        result["score"] = float(opportunity_score)
    else:
      logger.debug(f"[enrich_keywords] Keyword '{keyword_str}' sans métriques DataForSEO - score à 0")
      result["search_volume"] = 0
      result["keyword_difficulty"] = 0
      result["opportunity_score"] = 0
      result["score"] = 0

    enriched.append(result)

  logger.info(f"[enrich_keywords] {len(enriched)} keywords enrichis avec métriques DataForSEO sur {len(keywords)} initiaux")
  return enriched
