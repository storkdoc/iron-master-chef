/** Forgiving multi-recipe plain-text parser for real-world copy-paste. */

import { COURSES, PHASES, emptyCheckItem, emptyRecipe, emptyStep, uid } from "./model.js";

const RECIPE_SPLIT = /\n\s*(?:---+|===+|___+|\*\*\*+)\s*\n/;

const COURSE_ALIASES = {
  appetizer: "Appetizer",
  starter: "Appetizer",
  starters: "Appetizer",
  main: "Main",
  mains: "Main",
  entree: "Main",
  entrée: "Main",
  side: "Side",
  sides: "Side",
  sauce: "Sauce",
  salad: "Salad",
  dessert: "Dessert",
  pudding: "Dessert",
  bread: "Bread",
  drink: "Drink",
  beverage: "Drink",
  other: "Other",
};

const PHASE_ALIASES = {
  prep: "prep",
  prepare: "prep",
  preparation: "prep",
  mise: "prep",
  "mise en place": "prep",
  preheat: "preheat",
  "pre-heat": "preheat",
  assembly: "assembly",
  assemble: "assembly",
  cook: "cook",
  cooking: "cook",
  roast: "cook",
  bake: "cook",
  simmer: "cook",
  rest: "rest",
  resting: "rest",
  cool: "rest",
};

const DEFAULT_DURATION = {
  prep: 8,
  preheat: 12,
  assembly: 5,
  cook: 20,
  rest: 10,
};

export const PASTE_FORMAT_GUIDE = `Paste one recipe per card, or bulk-paste several recipes at once.
Iron Master Chef accepts messy copy from websites, blogs, Apple Notes, and recipe cards.

Herb Roast Chicken
Course: Main
Oven: 425°F
Preheat: 15 min

Ingredients:
- 1 whole chicken
- 2 tbsp olive oil

Directions:
Preheat oven to 425°F.
Season the chicken, about 10 minutes.
Roast for 1 hr 15 min.
Rest 15 minutes.

You can also separate recipes with --- or a blank line and a new title.`;

function normalizeCourse(value) {
  const key = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-zà-ÿ ]/g, "");
  return COURSE_ALIASES[key] || COURSES.find((course) => course.toLowerCase() === key) || "Other";
}

function parseFraction(token) {
  const mixed = String(token).match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = String(token).match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  if (token === "½" || token === "1/2") return 0.5;
  if (token === "¼") return 0.25;
  if (token === "¾") return 0.75;
  const n = Number(token);
  return Number.isFinite(n) ? n : null;
}

function rangeValue(a, b) {
  const left = parseFraction(a);
  const right = parseFraction(b);
  if (left == null) return right;
  if (right == null) return left;
  return Math.max(left, right);
}

