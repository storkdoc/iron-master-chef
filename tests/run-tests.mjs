import assert from "node:assert/strict";
import { parseOven, parseRecipes, parseDurationMinutes, parseRecipeCards } from "../parser.js";
import { loadSampleMenu } from "../samples.js";
import { computeTimeline, earliestServeTime } from "../timeline.js";
import {
  addCheckItemToRecipe,
  addStepToRecipe,
  allMiseCounts,
  collectIngredientRows,
  emptyRecipe,
  recipeDurationMinutes,
  removeCheckItemFromRecipe,
  removeStepFromRecipe,
} from "../model.js";
import { TV_STAGES, nextStageId, prevStageId, stageFromKey, stageIndex, detentAngle } from "../channels.js";
import {
  canonicalYoutubeWatchUrl,
  cleanReaderMarkdown,
  detectUrlKind,
  extractFollowOnRecipeLinks,
  extractRecipeLinks,
  extractRecipeTextFromReader,
  extractTranscriptRecipe,
  extractYoutubeDescription,
  extractYoutubeVideoId,
  formulateRecipeFromText,
  importRecipeFromUrl,
  isYoutubeUrl,
  parseIsoDurationMinutes,
  recipeTextFromJsonLd,
} from "../importer.js";
import { deleteMeal, listSavedMeals, loadMeal, saveMeal, snapshotMeal, suggestMealName } from "../meals.js";
import { PHOTOS, photoForMeal, photoForRecipe } from "../photos.js";

if (typeof globalThis.localStorage === "undefined") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

let passed = 0;
const pendingTests = [];
function test(name, fn) {
  pendingTests.push(
    (async () => {
      try {
        await fn();
        passed += 1;
        console.log(`ok  ${name}`);
      } catch (error) {
        console.error(`fail  ${name}`);
        console.error(error);
        process.exitCode = 1;
      }
    })()
  );
}

const PASTE = `
Herb Roast Chicken
Course: Main
Oven: 425°F
Preheat: 15 min

Ingredients:
- 1 whole chicken
- 2 tbsp olive oil

Tools:
- roasting pan

Prep:
- Pat the chicken dry

Steps:
- [prep | 10 min | active] Season the chicken
- [preheat | 15 min | passive] Preheat oven to 425°F
- [assembly | 5 min | active] Set chicken on the rack
- [cook | 75 min | passive] Roast until 165°F
- [rest | 15 min | passive] Rest tented with foil

---

Garlic Butter Potatoes
Course: Side
Oven: 425 F
Preheat: 15 min

Ingredients:
- 2 lb potatoes

Steps:
- [prep | 8 min | active] Cut potatoes
- [cook | 40 min | passive] Roast until crisp
`;

const MESSY_BULK = `
Grandma's Weeknight Salmon
Serves 4
A simple tray bake.

Ingredients
2 salmon fillets
1 tbsp olive oil
1 lemon
Salt and pepper

Preheat oven to 400°F.
Season the salmon and roast at 400 F for 12-14 minutes.
Rest 5 minutes.

Apple Notes Pasta
Ingredients:
- 12 oz spaghetti
- 1 jar marinara
- parmesan

Directions:
1. Boil salted water.
2. Cook spaghetti for 10–12 mins.
3. Toss with marinara and cheese.

---

Sheet Pan Broccoli
Method:
Preheat oven to 425 F.
Toss broccoli with oil, about 1/2 hour? No, roast for 18 minutes.

Ingredients:
- 1 head broccoli
- 2 tbsp olive oil
`;

test("parser extracts two recipes, mise items, oven, and phased steps", () => {
  const recipes = parseRecipes(PASTE);
  assert.equal(recipes.length, 2);
  assert.equal(recipes[0].name, "Herb Roast Chicken");
  assert.equal(recipes[0].course, "Main");
  assert.equal(recipes[0].ovenTemp, 425);
  assert.equal(recipes[0].preheatLeadMinutes, 15);
  assert.ok(recipes[0].ingredients.some((item) => /chicken/i.test(item.text)));
  assert.ok(recipes[0].tools.some((item) => /roasting pan/i.test(item.text)));
  assert.ok(recipes[0].prepItems.some((item) => /pat the chicken/i.test(item.text)));
  assert.equal(recipes[0].steps.filter((step) => step.phase !== "preheat").length, 4);
  assert.equal(recipes[1].name, "Garlic Butter Potatoes");
  assert.equal(recipes[1].course, "Side");
});

