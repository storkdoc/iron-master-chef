/** CRT channel renderers for the integrated multi-dish broadcast. */

import {
  allMiseCounts,
  collectIngredientRows,
  COURSES,
  escapeHtml,
  formatClock,
  formatDuration,
  formatTimer,
  ingredientCounts,
  miseCounts,
  PHASES,
} from "./model.js";
import { renderStageGraphic } from "./stage-graphics.js";
import { stageById } from "./channels.js";
import { mealPhotoCaption, PHOTOS, photoBannerHtml, photoForMeal, photoForRecipe } from "./photos.js";

function ovenLine(timeline) {
  const windows = (timeline.dishes || []).map((dish) => dish.ovenWindow).filter(Boolean);
  if (!windows.length) return "No oven coordination needed.";
  const temps = [...new Set(windows.map((window) => `${window.ovenTemp}°${window.ovenUnit}`))];
  if (timeline.ovenConflicts?.length) {
    return `Oven conflict: ${temps.join(" vs ")} overlap. See the alerts below.`;
  }
  return `Oven holds ${temps.join(" / ")} across ${windows.length} dish${windows.length === 1 ? "" : "es"} with no temperature clash.`;
}

export function gamePlanScript(timeline, recipes) {
  if (!timeline?.events?.length) {
    return "Iron Master Chef. Paste recipe cards and build a game plan to begin the broadcast.";
  }
  const first = timeline.firstDish?.recipeName || "the first dish";
  const serve = formatClock(timeline.serveTime);
  const start = formatClock(timeline.mealStart);
  const cues = timeline.events
    .slice(0, 8)
    .map((event, index) => `Cue ${index + 1}, ${formatClock(event.start)}, ${event.recipeName}, ${event.instruction}`)
    .join(". ");
  const oven = ovenLine(timeline);
  return `Iron Master Chef game plan. ${recipes.length} dishes. Target serve time ${serve}. Start at ${start}. ${first} starts first. ${oven} ${cues}.`;
}

export function stageAnnouncement(stageId, timeline, event) {
  const stage = stageById(stageId);
  if (stageId === "recipes") {
    return "Channel Recipes. Recipe cards. Import a YouTube or web URL, paste dishes, then Analyze and Build Game Plan.";
  }
  if (stageId === "ingredients") {
    return "Channel Ingredients. The full shopping and prep list for every dish.";
  }
  if (stageId === "plan") {
    return `Channel Plan. Game Plan. ${timeline?.firstDish?.recipeName || "Your menu"} starts first. Serve at ${formatClock(timeline?.serveTime)}.`;
  }
  if (stageId === "mise") {
    return "Channel Mise. Mise en place. Check every ingredient, tool, and prep item before heat goes on.";
  }
  const live = event ? `${event.recipeName} is live. ${event.instruction}` : "Standing by.";
  return `Channel ${stage.label}. ${stage.title}. ${live}`;
}

export function stepAnnouncement(event) {
  if (!event) return "Iron Master Chef. No cue on this channel.";
  const effort = event.active ? "hands-on" : "unattended";
  return `Iron Master Chef. ${event.recipeName}. ${event.phase}. ${event.instruction}. ${formatDuration(event.durationMinutes)}. ${effort}.`;
}

function urlImportBar(prefix) {
  return `<form class="url-import" data-url-import="${prefix}">
    <label>
      <span>Import from YouTube or Web URL</span>
      <input type="url" name="url" placeholder="https://youtube.com/watch?v=… or a recipe page" />
    </label>
    <button type="submit" class="crt-btn crt-btn-hot">Import URL</button>
  </form>`;
}

function savedMealsStrip(meals, suggestedName) {
  const rows = (meals || [])
    .slice(0, 4)
    .map(
      (meal) => `<article class="saved-meal-chip">
        <img src="${escapeHtml(meal.imageUrl || photoForMeal(meal.sampleId, meal.recipes))}" alt="" />
        <div>
          <strong>${escapeHtml(meal.name)}</strong>
          <span>${meal.dishCount || meal.recipes?.length || 0} dishes</span>
        </div>
        <button type="button" class="crt-btn" data-load-meal="${escapeHtml(meal.id)}">Load</button>
        <button type="button" class="crt-btn crt-btn-danger" data-delete-meal="${escapeHtml(meal.id)}">Delete</button>
      </article>`
    )
    .join("");
  return `<section class="saved-strip">
    <header>
      <h3>Saved Meals</h3>
      <button type="button" class="crt-btn" data-open-meals>Open library</button>
    </header>
    <div class="saved-save-row">
      <input type="text" data-meal-name value="${escapeHtml(suggestedName || "")}" placeholder="Meal name" />
      <button type="button" class="crt-btn crt-btn-hot" data-save-meal>Save Meal</button>
    </div>
    ${rows || `<p class="muted-crt">No saved meals yet.</p>`}
  </section>`;
}