export function parseDurationMinutes(text) {
  if (!text) return null;
  const source = String(text)
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/½/g, "1/2")
    .replace(/¼/g, "1/4")
    .replace(/¾/g, "3/4");

  let minutes = 0;
  let matched = false;

  const hourMatch = source.match(
    /(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*(?:-|to)?\s*(?:(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*)?(?:hours?|hrs?|h)\b/
  );
  if (hourMatch) {
    const hours = hourMatch[2] ? rangeValue(hourMatch[1], hourMatch[2]) : parseFraction(hourMatch[1].replace(/\s+/g, " ").trim());
    if (hours != null) {
      minutes += hours * 60;
      matched = true;
    }
  }

  const minMatch = source.match(
    /(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*(?:-|to)?\s*(?:(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*)?(?:minutes?|mins?|m)\b/
  );
  if (minMatch) {
    const mins = minMatch[2] ? rangeValue(minMatch[1], minMatch[2]) : parseFraction(minMatch[1].replace(/\s+/g, " ").trim());
    if (mins != null) {
      minutes += mins;
      matched = true;
    }
  }

  if (!matched) {
    const bare = source.match(/^\s*(\d+(?:\.\d+)?)\s*$/);
    if (bare) {
      minutes = Number(bare[1]);
      matched = true;
    }
  }
  return matched ? Math.max(0, Math.round(minutes)) : null;
}

export function parseOven(text) {
  const source = String(text || "");
  const labeled =
    source.match(/(?:preheat|bake|roast|oven|temperature|temp|heat)\D{0,18}(\d{2,3})\s*°?\s*([fc])\b/i) ||
    source.match(/(\d{2,3})\s*°\s*([fc])\b/i) ||
    source.match(/(\d{2,3})\s*(?:degrees?\s*)([fc])\b/i) ||
    source.match(/(\d{2,3})\s*([fc])\b/i);
  if (labeled) {
    return { ovenTemp: Number(labeled[1]), ovenUnit: labeled[2].toUpperCase() };
  }
  const bare = source.match(/\b(\d{3})\b/);
  if (!bare) return null;
  const temp = Number(bare[1]);
  if (temp < 90 || temp > 550) return null;
  if (!/\b(oven|preheat|bake|roast|degrees?|temp)/i.test(source) && !/^\s*\d{3}\s*$/.test(source)) return null;
  return { ovenTemp: temp, ovenUnit: temp > 250 ? "F" : "C" };
}

function detectTaggedPhase(text) {
  const lower = String(text).toLowerCase();
  const tagged = lower.match(/\[(?:\s*)(prep|preheat|pre-heat|assembly|assemble|cook|rest)\b/);
  if (tagged) return PHASE_ALIASES[tagged[1]] || tagged[1];
  for (const [alias, phase] of Object.entries(PHASE_ALIASES)) {
    const pattern = new RegExp(`(?:\\(|\\b)${alias.replace(" ", "\\s+")}\\s*[:|-]`);
    if (pattern.test(lower)) return phase;
  }
  return null;
}

export function inferPhase(text, fallback = "cook") {
  const tagged = detectTaggedPhase(text);
  if (tagged) return tagged;
  const lower = String(text).toLowerCase();
  if (/\b(preheat|pre-heat|heat the oven|oven to)\b/.test(lower)) return "preheat";
  if (/\b(rest|resting|cool|tent(?:ed)?|keep warm|hold warm)\b/.test(lower)) return "rest";
  if (/\b(assemble|assembly|plate|toss|garnish|serve|layer|spread|top with|set (?:the|it) on)\b/.test(lower)) {
    return "assembly";
  }
  if (
    /\b(chop|dice|slice|mince|season|marinate|mix|whisk|measure|pat dry|rinse|peel|trim|prep|combine|stir together)\b/.test(
      lower
    ) &&
    !/\b(bake|roast|simmer|boil|fry|sauté|saute|cook|grill|broil)\b/.test(lower)
  ) {
    return "prep";
  }
  if (/\b(bake|roast|simmer|boil|fry|sauté|saute|cook|grill|broil|sear|reduce|parboil)\b/.test(lower)) return "cook";
  return fallback;
}

function detectActive(text, phase) {
  const lower = String(text).toLowerCase();
  if (/\b(passive|unattended|hands[- ]off|walk[- ]away)\b/.test(lower)) return false;
  if (/\b(active|hands[- ]on|attended)\b/.test(lower)) return true;
  if (phase === "preheat" || phase === "rest") return false;
  if (phase === "cook" && /\b(roast|bake|simmer|rest|preheat|until)\b/.test(lower)) return false;
  return phase !== "cook";
}

function stripStepDecorations(text) {
  return String(text)
    .replace(/^\s*(?:[-*•●▪]|\d+[.)]|step\s*\d+[:.)-]?)\s*/i, "")
    .replace(/\[[^\]]*]/g, " ")
    .replace(/\([^)]*(?:prep|preheat|assembly|cook|rest|active|passive|min|hour)[^)]*\)/gi, " ")
    .replace(/\b(?:prep|preheat|assembly|cook|rest)\s*[:|-]\s*/gi, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:-|\u2013|\u2014|to)\s*\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m)\b/gi, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m)\b/gi, " ")
    .replace(/\b(?:active|passive|hands[- ]on|hands[- ]off|unattended|attended)\b/gi, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s:|,-]+|[\s:|,.!-]+$/g, "")
    .replace(/\b(?:for|about|around)\s*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isSectionHeader(line) {
  return /^(ingredients?|tools?|equipment|utensils?|prep(?:\s*items?)?|mise(?:\s*en\s*place)?|steps?|method|directions?|instructions?|preparation|cooking\s*instructions?)\s*:?\s*$/i.test(
    line.trim()
  );
}

function sectionName(line) {
  const key = line.trim().toLowerCase().replace(/:$/, "");
  if (key.startsWith("ingredient")) return "ingredients";
  if (key.startsWith("tool") || key.startsWith("equipment") || key.startsWith("utensil")) return "tools";
  if (key.startsWith("prep") || key.startsWith("mise")) return "prepItems";
  return "steps";
}

function looksLikeInstruction(line) {
  return /^(?:step\s*\d+|\d+[.)]\s+)?(?:preheat|pre-heat|bake|roast|season|cook|boil|simmer|saute|sauté|toss|mix|stir|rest|chop|assemble|heat|place|set|add|serve)\b/i.test(
    line.trim()
  );
}