test("parser accepts blank-line separated recipes", () => {
  const recipes = parseRecipes(`Tomato Toast
Course: Appetizer
Ingredients:
- bread
Steps:
- [prep | 4 min | active] Toast the bread

Olive Salad
Course: Salad
Ingredients:
- olives
Steps:
- [assembly | 3 min | active] Dress the olives
`);
  assert.equal(recipes.length, 2);
  assert.equal(recipes[1].course, "Salad");
});

test("messy real-world multi-recipe copy-paste parses three dishes", () => {
  const recipes = parseRecipes(MESSY_BULK);
  assert.ok(recipes.length >= 3, `expected 3+ recipes, got ${recipes.length}: ${recipes.map((recipe) => recipe.name).join(", ")}`);
  assert.match(recipes[0].name, /Salmon/i);
  assert.ok(recipes[0].ingredients.some((item) => /salmon/i.test(item.text)));
  assert.ok(recipes[0].steps.length >= 2);
  assert.ok(recipes.some((recipe) => /Pasta/i.test(recipe.name)));
  assert.ok(recipes.some((recipe) => /Broccoli/i.test(recipe.name)));
});

test("recipe cards can be parsed one after another", () => {
  const recipes = parseRecipeCards([
    "Tomato Toast\nIngredients:\n- bread\nDirections:\nToast the bread for 4 minutes.",
    "Olive Salad\nIngredients:\n- olives\nMethod:\nDress the olives.",
    "Herb Rice\nIngredients:\n- rice\nInstructions:\nSimmer rice for 18 minutes.",
  ]);
  assert.equal(recipes.length, 3);
});

test("oven temp detection reads inline preheat and bake lines", () => {
  assert.deepEqual(parseOven("Preheat oven to 400°F"), { ovenTemp: 400, ovenUnit: "F" });
  assert.deepEqual(parseOven("bake at 375 F for 25-30 minutes"), { ovenTemp: 375, ovenUnit: "F" });
  const recipes = parseRecipes(MESSY_BULK);
  const salmon = recipes.find((recipe) => /Salmon/i.test(recipe.name));
  const broccoli = recipes.find((recipe) => /Broccoli/i.test(recipe.name));
  assert.equal(salmon.ovenTemp, 400);
  assert.equal(broccoli.ovenTemp, 425);
});

test("duration parser handles hours, ranges, and fractions", () => {
  assert.equal(parseDurationMinutes("1 hr 15 min"), 75);
  assert.equal(parseDurationMinutes("10–12 mins"), 12);
  assert.equal(parseDurationMinutes("1/2 hour"), 30);
  const recipes = parseRecipes(MESSY_BULK);
  const salmon = recipes.find((recipe) => /Salmon/i.test(recipe.name));
  const roast = salmon.steps.find((step) => /roast|bake/i.test(step.instruction) || step.phase === "cook");
  assert.ok(roast);
  assert.ok(roast.durationMinutes >= 12);
});

test("stage dial switches through every broadcast channel", () => {
  assert.deepEqual(
    TV_STAGES.map((stage) => stage.label),
    ["RECIPES", "INGREDIENTS", "PLAN", "MISE", "PREP", "PREHEAT", "ASSEMBLE", "COOK", "REST"]
  );
  assert.equal(stageFromKey("1"), "recipes");
  assert.equal(stageFromKey("2"), "ingredients");
  assert.equal(stageFromKey("9"), "rest");
  assert.equal(nextStageId("recipes"), "ingredients");
  assert.equal(nextStageId("plan"), "mise");
  assert.equal(nextStageId("assembly"), "cook");
  assert.equal(prevStageId("cook"), "assembly");
  assert.equal(stageIndex("rest"), 8);
  assert.ok(detentAngle(0) < detentAngle(8));
  let stage = "recipes";
  const seen = [stage];
  for (let i = 0; i < 8; i += 1) {
    stage = nextStageId(stage);
    seen.push(stage);
  }
  assert.deepEqual(seen, ["recipes", "ingredients", "plan", "mise", "prep", "preheat", "assembly", "cook", "rest"]);
});

