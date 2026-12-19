/** YouTube and web recipe URL import for Iron Master Chef. */

import { emptyCheckItem, emptyRecipe, emptyStep, uid } from "./model.js";
import { parseOven, parseRecipes } from "./parser.js";

export const READER_BASE = "https://r.jina.ai/";
export const YOUTUBE_OEMBED = "https://www.youtube.com/oembed";
export const NOEMBED_URL = "https://noembed.com/embed";
export const CORSMIRROR_BASE = "https://corsmirror.com/v1?url=";
export const DEFUDDLE_BASE = "https://defuddle.md/";
export const WAYBACK_AVAILABLE = "https://archive.org/wayback/available?url=";
export const IMPORT_TIMEOUT_MS = 20000;
export const YOUTUBE_FETCH_RETRIES = 3;

const YOUTUBE_HOST = /(?:^|\.)youtube\.com$|(?:^|\.)youtu\.be$|(?:^|\.)youtube-nocookie\.com$/i;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const BLOCKED_HOST =
  /(?:^|\.)(?:instagram\.com|tiktok\.com|facebook\.com|fb\.com|twitter\.com|x\.com|pinterest\.com|amazon\.com|amzn\.to|youtube\.com|youtu\.be|youtube-nocookie\.com|armagazine\.com|themeredithstore\.ca)$/i;

const RECIPE_HOST =
  /(?:foodnetwork|allrecipes|seriouseats|bbcgoodfood|bonappetit|nytimes|cooking\.nytimes|tasty|simplyrecipes|epicurious|delish|recipetineats|sallysbakingaddiction|budgetbytes|bbc\.co\.uk|food\.com|kingarthurbaking|smittenkitchen|cookieandkate|minimalistbaker|loveandlemons|halfbakedharvest|damndelicious|gimmesomeoven|thepioneerwoman|marthastewart|food52|saveur|epicurious)\./i;

const RECIPE_HINT = /\b(recipe|recipes|ingredients?|method|directions?|instructions?)\b/i;

const PROMO_HINT = /\b(subscribe|subscription|magazine|shop|merch|newsletter|store|sign[- ]?up)\b/i;

const SITE_LABELS = {
  "foodnetwork.com": "Food Network",
  "allrecipes.com": "Allrecipes",
  "seriouseats.com": "Serious Eats",
  "bbcgoodfood.com": "BBC Good Food",
  "bonappetit.com": "Bon Appétit",
  "nytimes.com": "NYT Cooking",
  "cooking.nytimes.com": "NYT Cooking",
  "tasty.co": "Tasty",
  "simplyrecipes.com": "Simply Recipes",
  "epicurious.com": "Epicurious",
  "delish.com": "Delish",
  "recipetineats.com": "RecipeTin Eats",
  "sallysbakingaddiction.com": "Sally's Baking Addiction",
  "budgetbytes.com": "Budget Bytes",
  "youtube.com": "YouTube",
};

const SPOKEN_NUMBERS = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  half: 0.5,
  quarter: 0.25,
};

const UNIT_WORDS =
  "cups?|tablespoons?|tbsps?|teaspoons?|tsps?|pounds?|lbs?|ounces?|oz|grams?|g|kilograms?|kg|milliliters?|ml|liters?|cloves?|cans?|slices?|pieces?|sticks?|pinches?|dashes?|heads?|bunches?|sprigs?|packages?|jars?";