function recipeCardHtml(recipe, index, sampleId) {
  const photo = photoForRecipe(recipe, sampleId);
  const ingredients = (recipe.ingredients || [])
    .map(
      (item) => `<div class="crt-edit-row">
        <input type="checkbox" data-recipe-id="${recipe.id}" data-group="ingredients" data-item-id="${item.id}" ${item.checked ? "checked" : ""} />
        <input type="text" data-edit-ingredient="${recipe.id}" data-item-id="${item.id}" value="${escapeHtml(item.text)}" />
        <button type="button" class="crt-btn crt-btn-danger" data-delete-ingredient="${recipe.id}" data-item-id="${item.id}">Delete</button>
      </div>`
    )
    .join("");
  const steps = (recipe.steps || [])
    .map(
      (step) => `<div class="crt-edit-row crt-step-row">
        <input type="text" data-edit-step="${recipe.id}" data-step-id="${step.id}" value="${escapeHtml(step.instruction)}" />
        <input type="number" min="0" data-edit-step-min="${recipe.id}" data-step-id="${step.id}" value="${step.durationMinutes}" />
        <select data-edit-step-phase="${recipe.id}" data-step-id="${step.id}">${PHASES.map((phase) => `<option value="${phase}" ${phase === step.phase ? "selected" : ""}>${phase}</option>`).join("")}</select>
        <button type="button" class="crt-btn crt-btn-danger" data-delete-step="${recipe.id}" data-step-id="${step.id}">Delete</button>
      </div>`
    )
    .join("");

  return `<article class="crt-recipe-card" data-recipe-id="${recipe.id}">
    <img class="recipe-thumb" src="${escapeHtml(photo)}" alt="${escapeHtml(recipe.name)}" />
    <div class="crt-recipe-body">
      <header>
        <span class="count-badge">${index + 1}</span>
        <input type="text" data-edit-name="${recipe.id}" value="${escapeHtml(recipe.name)}" />
        <select data-edit-course="${recipe.id}">${COURSES.map((course) => `<option value="${course}" ${course === recipe.course ? "selected" : ""}>${course}</option>`).join("")}</select>
        <button type="button" class="crt-btn" data-edit-recipe="${recipe.id}">Edit</button>
        <button type="button" class="crt-btn crt-btn-danger" data-delete-recipe="${recipe.id}">Delete</button>
      </header>
      ${recipe.sourceUrl ? `<p class="source-line"><a href="${escapeHtml(recipe.sourceUrl)}" target="_blank" rel="noreferrer">${escapeHtml(recipe.sourceUrl)}</a></p>` : ""}
      ${recipe.importNote ? `<p class="import-note">${escapeHtml(recipe.importNote)}</p>` : ""}
      ${
        recipe.draft
          ? `<label class="draft-paste"><span>Paste recipe text or transcript</span><textarea data-draft-paste="${recipe.id}" rows="4" placeholder="Paste ingredients and steps here."></textarea><button type="button" class="crt-btn crt-btn-hot" data-parse-draft="${recipe.id}">Parse into this card</button></label>`
          : ""
      }
      <div class="recipe-meta-line">
        <label>Oven <input type="number" data-edit-oven="${recipe.id}" value="${recipe.ovenTemp ?? ""}" /></label>
        <label>Preheat <input type="number" data-edit-preheat="${recipe.id}" value="${recipe.preheatLeadMinutes ?? ""}" /></label>
      </div>
      <label class="image-url-line">Photo URL
        <input type="url" data-edit-image="${recipe.id}" value="${escapeHtml(recipe.imageUrl || "")}" placeholder="Paste an image URL" />
      </label>
      <h4>Ingredients</h4>
      ${ingredients}
      <div class="quick-add">
        <input type="text" data-quick-ingredient="${recipe.id}" placeholder="Next ingredient" />
        <button type="button" class="crt-btn crt-btn-hot" data-next-ingredient="${recipe.id}">+ Next Item</button>
      </div>
      <h4>Steps</h4>
      ${steps}
      <div class="quick-add">
        <input type="text" data-quick-step="${recipe.id}" placeholder="Next step" />
        <button type="button" class="crt-btn crt-btn-hot" data-next-step="${recipe.id}">+ Next Item</button>
      </div>
    </div>
  </article>`;
}