test("URL detection separates YouTube links from recipe pages", () => {
  assert.equal(detectUrlKind("https://www.youtube.com/watch?v=1IszT_guI08").kind, "youtube");
  assert.equal(detectUrlKind("https://youtu.be/1IszT_guI08").kind, "youtube");
  assert.equal(detectUrlKind("https://www.youtube.com/shorts/1IszT_guI08").kind, "youtube");
  assert.equal(detectUrlKind("bbcgoodfood.com/recipes/classic-lasagne").kind, "web");
  assert.equal(detectUrlKind("not a url").kind, "invalid");
  assert.equal(isYoutubeUrl("https://example.com/recipe"), false);
});

test("reader markdown and JSON-LD formulate a complete recipe card", () => {
  const markdown = `Title: Skillet Chicken
Markdown Content:
Skillet Chicken
Ingredients:
- 4 chicken thighs
- 1 tbsp olive oil
- 2 garlic cloves

Directions:
Season the chicken.
Sear for 8 minutes.
Rest 5 minutes.`;
  const extracted = extractRecipeTextFromReader(markdown, "Skillet Chicken");
  assert.match(extracted.text, /chicken thighs/i);
  const fromMarkdown = formulateRecipeFromText(extracted.text, { name: extracted.title, sourceUrl: "https://example.com/skillet" });
  assert.match(fromMarkdown.name, /Skillet Chicken/i);
  assert.ok(fromMarkdown.ingredients.some((item) => /chicken thighs/i.test(item.text)));
  assert.ok(fromMarkdown.steps.length >= 1);
  assert.equal(fromMarkdown.sourceUrl, "https://example.com/skillet");

  const jsonLd = {
    data: {
      title: "Easy classic lasagne",
      ldJson: {
        "@type": "Recipe",
        name: "Easy classic lasagne",
        recipeIngredient: ["1 tbsp olive oil", "500g beef mince", "125g mozzarella"],
        recipeInstructions: [
          { "@type": "HowToStep", text: "Brown the mince for 6 minutes." },
          { "@type": "HowToStep", text: "Bake for 25 minutes." },
        ],
        cookTime: "PT1H",
      },
    },
  };
  const fromLd = extractRecipeTextFromReader(jsonLd);
  assert.equal(fromLd.source, "jsonld");
  assert.match(recipeTextFromJsonLd(jsonLd.data.ldJson), /beef mince/);
  const lasagna = formulateRecipeFromText(fromLd.text, { name: fromLd.title });
  assert.equal(lasagna.name, "Easy classic lasagne");
  assert.ok(lasagna.ingredients.some((item) => /mozzarella/i.test(item.text)));
});

test("+ Next Item and Delete update ingredients, steps, and recipe cards", () => {
  const recipe = emptyRecipe({ name: "Test Pan", ingredients: [], steps: [] });
  addCheckItemToRecipe(recipe, "ingredients", "2 lemons");
  addCheckItemToRecipe(recipe, "ingredients", "1 tsp salt");
  addStepToRecipe(recipe, "Juice the lemons");
  assert.equal(collectIngredientRows([recipe]).length, 2);
  removeCheckItemFromRecipe(recipe, "ingredients", recipe.ingredients[0].id);
  assert.equal(recipe.ingredients.length, 1);
  assert.equal(recipe.ingredients[0].text, "1 tsp salt");
  const stepId = recipe.steps[0].id;
  removeStepFromRecipe(recipe, stepId);
  assert.equal(recipe.steps.length, 0);
  const menu = [recipe, emptyRecipe({ name: "Second dish" })].filter((entry) => entry.id !== recipe.id);
  assert.equal(menu.length, 1);
  assert.equal(menu[0].name, "Second dish");
});

