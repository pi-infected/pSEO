const DEFAULT_BRAND = "Meet Lea";
const MAX_TITLE_LENGTH = 60;
const MAX_BENEFIT_LENGTH = 35;
const SEPARATOR = " | ";

/**
 * Algorithme en 3 étapes. À chaque ajout on vérifie : est-ce que ça ferait dépasser 60 ? Si oui, on n'ajoute pas.
 * 1. Si le titre (keyword) fait >= 60 caractères → on ne fait rien.
 * 2. On n'ajoute le benefit que si (titre + " | " + benefit) reste <= 60 ET que le
 *    benefit entier tient (ou peut être coupé proprement à une frontière de mot).
 *    Les fragments tronqués au milieu d'un mot (« From Setu ») sont rejetés
 *    puisqu'ils produisent des metaTitles visuellement cassés en SERP.
 * 3. On reteste : on n'ajoute " | Meet Lea" que si (titre actuel + " | " + marque) reste <= 60.
 */
export function buildSeoTitle(
	keyword: string,
	options: {
		benefit?: string | null;
		fallback?: string;
		brand?: string;
	} = {},
): string {
	const brand = options.brand ?? DEFAULT_BRAND;
	let result = keyword.trim();

	if (result.length >= MAX_TITLE_LENGTH) {
		return truncateTitleToMax(result, MAX_TITLE_LENGTH);
	}

	const benefit = options.benefit?.trim() || options.fallback?.trim() || "";
	if (benefit) {
		const budget = Math.min(
			MAX_TITLE_LENGTH - result.length - SEPARATOR.length,
			MAX_BENEFIT_LENGTH,
		);

		let benefitToAdd = "";
		if (benefit.length <= budget) {
			// Full benefit fits — use it as-is
			benefitToAdd = benefit;
		} else if (budget >= 8) {
			// Benefit needs trimming — only accept if we can cut cleanly at a
			// word boundary, otherwise drop the benefit entirely to avoid ugly
			// fragments like "From Setu" being shown as the meta title.
			const cut = benefit.slice(0, budget);
			const atWord = cut.lastIndexOf(" ");
			if (atWord >= 8) {
				benefitToAdd = cut.slice(0, atWord).trim();
			}
		}

		if (benefitToAdd.length >= 5) {
			result += SEPARATOR + benefitToAdd;
		}
	}

	const totalWithBrand = result.length + SEPARATOR.length + brand.length;
	if (totalWithBrand <= MAX_TITLE_LENGTH) {
		result += SEPARATOR + brand;
	}
	return result;
}

/**
 * Truncates a string (e.g. excerpt or description) to use as benefit, keeping full words when possible.
 */
export function truncateForBenefit(
	text: string | undefined | null,
	maxLen: number = MAX_BENEFIT_LENGTH,
): string {
	if (!text?.trim()) {
		return "";
	}
	const t = text.trim();
	if (t.length <= maxLen) {
		return t;
	}
	const cut = t.slice(0, maxLen);
	const lastSpace = cut.lastIndexOf(" ");
	return lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut;
}

/** Tronque un titre SEO à maxLen caractères (frontière de mot). Utiliser pour meta title (recommandé ≤ 60). */
export function truncateTitleToMax(
	title: string,
	maxLen: number = MAX_TITLE_LENGTH,
): string {
	const t = title.trim();
	if (t.length <= maxLen) {
		return t;
	}
	const cut = t.slice(0, maxLen);
	const lastSpace = cut.lastIndexOf(" ");
	return lastSpace > maxLen * 0.5 ? cut.slice(0, lastSpace).trim() : cut;
}

const MAX_META_DESCRIPTION_LENGTH = 160;

/** Tronque une meta description à maxLen caractères (frontière de mot). Recommandé ≤ 160. */
export function truncateMetaDescription(
	description: string,
	maxLen: number = MAX_META_DESCRIPTION_LENGTH,
): string {
	const t = description.trim();
	if (t.length <= maxLen) {
		return t;
	}
	const cut = t.slice(0, maxLen);
	const lastSpace = cut.lastIndexOf(" ");
	return lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace).trim() : cut;
}