function looksLikeTitle(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (isSectionHeader(trimmed)) return false;
  if (looksLikeInstruction(trimmed)) return false;
  if (/^(course|oven|preheat|temp|temperature|serves?|yield|prep time|cook time|total time)\s*:/i.test(trimmed)) return false;
  if (/^[-*•●▪]\s+/.test(trimmed)) return false;
  if (/^\d+[.)]\s+/.test(trimmed)) return false;
  if (/^recipe\s*\d+/i.test(trimmed)) return true;
  if (trimmed.length > 80) return false;
  if (/[.!?]$/.test(trimmed)) return false;
  return true;
}

function looksLikeIngredient(line) {
  return /^[-*•●▪]\s+/.test(line) || /^\d+\s*(?:\/\s*\d+)?\s*(?:cups?|tbsp|tsp|lb|oz|g|kg|ml|cloves?|cans?)\b/i.test(line);
}

function splitLooseChunk(normalized) {
  const lines = normalized.split("\n");
  const chunks = [];
  let current = [];
  let sawContent = false;
  let sawIngredients = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const prevBlank = i === 0 || !lines[i - 1].trim();
    const upcoming = lines.slice(i, i + 8).join("\n");
    const startsNew =
      sawContent &&
      prevBlank &&
      looksLikeTitle(line) &&
      current.some((entry) => entry.trim()) &&
      (/ingredients?\s*:?/i.test(upcoming) || /directions?|instructions?|method|steps?/i.test(upcoming) || sawIngredients);

    if (startsNew && (sawIngredients || /course\s*:|ingredients?\s*:|steps?\s*:|oven\s*:/i.test(upcoming))) {
      chunks.push(current.join("\n").trim());
      current = [line];
      sawIngredients = false;
      continue;
    }
    current.push(line);
    if (line.trim()) sawContent = true;
    if (/^ingredients?\s*:?\s*$/i.test(line.trim())) sawIngredients = true;
  }
  if (current.join("\n").trim()) chunks.push(current.join("\n").trim());
  return chunks;
}

function splitLooseRecipes(text) {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const hardChunks = RECIPE_SPLIT.test(normalized)
    ? normalized.split(RECIPE_SPLIT).map((chunk) => chunk.trim()).filter(Boolean)
    : [normalized];
  return hardChunks.flatMap((chunk) => splitLooseChunk(chunk));
}

