/** Shared recipe model helpers for Iron Master Chef. */

export const PHASES = ["prep", "preheat", "assembly", "cook", "rest"];

export const TV_STAGE_IDS = ["recipes", "ingredients", "plan", "mise", "prep", "preheat", "assembly", "cook", "rest"];

export const COURSES = [
  "Appetizer",
  "Main",
  "Side",
  "Sauce",
  "Salad",
  "Dessert",
  "Bread",
  "Drink",
  "Other",
];

export const DISH_COLORS = [
  "#c45c26",
  "#2a6f6f",
  "#8b3a4a",
  "#3d5a80",
  "#6b7c3a",
  "#b8860b",
  "#5c4d7a",
  "#a0522d",
];

export function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

export function emptyCheckItem(text = "") {
  return { id: uid("item"), text, checked: false };
}

export function emptyStep(overrides = {}) {
  return {
    id: uid("step"),
    instruction: "",
    durationMinutes: 5,
    phase: "prep",
    active: true,
    usesOven: false,
    ...overrides,
  };
}

export function emptyRecipe(overrides = {}) {
  return {
    id: uid("recipe"),
    name: "Untitled recipe",
    course: "Main",
    ingredients: [emptyCheckItem("")],
    tools: [emptyCheckItem("")],
    prepItems: [emptyCheckItem("")],
    ovenTemp: null,
    ovenUnit: "F",
    preheatLeadMinutes: null,
    steps: [emptyStep()],
    color: DISH_COLORS[0],
    sourceUrl: null,
    sourceKind: null,
    imageUrl: null,
    importNote: null,
    draft: false,
    ...overrides,
  };
}

export function cloneRecipe(recipe) {
  return JSON.parse(JSON.stringify(recipe));
}

export function assignColors(recipes) {
  return recipes.map((recipe, index) => ({
    ...recipe,
    color: recipe.color || DISH_COLORS[index % DISH_COLORS.length],
  }));
}

export function recipeDurationMinutes(recipe) {
  const sequential = (recipe.steps || []).filter((step) => step.phase !== "preheat");
  const steps = sequential.length ? sequential : recipe.steps || [];
  return steps.reduce((sum, step) => sum + Math.max(0, Number(step.durationMinutes) || 0), 0);
}

export function miseCounts(recipe) {
  const groups = [recipe.ingredients, recipe.tools, recipe.prepItems];
  let total = 0;
  let checked = 0;
  for (const group of groups) {
    for (const item of group || []) {
      if (!item || !String(item.text || "").trim()) continue;
      total += 1;
      if (item.checked) checked += 1;
    }
  }
  return { total, checked, remaining: total - checked };
}

export function addCheckItemToRecipe(recipe, key, text) {
  if (!recipe[key]) recipe[key] = [];
  const item = emptyCheckItem(String(text || "").trim());
  recipe[key] = recipe[key].filter((entry) => entry.text?.trim());
  recipe[key].push(item);
  return item;
}

export function removeCheckItemFromRecipe(recipe, key, itemId) {
  recipe[key] = (recipe[key] || []).filter((entry) => entry.id !== itemId);
  return recipe;
}

export function addStepToRecipe(recipe, instruction = "") {
  const step = emptyStep({ instruction: String(instruction || "").trim() });
  recipe.steps = [...(recipe.steps || []).filter((entry) => entry.instruction?.trim()), step];
  return step;
}

export function removeStepFromRecipe(recipe, stepId) {
  recipe.steps = (recipe.steps || []).filter((entry) => entry.id !== stepId);
  return recipe;
}

export function collectIngredientRows(recipes) {
  return (recipes || []).flatMap((recipe) =>
    (recipe.ingredients || [])
      .filter((item) => item && String(item.text || "").trim())
      .map((item) => ({
        recipeId: recipe.id,
        recipeName: recipe.name,
        color: recipe.color,
        item,
      }))
  );
}

export function ingredientCounts(recipes) {
  const rows = collectIngredientRows(recipes);
  const checked = rows.filter((row) => row.item.checked).length;
  return { total: rows.length, checked, remaining: rows.length - checked };
}

export function allMiseCounts(recipes) {
  return (recipes || []).reduce(
    (acc, recipe) => {
      const counts = miseCounts(recipe);
      acc.total += counts.total;
      acc.checked += counts.checked;
      acc.remaining += counts.remaining;
      return acc;
    },
    { total: 0, checked: 0, remaining: 0 }
  );
}

export function inferUsesOven(step, recipe) {
  if (step.usesOven) return true;
  if (step.phase === "preheat") return true;
  const text = `${step.instruction || ""}`.toLowerCase();
  if (/\b(oven|roast|bake|broil|preheat)\b/.test(text)) return true;
  if (recipe?.ovenTemp && step.phase === "assembly" && /\b(oven|sheet|tray|roast|bake)\b/.test(text)) {
    return true;
  }
  return false;
}

export function formatClock(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatDuration(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours && mins) return `${hours}h ${mins}m`;
  if (hours) return `${hours}h`;
  return `${mins}m`;
}

export function pad2(n) {
  return String(n).padStart(2, "0");
}

export function formatTimer(ms) {
  const sign = ms < 0 ? "-" : "";
  const abs = Math.abs(ms);
  const totalSeconds = Math.ceil(abs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours) return `${sign}${hours}:${pad2(minutes)}:${pad2(seconds)}`;
  return `${sign}${pad2(minutes)}:${pad2(seconds)}`;
}

export function toTimeInputValue(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function combineDateAndTime(baseDate, timeValue) {
  const [hours, minutes] = String(timeValue || "18:00").split(":").map(Number);
  const result = new Date(baseDate);
  result.setHours(hours || 0, minutes || 0, 0, 0);
  return result;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