test("saved meals persist, load, and delete from the library", () => {
  localStorage.removeItem("iron-master-chef-meals-v1");
  const recipes = loadSampleMenu("sundayRoast");
  assert.equal(suggestMealName(recipes, "sundayRoast"), "Sunday Roast Dinner");
  const saved = saveMeal(
    snapshotMeal({
      name: "Sunday Roast Dinner",
      recipes,
      serveTime: "2026-12-19T18:30:00.000Z",
      sampleId: "sundayRoast",
    })
  );
  assert.equal(listSavedMeals().length, 1);
  const loaded = loadMeal(saved.id);
  assert.equal(loaded.name, "Sunday Roast Dinner");
  assert.equal(loaded.recipes.length, 4);
  assert.equal(loaded.sampleId, "sundayRoast");
  deleteMeal(saved.id);
  assert.equal(listSavedMeals().length, 0);
});

test("photoreal meal and recipe photos resolve without cartoon fallbacks", () => {
  assert.equal(photoForMeal("sundayRoast", []), PHOTOS.sundayRoast);
  assert.equal(photoForMeal("weeknightItalian", []), PHOTOS.weeknightItalian);
  assert.equal(photoForRecipe({ name: "Herb Roast Chicken", course: "Main" }, "sundayRoast"), PHOTOS.sundayRoast);
  assert.equal(photoForRecipe({ name: "Custom skillet steak", course: "Main" }), PHOTOS.recipeHero);
  assert.equal(photoForRecipe({ name: "Imported", imageUrl: "https://i.ytimg.com/vi/abc/hqdefault.jpg" }), "https://i.ytimg.com/vi/abc/hqdefault.jpg");
});

test("sample menus include mise tools and prep items", () => {
  const roast = loadSampleMenu("sundayRoast");
  const italian = loadSampleMenu("weeknightItalian");
  assert.equal(roast.length, 4);
  assert.equal(italian.length, 3);
  const counts = allMiseCounts(roast);
  assert.ok(counts.total > 20);
  assert.ok(roast.every((recipe) => recipe.tools.length && recipe.prepItems.length));
});

test("backward schedule finishes every dish at the serve time", () => {
  const recipes = loadSampleMenu("sundayRoast");
  const serve = new Date("2026-12-19T18:30:00");
  const now = new Date("2026-12-19T15:00:00");
  const timeline = computeTimeline(recipes, serve, now);
  assert.equal(timeline.dishes.length, 4);
  for (const dish of timeline.dishes) {
    const last = dish.steps.filter((step) => step.phase !== "preheat").at(-1);
    assert.equal(last.end.getTime(), serve.getTime());
  }
  assert.equal(timeline.serveTime.getTime(), serve.getTime());
  assert.ok(timeline.firstDish);
  assert.ok(timeline.mealDurationMinutes > 60);
});

test("longest dish starts first", () => {
  const recipes = loadSampleMenu("sundayRoast");
  const serve = new Date("2026-12-19T18:30:00");
  const timeline = computeTimeline(recipes, serve, new Date("2026-12-19T12:00:00"));
  const durations = recipes.map((recipe) => ({ name: recipe.name, duration: recipeDurationMinutes(recipe) }));
  const longest = durations.sort((a, b) => b.duration - a.duration)[0];
  assert.equal(timeline.firstDish.recipeName, longest.name);
});

test("preheat ends when the first oven cook step starts", () => {
  const recipes = loadSampleMenu("sundayRoast");
  const chicken = recipes.find((recipe) => recipe.name === "Herb Roast Chicken");
  const serve = new Date("2026-12-19T18:30:00");
  const timeline = computeTimeline([chicken], serve, new Date("2026-12-19T12:00:00"));
  const dish = timeline.dishes[0];
  const preheat = dish.steps.find((step) => step.phase === "preheat");
  const ovenCook = dish.steps.find((step) => step.phase === "cook" && step.usesOven);
  assert.ok(preheat);
  assert.ok(ovenCook);
  assert.equal(preheat.end.getTime(), ovenCook.start.getTime());
  assert.equal(preheat.durationMinutes, 15);
});

test("potato parboil is not treated as an oven step", () => {
  const recipes = loadSampleMenu("sundayRoast");
  const potatoes = recipes.find((recipe) => recipe.name === "Crispy Roast Potatoes");
  const serve = new Date("2026-12-19T18:30:00");
  const timeline = computeTimeline([potatoes], serve, new Date("2026-12-19T12:00:00"));
  const parboil = timeline.dishes[0].steps.find((step) => /parboil/i.test(step.instruction));
  const roast = timeline.dishes[0].steps.find((step) => /roast/i.test(step.instruction));
  const preheat = timeline.dishes[0].steps.find((step) => step.phase === "preheat");
  assert.equal(parboil.usesOven, false);
  assert.equal(roast.usesOven, true);
  assert.equal(preheat.end.getTime(), roast.start.getTime());
});

