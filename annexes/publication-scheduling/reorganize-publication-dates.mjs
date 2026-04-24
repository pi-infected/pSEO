/**
 * Script pour réorganiser les dates de publication avec rotation
 * Rotation: article -> stats -> comparaison -> blog -> article -> ...
 *
 * Contraintes:
 * - Les articles gardent leur ordre chronologique (peuvent être retardés mais pas avancés)
 * - Un article par jour avec variété
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const contentDir = join(__dirname, "../apps/web/content");

function extractPublicationDate(filePath) {
	const content = readFileSync(filePath, "utf-8");
	const frontMatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
	if (!frontMatterMatch) {
		return null;
	}

	const frontMatter = frontMatterMatch[1];
	const publicationDateMatch = frontMatter.match(
		/publicationDate:\s*"([^"]*)"/,
	);
	return publicationDateMatch ? publicationDateMatch[1] : null;
}

function getAllFiles(type) {
	const dir = join(contentDir, type);
	const files = readdirSync(dir, { recursive: true })
		.filter((f) => typeof f === "string" && f.endsWith(".mdx"))
		.map((f) => ({
			filePath: join(dir, f),
			relativePath: f,
			slug: f.replace(/\.(en|fr)\.mdx$/, "").replace(/\.mdx$/, ""),
			locale: f.includes(".en.mdx")
				? "en"
				: f.includes(".fr.mdx")
					? "fr"
					: "en",
			type,
		}));

	return files.map((file) => ({
		...file,
		currentPublicationDate: extractPublicationDate(file.filePath),
	}));
}

function formatDate(date) {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

function addDays(date, days) {
	const result = new Date(date);
	result.setDate(result.getDate() + days);
	return result;
}

function parseDate(dateStr) {
	return new Date(`${dateStr}T00:00:00`);
}

function updatePublicationDate(filePath, newDate) {
	const content = readFileSync(filePath, "utf-8");

	// Remplacer ou ajouter publicationDate
	if (content.includes("publicationDate:")) {
		const updated = content.replace(
			/publicationDate:\s*"[^"]*"/,
			`publicationDate: "${newDate}"`,
		);
		writeFileSync(filePath, updated, "utf-8");
	} else {
		// Ajouter publicationDate après published
		const updated = content.replace(
			/(published:\s*(true|false)\n)/,
			`$1publicationDate: "${newDate}"\n`,
		);
		writeFileSync(filePath, updated, "utf-8");
	}
}

function generateComparisonSchedule(schedule, outputPath) {
	// Lire les concurrents pour générer toutes les comparaisons
	const competitorsPath = join(
		__dirname,
		"../apps/web/modules/marketing/comparisons/data/competitors.ts",
	);
	let _competitorsContent = "";
	try {
		_competitorsContent = readFileSync(competitorsPath, "utf-8");
	} catch (_e) {
		console.log(
			"⚠️  Impossible de lire competitors.ts, les comparaisons ne seront pas générées",
		);
		return;
	}

	const comparisonEntries = schedule.filter((e) => e.type === "comparison");

	let scheduleContent = `/**
 * Configuration des dates de publication pour les articles de comparaison
 * 
 * Ce fichier permet de planifier la publication des pages de comparaison
 * pour éviter de surcharger Google avec trop de pages à indexer en même temps.
 * 
 * Format de date: "YYYY-MM-DD" (ex: "2026-01-24")
 * 
 * Les comparaisons sans date dans ce mapping sont considérées comme publiées immédiatement.
 */

export interface ComparisonSchedule {
  /**
   * Date de publication au format "YYYY-MM-DD"
   */
  publicationDate: string;
  
  /**
   * Slug de la comparaison (ex: "meet-lea-vs-powerin" ou "powerin-vs-taplio")
   */
  slug: string;
  
  /**
   * Type de comparaison
   */
  type: "meet-lea-vs-competitor" | "competitor-vs-competitor";
}

