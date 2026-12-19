/** Saved meals library persisted in localStorage. */

import { photoForMeal } from "./photos.js";

export const MEALS_KEY = "iron-master-chef-meals-v1";

function storage() {
  if (typeof localStorage === "undefined") {
    throw new Error("localStorage is not available");
  }
  return localStorage;
}

export function suggestMealName(recipes = [], sampleId = null) {
  if (sampleId === "sundayRoast") return "Sunday Roast Dinner";
  if (sampleId === "weeknightItalian") return "Weeknight Italian";
  const names = (recipes || []).map((recipe) => String(recipe.name || "").trim()).filter(Boolean);
  if (!names.length) return "Weeknight Dinner";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${shortDish(names[0])} + ${shortDish(names[1])}`;
  return `${shortDish(names[0])} Dinner`;
}

function shortDish(name) {
  return String(name)
    .replace(/\b(herb|crispy|honey|glazed|weeknight|classic|easy)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim() || name;
}

export function listSavedMeals() {
  try {
    const raw = storage().getItem(MEALS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeMeals(meals) {
  storage().setItem(MEALS_KEY, JSON.stringify(meals));
  return meals;
}

export function snapshotMeal({ name, recipes, serveTime, sampleId, miseView }) {
  const dishes = JSON.parse(JSON.stringify(recipes || []));
  return {
    id: `meal_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`,
    name: String(name || suggestMealName(dishes, sampleId)).trim() || "Saved meal",
    recipes: dishes,
    serveTime: serveTime || null,
    sampleId: sampleId || null,
    miseView: miseView || "consolidated",
    dishCount: dishes.length,
    imageUrl: photoForMeal(sampleId, dishes),
    savedAt: new Date().toISOString(),
  };
}

export function saveMeal(snapshot) {
  const meals = listSavedMeals().filter((meal) => meal.id !== snapshot.id);
  meals.unshift(snapshot);
  writeMeals(meals);
  return snapshot;
}

export function loadMeal(id) {
  return listSavedMeals().find((meal) => meal.id === id) || null;
}

export function deleteMeal(id) {
  const next = listSavedMeals().filter((meal) => meal.id !== id);
  writeMeals(next);
  return next;
}

export function exportMealsJson() {
  return JSON.stringify(
    {
      app: "iron-master-chef",
      version: 1,
      exportedAt: new Date().toISOString(),
      meals: listSavedMeals(),
    },
    null,
    2
  );
}

export function importMealsJson(text) {
  const parsed = JSON.parse(text);
  const incoming = Array.isArray(parsed) ? parsed : parsed?.meals;
  if (!Array.isArray(incoming)) throw new Error("JSON does not contain a meals list.");
  const existing = listSavedMeals();
  const byId = new Map(existing.map((meal) => [meal.id, meal]));
  for (const meal of incoming) {
    if (!meal || !meal.name || !Array.isArray(meal.recipes)) continue;
    const id = meal.id || `meal_${Math.random().toString(36).slice(2, 10)}`;
    byId.set(id, {
      ...meal,
      id,
      dishCount: meal.recipes.length,
      savedAt: meal.savedAt || new Date().toISOString(),
    });
  }
  const merged = [...byId.values()].sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  writeMeals(merged);
  return merged;
}
