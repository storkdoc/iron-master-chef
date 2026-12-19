/** Forgiving multi-recipe plain-text parser. */

import { COURSES, PHASES, emptyCheckItem, emptyRecipe, emptyStep, uid } from "./model.js";

const RECIPE_SPLIT = /\n\s*(?:---+|===+|___+)\s*\n/;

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

export const PASTE_FORMAT_GUIDE = `Paste one or more recipes. Separate recipes with a blank line plus a new title, or with ---.

Herb Roast Chicken
Course: Main
Oven: 425°F
Preheat: 15 min

Ingredients:
- 1 whole chicken
- 2 tbsp olive oil

Tools:
- roasting pan
- instant-read thermometer

Prep:
- Pat the chicken dry
- Halve the lemon

Steps:
- [prep | 10 min | active] Season the chicken
- [preheat | 15 min | passive] Preheat oven to 425°F
- [assembly | 5 min | active] Set chicken on the rack
- [cook | 75 min | passive] Roast until 165°F
- [rest | 15 min | passive] Rest tented with foil

---

Garlic Butter Potatoes
Course: Side
...`;

function normalizeCourse(value) {
  const key = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-zà-ÿ ]/g, "");
  return COURSE_ALIASES[key] || COURSES.find((course) => course.toLowerCase() === key) || "Other";
}

function parseDurationMinutes(text) {
  if (!text) return null;
  const source = String(text).toLowerCase();
  let minutes = 0;
  let matched = false;

  const hourMatch = source.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/);
  if (hourMatch) {
    minutes += Number(hourMatch[1]) * 60;
    matched = true;
  }
  const minMatch = source.match(/(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m)\b/);
  if (minMatch) {
    minutes += Number(minMatch[1]);
    matched = true;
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

function parseOven(text) {
  const match = String(text).match(/(\d{2,3})\s*°?\s*([fc])\b/i) || String(text).match(/(\d{2,3})\s*(?:degrees?)?\s*([fc])\b/i);
  if (!match) {
    const bare = String(text).match(/\b(\d{3})\b/);
    if (!bare) return null;
    const temp = Number(bare[1]);
    return { ovenTemp: temp, ovenUnit: temp > 250 ? "F" : "C" };
  }
  return { ovenTemp: Number(match[1]), ovenUnit: match[2].toUpperCase() };
}

function detectPhase(text) {
  const lower = String(text).toLowerCase();
  for (const [alias, phase] of Object.entries(PHASE_ALIASES)) {
    const pattern = new RegExp(`(?:\\[|\\(|\\b)${alias.replace(" ", "\\s+")}\\b`);
    if (pattern.test(lower)) return phase;
  }
  return null;
}

function detectActive(text, phase) {
  const lower = String(text).toLowerCase();
  if (/\b(passive|unattended|hands[- ]off|walk[- ]away)\b/.test(lower)) return false;
  if (/\b(active|hands[- ]on|attended)\b/.test(lower)) return true;
  if (phase === "preheat" || phase === "rest") return false;
  if (phase === "cook" && /\b(roast|bake|simmer|bake|rest|preheat)\b/.test(lower)) return false;
  return phase !== "cook";
}

function stripStepDecorations(text) {
  return String(text)
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")
    .replace(/\[[^\]]*]/g, " ")
    .replace(/\([^)]*(?:prep|preheat|assembly|cook|rest|active|passive|min|hour)[^)]*\)/gi, " ")
    .replace(/\b(?:prep|preheat|assembly|cook|rest)\s*[:|-]\s*/gi, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m)\b/gi, " ")
    .replace(/\b(?:active|passive|hands[- ]on|hands[- ]off|unattended|attended)\b/gi, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s:|,-]+|[\s:|,-]+$/g, "")
    .trim();
}

function isSectionHeader(line) {
  return /^(ingredients?|tools?|equipment|prep(?:\s*items?)?|mise(?:\s*en\s*place)?|steps?|method|directions?|instructions?)\s*:?\s*$/i.test(
    line.trim()
  );
}

function sectionName(line) {
  const key = line.trim().toLowerCase().replace(/:$/, "");
  if (key.startsWith("ingredient")) return "ingredients";
  if (key.startsWith("tool") || key.startsWith("equipment")) return "tools";
  if (key.startsWith("prep") || key.startsWith("mise")) return "prepItems";
  return "steps";
}

function looksLikeTitle(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (isSectionHeader(trimmed)) return false;
  if (/^(course|oven|preheat|temp|temperature)\s*:/i.test(trimmed)) return false;
  if (/^[-*•]\s+/.test(trimmed)) return false;
  if (/^\d+[.)]\s+/.test(trimmed)) return false;
  if (trimmed.length > 80) return false;
  return true;
}