export function renderRecipesChannel({ recipes, pasteCards, importStatus, meals, suggestedName, sampleId }) {
  const cards = (recipes || []).map((recipe, index) => recipeCardHtml(recipe, index, sampleId)).join("");
  const paste = (pasteCards || [""])
    .map(
      (text, index) => `<label class="crt-paste-card">Recipe card ${index + 1}
        <textarea data-crt-paste="${index}" rows="4">${escapeHtml(text)}</textarea>
      </label>`
    )
    .join("");

  return `<div class="channel-recipes">
    <header class="channel-head">
      <div>
        <p class="channel-kicker">CHANNEL 1 · RECIPES</p>
        <h2>Recipe cards</h2>
      </div>
      <button type="button" class="crt-btn crt-btn-hot" data-analyze-plan>Analyze &amp; Build Game Plan</button>
    </header>
    ${urlImportBar("crt")}
    ${importStatus ? `<p class="import-status">${escapeHtml(importStatus)}</p>` : ""}
    <div class="crt-recipe-list">${cards || `<p class="muted-crt">No recipe cards yet. Import a URL, paste a dish, or load a sample dinner.</p>`}</div>
    ${savedMealsStrip(meals, suggestedName)}
    <div class="crt-paste-list">${paste}</div>
  </div>`;
}

export function renderIngredientsChannel(recipes) {
  const counts = ingredientCounts(recipes);
  const rows = collectIngredientRows(recipes);
  const grouped = (recipes || [])
    .map((recipe) => {
      const items = rows.filter((row) => row.recipeId === recipe.id);
      const body = items
        .map(
          (row) => `<div class="ingredient-row ${row.item.checked ? "checked" : ""}">
            <input type="checkbox" data-recipe-id="${recipe.id}" data-group="ingredients" data-item-id="${row.item.id}" ${row.item.checked ? "checked" : ""} />
            <input type="text" data-edit-ingredient="${recipe.id}" data-item-id="${row.item.id}" value="${escapeHtml(row.item.text)}" />
            <span class="dish-tag" style="background:${escapeHtml(recipe.color)}">${escapeHtml(recipe.name)}</span>
            <button type="button" class="crt-btn crt-btn-danger" data-delete-ingredient="${recipe.id}" data-item-id="${row.item.id}">Delete</button>
          </div>`
        )
        .join("");
      return `<section class="ingredient-group">
        <h4>${escapeHtml(recipe.name)} · ${items.filter((row) => row.item.checked).length}/${items.length}</h4>
        ${body || `<p class="muted-crt">No ingredients listed.</p>`}
      </section>`;
    })
    .join("");

  const dishOptions = (recipes || [])
    .map((recipe) => `<option value="${recipe.id}">${escapeHtml(recipe.name)}</option>`)
    .join("");

  return `<div class="channel-ingredients">
    <header class="channel-head">
      <div>
        <p class="channel-kicker">CHANNEL 2 · INGREDIENTS</p>
        <h2>${counts.checked} / ${counts.total} checked</h2>
      </div>
    </header>
    <p class="oven-line">${counts.total} ingredients across ${recipes.length} dish${recipes.length === 1 ? "" : "es"}.</p>
    <div class="quick-add ingredients-add">
      <select data-ingredient-dish>${dishOptions || `<option value="">Add a recipe first</option>`}</select>
      <input type="text" id="ing-quick-input" data-quick-meal-ingredient placeholder="Next ingredient" />
      <button type="button" class="crt-btn crt-btn-hot" data-next-meal-ingredient>+ Next Item</button>
    </div>
    <div class="ingredient-board">${grouped || `<p class="muted-crt">Load recipes to build the ingredients list.</p>`}</div>
  </div>`;
}