test("same oven temperature does not conflict; different temps do", () => {
  const roast = loadSampleMenu("sundayRoast");
  const serve = new Date("2026-12-19T18:30:00");
  const same = computeTimeline(roast, serve, new Date("2026-12-19T12:00:00"));
  assert.equal(same.ovenConflicts.length, 0);

  const italian = loadSampleMenu("weeknightItalian");
  const bread = italian.find((recipe) => recipe.name === "Garlic Bread");
  const chicken = roast.find((recipe) => recipe.name === "Herb Roast Chicken");
  const conflict = computeTimeline([chicken, bread], serve, new Date("2026-12-19T12:00:00"));
  assert.ok(conflict.ovenConflicts.length >= 1);
  assert.match(conflict.ovenConflicts[0].message, /425°F/);
  assert.match(conflict.ovenConflicts[0].message, /400°F/);
});

test("past and too-soon serve times warn and earliest serve is feasible", () => {
  const recipes = loadSampleMenu("weeknightItalian");
  const now = new Date("2026-12-19T18:00:00");
  const past = computeTimeline(recipes, new Date("2026-12-19T17:00:00"), now);
  assert.equal(past.inPast, true);
  assert.ok(past.warnings.some((warning) => warning.type === "past"));

  const soon = computeTimeline(recipes, new Date("2026-12-19T18:10:00"), now);
  assert.equal(soon.tooSoon, true);
  const earliest = earliestServeTime(recipes, now);
  const recovered = computeTimeline(recipes, earliest, now);
  assert.equal(recovered.tooSoon, false);
  assert.equal(recovered.inPast, false);
});

test("mise deadline is the first heat step", () => {
  const recipes = loadSampleMenu("weeknightItalian");
  const timeline = computeTimeline(recipes, new Date("2026-12-19T19:00:00"), new Date("2026-12-19T16:00:00"));
  const firstHeat = timeline.events.find((event) => event.phase === "preheat" || event.phase === "cook");
  assert.equal(timeline.miseDeadline.getTime(), firstHeat.start.getTime());
});

test("YouTube URL normalization extracts the 11-character video id", () => {
  const samples = [
    "https://youtu.be/BebqnHaG5xI?is=89mRXCaP2necfQmC",
    "https://www.youtube.com/watch?v=BebqnHaG5xI&t=42s",
    "https://www.youtube.com/shorts/BebqnHaG5xI",
    "https://www.youtube.com/embed/BebqnHaG5xI",
    "https://www.youtube.com/live/BebqnHaG5xI",
    "youtu.be/BebqnHaG5xI",
  ];
  for (const sample of samples) {
    assert.equal(extractYoutubeVideoId(sample), "BebqnHaG5xI", sample);
    assert.equal(canonicalYoutubeWatchUrl(sample), "https://www.youtube.com/watch?v=BebqnHaG5xI", sample);
    assert.equal(detectUrlKind(sample).url, "https://www.youtube.com/watch?v=BebqnHaG5xI", sample);
    assert.equal(detectUrlKind(sample).kind, "youtube", sample);
  }
  assert.equal(extractYoutubeVideoId("https://example.com/watch?v=BebqnHaG5xI"), null);
});

test("ISO-8601 durations parse Food Network and compact forms", () => {
  assert.equal(parseIsoDurationMinutes("PT20M"), 20);
  assert.equal(parseIsoDurationMinutes("PT1H40M"), 100);
  assert.equal(parseIsoDurationMinutes("P0Y0M0DT1H25M"), 85);
  assert.equal(parseIsoDurationMinutes("P0Y0M0DT1H25M0.000S"), 85);
});

