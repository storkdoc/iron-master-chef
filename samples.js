/** One-click sample dinner menus for Iron Master Chef. */

import { DISH_COLORS, emptyCheckItem, emptyRecipe, emptyStep, uid } from "./model.js";
import { PHOTOS } from "./photos.js";

function item(text) {
  return emptyCheckItem(text);
}

function step(instruction, durationMinutes, phase, active, usesOven = false) {
  return emptyStep({ instruction, durationMinutes, phase, active, usesOven });
}

function recipe(partial, colorIndex) {
  return emptyRecipe({
    id: uid("recipe"),
    color: DISH_COLORS[colorIndex % DISH_COLORS.length],
    ingredients: (partial.ingredients || []).map(item),
    tools: (partial.tools || []).map(item),
    prepItems: (partial.prepItems || []).map(item),
    steps: partial.steps,
    ...partial,
    ingredients: (partial.ingredients || []).map(item),
    tools: (partial.tools || []).map(item),
    prepItems: (partial.prepItems || []).map(item),
  });
}

export const SAMPLE_MENUS = {
  sundayRoast: {
    id: "sundayRoast",
    name: "Sunday Roast Dinner",
    blurb: "Herb roast chicken, crispy potatoes, honey carrots, and pan gravy.",
    serveHint: "18:30",
    recipes: [
      recipe(
        {
          name: "Herb Roast Chicken",
          course: "Main",
          imageUrl: PHOTOS.sundayRoast,
          ovenTemp: 425,
          ovenUnit: "F",
          preheatLeadMinutes: 15,
          ingredients: [
            "1 whole chicken, about 4 lb",
            "2 tbsp olive oil",
            "1 lemon, halved",
            "1 head garlic, halved crosswise",
            "4 sprigs thyme",
            "2 tsp kosher salt",
            "1 tsp black pepper",
          ],
          tools: ["Roasting pan with rack", "Kitchen twine", "Instant-read thermometer", "Cutting board"],
          prepItems: [
            "Pat chicken dry and tuck wing tips",
            "Halve the lemon and garlic",
            "Strip thyme leaves if using chopped herbs",
            "Measure salt, pepper, and oil into a small bowl",
          ],
          steps: [
            step("Pat the chicken dry, season all over, and stuff the cavity with lemon, garlic, and thyme.", 12, "prep", true),
            step("Preheat the oven to 425°F.", 15, "preheat", false, true),
            step("Truss the chicken and set it breast-side up on the roasting rack.", 5, "assembly", true, true),
            step("Roast until the thigh reads 165°F, about 75 minutes.", 75, "cook", false, true),
            step("Rest the chicken loosely tented with foil.", 15, "rest", false),
          ],
        },
        0
      ),
      recipe(
        {
          name: "Crispy Roast Potatoes",
          course: "Side",
          imageUrl: PHOTOS.sundayRoast,
          ovenTemp: 425,
          ovenUnit: "F",
          preheatLeadMinutes: 15,
          ingredients: [
            "2 lb Yukon gold potatoes",
            "3 tbsp olive oil",
            "1 tsp kosher salt",
            "4 garlic cloves, smashed",
            "2 rosemary sprigs",
          ],
          tools: ["Large pot", "Sheet pan", "Colander", "Chef's knife"],
          prepItems: [
            "Cut potatoes into 1.5-inch chunks",
            "Smash garlic cloves",
            "Line or oil the sheet pan",
          ],
          steps: [
            step("Cut potatoes into chunks and rinse until the water runs mostly clear.", 10, "prep", true),
            step("Parboil potatoes in salted water until the edges soften.", 12, "cook", false),
            step("Drain, rough up the edges, and toss with oil, salt, garlic, and rosemary.", 6, "assembly", true),
            step("Roast, turning once, until deep golden and crisp.", 40, "cook", false, true),
          ],
        },
        1
      ),
      recipe(
        {
          name: "Honey Glazed Carrots",
          course: "Side",
          imageUrl: PHOTOS.recipeHero,
          ingredients: [
            "1.5 lb carrots, peeled",
            "2 tbsp butter",
            "1 tbsp honey",
            "1/2 tsp salt",
            "1 tbsp chopped parsley",
          ],
          tools: ["Saucepan with lid", "Vegetable peeler", "Wooden spoon"],
          prepItems: ["Peel carrots and cut into batons", "Measure butter, honey, and salt"],
          steps: [
            step("Peel the carrots and cut them into even batons.", 8, "prep", true),
            step("Simmer carrots in butter, honey, salt, and a splash of water until tender.", 18, "cook", false),
            step("Uncover and glaze, tossing until shiny. Finish with parsley.", 4, "assembly", true),
            step("Hold the glazed carrots warm, covered, while the gravy is finished.", 28, "rest", false),
          ],
        },
        2
      ),
      recipe(
        {
          name: "Pan Gravy",
          course: "Sauce",
          imageUrl: PHOTOS.sundayRoast,
          ingredients: [
            "Chicken pan drippings",
            "2 tbsp butter",
            "2 tbsp flour",
            "1.5 cups warm chicken stock",
            "Salt and pepper to taste",
          ],
          tools: ["Fat separator or spoon", "Whisk", "Saucepan"],
          prepItems: ["Warm the chicken stock", "Measure flour and butter"],
          steps: [
            step("Warm the stock and measure butter and flour.", 4, "prep", true),
            step("Spoon fat from the roasting pan, whisk in flour, then stream in stock.", 6, "assembly", true),
            step("Simmer, whisking, until the gravy coats a spoon. Season to taste.", 8, "cook", true),
          ],
        },
        3
      ),
    ],
  },
  weeknightItalian: {
    id: "weeknightItalian",
    name: "Weeknight Italian",
    blurb: "Spaghetti marinara, garlic bread, and a simple Caesar salad.",
    serveHint: "19:00",
    recipes: [
      recipe(
        {
          name: "Spaghetti Marinara",
          course: "Main",
          imageUrl: PHOTOS.weeknightItalian,
          ingredients: [
            "12 oz spaghetti",
            "2 tbsp olive oil",
            "4 garlic cloves, sliced",
            "1/2 tsp chili flakes",
            "1 can crushed tomatoes, 28 oz",
            "1 tsp kosher salt",
            "Fresh basil and grated Parmesan",
          ],
          tools: ["Large pasta pot", "Wide skillet", "Colander", "Tongs"],
          prepItems: [
            "Slice garlic and pick basil leaves",
            "Fill the pasta pot and salt the water",
            "Open the tomatoes and grate Parmesan",
          ],
          steps: [
            step("Bring a large pot of salted water to a boil.", 10, "prep", false),
            step("Warm olive oil, garlic, and chili flakes until fragrant.", 4, "cook", true),
            step("Add tomatoes and salt; simmer the marinara.", 18, "cook", false),
            step("Boil spaghetti until al dente, then toss with sauce, basil, and Parmesan.", 12, "assembly", true),
          ],
        },
        0
      ),
      recipe(
        {
          name: "Garlic Bread",
          course: "Bread",
          imageUrl: PHOTOS.weeknightItalian,
          ovenTemp: 400,
          ovenUnit: "F",
          preheatLeadMinutes: 12,
          ingredients: [
            "1 baguette",
            "4 tbsp softened butter",
            "2 garlic cloves, grated",
            "1 tbsp chopped parsley",
            "Pinch of salt",
          ],
          tools: ["Sheet pan", "Small bowl", "Serrated knife"],
          prepItems: [
            "Split the baguette",
            "Mash butter with garlic, parsley, and salt",
          ],
          steps: [
            step("Split the baguette and mash the garlic butter.", 6, "prep", true),
            step("Preheat the oven to 400°F.", 12, "preheat", false, true),
            step("Spread garlic butter over the cut sides and set on a sheet pan.", 3, "assembly", true, true),
            step("Bake until the edges are golden and the butter sizzles.", 10, "cook", false, true),
          ],
        },
        1
      ),
      recipe(
        {
          name: "Weeknight Caesar",
          course: "Salad",
          imageUrl: PHOTOS.mise,
          ingredients: [
            "1 romaine heart, chopped",
            "2 tbsp mayonnaise",
            "1 tsp Dijon mustard",
            "1 tsp lemon juice",
            "1 garlic clove, grated",
            "2 tbsp grated Parmesan",
            "Croutons and extra Parmesan",
          ],
          tools: ["Salad bowl", "Whisk", "Chef's knife"],
          prepItems: [
            "Wash, dry, and chop romaine",
            "Whisk the dressing ingredients",
            "Grate extra Parmesan for serving",
          ],
          steps: [
            step("Wash, dry, and chop the romaine. Keep it cold.", 8, "prep", true),
            step("Whisk mayonnaise, Dijon, lemon, garlic, and Parmesan into a dressing.", 4, "prep", true),
            step("Toss greens with dressing, croutons, and cheese just before serving.", 3, "assembly", true),
          ],
        },
        2
      ),
    ],
  },
};

export function loadSampleMenu(sampleId) {
  const sample = SAMPLE_MENUS[sampleId];
  if (!sample) return [];
  return sample.recipes.map((recipeItem, index) => ({
    ...JSON.parse(JSON.stringify(recipeItem)),
    id: uid("recipe"),
    color: DISH_COLORS[index % DISH_COLORS.length],
  }));
}