function splitLooseRecipes(text) {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (RECIPE_SPLIT.test(normalized)) {
    return normalized.split(RECIPE_SPLIT).map((chunk) => chunk.trim()).filter(Boolean);
  }

  const lines = normalized.split("\n");
  const chunks = [];
  let current = [];
  let sawContent = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const prevBlank = i === 0 || !lines[i - 1].trim();
    if (sawContent && prevBlank && looksLikeTitle(line) && current.some((entry) => entry.trim())) {
      const upcoming = lines.slice(i, i + 6).join("\n");
      if (/course\s*:|ingredients?\s*:|steps?\s*:|oven\s*:/i.test(upcoming) || current.join("\n").match(/steps?\s*:/i)) {
        chunks.push(current.join("\n").trim());
        current = [line];
        continue;
      }
    }
    current.push(line);
    if (line.trim()) sawContent = true;
  }
  if (current.join("\n").trim()) chunks.push(current.join("\n").trim());
  return chunks;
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

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (isSectionHeader(line)) {
      section = sectionName(line);
      continue;
    }

    const courseMatch = line.match(/^course\s*:\s*(.+)$/i);
    if (courseMatch) {
      recipe.course = normalizeCourse(courseMatch[1]);
      continue;
    }

    const ovenMatch = line.match(/^(?:oven|temp|temperature)\s*:\s*(.+)$/i);
    if (ovenMatch) {
      const oven = parseOven(ovenMatch[1]);
      if (oven) {
        recipe.ovenTemp = oven.ovenTemp;
        recipe.ovenUnit = oven.ovenUnit;
      }
      const lead = parseDurationMinutes(ovenMatch[1]);
      if (lead && /preheat|lead/i.test(ovenMatch[1])) recipe.preheatLeadMinutes = lead;
      continue;
    }

    const preheatMatch = line.match(/^preheat(?:\s*lead(?:\s*time)?)?\s*:\s*(.+)$/i);
    if (preheatMatch) {
      const lead = parseDurationMinutes(preheatMatch[1]);
      if (lead != null) recipe.preheatLeadMinutes = lead;
      const oven = parseOven(preheatMatch[1]);
      if (oven) {
        recipe.ovenTemp = oven.ovenTemp;
        recipe.ovenUnit = oven.ovenUnit;
      }
      continue;
    }

    if (!titleSet && section === "header") {
      recipe.name = line.replace(/^#+\s*/, "").replace(/^\[(.+)]$/, "$1");
      const bracketCourse = line.match(/\[([^\]]+)]\s*$/);
      if (bracketCourse && COURSE_ALIASES[bracketCourse[1].toLowerCase()]) {
        recipe.course = normalizeCourse(bracketCourse[1]);
        recipe.name = line.replace(/\s*\[[^\]]+]\s*$/, "").replace(/^#+\s*/, "");
      }
      titleSet = true;
      continue;
    }

    if (section === "ingredients" || section === "tools" || section === "prepItems") {
      const text = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim();
      if (text) recipe[section].push(emptyCheckItem(text));
      continue;
    }

    if (section === "steps" || section === "header") {
      const duration = parseDurationMinutes(line);
      const phase = detectPhase(line) || (section === "steps" ? "cook" : null);
      const looksLikeStep =
        section === "steps" ||
        duration != null ||
        phase != null ||
        /^\s*(?:[-*•]|\d+[.)])\s+/.test(rawLine);

      if (looksLikeStep) {
        const resolvedPhase = phase || "cook";
        recipe.steps.push(
          emptyStep({
            instruction: stripStepDecorations(line) || line,
            durationMinutes: duration ?? (resolvedPhase === "preheat" ? recipe.preheatLeadMinutes || 10 : 5),
            phase: resolvedPhase,
            active: detectActive(line, resolvedPhase),
            usesOven: resolvedPhase === "preheat" || /\b(oven|roast|bake)\b/i.test(line),
          })
        );
        if (resolvedPhase === "preheat" && duration != null && recipe.preheatLeadMinutes == null) {
          recipe.preheatLeadMinutes = duration;
        }
        const oven = parseOven(line);
        if (oven && recipe.ovenTemp == null) {
          recipe.ovenTemp = oven.ovenTemp;
          recipe.ovenUnit = oven.ovenUnit;
        }
        section = "steps";
        continue;
      }

      if (section === "header" && /^[-*•]/.test(line)) {
        recipe.ingredients.push(emptyCheckItem(line.replace(/^\s*[-*•]\s*/, "")));
      }
    }
  }

  if (!recipe.ingredients.length) recipe.ingredients = [emptyCheckItem("")];
  if (!recipe.tools.length) recipe.tools = [emptyCheckItem("")];
  if (!recipe.prepItems.length) recipe.prepItems = [emptyCheckItem("")];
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

export function serializeRecipe(recipe) {
  const lines = [
    recipe.name,
    `Course: ${recipe.course}`,
  ];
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
