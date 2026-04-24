# pSEO — Annexes du SaaS Programmatic SEO Playbook

Scripts, prompts et exemples de référence qui accompagnent le *SaaS Programmatic SEO Playbook*. Le playbook lui-même — partie stratégique et tutoriel opérationnel en 24 étapes — est distribué séparément.

Ce dépôt contient uniquement les briques techniques non-triviales, fournies comme référence d'implémentation : les scripts qu'un prompt naïf à un agent de code ne reproduirait pas proprement du premier coup.

## Contenu

- **`annexes/keyword-pipeline/`** — expansion par autocomplétion (Google, Brave, DuckDuckGo) et enrichissement DataForSEO avec calcul de l'opportunity score.
- **`annexes/seo-helpers/`** — construction de balise title SEO à 60 caractères et détection automatique des schemas JSON-LD (FAQ, HowTo, Review) depuis du markdown.
- **`annexes/publication-scheduling/`** — script Node qui étale les dates de publication à raison d'un article par jour, avec rotation des types de contenu.
- **`annexes/ralph-example/`** — exemple complet d'un dossier `.ralph/` fonctionnel (AGENT.md, PROMPT.md, prd.json, ralphrc).
- **`annexes/prompts/`** — squelettes généralisés des prompts système (article, guide, review concurrent, vs concurrent).

## Mise en route

### Scripts Python du pipeline mots-clés

```bash
cd annexes/keyword-pipeline
pip install -r requirements.txt

export DATAFORSEO_USERNAME="your-username"
export DATAFORSEO_PASSWORD="your-password"
# Optionnel :
export DATAFORSEO_LOCATION_CODE="2840"    # 2840 = United States
export DATAFORSEO_LANGUAGE_CODE="en"
export KEYWORD_EXPANSION_LANG="en"
export KEYWORD_EXPANSION_COUNTRY="us"
```

### Ralph

```bash
git clone https://github.com/frankbria/ralph-claude-code.git
cd ralph-claude-code
./install.sh
```

Puis copier la structure de `annexes/ralph-example/` comme modèle dans votre projet.

## Licence

Scripts et exemples fournis tels quels, sans garantie.