/**
 * Mapping des dates de publication pour les comparaisons
 * 
 * Les comparaisons sont organisées par date de publication.
 * Une comparaison est publiée si sa date est dans le passé ou aujourd'hui.
 */
export const comparisonSchedule: ComparisonSchedule[] = [
`;

	for (const entry of comparisonEntries) {
		for (const item of entry.items) {
			scheduleContent += `  { publicationDate: "${entry.date}", slug: "${item.slug}", type: "${item.type}" as const },\n`;
		}
	}

	scheduleContent += `];

/**
 * Récupère la date de publication d'une comparaison par son slug
 */
export function getComparisonPublicationDate(slug: string): string | null {
  const schedule = comparisonSchedule.find((item) => item.slug === slug);
  return schedule?.publicationDate ?? null;
}

/**
 * Vérifie si une comparaison est publiée selon sa date de publication
 * 
 * Une comparaison est publiée si :
 * - Elle n'a pas de date de publication dans le schedule (considérée comme publiée immédiatement)
 * - Sa date de publication est dans le passé ou aujourd'hui
 */
export function isComparisonPublished(slug: string): boolean {
  const publicationDate = getComparisonPublicationDate(slug);
  
  // Si pas de date de publication, considérer comme publiée
  if (!publicationDate) {
    return true;
  }
  
  // Vérifier que la date est valide
  const date = new Date(publicationDate);
  if (isNaN(date.getTime())) {
    // Date invalide, considérer comme publiée
    return true;
  }
  
  const now = new Date();
  // Comparer les dates sans l'heure pour permettre la publication le jour même
  date.setHours(0, 0, 0, 0);
  now.setHours(0, 0, 0, 0);
  
  return date <= now;
}
`;

	writeFileSync(outputPath, scheduleContent, "utf-8");
	console.log("✅ Fichier comparison-schedule.ts mis à jour");
}

function getAllComparisons() {
	// Lire le fichier competitors.ts pour extraire les slugs
	const competitorsPath = join(
		__dirname,
		"../apps/web/modules/marketing/comparisons/data/competitors.ts",
	);
	let competitorsContent = "";
	try {
		competitorsContent = readFileSync(competitorsPath, "utf-8");
	} catch (_e) {
		console.log("⚠️  Impossible de lire competitors.ts");
		return [];
	}

	// Extraire les slugs des concurrents en cherchant les patterns "slug: "xxx""
	const competitorSlugs = new Set();
	const slugPattern = /slug:\s*"([^"]+)"/g;
	let match;
	while ((match = slugPattern.exec(competitorsContent)) !== null) {
		const slug = match[1];
		// Exclure "meet-lea" car c'est notre produit
		if (slug !== "meet-lea") {
			competitorSlugs.add(slug);
		}
	}

	const validSlugs = Array.from(competitorSlugs);

	const comparisons = [];
	const meetLeaSlug = "meet-lea";

	// Générer toutes les comparaisons Meet Lea vs Autres outils
	for (const competitorSlug of validSlugs) {
		comparisons.push({
			slug: `${meetLeaSlug}-vs-${competitorSlug}`,
			type: "meet-lea-vs-competitor",
		});
	}

	// Générer TOUTES les comparaisons Concurrent vs Concurrent
	for (let i = 0; i < validSlugs.length; i++) {
		for (let j = i + 1; j < validSlugs.length; j++) {
			comparisons.push({
				slug: `${validSlugs[i]}-vs-${validSlugs[j]}`,
				type: "competitor-vs-competitor",
			});
		}
	}

	return comparisons;
}

function reorganizeDates() {
	console.log("📊 Analyse des fichiers...\n");

	const articles = getAllFiles("articles");
	const stats = getAllFiles("stats");
	const blog = getAllFiles("blog");
	const comparisons = getAllComparisons();

	console.log(`Articles: ${articles.length}`);
	console.log(`Stats: ${stats.length}`);
	console.log(`Blog: ${blog.length}`);
	console.log(`Comparaisons: ${comparisons.length}\n`);

	// Trier les articles par date de publication actuelle (ordre chronologique à préserver)
	const articlesWithDates = articles
		.filter((a) => a.currentPublicationDate)
		.sort((a, b) => {
			const dateA = parseDate(a.currentPublicationDate);
			const dateB = parseDate(b.currentPublicationDate);
			return dateA.getTime() - dateB.getTime();
		});

	const _articlesWithoutDates = articles.filter(
		(a) => !a.currentPublicationDate,
	);

	// Déterminer la date de début (première date d'article ou aujourd'hui)
	const startDate =
		articlesWithDates.length > 0
			? parseDate(articlesWithDates[0].currentPublicationDate)
			: new Date();

	console.log(`Date de début: ${formatDate(startDate)}\n`);

	// Grouper par slug (pour gérer les versions FR/EN ensemble)
	function groupBySlug(items) {
		const grouped = new Map();
		for (const item of items) {
			if (!grouped.has(item.slug)) {
				grouped.set(item.slug, []);
			}
			grouped.get(item.slug).push(item);
		}
		return grouped;
	}

	const articlesBySlug = groupBySlug(articles);
	const statsBySlug = groupBySlug(stats);
	const blogBySlug = groupBySlug(blog);

	// Créer des queues séparées pour chaque type
	const articleQueue = [];
	const statsQueue = [];
	const blogQueue = [];
	const comparisonQueue = [];

	// Articles avec dates (ordre chronologique à préserver)
	const articleSlugsOrdered = articlesWithDates.map((a) => a.slug);
	const uniqueArticleSlugs = [...new Set(articleSlugsOrdered)];
	for (const slug of uniqueArticleSlugs) {
		const allVersions = articlesBySlug.get(slug) || [];
		if (allVersions.length === 0) {
			continue;
		}
		const minDate = parseDate(
			allVersions.find((a) => a.currentPublicationDate)
				?.currentPublicationDate || "1900-01-01",
		);
		articleQueue.push({
			items: allVersions,
			minDate: minDate,
			slug: slug,
		});
		articlesBySlug.delete(slug);
	}

	// Articles sans date
	const remainingArticleSlugs = Array.from(articlesBySlug.keys());
	for (const slug of remainingArticleSlugs) {
		const allVersions = articlesBySlug.get(slug) || [];
		if (allVersions.length === 0) {
			continue;
		}
		articleQueue.push({
			items: allVersions,
			minDate: startDate,
			slug: slug,
		});
		articlesBySlug.delete(slug);
	}

	// Trier les articles par date minimale
	articleQueue.sort((a, b) => a.minDate.getTime() - b.minDate.getTime());

	// Stats
	const statsSlugs = Array.from(statsBySlug.keys());
	for (const slug of statsSlugs) {
		const allVersions = statsBySlug.get(slug) || [];
		if (allVersions.length === 0) {
			continue;
		}
		statsQueue.push({
			items: allVersions,
			slug: slug,
		});
	}

	// Blog posts
	const blogSlugs = Array.from(blogBySlug.keys());
	for (const slug of blogSlugs) {
		const allVersions = blogBySlug.get(slug) || [];
		if (allVersions.length === 0) {
			continue;
		}
		blogQueue.push({
			items: allVersions,
			slug: slug,
		});
	}

	// Comparaisons
	for (const comparison of comparisons) {
		comparisonQueue.push({
			items: [comparison],
			slug: comparison.slug,
		});
	}

	// Créer le calendrier avec rotation
	const schedule = [];
	let currentDate = startDate;
	const rotation = ["article", "stats", "comparison", "blog"];
	let rotationIndex = 0;
	let articleIndex = 0;

	// Continuer jusqu'à ce que toutes les queues soient vides
	while (
		articleIndex < articleQueue.length ||
		statsQueue.length > 0 ||
		blogQueue.length > 0 ||
		comparisonQueue.length > 0
	) {
		const currentType = rotation[rotationIndex];

		if (currentType === "article") {
			// Prendre le prochain article si disponible et si sa date minimale est atteinte
			if (articleIndex < articleQueue.length) {
				const article = articleQueue[articleIndex];
				// Si la date minimale de l'article est dans le futur, avancer la date
				if (article.minDate > currentDate) {
					currentDate = article.minDate;
					rotationIndex = 0; // Recommencer la rotation depuis "article"
					continue;
				}

				schedule.push({
					date: formatDate(currentDate),
					type: "article",
					items: article.items,
				});
				articleIndex++;
				rotationIndex = (rotationIndex + 1) % rotation.length;
				currentDate = addDays(currentDate, 1);
			} else {
				// Plus d'articles, passer au type suivant
				rotationIndex = (rotationIndex + 1) % rotation.length;
				currentDate = addDays(currentDate, 1);
			}
		} else if (currentType === "stats" && statsQueue.length > 0) {
			const stat = statsQueue.shift();
			schedule.push({
				date: formatDate(currentDate),
				type: "stats",
				items: stat.items,
			});
			rotationIndex = (rotationIndex + 1) % rotation.length;
			currentDate = addDays(currentDate, 1);
		} else if (currentType === "comparison" && comparisonQueue.length > 0) {
			const comparison = comparisonQueue.shift();
			schedule.push({
				date: formatDate(currentDate),
				type: "comparison",
				items: comparison.items,
			});
			rotationIndex = (rotationIndex + 1) % rotation.length;
			currentDate = addDays(currentDate, 1);
		} else if (currentType === "blog" && blogQueue.length > 0) {
			const blog = blogQueue.shift();
			schedule.push({
				date: formatDate(currentDate),
				type: "blog",
				items: blog.items,
			});
			rotationIndex = (rotationIndex + 1) % rotation.length;
			currentDate = addDays(currentDate, 1);
		} else {
			// Type demandé mais queue vide, passer au suivant
			rotationIndex = (rotationIndex + 1) % rotation.length;
			currentDate = addDays(currentDate, 1);
		}
	}

	// Afficher le plan
	console.log("📅 Calendrier de publication généré:\n");
	console.log("=====================================");
	for (const entry of schedule) {
		if (entry.type === "comparison") {
			const item = entry.items[0];
			console.log(
				`${entry.date} [${entry.type.toUpperCase().padEnd(10)}] ${item.slug}`,
			);
		} else {
			const items = entry.items;
			const slugs = [...new Set(items.map((i) => i.slug))];
			console.log(
				`${entry.date} [${entry.type.toUpperCase().padEnd(10)}] ${slugs.join(", ")}`,
			);
		}
	}

	// Demander confirmation avant d'appliquer
	console.log(
		"\n⚠️  Ce script va modifier les fichiers. Voulez-vous continuer?",
	);
	console.log("Pour appliquer les changements, exécutez avec --apply");

	return schedule;
}

// Exécuter le script
const args = process.argv.slice(2);
const shouldApply = args.includes("--apply");

const schedule = reorganizeDates();

if (shouldApply) {
	console.log("\n✅ Application des changements...\n");
	let updated = 0;

	for (const entry of schedule) {
		if (entry.type !== "comparison") {
			for (const item of entry.items) {
				updatePublicationDate(item.filePath, entry.date);
				updated++;
			}
		}
	}

	console.log(`✅ ${updated} fichiers mis à jour`);

	// Générer le fichier de schedule pour les comparaisons
	const comparisonSchedulePath = join(
		__dirname,
		"../apps/web/modules/marketing/comparisons/data/comparison-schedule.ts",
	);
	generateComparisonSchedule(schedule, comparisonSchedulePath);
} else {
	console.log("\n💡 Pour appliquer les changements, exécutez:");
	console.log("   node scripts/reorganize-publication-dates.mjs --apply");
}

export { reorganizeDates };