export function renderPlanChannel(timeline, recipes, extras = {}) {
  if (!recipes.length) {
    return `<div class="channel-empty">
      <p class="channel-kicker">CHANNEL 3 · PLAN</p>
      <h2>Paste recipe cards</h2>
      <p>Drop in as many dishes as you like, then hit Analyze and Build Game Plan.</p>
    </div>`;
  }
  const warnings = (timeline.warnings || [])
    .map((warning) => `<li class="plan-alert ${warning.type}">${escapeHtml(warning.message)}</li>`)
    .join("");
  const cues = (timeline.events || [])
    .map(
      (event, index) => `<li>
        <span class="cue-num">${String(index + 1).padStart(2, "0")}</span>
        <strong>${formatClock(event.start)}</strong>
        <span class="dish-badge" style="background:${escapeHtml(event.color)}">${escapeHtml(event.recipeName)}</span>
        <span class="phase-badge">${escapeHtml(event.phase.toUpperCase())}</span>
        <span>${escapeHtml(event.instruction)}</span>
      </li>`
    )
    .join("");
  const mealPhoto = photoForMeal(extras.sampleId, recipes);

  return `<div class="channel-plan">
    <header class="channel-head">
      <div>
        <p class="channel-kicker">CHANNEL 3 · GAME PLAN</p>
        <h2>All dishes, one serve time</h2>
      </div>
      <button type="button" class="crt-btn crt-btn-hot" id="read-game-plan">Read Game Plan</button>
    </header>
    ${photoBannerHtml({ src: mealPhoto, caption: mealPhotoCaption(extras.sampleId, recipes), kicker: "COMPLETED MEAL", compact: true })}
    ${savedMealsStrip(extras.meals, extras.suggestedName)}
    <div class="plan-stats">
      <div><span>Serve</span><strong>${formatClock(timeline.serveTime)}</strong></div>
      <div><span>Start</span><strong>${formatClock(timeline.mealStart)}</strong></div>
      <div><span>First dish</span><strong>${escapeHtml(timeline.firstDish?.recipeName || "—")}</strong></div>
      <div><span>Duration</span><strong>${formatDuration(timeline.mealDurationMinutes)}</strong></div>
    </div>
    <p class="oven-line">${escapeHtml(ovenLine(timeline))}</p>
    ${warnings ? `<ul class="plan-alerts">${warnings}</ul>` : `<p class="plan-ok">All dishes finish together at ${formatClock(timeline.serveTime)}.</p>`}
    <ol class="plan-cues">${cues}</ol>
  </div>`;
}

function miseItem(recipe, key, item) {
  return `<div class="crt-check ${item.checked ? "checked" : ""}">
    <input type="checkbox" data-recipe-id="${recipe.id}" data-group="${key}" data-item-id="${item.id}" ${item.checked ? "checked" : ""} />
    <input type="text" data-edit-mise="${recipe.id}" data-group="${key}" data-item-id="${item.id}" value="${escapeHtml(item.text)}" />
    <em>${escapeHtml(recipe.name)}</em>
    <button type="button" class="crt-btn crt-btn-danger" data-delete-mise="${recipe.id}" data-group="${key}" data-item-id="${item.id}">Delete</button>
  </div>`;
}