const FOOD_NETWORK_RECIPE = {
  "@type": "Recipe",
  name: "Meat Loaf",
  cookTime: "P0Y0M0DT1H25M",
  totalTime: "P0Y0M0DT1H25M",
  image: [{ "@type": "ImageObject", url: "https://food.fnr.sndimg.com/content/dam/images/food/meatloaf.jpg" }],
  recipeIngredient: [
    "1 tablespoon good olive oil",
    "3 cups chopped yellow onions (3 onions)",
    "1 teaspoon chopped fresh thyme leaves",
    "2 teaspoons kosher salt",
    "1 teaspoon freshly ground black pepper",
    "3 tablespoons Worcestershire sauce",
    "1/3 cup canned chicken stock or broth",
    "1 tablespoon tomato paste",
    "2 1/2 pounds ground chuck (81 percent lean)",
    "1/2 cup plain dry bread crumbs (recommended: Progresso)",
    "2 extra-large eggs, beaten",
    "1/2 cup ketchup (recommended: Heinz)",
  ],
  recipeInstructions: [
    { "@type": "HowToStep", text: "Preheat the oven to 325 degrees F." },
    {
      "@type": "HowToStep",
      text: "Heat the olive oil in a medium saute pan. Add the onions, thyme, salt, and pepper and cook over medium-low heat for 8 to 10 minutes.",
    },
    {
      "@type": "HowToStep",
      text: "Combine the ground chuck, onion mixture, bread crumbs, and eggs. Shape into a loaf, spread ketchup on top, and bake for 1 to 1 1/4 hours.",
    },
  ],
};

const YOUTUBE_WATCH_HTML = `<!DOCTYPE html><html><body>
<script>
var ytInitialPlayerResponse = {"playabilityStatus":{"status":"OK"},"videoDetails":{"videoId":"BebqnHaG5xI","title":"I Tried Ina Garten's Famous Meatloaf Recipe | Allrecipes","shortDescription":"Delicious dinner recipes are synonymous with Ina Garten.\\n\\n0:00 Ina Garten's Meatloaf\\n0:27 Prepping the Ingredients\\n\\nRead the article and get the recipe here: https://www.allrecipes.com/ina-garten...\\nAllrecipes Magazine is now available!\\nInstagram: / allrecipes"}};
</script>
<a href="https://www.youtube.com/redirect?event=video_description&amp;q=https%3A%2F%2Fwww.allrecipes.com%2Fina-garten-famous-meatloaf-review-8728128&amp;v=BebqnHaG5xI">https://www.allrecipes.com/ina-garten...</a>
</body></html>`;

const ALLRECIPES_REVIEW_HTML = `<!DOCTYPE html><html><head>
<script type="application/ld+json">[{"@type":"NewsArticle","headline":"I Tried Ina Garten's Famous Meatloaf Recipe","url":"https://www.allrecipes.com/ina-garten-famous-meatloaf-review-8728128"}]</script>
</head><body>
<p>Try it for yourself: <a href="https://www.foodnetwork.com/recipes/ina-garten/meat-loaf-recipe-1921718">Ina Garten's Best Meatloaf Recipe.</a></p>
<p><a href="https://www.instagram.com/allrecipes/">Instagram</a></p>
<p><a href="https://www.allrecipes.com/recipes/17562/dinner/">Dinner</a></p>
</body></html>`;

const FOOD_NETWORK_HTML = `<!DOCTYPE html><html><head>
<script type="application/ld+json">${JSON.stringify(FOOD_NETWORK_RECIPE)}</script>
</head><body><h1>Meat Loaf</h1></body></html>`;

function jsonResponse(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: typeof payload === "string" ? payload : JSON.stringify(payload) };
}