export function normalizeImportUrl(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  try {
    const withProtocol = /^https?:\/\//i.test(text) ? text : `https://${text}`;
    const url = new URL(withProtocol);
    if (!/^https?:$/i.test(url.protocol)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function extractYoutubeVideoId(raw) {
  const url = normalizeImportUrl(raw);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    if (!YOUTUBE_HOST.test(host) && !YOUTUBE_HOST.test(parsed.hostname)) return null;
    if (/youtu\.be$/i.test(host)) {
      const id = parsed.pathname.split("/").filter(Boolean)[0] || "";
      return VIDEO_ID.test(id) ? id : null;
    }
    const fromQuery = parsed.searchParams.get("v");
    if (fromQuery && VIDEO_ID.test(fromQuery)) return fromQuery;
    const parts = parsed.pathname.split("/").filter(Boolean);
    const marker = parts.findIndex((part) => /^(shorts|embed|live|v)$/i.test(part));
    if (marker >= 0 && VIDEO_ID.test(parts[marker + 1] || "")) return parts[marker + 1];
    return null;
  } catch {
    return null;
  }
}

export function canonicalYoutubeWatchUrl(raw) {
  const id = extractYoutubeVideoId(raw);
  return id ? `https://www.youtube.com/watch?v=${id}` : null;
}

export function isYoutubeUrl(raw) {
  return Boolean(extractYoutubeVideoId(raw));
}

export function detectUrlKind(raw) {
  const url = normalizeImportUrl(raw);
  if (!url) return { kind: "invalid", url: null, videoId: null };
  const videoId = extractYoutubeVideoId(url);
  if (videoId) return { kind: "youtube", url: canonicalYoutubeWatchUrl(url), videoId };
  return { kind: "web", url, videoId: null };
}

export function youtubeOembedUrl(raw) {
  const url = canonicalYoutubeWatchUrl(raw) || normalizeImportUrl(raw) || String(raw || "").trim();
  return `${YOUTUBE_OEMBED}?url=${encodeURIComponent(url)}&format=json`;
}

export function noembedUrl(raw) {
  const url = canonicalYoutubeWatchUrl(raw) || normalizeImportUrl(raw) || String(raw || "").trim();
  return `${NOEMBED_URL}?url=${encodeURIComponent(url)}`;
}

export function readerUrl(raw) {
  const url = canonicalYoutubeWatchUrl(raw) || normalizeImportUrl(raw) || String(raw || "").trim();
  return `${READER_BASE}${url}`;
}

export function corsMirrorUrl(raw) {
  const url = canonicalYoutubeWatchUrl(raw) || normalizeImportUrl(raw) || String(raw || "").trim();
  return `${CORSMIRROR_BASE}${encodeURIComponent(url)}`;
}

export function defuddleUrl(raw) {
  const url = canonicalYoutubeWatchUrl(raw) || normalizeImportUrl(raw) || String(raw || "").trim();
  return `${DEFUDDLE_BASE}${url}`;
}

export function youtubeThumbnailUrl(videoId, quality = "hqdefault") {
  return videoId ? `https://i.ytimg.com/vi/${videoId}/${quality}.jpg` : null;
}

export function parseIsoDurationMinutes(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  const iso = text.match(
    /^P(?:(\d+(?:\.\d+)?)Y)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i
  );
  if (!iso) return null;
  const years = Number(iso[1] || 0);
  const months = Number(iso[2] || 0);
  const weeks = Number(iso[3] || 0);
  const days = Number(iso[4] || 0);
  const hours = Number(iso[5] || 0);
  const minutes = Number(iso[6] || 0);
  const seconds = Number(iso[7] || 0);
  const total = years * 525600 + months * 43800 + weeks * 10080 + days * 1440 + hours * 60 + minutes + seconds / 60;
  return Math.max(0, Math.round(total));
}

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function typeList(node) {
  return asArray(node?.["@type"]).map((entry) => String(entry).toLowerCase());
}

function isRecipeNode(node) {
  return node && typeof node === "object" && typeList(node).includes("recipe");
}

export function collectJsonLdRecipes(node, found = []) {
  if (!node) return found;
  if (typeof node === "string") {
    try {
      return collectJsonLdRecipes(JSON.parse(node), found);
    } catch {
      return found;
    }
  }
  if (Array.isArray(node)) {
    node.forEach((entry) => collectJsonLdRecipes(entry, found));
    return found;
  }
  if (typeof node !== "object") return found;
  if (isRecipeNode(node)) found.push(node);
  if (node["@graph"]) collectJsonLdRecipes(node["@graph"], found);
  if (node.mainEntity) collectJsonLdRecipes(node.mainEntity, found);
  if (node.itemListElement) collectJsonLdRecipes(node.itemListElement, found);
  return found;
}

function imageFromJsonLd(image) {
  if (!image) return null;
  if (typeof image === "string") return image;
  if (Array.isArray(image)) return imageFromJsonLd(image[0]);
  if (typeof image === "object") return image.url || image.contentUrl || null;
  return null;
}

function instructionLines(instructions) {
  const lines = [];
  for (const entry of asArray(instructions)) {
    if (!entry) continue;
    if (typeof entry === "string") {
      lines.push(entry.trim());
      continue;
    }
    if (typeof entry !== "object") continue;
    if (entry.text) lines.push(String(entry.text).trim());
    else if (entry.name && !entry.itemListElement) lines.push(String(entry.name).trim());
    if (entry.itemListElement) lines.push(...instructionLines(entry.itemListElement));
  }
  return lines.filter(Boolean);
}

export function recipeTextFromJsonLd(node) {
  if (!node) return "";
  const lines = [String(node.name || "Imported recipe").trim()];
  if (node.recipeCategory) lines.push(`Course: ${String(asArray(node.recipeCategory)[0])}`);
  const cook = parseIsoDurationMinutes(node.cookTime);
  const prep = parseIsoDurationMinutes(node.prepTime);
  const total = parseIsoDurationMinutes(node.totalTime);
  if (prep) lines.push(`Prep time: ${prep} min`);
  if (cook) lines.push(`Cook time: ${cook} min`);
  else if (total) lines.push(`Cook time: ${total} min`);
  lines.push("", "Ingredients:");
  for (const item of asArray(node.recipeIngredient || node.ingredients)) {
    const text = typeof item === "string" ? item : item?.name || item?.text;
    if (text) lines.push(`- ${String(text).trim()}`);
  }
  lines.push("", "Directions:");
  for (const step of instructionLines(node.recipeInstructions || node.instructions)) {
    lines.push(`- ${step}`);
  }
  return lines.join("\n");
}

function decodeHtmlEntities(text) {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

export function extractJsonLdFromHtml(html) {
  const source = String(html || "");
  const blocks = [];
  const pattern = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = pattern.exec(source))) {
    const raw = decodeHtmlEntities(match[1]).replace(/^\s*<!--/, "").replace(/-->\s*$/, "").trim();
    if (!raw) continue;
    try {
      blocks.push(JSON.parse(raw));
    } catch {
      blocks.push(raw);
    }
  }
  return collectJsonLdRecipes(blocks);
}

function unescapeJsonString(raw) {
  try {
    return JSON.parse(`"${raw}"`);
  } catch {
    return String(raw || "")
      .replace(/\\n/g, "\n")
      .replace(/\\"/g, '"')
      .replace(/\\u0026/g, "&")
      .replace(/\\\\/g, "\\");
  }
}

function extractJsonStringField(source, field) {
  const pattern = new RegExp(`"${field}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`);
  const match = String(source || "").match(pattern);
  return match ? unescapeJsonString(match[1]) : "";
}

export function extractYoutubeDescription(html) {
  const source = String(html || "");
  const shortDescription = extractJsonStringField(source, "shortDescription");
  if (shortDescription) return shortDescription;
  const attributed = source.match(
    /"attributedDescription(?:BodyText)?"\s*:\s*\{\s*"content"\s*:\s*"((?:\\.|[^"\\])*)"/
  );
  if (attributed) return unescapeJsonString(attributed[1]);
  const body = source.match(/"attributedDescriptionBodyText"\s*:\s*\{\s*"content"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (body) return unescapeJsonString(body[1]);
  return "";
}

export function looksLikeYoutubeWatchHtml(text, status = 200) {
  const source = String(text || "");
  if (!source || status === 302 || status === 0) return false;
  if (/google\.com\/sorry|\/sorry\/index|unusual traffic from your computer/i.test(source)) return false;
  return /shortDescription|ytInitialPlayerResponse|attributedDescription/i.test(source);
}

export function looksLikeChallengeHtml(text) {
  return /just a moment|cf-mitigated|challenge-platform|access denied|temporarily offline|access issue|support@people\.inc|enable javascript and cookies|cf-browser-verification|attention required/i.test(
    String(text || "")
  );
}

function isBlockedStatus(status) {
  return [401, 402, 403, 429, 451, 503].includes(Number(status) || 0);
}

function isUsablePageResponse(response) {
  if (!response?.text) return false;
  if (looksLikeChallengeHtml(response.text)) return false;
  const status = Number(response.status) || 0;
  if (isBlockedStatus(status)) return false;
  if (status && (status < 200 || status >= 400)) return false;
  if (response.ok === false) return false;
  return true;
}

function readerPayload(raw) {
  if (!raw) return { title: "", content: "", ldJson: null, metadata: {}, description: "" };
  if (typeof raw === "object") {
    const data = raw.data && typeof raw.data === "object" ? raw.data : raw;
    return {
      title: data.title || data.metadata?.title || data.metadata?.["og:title"] || "",
      content: data.content || data.text || data.markdown || "",
      ldJson: data.ldJson || data.jsonLd || null,
      metadata: data.metadata || {},
      description: data.description || data.metadata?.description || data.metadata?.["og:description"] || "",
      url: data.url || data.finalUrl || "",
    };
  }
  const text = String(raw);
  try {
    return readerPayload(JSON.parse(text));
  } catch {
    return { title: "", content: text, ldJson: null, metadata: {}, description: "" };
  }
}

const BOILERPLATE_LINE =
  /^(nutrition(?: facts)?|units:?|deselect all|add to shopping list|print|rate|jump to recipe|save recipe|cook mode|us customary|metric|ingredients? checklist|watch the video|advertisement|related recipes?)$/i;

export function cleanReaderMarkdown(text) {
  let source = String(text || "").replace(/\r\n/g, "\n");
  source = source.replace(/^---\n[\s\S]*?\n---\n/, "");
  source = source.replace(/!\[[^\]]*]\([^)]*\)/g, "");
  source = source.replace(/\[([^\]]+)]\([^)]*\)/g, "$1");
  const joined = [];
  for (const rawLine of source.split("\n")) {
    const line = rawLine.replace(/\t/g, "  ");
    if (/^\s{2,}\S/.test(line) && joined.length) {
      joined[joined.length - 1] = `${joined[joined.length - 1].replace(/\s+$/, "")} ${line.trim()}`;
      continue;
    }
    joined.push(line);
  }
  return joined
    .map((line) => line.replace(/^#{1,6}\s+step\s*\d+\s*[:.)-]?\s*/i, "").replace(/^#{1,6}\s+/gm, "").trimEnd())
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (BOILERPLATE_LINE.test(trimmed)) return false;
      if (/^###?\s*step\s*\d+/i.test(trimmed)) return false;
      return true;
    })
    .join("\n")
    .replace(/^\s*[-*]\s+\[[^\]]+]\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripMarkdownNoise(text) {
  return cleanReaderMarkdown(text);
}

function sliceSection(text, startPattern, endPattern) {
  const start = text.search(startPattern);
  if (start < 0) return "";
  const from = text.slice(start);
  const end = from.slice(1).search(endPattern);
  return (end >= 0 ? from.slice(0, end + 1) : from).trim();
}

export function extractRecipeTextFromReader(raw, fallbackTitle = "") {
  const payload = readerPayload(raw);
  const recipes = collectJsonLdRecipes(payload.ldJson);
  if (recipes.length) {
    return {
      title: recipes[0].name || payload.title || fallbackTitle,
      text: recipes.map(recipeTextFromJsonLd).join("\n\n---\n\n"),
      imageUrl: imageFromJsonLd(recipes[0].image) || payload.metadata?.["og:image"] || null,
      source: "jsonld",
    };
  }

  const cleaned = stripMarkdownNoise(
    [payload.title, payload.description, payload.content].filter(Boolean).join("\n\n")
  );
  const ingredients = sliceSection(
    cleaned,
    /(?:^|\n)\s*(?:ingredients?|what you(?:'|’)ll need)\s*:?\s*(?:\n|$)/i,
    /(?:^|\n)\s*(?:method|directions?|instructions?|steps?|preparation|how to make)\s*:?\s*(?:\n|$)/i
  );
  const method = sliceSection(
    cleaned,
    /(?:^|\n)\s*(?:method|directions?|instructions?|steps?|preparation|how to make)\s*:?\s*(?:\n|$)/i,
    /(?:^|\n)\s*(?:nutrition|notes?|related|comments?|you may also)\b/i
  );

  let text = "";
  if (ingredients || method) {
    text = `${payload.title || fallbackTitle || "Imported recipe"}\n\n${ingredients}\n\n${method}`.trim();
  } else if (/ingredients?/i.test(cleaned) && /(method|directions?|instructions?|roast|bake|simmer)/i.test(cleaned)) {
    text = cleaned;
  }

  return {
    title: payload.title || fallbackTitle || "",
    text,
    imageUrl: payload.metadata?.["og:image"] || null,
    source: text ? "markdown" : "none",
  };
}

function recipeLooksComplete(recipe) {
  const ingredients = (recipe.ingredients || []).filter((item) => item.text?.trim());
  const steps = (recipe.steps || []).filter(
    (step) => step.instruction?.trim() && !/^prepare and cook this dish$/i.test(step.instruction)
  );
  return ingredients.length >= 2 && steps.length >= 1;
}

export function formulateRecipeFromText(text, extras = {}) {
  const parsed = parseRecipes(text);
  const recipe = parsed[0] || emptyRecipe({ name: extras.name || "Imported recipe" });
  recipe.sourceUrl = extras.sourceUrl || null;
  recipe.sourceKind = extras.sourceKind || null;
  recipe.imageUrl = extras.imageUrl || recipe.imageUrl || null;
  recipe.importNote = extras.importNote || null;
  recipe.draft = Boolean(extras.draft) || !recipeLooksComplete(recipe);
  if (extras.name && (!recipe.name || recipe.name === "Untitled recipe")) recipe.name = extras.name;
  if (recipe.ovenTemp == null) {
    const oven = parseOven(text);
    if (oven) {
      recipe.ovenTemp = oven.ovenTemp;
      recipe.ovenUnit = oven.ovenUnit;
    }
  }
  recipe.id = recipe.id || uid("recipe");
  return recipe;
}

export function draftRecipeFromMetadata({ title, channel, url, kind, imageUrl, note }) {
  const name = title || (kind === "youtube" ? "YouTube recipe" : "Imported recipe");
  return emptyRecipe({
    name,
    course: "Main",
    ingredients: [emptyCheckItem("")],
    tools: [emptyCheckItem("")],
    prepItems: [emptyCheckItem("")],
    steps: [
      emptyStep({
        instruction: "Paste the recipe text or transcript into this card, then Analyze & Build Game Plan.",
        durationMinutes: 10,
        phase: "prep",
      }),
    ],
    sourceUrl: url || null,
    sourceKind: kind || "web",
    imageUrl: imageUrl || null,
    importNote:
      note ||
      (kind === "youtube"
        ? `This video${channel ? ` from ${channel}` : ""} has no written recipe in the description. Paste the recipe text or transcript into the card.`
        : "This page could not be read automatically. Paste the recipe text into the card."),
    draft: true,
  });
}

async function fetchWithTimeout(url, { timeoutMs = IMPORT_TIMEOUT_MS, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json, text/plain, text/html;q=0.9, */*;q=0.8", ...headers },
    });
    const text = await response.text();
    return { ok: response.ok, status: response.status, text, url: response.url };
  } catch (error) {
    const aborted = error?.name === "AbortError";
    return {
      ok: false,
      status: 0,
      text: "",
      error: aborted ? "The recipe reader timed out." : "The recipe reader could not be reached.",
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseMaybeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export function siteLabelFromUrl(url) {
  const host = hostOf(url);
  if (!host) return "the web";
  if (SITE_LABELS[host]) return SITE_LABELS[host];
  const base = host.split(".").slice(-2).join(".");
  if (SITE_LABELS[base]) return SITE_LABELS[base];
  return host.replace(/\.(com|co|net|org)$/i, "").replace(/^\w/, (ch) => ch.toUpperCase());
}

function unwrapRedirectUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (/youtube\.com$/i.test(parsed.hostname.replace(/^www\./, "")) && /\/redirect/i.test(parsed.pathname)) {
      const target = parsed.searchParams.get("q");
      if (target) return target;
    }
    return parsed.toString();
  } catch {
    return raw;
  }
}

function tidyUrl(raw) {
  let text = String(raw || "")
    .trim()
    .replace(/\\u0026/g, "&");
  const truncated = /(?:\.\.\.|…)$/.test(text);
  text = truncated ? text.replace(/[),;]+$/g, "") : text.replace(/[),.;]+$/g, "");
  if (!text) return null;
  if (truncated) return text;
  try {
    const url = new URL(decodeHtmlEntities(text));
    if (!/^https?:$/i.test(url.protocol)) return null;
    return unwrapRedirectUrl(url.toString());
  } catch {
    return null;
  }
}

function expandTruncatedUrl(candidate, pool) {
  const text = String(candidate || "");
  const prefix = text.replace(/\.\.\.|…$/g, "");
  if (prefix.length < 20) return text.replace(/\.\.\.|…$/g, "");
  const match = (pool || []).find(
    (url) => url.startsWith(prefix) && url.length > prefix.length && !/\.\.\.|…$/.test(url)
  );
  return match || prefix;
}

export function extractUrlsFromText(text) {
  const source = decodeHtmlEntities(String(text || "")).replace(/\\u0026/g, "&");
  const found = [];
  const pattern = /https?:\/\/[^\s<>"'\\]+/gi;
  let match;
  while ((match = pattern.exec(source))) {
    const tidy = tidyUrl(match[0]);
    if (tidy) found.push(tidy);
    const unwrapped = unwrapRedirectUrl(tidy || match[0]);
    if (unwrapped && unwrapped !== tidy) found.push(unwrapped);
  }
  const redirects = source.matchAll(/[?&]q=([^&"'\\\s]+)/gi);
  for (const entry of redirects) {
    try {
      const decoded = tidyUrl(decodeURIComponent(entry[1]));
      if (decoded) found.push(decoded);
    } catch {
      /* ignore bad encodings */
    }
  }
  return [...new Set(found.filter(Boolean))];
}

function isBlockedRecipeHost(url, context = "") {
  const host = hostOf(url);
  if (!host) return true;
  if (BLOCKED_HOST.test(host)) return true;
  if (/(?:^|\.)bit\.ly$/i.test(host) && !RECIPE_HINT.test(`${context} ${url}`)) return true;
  if (PROMO_HINT.test(`${context} ${url}`) && !RECIPE_HINT.test(`${context} ${url}`)) return true;
  if (/\/(?:channel|@|user|c)\//i.test(url)) return true;
  return false;
}

function recipeLinkScore(url, context = "") {
  let score = 0;
  const haystack = `${context} ${url}`;
  if (RECIPE_HINT.test(haystack)) score += 6;
  if (/\/recipes?\//i.test(url)) score += 5;
  if (RECIPE_HOST.test(url)) score += 4;
  if (/\brecipe\b/i.test(context)) score += 3;
  if (/\/(?:login|account|subscribe|shop|store|privacy|terms)\b/i.test(url)) score -= 8;
  if (/\/recipes\/\d+\//i.test(url) && !/\brecipe\b/i.test(context)) score -= 3;
  return score;
}

export function extractRecipeLinks(text, html = "") {
  const descriptionUrls = extractUrlsFromText(text);
  const htmlPool = extractUrlsFromText(html);
  const pool = [...descriptionUrls, ...htmlPool];
  const expanded = descriptionUrls
    .map((url) => expandTruncatedUrl(url, pool))
    .filter((url) => url && !/\.\.\.|…$/.test(url));
  const redirectTargets = htmlPool
    .map((url) => expandTruncatedUrl(url, htmlPool))
    .filter((url) => {
      if (!url || /\.\.\.|…$/.test(url) || /youtube\.com|youtu\.be/i.test(url)) return false;
      if (RECIPE_HOST.test(url) || /\/recipes?\//i.test(url) || RECIPE_HINT.test(url)) return true;
      return descriptionUrls.some((candidate) => {
        const prefix = candidate.replace(/\.\.\.|…$/g, "");
        return prefix.length >= 16 && url.startsWith(prefix);
      });
    });
  const candidates = [...new Set([...expanded, ...redirectTargets])].filter((url) => url && !/\.\.\.|…$/.test(url));
  return candidates
    .map((url) => {
      const index = String(text || "").toLowerCase().indexOf(url.slice(0, 32).toLowerCase());
      const context = index >= 0 ? String(text).slice(Math.max(0, index - 80), index + url.length + 40) : `${text} ${url}`;
      return { url, context, score: recipeLinkScore(url, context) };
    })
    .filter((entry) => !isBlockedRecipeHost(entry.url, entry.context))
    .sort((a, b) => b.score - a.score);
}

export function extractHtmlLinks(html, baseUrl) {
  const links = [];
  const pattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = pattern.exec(String(html || "")))) {
    const hrefMatch = match[1].match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    let href = decodeHtmlEntities(hrefMatch[1]).trim();
    if (!href || href.startsWith("#") || href.startsWith("javascript:") || href.startsWith("mailto:")) continue;
    try {
      href = new URL(href, baseUrl || "https://example.com/").toString();
    } catch {
      continue;
    }
    const text = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    links.push({ url: href, text });
  }
  return links;
}

export function extractFollowOnRecipeLinks(html, pageUrl) {
  return extractHtmlLinks(html, pageUrl)
    .map((entry) => ({
      url: unwrapRedirectUrl(entry.url),
      context: entry.text,
      score: recipeLinkScore(entry.url, entry.text) + (/\brecipe\b/i.test(entry.text) ? 4 : 0),
    }))
    .filter((entry) => !isBlockedRecipeHost(entry.url, entry.context))
    .filter((entry) => /\brecipe\b/i.test(entry.context) || /\/recipes?\//i.test(entry.url) || RECIPE_HOST.test(entry.url))
    .filter((entry) => !/\/recipes\/\d+\//i.test(entry.url) || /\brecipe\b/i.test(entry.context))
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
}

function descriptionLooksLikeRecipe(text) {
  const source = String(text || "");
  const hasIngredientHeading = /(?:^|\n)\s*(?:ingredients?|what you(?:'|’)ll need)\s*:?\s*(?:\n|$)/i.test(source);
  const hasMethodHeading = /(?:^|\n)\s*(?:method|directions?|instructions?|steps?|preparation|how to make)\s*:?\s*(?:\n|$)/i.test(
    source
  );
  return hasIngredientHeading && hasMethodHeading;
}

function spokenQuantity(token) {
  const lower = String(token || "").toLowerCase();
  if (SPOKEN_NUMBERS[lower] != null) return SPOKEN_NUMBERS[lower];
  if (/^\d+(?:\.\d+)?$/.test(lower)) return Number(lower);
  const mixed = lower.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = lower.match(/^(\d+)\/(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  return null;
}

function formatQuantity(value) {
  if (value == null) return "";
  if (Math.abs(value - 0.5) < 0.01) return "1/2";
  if (Math.abs(value - 0.25) < 0.01) return "1/4";
  if (Math.abs(value - 0.75) < 0.01) return "3/4";
  if (Math.abs(value - 1 / 3) < 0.02) return "1/3";
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 100) / 100);
}

export function extractTranscriptRecipe(markdown, fallbackTitle = "") {
  const cleaned = cleanReaderMarkdown(markdown);
  const title =
    fallbackTitle ||
    cleaned
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line && !/^https?:/i.test(line)) ||
    "YouTube recipe";

  const ingredients = [];
  const seen = new Set();
  const quantityPattern = new RegExp(
    String.raw`\b((?:\d+\s+\d+\/\d+)|(?:\d+\/\d+)|(?:\d+(?:\.\d+)?)|(?:${Object.keys(SPOKEN_NUMBERS).join("|")})(?:\s+and\s+(?:a\s+)?(?:half|quarter|\d+\/\d+))?|half(?:\s+a|\s+an)?|a|an)\s+(${UNIT_WORDS})\b(?:\s+(?:of\s+)?)?([a-z][a-z\s-]{1,40})?`,
    "gi"
  );
  let match;
  while ((match = quantityPattern.exec(cleaned))) {
    let qtyToken = match[1].toLowerCase();
    let qty = spokenQuantity(qtyToken.split(/\s+/)[0]);
    if (/and\s+(?:a\s+)?half/.test(qtyToken) && qty != null) qty += 0.5;
    if (/^half/.test(qtyToken)) qty = 0.5;
    const unit = match[2];
    const food = String(match[3] || "")
      .replace(/\b(and|then|into|onto|with|until|about|the|some)\b.*$/i, "")
      .trim();
    const line = `${formatQuantity(qty)} ${unit}${food ? ` ${food}` : ""}`.replace(/\s+/g, " ").trim();
    const key = line.toLowerCase();
    if (!seen.has(key) && line.length > 3) {
      seen.add(key);
      ingredients.push(line);
    }
  }

  for (const staple of ["salt", "pepper", "eggs", "egg", "olive oil", "butter", "garlic"]) {
    const pattern = new RegExp(`\\b(?:(?:a|some|freshly ground)\\s+)?${staple}\\b`, "i");
    if (pattern.test(cleaned) && ![...seen].some((entry) => entry.includes(staple))) {
      ingredients.push(staple);
      seen.add(staple);
    }
  }

  const oven = parseOven(cleaned);
  const chapters = [...cleaned.matchAll(/(?:^|\n)\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s+([^\n]+)/g)].map((entry) =>
    entry[1].trim()
  );
  const sentences = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((line) => line.replace(/^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s*/, "").trim())
    .filter((line) => line.length > 24 && /\b(preheat|bake|roast|cook|mix|stir|add|season|heat|saute|sauté|combine|shape|spread|serve|chop|simmer)\b/i.test(line));

  const steps = [];
  if (oven) steps.push(`Preheat oven to ${oven.ovenTemp} degrees ${oven.ovenUnit}.`);
  for (const chapter of chapters) {
    if (!/meatloaf|ingredient|oven|taste|prep|making|baking/i.test(chapter) || chapter.length > 60) continue;
    if (!steps.some((step) => step.toLowerCase().includes(chapter.toLowerCase()))) {
      steps.push(chapter);
    }
  }
  for (const sentence of sentences) {
    if (steps.length >= 8) break;
    if (!steps.some((step) => step.slice(0, 40) === sentence.slice(0, 40))) steps.push(sentence);
  }

  const lines = [title, "", "Ingredients:"];
  for (const item of ingredients) lines.push(`- ${item}`);
  lines.push("", "Directions:");
  for (const step of steps) lines.push(`- ${step}`);
  return {
    title,
    text: ingredients.length && steps.length ? lines.join("\n") : "",
    ingredients,
    steps,
    oven,
    source: "transcript",
  };
}

function countFilled(recipe) {
  return {
    ingredients: (recipe.ingredients || []).filter((item) => item.text?.trim()).length,
    steps: (recipe.steps || []).filter((step) => step.instruction?.trim()).length,
  };
}

function provenanceMessage({ kind, site, recipe, viaTranscript = false }) {
  const counts = countFilled(recipe);
  if (viaTranscript) return "Imported from YouTube transcript";
  if (kind === "youtube" && site && site !== "YouTube") {
    return `Imported from YouTube → ${site} (${counts.ingredients} ingredients, ${counts.steps} steps)`;
  }
  if (kind === "youtube") {
    return `Imported from YouTube (${counts.ingredients} ingredients, ${counts.steps} steps)`;
  }
  return `Imported from ${site || "the web"} (${counts.ingredients} ingredients, ${counts.steps} steps)`;
}

function completeResult(recipe, extras) {
  return {
    ok: true,
    recipe,
    message: extras.message,
    provenance: extras.provenance || extras.message,
  };
}

async function fetchYoutubeWatchHtml(videoId, fetcher, onProgress) {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  let last = { ok: false, status: 0, text: "" };
  for (let attempt = 1; attempt <= YOUTUBE_FETCH_RETRIES; attempt += 1) {
    onProgress?.(
      attempt === 1 ? "Checking video description…" : `Retrying YouTube description (${attempt}/${YOUTUBE_FETCH_RETRIES})…`
    );
    last = await fetcher(corsMirrorUrl(watchUrl));
    if (looksLikeYoutubeWatchHtml(last.text, last.status) && extractYoutubeDescription(last.text)) {
      return last;
    }
    if (looksLikeYoutubeWatchHtml(last.text, last.status) && attempt === YOUTUBE_FETCH_RETRIES) {
      return last;
    }
    if (attempt < YOUTUBE_FETCH_RETRIES) await wait(120 * attempt);
  }
  return last;
}

async function fetchWaybackHtml(url, fetcher, onProgress) {
  onProgress?.(`Checking archived copy of ${siteLabelFromUrl(url)}…`);
  const available = await fetcher(`${WAYBACK_AVAILABLE}${encodeURIComponent(url)}`);
  const payload = parseMaybeJson(available.text);
  const timestamp = payload?.archived_snapshots?.closest?.timestamp;
  if (!timestamp) return { ok: false, status: available.status, text: "", html: "" };
  const archived = `https://web.archive.org/web/${timestamp}id_/${url}`;
  let page = { ok: false, status: 0, text: "" };
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    page = await fetcher(corsMirrorUrl(archived));
    if (isUsablePageResponse(page) && page.text.length > 400) break;
    if (attempt < 3) {
      onProgress?.(`Retrying archived copy of ${siteLabelFromUrl(url)}…`);
      await wait(700 * attempt);
    }
  }
  return { ...page, html: page.text || "" };
}

function recipeFromHtml(html, pageUrl, extras = {}) {
  const recipes = extractJsonLdFromHtml(html);
  if (!recipes.length) return null;
  const node = recipes[0];
  const text = recipeTextFromJsonLd(node);
  const recipe = formulateRecipeFromText(text, {
    name: node.name || extras.title,
    sourceUrl: extras.sourceUrl || pageUrl,
    sourceKind: extras.sourceKind || "web",
    imageUrl: imageFromJsonLd(node.image) || extras.imageUrl || null,
    importNote: extras.importNote || null,
  });
  if (!recipeLooksComplete(recipe)) return null;
  const originalSteps = instructionLines(node.recipeInstructions || node.instructions);
  if (originalSteps.length) {
    const offset = Math.max(0, recipe.steps.length - originalSteps.length);
    originalSteps.forEach((instruction, index) => {
      if (recipe.steps[index + offset]) recipe.steps[index + offset].instruction = instruction;
    });
  }
  if (!recipe.course || recipe.course === "Other") recipe.course = "Main";
  return { recipe, node, html };
}

function recipeFromMarkdown(raw, extras = {}) {
  if (!raw || looksLikeChallengeHtml(typeof raw === "string" ? raw : raw.content || "")) return null;
  const extracted = extractRecipeTextFromReader(raw, extras.title || "");
  if (!extracted.text) return null;
  const recipe = formulateRecipeFromText(extracted.text, {
    name: extracted.title || extras.title,
    sourceUrl: extras.sourceUrl,
    sourceKind: extras.sourceKind,
    imageUrl: extracted.imageUrl || extras.imageUrl || null,
    importNote: extras.importNote || null,
  });
  if (!recipeLooksComplete(recipe)) return null;
  return { recipe, extracted };
}

async function fetchRecipePage(url, fetcher, onProgress, { allowDirect = true } = {}) {
  const attempts = [];
  if (allowDirect) attempts.push({ label: "direct", url, kind: "html" });
  attempts.push({ label: "corsmirror", url: corsMirrorUrl(url), kind: "html" });
  attempts.push({ label: "defuddle", url: defuddleUrl(url), kind: "markdown" });

  for (const attempt of attempts) {
    onProgress?.(
      attempt.label === "direct"
        ? `Reading ${siteLabelFromUrl(url)}…`
        : `Trying ${attempt.label} for ${siteLabelFromUrl(url)}…`
    );
    const response = await fetcher(attempt.url);
    if (!isUsablePageResponse(response)) continue;
    if (attempt.kind === "html") {
      const parsed = recipeFromHtml(response.text, url);
      if (parsed) return { ...parsed, html: response.text, via: attempt.label, pageUrl: url };
      if (/<html|<a\b|application\/ld\+json/i.test(response.text) && response.text.length > 400) {
        return { recipe: null, html: response.text, via: attempt.label, pageUrl: url };
      }
    } else {
      const parsed = recipeFromMarkdown(response.text, { sourceUrl: url, sourceKind: "web" });
      if (parsed) return { ...parsed, html: "", via: attempt.label, pageUrl: url };
    }
  }

  const archived = await fetchWaybackHtml(url, fetcher, onProgress);
  if (archived.html && isUsablePageResponse({ ...archived, text: archived.html })) {
    const parsed = recipeFromHtml(archived.html, url);
    if (parsed) return { ...parsed, html: archived.html, via: "wayback", pageUrl: url };
    if (archived.html.length > 400) return { recipe: null, html: archived.html, via: "wayback", pageUrl: url };
  }

  onProgress?.(`Trying reader fallback for ${siteLabelFromUrl(url)}…`);
  const jina = await fetcher(readerUrl(url), { headers: { Accept: "application/json" } });
  if (jina?.text && jina.status !== 451 && jina.status !== 401) {
    const parsedJson = parseMaybeJson(jina.text);
    if (!(parsedJson && typeof parsedJson === "object" && (parsedJson.status === 451 || parsedJson.code === 451))) {
      const fromReader = recipeFromMarkdown(parsedJson, { sourceUrl: url, sourceKind: "web" });
      if (fromReader) return { ...fromReader, html: "", via: "jina", pageUrl: url };
      if (typeof parsedJson === "object") {
        const recipes = collectJsonLdRecipes(parsedJson?.data?.ldJson || parsedJson?.ldJson);
        if (recipes.length) {
          const fakeHtml = `<script type="application/ld+json">${JSON.stringify(recipes[0])}</script>`;
          const parsed = recipeFromHtml(fakeHtml, url);
          if (parsed) return { ...parsed, html: "", via: "jina", pageUrl: url };
        }
      }
    }
  }

  return { recipe: null, html: "", via: null, pageUrl: url };
}

async function importFromWebUrl(url, fetcher, onProgress, context = {}) {
  const hops = context.hops || 0;
  onProgress?.(hops ? `Following recipe link on ${siteLabelFromUrl(url)}…` : `Reading ${siteLabelFromUrl(url)}…`);
  const page = await fetchRecipePage(url, fetcher, onProgress);
  if (page.recipe) {
    page.recipe.sourceUrl = context.sourceUrl || url;
    page.recipe.sourceKind = context.sourceKind || "web";
    page.recipe.imageUrl = page.recipe.imageUrl || context.imageUrl || null;
    return {
      recipe: page.recipe,
      site: siteLabelFromUrl(url),
      html: page.html,
    };
  }

  if (hops >= 1 || !page.html) return { recipe: null, site: siteLabelFromUrl(url), html: page.html };

  const follow = extractFollowOnRecipeLinks(page.html, url);
  for (const candidate of follow) {
    onProgress?.(`Following recipe link to ${siteLabelFromUrl(candidate.url)}…`);
    const nested = await importFromWebUrl(candidate.url, fetcher, onProgress, {
      ...context,
      hops: hops + 1,
    });
    if (nested.recipe) return nested;
  }
  return { recipe: null, site: siteLabelFromUrl(url), html: page.html };
}

async function loadYoutubeMetadata(videoId, fetcher) {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  let title = "";
  let channel = "";
  let imageUrl = youtubeThumbnailUrl(videoId, "hqdefault");
  const oembed = await fetcher(youtubeOembedUrl(watchUrl));
  let meta = oembed.ok ? parseMaybeJson(oembed.text) : null;
  if (!meta || typeof meta !== "object" || !meta.title) {
    const fallback = await fetcher(noembedUrl(watchUrl));
    meta = fallback.ok ? parseMaybeJson(fallback.text) : meta;
  }
  if (meta && typeof meta === "object") {
    title = meta.title || "";
    channel = meta.author_name || "";
    imageUrl = meta.thumbnail_url || imageUrl;
  }
  return { title, channel, imageUrl, watchUrl };
}

export async function importRecipeFromUrl(raw, { fetchImpl, onProgress } = {}) {
  const detected = detectUrlKind(raw);
  if (detected.kind === "invalid") {
    return {
      ok: false,
      recipe: null,
      message: "Enter a full YouTube or recipe web URL.",
    };
  }

  const fetcher = fetchImpl || fetchWithTimeout;
  const progress = typeof onProgress === "function" ? onProgress : () => {};

  if (detected.kind === "web") {
    progress(`Reading ${siteLabelFromUrl(detected.url)}…`);
    const imported = await importFromWebUrl(detected.url, fetcher, progress, {
      sourceUrl: detected.url,
      sourceKind: "web",
    });
    if (imported.recipe) {
      const message = provenanceMessage({ kind: "web", site: imported.site, recipe: imported.recipe });
      imported.recipe.importNote = imported.recipe.importNote || message;
      return completeResult(imported.recipe, { message });
    }
    const recipe = draftRecipeFromMetadata({
      title: "",
      url: detected.url,
      kind: "web",
      note: "No complete recipe was found on that page. A draft card is ready — paste the recipe text directly.",
    });
    return { ok: false, recipe, draft: true, message: recipe.importNote };
  }

  progress("Checking YouTube title and thumbnail…");
  const meta = await loadYoutubeMetadata(detected.videoId, fetcher);
  const watch = await fetchYoutubeWatchHtml(detected.videoId, fetcher, progress);
  const description = extractYoutubeDescription(watch.text || "");
  const html = watch.text || "";

  if (descriptionLooksLikeRecipe(description)) {
    progress("Parsing recipe from the video description…");
    const extracted = extractRecipeTextFromReader(description, meta.title);
    if (extracted.text) {
      const recipe = formulateRecipeFromText(extracted.text, {
        name: meta.title || extracted.title,
        sourceUrl: meta.watchUrl,
        sourceKind: "youtube",
        imageUrl: meta.imageUrl,
      });
      if (recipeLooksComplete(recipe)) {
        const message = provenanceMessage({ kind: "youtube", site: "YouTube", recipe });
        recipe.importNote = message;
        return completeResult(recipe, { message });
      }
    }
  }

  const links = extractRecipeLinks(description, html)
    .filter((entry, index, list) => list.findIndex((other) => other.url === entry.url) === index)
    .slice(0, 4);
  for (const candidate of links) {
    progress(`Following recipe link to ${siteLabelFromUrl(candidate.url)}…`);
    const imported = await importFromWebUrl(candidate.url, fetcher, progress, {
      sourceUrl: meta.watchUrl,
      sourceKind: "youtube",
      imageUrl: meta.imageUrl,
      hops: 0,
    });
    if (imported.recipe) {
      imported.recipe.sourceUrl = meta.watchUrl;
      imported.recipe.sourceKind = "youtube";
      imported.recipe.imageUrl = imported.recipe.imageUrl || meta.imageUrl;
      if (meta.title && (!imported.recipe.name || imported.recipe.name === "Imported recipe")) {
        imported.recipe.name = meta.title;
      }
      const message = provenanceMessage({
        kind: "youtube",
        site: imported.site,
        recipe: imported.recipe,
      });
      imported.recipe.importNote = message;
      return completeResult(imported.recipe, { message });
    }
  }

  progress("Reading video transcript…");
  const transcript = await fetcher(defuddleUrl(meta.watchUrl));
  if (transcript?.text && !looksLikeChallengeHtml(transcript.text)) {
    const extracted = extractTranscriptRecipe(transcript.text, meta.title);
    if (extracted.text) {
      const recipe = formulateRecipeFromText(extracted.text, {
        name: meta.title || extracted.title,
        sourceUrl: meta.watchUrl,
        sourceKind: "youtube",
        imageUrl: meta.imageUrl,
        importNote: "Extracted from video transcript — review quantities before cooking",
      });
      const filled = countFilled(recipe);
      if (filled.ingredients >= 2 && filled.steps >= 1) {
        recipe.draft = false;
        recipe.importNote = "Extracted from video transcript — review quantities before cooking";
        return completeResult(recipe, { message: "Imported from YouTube transcript" });
      }
    }
    const markdownRecipe = recipeFromMarkdown(transcript.text, {
      title: meta.title,
      sourceUrl: meta.watchUrl,
      sourceKind: "youtube",
      imageUrl: meta.imageUrl,
    });
    if (markdownRecipe?.recipe) {
      markdownRecipe.recipe.importNote = "Imported from YouTube transcript";
      return completeResult(markdownRecipe.recipe, { message: "Imported from YouTube transcript" });
    }
  }

  const recipe = draftRecipeFromMetadata({
    title: meta.title,
    channel: meta.channel,
    url: meta.watchUrl,
    kind: "youtube",
    imageUrl: meta.imageUrl,
    note: `Loaded “${meta.title || "YouTube video"}”${
      meta.channel ? ` from ${meta.channel}` : ""
    }, but no written recipe was found in the description, linked pages, or transcript. Paste the recipe text or transcript into this card.`,
  });

  return {
    ok: false,
    recipe,
    draft: true,
    message: recipe.importNote,
  };
}