function applyOven(recipe, text) {
  const oven = parseOven(text);
  if (oven && recipe.ovenTemp == null) {
    recipe.ovenTemp = oven.ovenTemp;
    recipe.ovenUnit = oven.ovenUnit;
  }
}

function parseRecipeChunk(chunk) {
  const recipe = emptyRecipe({
    name: "Untitled recipe",
    course: "Main",
    ingredients: [],
    tools: [],
    prepItems: [],
    steps: [],
  });

  const lines = chunk.split("\n");
  let section = "header";
  let titleSet = false;
  let inferredPrep = true;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (isSectionHeader(line)) {
      section = sectionName(line);
      if (section === "steps") inferredPrep = false;
      continue;
    }

    const courseMatch = line.match(/^course\s*:\s*(.+)$/i);
    if (courseMatch) {
      recipe.course = normalizeCourse(courseMatch[1]);
      continue;
    }

    const ovenMatch = line.match(/^(?:oven|temp|temperature)\s*:\s*(.+)$/i);
    if (ovenMatch) {
      applyOven(recipe, ovenMatch[1]);
      const lead = parseDurationMinutes(ovenMatch[1]);
      if (lead && /preheat|lead/i.test(ovenMatch[1])) recipe.preheatLeadMinutes = lead;
      continue;
    }

    const preheatMatch = line.match(/^preheat(?:\s*lead(?:\s*time)?)?\s*:\s*(.+)$/i);
    if (preheatMatch) {
      const lead = parseDurationMinutes(preheatMatch[1]);
      if (lead != null) recipe.preheatLeadMinutes = lead;
      applyOven(recipe, preheatMatch[1]);
      continue;
    }

    if (/^(serves?|yield|prep time|cook time|total time)\s*:/i.test(line)) {
      applyOven(recipe, line);
      continue;
    }

    if (!titleSet && section === "header") {
      recipe.name = line.replace(/^#+\s*/, "").replace(/^\[(.+)]$/, "$1").replace(/^recipe\s*\d+\s*[:.-]\s*/i, "");
      const bracketCourse = line.match(/\[([^\]]+)]\s*$/);
      if (bracketCourse && COURSE_ALIASES[bracketCourse[1].toLowerCase()]) {
        recipe.course = normalizeCourse(bracketCourse[1]);
        recipe.name = line.replace(/\s*\[[^\]]+]\s*$/, "").replace(/^#+\s*/, "");
      }
      titleSet = true;
      applyOven(recipe, line);
      continue;
    }

    applyOven(recipe, line);

    if (section === "ingredients" || section === "tools" || section === "prepItems") {
      const looksLikeDirection =
        /\b(preheat|bake|roast|simmer|boil|cook|season|rest|toss|saute|sauté|assemble)\b/i.test(line) ||
        parseDurationMinutes(line) != null;
      if (!looksLikeDirection) {
        const text = line.replace(/^\s*(?:[-*•●▪]|\d+[.)])\s*/, "").trim();
        if (text) recipe[section].push(emptyCheckItem(text));
        continue;
      }
      section = "steps";
    }

    if (section === "header" && looksLikeIngredient(line) && !parseDurationMinutes(line) && !inferPhase(line, null)) {
      recipe.ingredients.push(emptyCheckItem(line.replace(/^\s*[-*•●▪]\s*/, "")));
      continue;
    }

    const duration = parseDurationMinutes(line);
    const tagged = detectTaggedPhase(line);
    const looksLikeStep =
      section === "steps" ||
      duration != null ||
      tagged != null ||
      /^\s*(?:[-*•●▪]|\d+[.)]|step\s*\d+)/i.test(rawLine) ||
      looksLikeInstruction(line);

    if (looksLikeStep) {
      let phase = tagged || inferPhase(line, inferredPrep && section === "header" ? "prep" : "cook");
      if (phase === "prep") inferredPrep = true;
      else inferredPrep = false;
      const resolvedDuration =
        duration ??
        (phase === "preheat" ? recipe.preheatLeadMinutes || DEFAULT_DURATION.preheat : DEFAULT_DURATION[phase] || 8);
      recipe.steps.push(
        emptyStep({
          instruction: stripStepDecorations(line) || line.replace(/^\s*(?:[-*•●▪]|\d+[.)])\s*/, ""),
          durationMinutes: resolvedDuration,
          phase,
          active: detectActive(line, phase),
          usesOven: phase === "preheat" || /\b(oven|roast|bake|broil)\b/i.test(line),
        })
      );
      if (phase === "preheat" && duration != null && recipe.preheatLeadMinutes == null) {
        recipe.preheatLeadMinutes = duration;
      }
      section = section === "header" ? "steps" : section;
      continue;
    }

    if (section === "header" && /^[-*•●▪]/.test(line)) {
      recipe.ingredients.push(emptyCheckItem(line.replace(/^\s*[-*•●▪]\s*/, "")));
    }
  }

  if (!recipe.steps.some((step) => step.phase === "preheat") && recipe.ovenTemp) {
    recipe.steps.unshift(
      emptyStep({
        instruction: `Preheat oven to ${recipe.ovenTemp}°${recipe.ovenUnit || "F"}.`,
        durationMinutes: recipe.preheatLeadMinutes || 12,
        phase: "preheat",
        active: false,
        usesOven: true,
      })
    );
  }

  if (!recipe.ingredients.length) recipe.ingredients = [emptyCheckItem("")];
  if (!recipe.tools.length) recipe.tools = [emptyCheckItem("")];
  if (!recipe.prepItems.length) {
    recipe.prepItems = recipe.ingredients
      .filter((item) => item.text?.trim())
      .slice(0, 4)
      .map((item) => emptyCheckItem(`Ready: ${item.text}`));
    if (!recipe.prepItems.length) recipe.prepItems = [emptyCheckItem("")];
  }
  if (!recipe.steps.length) {
    recipe.steps = [emptyStep({ instruction: "Prepare and cook this dish", durationMinutes: 20, phase: "cook" })];
  }

  if (recipe.ovenTemp && recipe.preheatLeadMinutes == null) {
    recipe.preheatLeadMinutes = 12;
  }

  recipe.id = uid("recipe");
  return recipe;
}