test("corsmirror retries YouTube fetches after a sorry or 302 response", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.includes("youtube.com/oembed") || url.includes("noembed.com")) {
      return jsonResponse({
        title: "I Tried Ina Garten's Famous Meatloaf Recipe | Allrecipes",
        author_name: "Allrecipes",
        thumbnail_url: "https://i.ytimg.com/vi/BebqnHaG5xI/hqdefault.jpg",
      });
    }
    if (url.includes("corsmirror.com") && url.includes("youtube.com")) {
      const youtubeCalls = calls.filter((entry) => entry.includes("corsmirror.com") && entry.includes("youtube.com")).length;
      if (youtubeCalls === 1) {
        return { ok: false, status: 302, text: "https://www.google.com/sorry/index?continue=https://www.youtube.com/watch?v=BebqnHaG5xI" };
      }
      return jsonResponse(YOUTUBE_WATCH_HTML);
    }
    if (url.includes("allrecipes.com") || url.includes("foodnetwork.com") || url.includes("defuddle.md") || url.includes("archive.org") || url.includes("r.jina.ai")) {
      return { ok: false, status: 451, text: "blocked" };
    }
    return { ok: false, status: 404, text: "" };
  };

  const result = await importRecipeFromUrl("https://youtu.be/BebqnHaG5xI?is=89mRXCaP2necfQmC", { fetchImpl });
  const youtubeFetches = calls.filter((entry) => entry.includes("corsmirror.com") && decodeURIComponent(entry).includes("youtube.com/watch?v=BebqnHaG5xI"));
  assert.ok(youtubeFetches.length >= 2, `expected a corsmirror retry, got ${youtubeFetches.length}`);
  assert.equal(extractYoutubeDescription(YOUTUBE_WATCH_HTML).includes("Ina Garten"), true);
  assert.equal(result.recipe.sourceUrl, "https://www.youtube.com/watch?v=BebqnHaG5xI");
});