export function renderMiseChannel(recipes, miseView = "consolidated") {
  const counts = allMiseCounts(recipes);
  const pct = counts.total ? Math.round((counts.checked / counts.total) * 100) : 0;
  const dishOptions = (recipes || [])
    .map((recipe) => `<option value="${recipe.id}">${escapeHtml(recipe.name)}</option>`)
    .join("");
  const addBar = `<div class="quick-add">
    <select data-mise-dish>${dishOptions || `<option value="">Add a recipe first</option>`}</select>
    <select data-mise-group>
      <option value="ingredients">Ingredient</option>
      <option value="tools">Tool</option>
      <option value="prepItems">Prep item</option>
    </select>
    <input type="text" id="mise-quick-input" data-quick-mise placeholder="Next mise item" />
    <button type="button" class="crt-btn crt-btn-hot" data-next-mise>+ Next Item</button>
  </div>`;

  if (!recipes.length) {
    return `<div class="channel-empty"><p class="channel-kicker">CHANNEL 4 · MISE</p><h2>Mise en place</h2><p>Build a game plan to light the checklist.</p></div>`;
  }

  let body = "";
  if (miseView === "perdish") {
    body = recipes
      .map((recipe) => {
        const dish = miseCounts(recipe);
        const groups = [
          ["ingredients", "Ingredients"],
          ["tools", "Tools"],
          ["prepItems", "Prep"],
        ]
          .map(([key, label]) => {
            const rows = (recipe[key] || []).filter((item) => item.text?.trim()).map((item) => miseItem(recipe, key, item));
            return `<section><h4>${label}</h4>${rows.join("") || "<p>None listed</p>"}</section>`;
          })
          .join("");
        return `<article class="mise-dish"><h3>${escapeHtml(recipe.name)} · ${dish.checked}/${dish.total}</h3>${groups}</article>`;
      })
      .join("");
  } else {
    body = [
      ["ingredients", "All ingredients"],
      ["tools", "All tools"],
      ["prepItems", "All prep items"],
    ]
      .map(([key, label]) => {
        const rows = recipes.flatMap((recipe) =>
          (recipe[key] || []).filter((item) => item.text?.trim()).map((item) => miseItem(recipe, key, item))
        );
        return `<section class="mise-col"><h4>${label}</h4>${rows.join("") || "<p>None listed</p>"}</section>`;
      })
      .join("");
  }

  return `<div class="channel-mise">
    <header class="channel-head">
      <div>
        <p class="channel-kicker">CHANNEL 4 · MISE EN PLACE</p>
        <h2>${counts.checked} / ${counts.total} ready · ${pct}%</h2>
      </div>
      <div class="channel-actions">
        <button type="button" class="crt-btn" data-mise-view="consolidated">All dishes</button>
        <button type="button" class="crt-btn" data-mise-view="perdish">Per dish</button>
      </div>
    </header>
    ${photoBannerHtml({ src: PHOTOS.mise, caption: "Mise en place on walnut", kicker: "STAGED AND READY", compact: true })}
    <div class="crt-progress"><div style="width:${pct}%"></div></div>
    ${addBar}
    <div class="mise-board ${miseView}">${body}</div>
  </div>`;
}

export function renderCookChannel({ timeline, stage, event, cookIndex, timer, upcoming, sampleId, recipes }) {
  const cueTime = event?.start || new Date();
  const graphic = renderStageGraphic(timeline, stage, cueTime, event?.recipeId, sampleId);
  const upNext = (upcoming || [])
    .map((step) => `<li><strong>${formatClock(step.start)}</strong> ${escapeHtml(step.recipeName)} · ${escapeHtml(step.instruction)}</li>`)
    .join("") || "<li>Last cue. Plate and serve.</li>";
  const stageMeta = stageById(stage);
  const mealBanner =
    stage === "rest"
      ? photoBannerHtml({
          src: photoForMeal(sampleId, recipes || []),
          caption: mealPhotoCaption(sampleId, recipes || []),
          kicker: "COMPLETED MEAL",
          compact: true,
        })
      : "";

  return `<div class="channel-cook">
    <header class="channel-head">
      <div>
        <p class="channel-kicker">CHANNEL ${stageMeta.key} · ${escapeHtml(stageMeta.label)}</p>
        <h2>${escapeHtml(event?.recipeName || stageMeta.title)}</h2>
      </div>
      <p class="cue-count">Cue ${(cookIndex || 0) + 1} / ${timeline.events.length}</p>
    </header>
    ${mealBanner}
    ${graphic}
    <div class="cook-lower">
      <article class="live-step">
        <p class="chyron-line">
          <span class="dish-badge" style="background:${escapeHtml(event?.color || "#c45c26")}">${escapeHtml(event?.recipeName || "Dish")}</span>
          <span class="phase-badge">${escapeHtml((event?.phase || stage).toUpperCase())}</span>
          <span>${event?.active ? "HANDS-ON" : "UNATTENDED"}</span>
        </p>
        <p class="live-instruction">${escapeHtml(event?.instruction || "No cue on this channel yet.")}</p>
        <p class="live-time">${event ? `${formatClock(event.start)} – ${formatClock(event.end)} · ${formatDuration(event.durationMinutes)}` : ""}</p>
      </article>
      <aside class="live-timer">
        <p>COUNTDOWN</p>
        <strong id="timer-digits">${formatTimer(timer?.remainingMs || 0)}</strong>
        <div class="crt-progress"><div id="timer-bar" style="width:0%"></div></div>
      </aside>
    </div>
    <section class="up-next">
      <h3>UP NEXT</h3>
      <ol>${upNext}</ol>
    </section>
  </div>`;
}

export function renderWelcomeChannel() {
  return `<div class="channel-empty">
    <p class="on-air"><span></span> STAND BY</p>
    <h2>IRON MASTER CHEF</h2>
    <p>Tune to RECIPES, import a YouTube or web URL, paste recipe cards, then Analyze and Build Game Plan.</p>
  </div>`;
}