export function parseRecipes(text) {
  const chunks = splitLooseRecipes(text);
  return chunks.map(parseRecipeChunk).filter((recipe) => recipe.name);
}

export function parseRecipeCards(cards) {
  return (cards || [])
    .map((card) => String(card || "").trim())
    .filter(Boolean)
    .flatMap((card) => parseRecipes(card));
}

export function serializeRecipe(recipe) {
  const lines = [recipe.name, `Course: ${recipe.course}`];
  if (recipe.ovenTemp) lines.push(`Oven: ${recipe.ovenTemp}°${recipe.ovenUnit || "F"}`);
  if (recipe.preheatLeadMinutes) lines.push(`Preheat: ${recipe.preheatLeadMinutes} min`);
  lines.push("", "Ingredients:");
  for (const item of recipe.ingredients || []) {
    if (item.text?.trim()) lines.push(`- ${item.text.trim()}`);
  }
  lines.push("", "Tools:");
  for (const item of recipe.tools || []) {
    if (item.text?.trim()) lines.push(`- ${item.text.trim()}`);
  }
  lines.push("", "Prep:");
  for (const item of recipe.prepItems || []) {
    if (item.text?.trim()) lines.push(`- ${item.text.trim()}`);
  }
  lines.push("", "Steps:");
  for (const step of recipe.steps || []) {
    const effort = step.active ? "active" : "passive";
    lines.push(`- [${step.phase} | ${step.durationMinutes} min | ${effort}] ${step.instruction}`);
  }
  return lines.join("\n");
}

export { PHASES };