test("two-hop YouTube import follows Allrecipes review HTML to Food Network JSON-LD", async () => {
  const fetchImpl = async (url) => {
    const decoded = decodeURIComponent(url);
    if (url.includes("youtube.com/oembed") || url.includes("noembed.com")) {
      return jsonResponse({
        title: "I Tried Ina Garten's Famous Meatloaf Recipe | Allrecipes",
        author_name: "Allrecipes",
        thumbnail_url: "https://i.ytimg.com/vi/BebqnHaG5xI/hqdefault.jpg",
      });
    }
    if (url.includes("corsmirror.com") && decoded.includes("youtube.com/watch?v=BebqnHaG5xI")) {
      return jsonResponse(YOUTUBE_WATCH_HTML);
    }
    if (decoded.includes("allrecipes.com/ina-garten-famous-meatloaf-review-8728128") && url.includes("archive.org/wayback/available")) {
      return jsonResponse({
        archived_snapshots: { closest: { timestamp: "20251123024145", available: true, status: "200" } },
      });
    }
    if (url.includes("corsmirror.com") && decoded.includes("web.archive.org") && decoded.includes("allrecipes.com")) {
      return jsonResponse(ALLRECIPES_REVIEW_HTML);
    }
    if (decoded.includes("foodnetwork.com/recipes/ina-garten/meat-loaf-recipe-1921718") && url.includes("archive.org/wayback/available")) {
      return jsonResponse({
        archived_snapshots: { closest: { timestamp: "20261205013621", available: true, status: "200" } },
      });
    }
    if (url.includes("corsmirror.com") && decoded.includes("web.archive.org") && decoded.includes("foodnetwork.com")) {
      return jsonResponse(FOOD_NETWORK_HTML);
    }
    if (decoded.startsWith("https://www.allrecipes.com/") || decoded.startsWith("https://www.foodnetwork.com/")) {
      return { ok: false, status: 403, text: "Access Denied" };
    }
    if (url.includes("defuddle.md") || url.includes("r.jina.ai") || url.includes("corsmirror.com")) {
      return { ok: false, status: 402, text: "blocked" };
    }
    return { ok: false, status: 404, text: "" };
  };

  const links = extractRecipeLinks(
    extractYoutubeDescription(YOUTUBE_WATCH_HTML),
    YOUTUBE_WATCH_HTML
  );
  assert.equal(links[0].url, "https://www.allrecipes.com/ina-garten-famous-meatloaf-review-8728128");
  const follow = extractFollowOnRecipeLinks(ALLRECIPES_REVIEW_HTML, "https://www.allrecipes.com/ina-garten-famous-meatloaf-review-8728128");
  assert.equal(follow[0].url, "https://www.foodnetwork.com/recipes/ina-garten/meat-loaf-recipe-1921718");

  const progress = [];
  const result = await importRecipeFromUrl("https://youtu.be/BebqnHaG5xI?is=89mRXCaP2necfQmC", {
    fetchImpl,
    onProgress: (message) => progress.push(message),
  });
  assert.equal(result.ok, true);
  assert.equal(result.recipe.ingredients.filter((item) => item.text.trim()).length, 12);
  assert.ok(result.recipe.steps.filter((step) => step.instruction.trim()).length >= 3);
  assert.match(result.recipe.ingredients.map((item) => item.text).join("\n"), /ground chuck/i);
  assert.equal(result.recipe.ovenTemp, 325);
  assert.match(result.recipe.imageUrl, /foodnetwork|sndimg|meatloaf/i);
  assert.match(result.message, /Imported from YouTube → Food Network \(12 ingredients,/);
  assert.ok(progress.some((message) => /description/i.test(message)));
  assert.ok(progress.some((message) => /recipe link|Food Network|Allrecipes/i.test(message)));
});

test("defuddle markdown cleanup and YouTube transcript fallback extract ingredients and steps", async () => {
  const messy = `---
title: Meat Loaf
---
Meat Loaf
Nutrition
Units:
Deselect All
Add to Shopping List
Print
Rate
Jump to Recipe
### Ingredients
- 1 tablespoon good olive oil
  extra virgin if you have it
- [3 cups chopped yellow onions](https://www.foodnetwork.com/onion)
### step 1
Preheat the oven to 325 degrees F.
### step 2
Bake for 1 hour 25 minutes.
`;
  const cleaned = cleanReaderMarkdown(messy);
  assert.doesNotMatch(cleaned, /Deselect All|Units:|Jump to Recipe|### step/i);
  assert.match(cleaned, /olive oil extra virgin/i);
  assert.match(cleaned, /3 cups chopped yellow onions/);
  const extracted = extractRecipeTextFromReader(messy, "Meat Loaf");
  const recipe = formulateRecipeFromText(extracted.text, { name: extracted.title });
  assert.ok(recipe.ingredients.filter((item) => item.text.trim()).length >= 2);
  assert.ok(recipe.steps.length >= 1);

  const transcript = `I Tried Ina Garten's Famous Meatloaf Recipe
0:27 Prepping the Ingredients
You'll need three cups of chopped onions, two and 1/2 pounds of ground chuck, half a cup of bread crumbs, a tablespoon of olive oil, two extra-large eggs, salt, and pepper.
0:52 Making the Meatloaf
Preheat the oven to 325 degrees. Cook the onions for about 10 minutes, then mix the meatloaf and bake for about an hour until it reaches 160 degrees.
`;
  const spoken = extractTranscriptRecipe(transcript, "I Tried Ina Garten's Famous Meatloaf Recipe");
  assert.ok(spoken.ingredients.length >= 3, spoken.ingredients.join(" | "));
  assert.ok(spoken.steps.length >= 1, spoken.steps.join(" | "));
  assert.ok(spoken.ingredients.some((item) => /onion/i.test(item)));
  assert.ok(spoken.ingredients.some((item) => /chuck|pound/i.test(item)));

  const fetchImpl = async (url) => {
    const decoded = decodeURIComponent(url);
    if (url.includes("youtube.com/oembed") || url.includes("noembed.com")) {
      return jsonResponse({
        title: "Weeknight skillet supper",
        author_name: "Home Cook",
        thumbnail_url: "https://i.ytimg.com/vi/BebqnHaG5xI/hqdefault.jpg",
      });
    }
    if (url.includes("corsmirror.com") && decoded.includes("youtube.com/watch")) {
      return jsonResponse(`<html><script>var ytInitialPlayerResponse = {"videoDetails":{"shortDescription":"Thanks for watching! Subscribe for more."}};</script></html>`);
    }
    if (url.includes("defuddle.md")) return jsonResponse(transcript);
    return { ok: false, status: 404, text: "" };
  };
  const result = await importRecipeFromUrl("https://www.youtube.com/watch?v=BebqnHaG5xI", { fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(result.message, "Imported from YouTube transcript");
  assert.match(result.recipe.importNote, /transcript/i);
  assert.ok(result.recipe.ingredients.filter((item) => item.text.trim()).length >= 2);
  assert.ok(result.recipe.steps.filter((step) => step.instruction.trim()).length >= 1);
  assert.equal(result.recipe.imageUrl, "https://i.ytimg.com/vi/BebqnHaG5xI/hqdefault.jpg");
});

await Promise.all(pendingTests);

if (!process.exitCode) {
  console.log(`\n${passed} tests passed`);
}
