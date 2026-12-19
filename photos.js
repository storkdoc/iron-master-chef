/** Photorealistic culinary photographs for broadcast cards. Never cartoons. */

export const PHOTOS = {
  mise: "assets/mise-en-place.jpg",
  sundayRoast: "assets/meal-sunday-roast.jpg",
  weeknightItalian: "assets/meal-weeknight-italian.jpg",
  recipeHero: "assets/recipe-hero.jpg",
};

const SUNDAY_HINT = /\b(roast|chicken|potato|carrot|gravy|sunday)\b/i;
const ITALIAN_HINT = /\b(pasta|spaghetti|marinara|italian|lasagn|garlic bread|caesar|basil|parmesan)\b/i;
const MISE_HINT = /\b(salad|slaw|herb|chop|mise|prep)\b/i;

export function isRemotePhoto(url) {
  return /^https?:\/\//i.test(String(url || ""));
}

export function photoForRecipe(recipe = {}, sampleId = null) {
  if (recipe.imageUrl) return recipe.imageUrl;
  const haystack = `${recipe.name || ""} ${recipe.course || ""}`;
  if (sampleId === "sundayRoast" || SUNDAY_HINT.test(haystack)) return PHOTOS.sundayRoast;
  if (sampleId === "weeknightItalian" || ITALIAN_HINT.test(haystack)) return PHOTOS.weeknightItalian;
  const course = String(recipe.course || "").toLowerCase();
  if (course === "salad" || MISE_HINT.test(haystack)) return PHOTOS.mise;
  if (course === "side" || course === "sauce") return PHOTOS.recipeHero;
  return PHOTOS.recipeHero;
}

export function photoForMeal(sampleId, recipes = []) {
  if (sampleId === "sundayRoast") return PHOTOS.sundayRoast;
  if (sampleId === "weeknightItalian") return PHOTOS.weeknightItalian;
  const names = (recipes || []).map((recipe) => `${recipe.name || ""} ${recipe.course || ""}`).join(" ");
  if (SUNDAY_HINT.test(names) && !ITALIAN_HINT.test(names)) return PHOTOS.sundayRoast;
  if (ITALIAN_HINT.test(names) && !SUNDAY_HINT.test(names)) return PHOTOS.weeknightItalian;
  if ((recipes || []).some((recipe) => recipe.imageUrl && isRemotePhoto(recipe.imageUrl))) {
    return recipes.find((recipe) => recipe.imageUrl && isRemotePhoto(recipe.imageUrl)).imageUrl;
  }
  return PHOTOS.recipeHero;
}

export function mealPhotoCaption(sampleId, recipes = []) {
  if (sampleId === "sundayRoast") return "Sunday Roast Dinner";
  if (sampleId === "weeknightItalian") return "Weeknight Italian";
  if (recipes.length === 1) return recipes[0].name;
  if (recipes.length) return recipes.map((recipe) => recipe.name).slice(0, 3).join(" · ");
  return "Completed meal";
}

export function fallbackPhotoForAlt(alt = "") {
  return photoForRecipe({ name: alt, course: "" });
}

export function bindPhotoFallbacks(root = document) {
  root.querySelectorAll("img").forEach((img) => {
    if (img.dataset.fallbackBound) return;
    img.dataset.fallbackBound = "1";
    img.addEventListener("error", () => {
      if (img.dataset.fallbackApplied) return;
      img.dataset.fallbackApplied = "1";
      img.src = fallbackPhotoForAlt(img.alt);
    });
    if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) {
      img.dispatchEvent(new Event("error"));
    }
  });
}

export function photoBannerHtml({ src, caption, kicker = "IRON MASTER CHEF", compact = false }) {
  const safeSrc = String(src || PHOTOS.recipeHero).replaceAll('"', "");
  return `<figure class="photo-banner ${compact ? "is-compact" : ""}">
    <img src="${safeSrc}" alt="${escapeAttr(caption || kicker)}" />
    <figcaption>
      <span>${escapeAttr(kicker)}</span>
      <strong>${escapeAttr(caption || "")}</strong>
    </figcaption>
  </figure>`;
}

function escapeAttr(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
