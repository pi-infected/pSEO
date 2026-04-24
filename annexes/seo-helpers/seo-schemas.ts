/**
 * Utilitaires pour générer les schemas SEO (JSON-LD)
 */

interface FAQItem {
	question: string;
	answer: string;
}

interface HowToStep {
	name: string;
	text: string;
	image?: string;
}

/**
 * Extrait les FAQ depuis le contenu MDX
 * Cherche les patterns comme "## FAQ", "### Q:", "**Q:**", etc.
 */
export function extractFAQsFromContent(content: string): FAQItem[] {
	const faqs: FAQItem[] = [];

	// Pattern 1: ## FAQ suivi de ### Q: et A:
	const faqSectionRegex = /##\s*FAQ[\s\S]*?(?=##|$)/i;
	const faqMatch = content.match(faqSectionRegex);

	if (faqMatch) {
		const faqSection = faqMatch[0];
		// Chercher les questions/réponses
		const qaRegex =
			/(?:###|##)\s*(?:Q|Question)[:.]?\s*(.+?)(?:\n|$)([\s\S]*?)(?=(?:###|##|$))/gi;
		let match;

		while ((match = qaRegex.exec(faqSection)) !== null) {
			const question = match[1]?.trim();
			let answer = match[2]?.trim();

			// Nettoyer la réponse (enlever les marqueurs A:, Answer:, etc.)
			answer = answer.replace(/^(?:A|Answer)[:.]?\s*/i, "").trim();

			if (question && answer && answer.length > 20) {
				faqs.push({ question, answer: answer.substring(0, 500) }); // Limiter à 500 chars
			}
		}
	}

	// Pattern 2: **Q:** et **A:** dans le texte
	const inlineQaRegex =
		/\*\*Q:\*\*\s*(.+?)(?:\n|$)([\s\S]*?)(?=\*\*Q:\*\*|$)/gi;
	let inlineMatch;

	while ((inlineMatch = inlineQaRegex.exec(content)) !== null) {
		const question = inlineMatch[1]?.trim();
		let answer = inlineMatch[2]?.trim();

		// Chercher la réponse qui commence par **A:**
		const answerMatch = answer.match(
			/\*\*A:\*\*\s*(.+?)(?=\*\*Q:\*\*|$)/is,
		);
		if (answerMatch) {
			answer = answerMatch[1]?.trim();
		} else {
			// Sinon prendre les premières lignes
			answer = answer.split("\n").slice(0, 3).join(" ").trim();
		}

		if (question && answer && answer.length > 20) {
			faqs.push({ question, answer: answer.substring(0, 500) });
		}
	}

	return faqs.slice(0, 10); // Limiter à 10 FAQ max
}

/**
 * Extrait les étapes d'un guide HowTo depuis le contenu MDX
 * Cherche les listes numérotées ou les sections avec des titres d'étapes
 */
export function extractHowToStepsFromContent(content: string): HowToStep[] {
	const steps: HowToStep[] = [];

	// Pattern 1: Listes numérotées dans une section "How to" ou "Guide"
	const howToSectionRegex =
		/(?:##|#)\s*(?:How\s+to|Guide|Steps|Étapes)[\s\S]*?(?=##|$)/i;
	const sectionMatch = content.match(howToSectionRegex);

	if (sectionMatch) {
		const section = sectionMatch[0];
		// Chercher les listes numérotées
		const numberedListRegex =
			/^\d+\.\s+(.+?)(?:\n|$)([\s\S]*?)(?=^\d+\.|^##|$)/gim;
		let match;

		while ((match = numberedListRegex.exec(section)) !== null) {
			const stepName = match[1]?.trim();
			const stepText = match[2]?.trim().split("\n")[0]?.trim(); // Première phrase

			if (stepName && stepText) {
				steps.push({
					name: stepName,
					text: stepText.substring(0, 300),
				});
			}
		}
	}

	// Pattern 2: Titres de sections qui ressemblent à des étapes
	const stepHeadingRegex =
		/###\s*(?:Step|Étape)\s*\d+[:.]?\s*(.+?)(?:\n|$)([\s\S]*?)(?=###|##|$)/gi;
	let headingMatch;

	while ((headingMatch = stepHeadingRegex.exec(content)) !== null) {
		const stepName = headingMatch[1]?.trim();
		const stepText = headingMatch[2]?.trim().split("\n")[0]?.trim();

		if (stepName && stepText) {
			steps.push({
				name: stepName,
				text: stepText.substring(0, 300),
			});
		}
	}

	return steps.slice(0, 20); // Limiter à 20 étapes max
}

/**
 * Extrait une note de review depuis le contenu ou le frontmatter
 * Cherche des patterns comme "Rating: 4.5/5" ou extrait depuis le frontmatter
 */
export function extractReviewRating(
	content: string,
	frontmatter?: { rating?: number; score?: number },
): { ratingValue: number; bestRating: number; worstRating: number } | null {
	// D'abord vérifier le frontmatter
	if (frontmatter?.rating) {
		return {
			ratingValue: frontmatter.rating,
			bestRating: 5,
			worstRating: 1,
		};
	}

	if (frontmatter?.score) {
		return {
			ratingValue: frontmatter.score,
			bestRating: 5,
			worstRating: 1,
		};
	}

	// Chercher dans le contenu
	const ratingRegex =
		/(?:rating|score|note)[:.]?\s*(\d+(?:\.\d+)?)\s*\/\s*5/i;
	const match = content.match(ratingRegex);

	if (match) {
		const rating = Number.parseFloat(match[1]);
		if (rating >= 1 && rating <= 5) {
			return {
				ratingValue: rating,
				bestRating: 5,
				worstRating: 1,
			};
		}
	}

	return null;
}

/**
 * Extrait le nom du produit depuis le titre d'un article de review
 * Ex: "Taplio Review" -> "Taplio"
 */
export function extractProductNameFromTitle(title: string): string {
	const reviewPatterns = [
		/^(.+?)\s+review$/i,
		/^(.+?)\s+:\s*review$/i,
		/^review\s+of\s+(.+?)$/i,
	];

	for (const pattern of reviewPatterns) {
		const match = title.match(pattern);
		if (match?.[1]) {
			return match[1].trim();
		}
	}

	// Si aucun pattern ne correspond, retourner le titre tel quel
	return title;
}

export type HeadingFromContent = { name: string; url: string; level: number };

/**
 * Extrait les titres (H1, H2, H3) depuis le contenu MDX pour JSON-LD et TableOfContents
 */
export function extractHeadingsFromContent(
	content: string,
): HeadingFromContent[] {
	const headings: HeadingFromContent[] = [];
	const headingRegex = /^(#{1,3})\s+(.+?)$/gm;
	let match;

	while ((match = headingRegex.exec(content)) !== null) {
		const level = match[1].length;
		const title = match[2].trim();
		if (level > 1 && title) {
			const slug = title
				.toLowerCase()
				.replace(/[^\w\s-]/g, "")
				.replace(/\s+/g, "-")
				.replace(/-+/g, "-")
				.trim();
			headings.push({ name: title, url: `#${slug}`, level });
		}
	}
	return headings.slice(0, 20);
}
