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
  detectUrlKind,
  extractRecipeTextFromReader,
  formulateRecipeFromText,
  isYoutubeUrl,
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
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok  ${name}`);
  } catch (error) {
    console.error(`fail  ${name}`);
    console.error(error);
    process.exitCode = 1;
  }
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

if (!process.exitCode) {
  console.log(`\n${passed} tests passed`);
}
