/** YouTube and web recipe URL import for Iron Master Chef. */

import { emptyCheckItem, emptyRecipe, emptyStep, uid } from "./model.js";
import { parseOven, parseRecipes } from "./parser.js";

export const READER_BASE = "https://r.jina.ai/";
export const YOUTUBE_OEMBED = "https://www.youtube.com/oembed";
export const IMPORT_TIMEOUT_MS = 14000;

const YOUTUBE_HOST = /(?:^|\.)youtube\.com$|(?:^|\.)youtu\.be$|(?:^|\.)youtube-nocookie\.com$/i;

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

export function isYoutubeUrl(raw) {
  const url = normalizeImportUrl(raw);
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (!YOUTUBE_HOST.test(parsed.hostname.replace(/^www\./, "")) && !YOUTUBE_HOST.test(parsed.hostname)) {
      return false;
    }
    if (/youtu\.be$/i.test(parsed.hostname.replace(/^www\./, ""))) {
      return parsed.pathname.length > 1;
    }
    return (
      parsed.searchParams.has("v") ||
      /\/shorts\//i.test(parsed.pathname) ||
      /\/embed\//i.test(parsed.pathname) ||
      /\/live\//i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export function detectUrlKind(raw) {
  const url = normalizeImportUrl(raw);
  if (!url) return { kind: "invalid", url: null };
  if (isYoutubeUrl(url)) return { kind: "youtube", url };
  return { kind: "web", url };
}

export function youtubeOembedUrl(raw) {
  const url = normalizeImportUrl(raw);
  return `${YOUTUBE_OEMBED}?url=${encodeURIComponent(url || raw)}&format=json`;
}

export function readerUrl(raw) {
  const url = normalizeImportUrl(raw) || String(raw || "").trim();
  return `${READER_BASE}${url}`;
}

export function parseIsoDurationMinutes(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  const iso = text.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (iso) {
    const days = Number(iso[1] || 0);
    const hours = Number(iso[2] || 0);
    const minutes = Number(iso[3] || 0);
    const seconds = Number(iso[4] || 0);
    return days * 1440 + hours * 60 + minutes + Math.round(seconds / 60);
  }
  return null;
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
  if (prep) lines.push(`Prep time: ${prep} min`);
  if (cook) lines.push(`Cook time: ${cook} min`);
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

function readerPayload(raw) {
  if (!raw) return { title: "", content: "", ldJson: null, metadata: {}, description: "" };
  if (typeof raw === "object") {
    const data = raw.data && typeof raw.data === "object" ? raw.data : raw;
    return {
      title: data.title || data.metadata?.title || data.metadata?.["og:title"] || "",
      content: data.content || data.text || "",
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

function stripMarkdownNoise(text) {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+\[[^\]]+]\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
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
  const steps = (recipe.steps || []).filter((step) => step.instruction?.trim() && !/^prepare and cook this dish$/i.test(step.instruction));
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
      headers: { Accept: "application/json, text/plain;q=0.9, */*;q=0.8", ...headers },
    });
    const text = await response.text();
    return { ok: response.ok, status: response.status, text };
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

export async function importRecipeFromUrl(raw, { fetchImpl } = {}) {
  const detected = detectUrlKind(raw);
  if (detected.kind === "invalid") {
    return {
      ok: false,
      recipe: null,
      message: "Enter a full YouTube or recipe web URL.",
    };
  }

  const fetcher = fetchImpl || fetchWithTimeout;
  let title = "";
  let channel = "";
  let imageUrl = null;
  let readerRaw = null;
  let blocked = false;
  let readerError = "";

  if (detected.kind === "youtube") {
    const oembed = await fetcher(youtubeOembedUrl(detected.url));
    if (oembed.ok) {
      const meta = parseMaybeJson(oembed.text);
      if (meta && typeof meta === "object") {
        title = meta.title || "";
        channel = meta.author_name || "";
        imageUrl = meta.thumbnail_url || null;
      }
    }
  }

  const reader = await fetcher(readerUrl(detected.url), {
    headers: { Accept: "application/json" },
  });
  if (reader.ok && reader.text) {
    readerRaw = parseMaybeJson(reader.text);
    if (readerRaw && typeof readerRaw === "object" && (readerRaw.status === 451 || readerRaw.code === 451)) {
      blocked = true;
      readerError = readerRaw.message || "This site blocks automated recipe fetching.";
    }
  } else {
    blocked = reader.status === 451 || reader.status === 403;
    readerError = reader.error || (blocked ? "This site blocks automated recipe fetching." : "The recipe page could not be fetched.");
    const parsed = parseMaybeJson(reader.text);
    if (parsed && typeof parsed === "object" && parsed.message) readerError = parsed.message;
  }

  const extracted = readerRaw ? extractRecipeTextFromReader(readerRaw, title) : { title, text: "", imageUrl: null, source: "none" };
  title = title || extracted.title;
  imageUrl = imageUrl || extracted.imageUrl;

  if (extracted.text) {
    const recipe = formulateRecipeFromText(extracted.text, {
      name: title,
      sourceUrl: detected.url,
      sourceKind: detected.kind,
      imageUrl,
    });
    if (recipeLooksComplete(recipe) && !recipe.draft) {
      return {
        ok: true,
        recipe,
        message: `Imported ${recipe.name} from ${detected.kind === "youtube" ? "YouTube" : "the web"}.`,
      };
    }
  }

  const recipe = draftRecipeFromMetadata({
    title,
    channel,
    url: detected.url,
    kind: detected.kind,
    imageUrl,
    note:
      detected.kind === "youtube"
        ? `Loaded “${title || "YouTube video"}”${channel ? ` from ${channel}` : ""}, but no written recipe was found in the description. Paste the recipe text or transcript into this card.`
        : blocked
          ? `${readerError} A draft card is ready — paste the recipe text directly.`
          : `${readerError || "No complete recipe was found on that page."} A draft card is ready — paste the recipe text directly.`,
  });

  return {
    ok: false,
    recipe,
    draft: true,
    message: recipe.importNote,
  };
}
