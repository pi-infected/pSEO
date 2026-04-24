"""
Module de génération de keywords via autocomplete (Google, Brave, DuckDuckGo)
Reproduit le comportement du code Rust keywords_expand.rs
"""
import os
import re
import httpx
import logging
from typing import List, Dict, Optional
from urllib.parse import urlencode

# Defaults — override via environment variables or constructor arguments.
KEYWORD_EXPANSION_LANG = os.getenv("KEYWORD_EXPANSION_LANG", "en")
KEYWORD_EXPANSION_COUNTRY = os.getenv("KEYWORD_EXPANSION_COUNTRY", "us")

logger = logging.getLogger(__name__)


class KeywordExpansion:
  """Représente un keyword avec ses sources et son score"""
  def __init__(self, keyword: str, source: str):
    self.keyword = keyword
    self.sources = [source]
    self.score = 0.0
  
  def add_source(self, source: str):
    """Ajoute une source pour ce keyword"""
    if source not in self.sources:
      self.sources.append(source)
  
  def to_dict(self) -> Dict:
    """Convertit en dictionnaire pour compatibilité"""
    return {
      "keyword": self.keyword,
      "sources": self.sources,
      "score": self.score
    }


class KeywordsExpand:
  """Génère des keywords via autocomplete de plusieurs moteurs"""
  
  def __init__(self, lang: str = KEYWORD_EXPANSION_LANG, country: str = KEYWORD_EXPANSION_COUNTRY):
    self.lang = lang
    self.country = country
  
  @classmethod
  def default(cls):
    """Crée une instance avec les valeurs par défaut (en, us)"""
    return cls()
  
  async def expand(self, query: str) -> List[KeywordExpansion]:
    """
    Génère des keywords à partir d'une seed query
    Utilise Google, Brave et DuckDuckGo autocomplete
    """
    keywords: Dict[str, KeywordExpansion] = {}
    
    # Appels parallèles aux 3 APIs
    try:
      google_results = await self.suggest_google(query)
      self._merge_results(keywords, google_results, "google")
    except Exception as e:
      logger.warning(f"[keywords_expand] Erreur Google autocomplete: {str(e)}")
    
    try:
      brave_results = await self.suggest_brave(query)
      self._merge_results(keywords, brave_results, "brave")
    except Exception as e:
      logger.warning(f"[keywords_expand] Erreur Brave autocomplete: {str(e)}")
    
    try:
      duckduckgo_results = await self.suggest_duckduckgo(query)
      self._merge_results(keywords, duckduckgo_results, "duckduckgo")
    except Exception as e:
      logger.warning(f"[keywords_expand] Erreur DuckDuckGo autocomplete: {str(e)}")
    
    # Convertir en liste et calculer les scores
    keywords_list = list(keywords.values())
    
    # Calcul du score pour chaque keyword
    vote_weight = 0.7  # Poids pour le nombre de sources (votes)
    length_weight = 0.3  # Poids pour la longueur du keyword
    
    for entry in keywords_list:
      vote_score = len(entry.sources) * vote_weight
      length_score = len(entry.keyword.split()) * length_weight
      entry.score = vote_score + length_score
    
    # Trier par score décroissant
    keywords_list.sort(key=lambda x: x.score, reverse=True)
    
    return keywords_list
  
  async def suggest_google(self, query: str) -> List[str]:
    """
    Récupère les suggestions d'autocomplete de Google
    """
    subdomain = "www.google.com"
    hl = f"{self.lang}_{self.country}"
    params = {
      "q": query,
      "client": "gws-wiz",
      "hl": hl
    }
    url = f"https://{subdomain}/complete/search?{urlencode(params)}"
    
    async with httpx.AsyncClient(timeout=10.0) as client:
      response = await client.get(url)
      response.raise_for_status()
      text = response.text
      
      return self._parse_google_autocomplete(text)
  
  async def suggest_brave(self, query: str) -> List[str]:
    """
    Récupère les suggestions d'autocomplete de Brave
    """
    params = {
      "q": query,
      "country": self.country,
      "lang": self.lang
    }
    url = f"https://search.brave.com/api/suggest?{urlencode(params)}"
    
    async with httpx.AsyncClient(timeout=10.0) as client:
      response = await client.get(url)
      response.raise_for_status()
      text = response.text
      
      return self._parse_array_autocomplete(text)
  
  async def suggest_duckduckgo(self, query: str) -> List[str]:
    """
    Récupère les suggestions d'autocomplete de DuckDuckGo
    """
    hl = f"{self.lang}_{self.country}"
    params = {
      "q": query,
      "type": "list",
      "kl": hl
    }
    url = f"https://duckduckgo.com/ac/?{urlencode(params)}"
    
    async with httpx.AsyncClient(timeout=10.0) as client:
      response = await client.get(url)
      response.raise_for_status()
      text = response.text
      
      return self._parse_array_autocomplete(text)
  
  def _merge_results(
    self,
    keywords: Dict[str, KeywordExpansion],
    results: List[str],
    source: str
  ):
    """Merge les résultats dans la HashMap (déduplication)"""
    for term in results:
      if term in keywords:
        keywords[term].add_source(source)
      else:
        keywords[term] = KeywordExpansion(term, source)
  
  def _parse_google_autocomplete(self, input_text: str) -> List[str]:
    """
    Parse la réponse Google autocomplete
    Format: window.google.ac.h([...])
    """
    # Regex pour extraire le contenu de window.google.ac.h(...)
    pattern = r'window\.google\.ac\.h\((.*?)\)'
    match = re.search(pattern, input_text, re.DOTALL)
    
    if not match:
      return []
    
    suggestions_raw = match.group(1)
    
    # Regex pour extraire chaque suggestion (format: ["keyword"])
    suggestion_pattern = r'\[\s*"([^"]+)"'
    matches = re.finditer(suggestion_pattern, suggestions_raw)
    
    suggestions = []
    for match in matches:
      keyword = match.group(1)
      # Décoder les caractères Unicode échappés
      keyword = self._unescape_unicode(keyword)
      # Nettoyer les balises HTML
      keyword = re.sub(r'<[^>]+>', '', keyword)
      keyword = keyword.replace('\0', '')
      suggestions.append(keyword)
    
    return suggestions
  
  def _parse_array_autocomplete(self, input_text: str) -> List[str]:
    """
    Parse les réponses JSON array (Brave, DuckDuckGo)
    Format: ["query", ["suggestion1", "suggestion2", ...]]
    """
    try:
      import json
      parsed = json.loads(input_text)
      # Le format est généralement: ["query", ["suggestion1", "suggestion2", ...]]
      if isinstance(parsed, list) and len(parsed) > 1:
        suggestions_array = parsed[1]
        if isinstance(suggestions_array, list):
          return [str(item) for item in suggestions_array if item]
      return []
    except (json.JSONDecodeError, (IndexError, TypeError)):
      logger.warning(f"[keywords_expand] Erreur parsing JSON autocomplete: {input_text[:100]}")
      return []
  
  def _unescape_unicode(self, input_str: str) -> str:
    """
    Décode les caractères Unicode échappés (\\uXXXX)
    """
    def replace_unicode(match):
      code = int(match.group(1), 16)
      return chr(code)
    
    pattern = r'\\u([0-9a-fA-F]{4})'
    return re.sub(pattern, replace_unicode, input_str)

