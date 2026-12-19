import { playChannelStatic, playChime, playRotaryClick, unlockAudio } from "./audio.js";
import {
  gamePlanScript,
  renderCookChannel,
  renderIngredientsChannel,
  renderMiseChannel,
  renderPlanChannel,
  renderRecipesChannel,
  stageAnnouncement,
  stepAnnouncement,
} from "./broadcast.js";
import {
  AUDIO_MODES,
  TV_STAGES,
  isCookStage,
  nextStageId,
  stageFromKey,
  stageIndex,
} from "./channels.js";
import { bindRotaryDial } from "./dials.js";
import { importRecipeFromUrl } from "./importer.js";
import {
  deleteMeal,
  exportMealsJson,
  importMealsJson,
  listSavedMeals,
  loadMeal,
  saveMeal,
  snapshotMeal,
  suggestMealName,
} from "./meals.js";
import {
  COURSES,
  PHASES,
  addCheckItemToRecipe,
  addStepToRecipe,
  assignColors,
  combineDateAndTime,
  emptyRecipe,
  escapeHtml,
  formatClock,
  removeCheckItemFromRecipe,
  removeStepFromRecipe,
  toTimeInputValue,
} from "./model.js";
import { PASTE_FORMAT_GUIDE, parseRecipeCards, parseRecipes, serializeRecipe } from "./parser.js";
import { bindPhotoFallbacks, photoForMeal, photoForRecipe } from "./photos.js";
import { SAMPLE_MENUS, loadSampleMenu } from "./samples.js";
import { createVoiceController, currentVoiceName, recognitionSupported, speak, stopSpeaking, ttsSupported, warmVoices } from "./speech.js";
import { DEFAULT_SETTINGS, loadState, saveState } from "./storage.js";
import { computeTimeline } from "./timeline.js";

const state = {
  recipes: [],
  pasteCards: [""],
  serveTime: defaultServeTime(),
  settings: { ...DEFAULT_SETTINGS },
  sampleId: null,
  timeline: null,
  cookIndex: 0,
  tvStage: "recipes",
  audioMode: 0,
  cueAngleIndex: 0,
  timer: { stepId: null, remainingMs: 0, durationMs: 0, running: false, endsAt: 0 },
  parallel: [],
  voice: null,
  staticTimer: null,
  importStatus: "",
  mealsOpen: false,
  focusSelector: null,
};

const els = {};
const dials = {};

function defaultServeTime() {
  const date = new Date();
  date.setMinutes(date.getMinutes() + 90, 0, 0);
  return date;
}

function persist() {
  saveState({
    recipes: state.recipes,
    serveTime: state.serveTime.toISOString(),
    settings: { ...state.settings, tvStage: state.tvStage, audioMode: AUDIO_MODES[state.audioMode]?.id },
    sampleId: state.sampleId,
  });
}

function refreshTimeline() {
  state.timeline = computeTimeline(state.recipes, state.serveTime, new Date());
  return state.timeline;
}

function flashChannel() {
  unlockAudio();
  playRotaryClick();
  playChannelStatic();
  els.crtStatic.hidden = false;
  clearTimeout(state.staticTimer);
  state.staticTimer = setTimeout(() => {
    els.crtStatic.hidden = true;
  }, 120);
}

function speakNow(text) {
  speak(text, { rate: state.settings.speechRate, enabled: state.settings.ttsEnabled });
}

function currentEvent() {
  return state.timeline?.events?.[state.cookIndex] || null;
}

function eventsForStage(stage) {
  return (state.timeline?.events || []).filter((event) => event.phase === stage);
}

function jumpCookIndexForStage(stage) {
  const timeline = state.timeline || refreshTimeline();
  if (!isCookStage(stage) || !timeline.events.length) return;
  const current = timeline.events[state.cookIndex];
  if (current?.phase === stage) return;
  const index = timeline.events.findIndex((event) => event.phase === stage);
  if (index >= 0) {
    state.cookIndex = index;
    startTimerFor(timeline.events[index]);
  }
}

function setStage(stage, { announce = true, flash = true } = {}) {
  const next = TV_STAGES.some((entry) => entry.id === stage) ? stage : "recipes";
  const changed = next !== state.tvStage;
  state.tvStage = next;
  jumpCookIndexForStage(next);
  if (flash && changed) flashChannel();
  persist();
  render();
  if (announce && changed) speakNow(stageAnnouncement(next, state.timeline, currentEvent()));
}

function render() {
  refreshTimeline();
  renderPasteCards();
  renderRecipes();
  renderBroadcast();
  renderChrome();
  renderMealsDrawer();
  dials.stage?.refresh();
  dials.cue?.refresh();
  dials.audio?.refresh();
  restoreFocus();
  bindPhotoFallbacks(document);
}

function restoreFocus() {
  if (!state.focusSelector) return;
  const node = document.querySelector(state.focusSelector);
  if (node) {
    node.focus();
    if (typeof node.select === "function" && node.matches("input[type=text], input[type=url]")) node.select();
  }
  state.focusSelector = null;
}

function renderChrome() {
  els.voiceoverToggle.textContent = state.settings.ttsEnabled ? "Voiceover ON" : "Voiceover OFF";
  els.voiceoverToggle.setAttribute("aria-pressed", String(state.settings.ttsEnabled));
  els.deckVoice.textContent = state.settings.ttsEnabled ? "Voiceover ON" : "Voiceover OFF";
  els.fallbackVoice.textContent = state.settings.ttsEnabled ? "VOICE ON" : "VOICE OFF";
  els.deckMic.textContent = state.settings.voiceEnabled ? "Mic ON" : "Mic OFF";
  els.deckPause.textContent = state.timer.running ? "Pause timer" : "Resume timer";
  els.fallbackPause.textContent = state.timer.running ? "PAUSE" : "RESUME";
  els.serveTime.value = toTimeInputValue(state.serveTime);
  els.ledTts.classList.toggle("is-on", state.settings.ttsEnabled);
  els.ledMic.classList.toggle("is-on", state.settings.voiceEnabled);
  els.ledMic.classList.toggle("is-hot", state.settings.voiceEnabled);
  els.ledTimer.classList.toggle("is-on", state.timer.running);
  els.stageTicks.querySelectorAll("[data-stage]").forEach((tick) => {
    tick.classList.toggle("is-active", tick.dataset.stage === state.tvStage);
  });
  els.stageKeys.querySelectorAll("[data-stage]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.stage === state.tvStage);
  });
  if (els.importStatus) els.importStatus.textContent = state.importStatus;
}

function suggestedName() {
  return suggestMealName(state.recipes, state.sampleId);
}

function renderBroadcast() {
  const timeline = state.timeline;
  if (state.tvStage === "recipes") {
    els.crtContent.innerHTML = renderRecipesChannel({
      recipes: state.recipes,
      pasteCards: state.pasteCards,
      importStatus: state.importStatus,
      meals: listSavedMeals(),
      suggestedName: suggestedName(),
      sampleId: state.sampleId,
    });
    bindRecipesChannel();
    return;
  }
  if (state.tvStage === "ingredients") {
    els.crtContent.innerHTML = renderIngredientsChannel(state.recipes);
    bindIngredientsChannel();
    return;
  }
  if (!state.recipes.length) {
    els.crtContent.innerHTML = renderRecipesChannel({
      recipes: [],
      pasteCards: state.pasteCards,
      importStatus: state.importStatus,
      meals: listSavedMeals(),
      suggestedName: suggestedName(),
      sampleId: state.sampleId,
    });
    bindRecipesChannel();
    return;
  }
  if (state.tvStage === "plan") {
    els.crtContent.innerHTML = renderPlanChannel(timeline, state.recipes, {
      meals: listSavedMeals(),
      suggestedName: suggestedName(),
      sampleId: state.sampleId,
    });
    els.crtContent.querySelector("#read-game-plan")?.addEventListener("click", readGamePlan);
    bindSavedMealControls(els.crtContent);
    return;
  }
  if (state.tvStage === "mise") {
    els.crtContent.innerHTML = renderMiseChannel(state.recipes, state.settings.miseView);
    bindMiseChecks();
    return;
  }
  const stageEvents = eventsForStage(state.tvStage);
  let event = currentEvent();
  if (!event || event.phase !== state.tvStage) {
    event = stageEvents[0] || timeline.events[state.cookIndex] || null;
  }
  const cookIndex = event ? timeline.events.findIndex((entry) => entry.id === event.id) : state.cookIndex;
  els.crtContent.innerHTML = renderCookChannel({
    timeline,
    stage: state.tvStage,
    event,
    cookIndex: Math.max(0, cookIndex),
    timer: state.timer,
    upcoming: timeline.events.slice(Math.max(0, cookIndex) + 1, Math.max(0, cookIndex) + 5),
    sampleId: state.sampleId,
    recipes: state.recipes,
  });
}

function bindUrlImport(root) {
  root.querySelectorAll("[data-url-import]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = form.querySelector("input[name=url], input[type=url]");
      await runUrlImport(input?.value || "");
    });
  });
}

async function runUrlImport(raw) {
  state.importStatus = "Importing recipe…";
  render();
  const result = await importRecipeFromUrl(raw, {
    onProgress: (message) => {
      state.importStatus = message;
      renderChrome();
      if (state.tvStage === "recipes" || !state.recipes.length) renderBroadcast();
    },
  });
  if (!result.recipe) {
    state.importStatus = result.message;
    render();
    return;
  }
  state.recipes = assignColors([...state.recipes, result.recipe]);
  state.pasteCards = [...state.pasteCards.filter((card) => card.trim()), serializeRecipe(result.recipe)];
  state.sampleId = null;
  state.importStatus = result.message;
  persist();
  refreshTimeline();
  setStage("recipes", { announce: false, flash: true });
}

function bindSavedMealControls(root) {
  root.querySelector("[data-save-meal]")?.addEventListener("click", () => {
    const name = root.querySelector("[data-meal-name]")?.value || suggestedName();
    saveCurrentMeal(name);
  });
  root.querySelector("[data-open-meals]")?.addEventListener("click", () => toggleMealsDrawer(true));
  root.querySelectorAll("[data-load-meal]").forEach((button) => {
    button.addEventListener("click", () => restoreSavedMeal(button.dataset.loadMeal));
  });
  root.querySelectorAll("[data-delete-meal]").forEach((button) => {
    button.addEventListener("click", () => {
      deleteMeal(button.dataset.deleteMeal);
      render();
    });
  });
}

function saveCurrentMeal(name) {
  if (!state.recipes.length) {
    state.importStatus = "Add recipes before saving a meal.";
    render();
    return;
  }
  saveMeal(
    snapshotMeal({
      name: name || suggestedName(),
      recipes: state.recipes,
      serveTime: state.serveTime.toISOString(),
      sampleId: state.sampleId,
      miseView: state.settings.miseView,
    })
  );
  state.importStatus = `Saved meal “${name || suggestedName()}”.`;
  render();
}

function restoreSavedMeal(id) {
  const meal = loadMeal(id);
  if (!meal) return;
  state.recipes = assignColors(meal.recipes || []);
  state.sampleId = meal.sampleId || null;
  state.pasteCards = state.recipes.map((recipe) => serializeRecipe(recipe));
  if (meal.serveTime) state.serveTime = new Date(meal.serveTime);
  if (meal.miseView) state.settings.miseView = meal.miseView;
  persist();
  refreshTimeline();
  state.cookIndex = 0;
  if (state.timeline.events[0]) startTimerFor(state.timeline.events[0]);
  toggleMealsDrawer(false);
  setStage("plan", { announce: true, flash: true });
}

function bindRecipesChannel() {
  const root = els.crtContent;
  bindUrlImport(root);
  bindSavedMealControls(root);
  root.querySelector("[data-analyze-plan]")?.addEventListener("click", () => analyzeAndBuild());
  root.querySelectorAll("[data-crt-paste]").forEach((area) => {
    area.addEventListener("input", () => {
      state.pasteCards[Number(area.dataset.crtPaste)] = area.value;
    });
  });
  bindRecipeEditors(root);
}

function bindRecipeEditors(root) {
  root.querySelectorAll("[data-edit-name]").forEach((input) => {
    input.addEventListener("change", () => updateRecipe(input.dataset.editName, { name: input.value }));
  });
  root.querySelectorAll("[data-edit-course]").forEach((input) => {
    input.addEventListener("change", () => updateRecipe(input.dataset.editCourse, { course: input.value }));
  });
  root.querySelectorAll("[data-edit-oven]").forEach((input) => {
    input.addEventListener("change", () => updateRecipe(input.dataset.editOven, { ovenTemp: input.value ? Number(input.value) : null }));
  });
  root.querySelectorAll("[data-edit-preheat]").forEach((input) => {
    input.addEventListener("change", () =>
      updateRecipe(input.dataset.editPreheat, { preheatLeadMinutes: input.value ? Number(input.value) : null })
    );
  });
  root.querySelectorAll("[data-edit-image]").forEach((input) => {
    input.addEventListener("change", () => updateRecipe(input.dataset.editImage, { imageUrl: input.value.trim() || null }));
  });
  root.querySelectorAll("[data-delete-recipe]").forEach((button) => {
    button.addEventListener("click", () => {
      state.recipes = state.recipes.filter((recipe) => recipe.id !== button.dataset.deleteRecipe);
      persist();
      render();
    });
  });
  root.querySelectorAll("[data-edit-recipe]").forEach((button) => {
    button.addEventListener("click", () => {
      const recipe = findRecipe(button.dataset.editRecipe);
      if (!recipe) return;
      state.pasteCards = [serializeRecipe(recipe)];
      renderPasteCards();
      els.pasteDeck.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  root.querySelectorAll("[data-edit-ingredient]").forEach((input) => {
    input.addEventListener("change", () => {
      const recipe = findRecipe(input.dataset.editIngredient);
      const item = recipe?.ingredients.find((entry) => entry.id === input.dataset.itemId);
      if (item) item.text = input.value;
      persist();
    });
  });
  root.querySelectorAll("[data-delete-ingredient]").forEach((button) => {
    button.addEventListener("click", () => {
      const recipe = findRecipe(button.dataset.deleteIngredient);
      if (!recipe) return;
      removeCheckItemFromRecipe(recipe, "ingredients", button.dataset.itemId);
      persist();
      render();
    });
  });
  root.querySelectorAll("[data-next-ingredient]").forEach((button) => {
    button.addEventListener("click", () => addIngredientFromInput(button.dataset.nextIngredient, root.querySelector(`[data-quick-ingredient="${button.dataset.nextIngredient}"]`)));
  });
  root.querySelectorAll("[data-quick-ingredient]").forEach((input) => {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addIngredientFromInput(input.dataset.quickIngredient, input);
      }
    });
  });
  root.querySelectorAll("[data-edit-step]").forEach((input) => {
    input.addEventListener("change", () => {
      const step = findRecipe(input.dataset.editStep)?.steps.find((entry) => entry.id === input.dataset.stepId);
      if (step) step.instruction = input.value;
      persist();
    });
  });
  root.querySelectorAll("[data-edit-step-min]").forEach((input) => {
    input.addEventListener("change", () => {
      const step = findRecipe(input.dataset.editStepMin)?.steps.find((entry) => entry.id === input.dataset.stepId);
      if (step) step.durationMinutes = Number(input.value) || 0;
      persist();
    });
  });
  root.querySelectorAll("[data-edit-step-phase]").forEach((input) => {
    input.addEventListener("change", () => {
      const step = findRecipe(input.dataset.editStepPhase)?.steps.find((entry) => entry.id === input.dataset.stepId);
      if (step) step.phase = input.value;
      persist();
    });
  });
  root.querySelectorAll("[data-delete-step]").forEach((button) => {
    button.addEventListener("click", () => {
      const recipe = findRecipe(button.dataset.deleteStep);
      if (!recipe) return;
      removeStepFromRecipe(recipe, button.dataset.stepId);
      persist();
      render();
    });
  });
  root.querySelectorAll("[data-next-step]").forEach((button) => {
    button.addEventListener("click", () => addStepFromInput(button.dataset.nextStep, root.querySelector(`[data-quick-step="${button.dataset.nextStep}"]`)));
  });
  root.querySelectorAll("[data-quick-step]").forEach((input) => {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addStepFromInput(input.dataset.quickStep, input);
      }
    });
  });
  root.querySelectorAll("[data-parse-draft]").forEach((button) => {
    button.addEventListener("click", () => {
      const recipe = findRecipe(button.dataset.parseDraft);
      const text = root.querySelector(`[data-draft-paste="${button.dataset.parseDraft}"]`)?.value || "";
      const parsed = parseRecipes(text)[0];
      if (!recipe || !parsed) {
        state.importStatus = "Paste a title plus ingredients or directions into the draft card.";
        render();
        return;
      }
      Object.assign(recipe, parsed, {
        id: recipe.id,
        sourceUrl: recipe.sourceUrl,
        sourceKind: recipe.sourceKind,
        imageUrl: recipe.imageUrl || parsed.imageUrl,
        importNote: null,
        draft: false,
        color: recipe.color,
      });
      persist();
      render();
    });
  });
  root.querySelectorAll("input[type=checkbox][data-item-id]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const recipe = findRecipe(checkbox.dataset.recipeId);
      const item = recipe?.[checkbox.dataset.group]?.find((entry) => entry.id === checkbox.dataset.itemId);
      if (item) item.checked = checkbox.checked;
      persist();
    });
  });
}

function addIngredientFromInput(recipeId, input) {
  const recipe = findRecipe(recipeId);
  const text = input?.value.trim();
  if (!recipe || !text) return;
  addCheckItemToRecipe(recipe, "ingredients", text);
  persist();
  state.focusSelector = input.id ? `#${input.id}` : `[data-quick-ingredient="${recipeId}"]`;
  render();
}

function addStepFromInput(recipeId, input) {
  const recipe = findRecipe(recipeId);
  const text = input?.value.trim();
  if (!recipe || !text) return;
  addStepToRecipe(recipe, text);
  persist();
  state.focusSelector = `[data-quick-step="${recipeId}"]`;
  render();
}

function bindIngredientsChannel() {
  const root = els.crtContent;
  bindRecipeEditors(root);
  const add = () => {
    const dishId = root.querySelector("[data-ingredient-dish]")?.value;
    const input = root.querySelector("[data-quick-meal-ingredient]");
    addIngredientFromInput(dishId, input);
    state.focusSelector = "#ing-quick-input";
  };
  root.querySelector("[data-next-meal-ingredient]")?.addEventListener("click", add);
  root.querySelector("[data-quick-meal-ingredient]")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      add();
    }
  });
}

function bindMiseChecks() {
  const root = els.crtContent;
  root.querySelectorAll("[data-mise-view]").forEach((button) => {
    button.addEventListener("click", () => {
      state.settings.miseView = button.dataset.miseView;
      persist();
      renderBroadcast();
    });
  });
  root.querySelectorAll("input[type=checkbox]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const recipe = findRecipe(checkbox.dataset.recipeId);
      const item = recipe?.[checkbox.dataset.group]?.find((entry) => entry.id === checkbox.dataset.itemId);
      if (item) item.checked = checkbox.checked;
      persist();
      renderBroadcast();
      renderRecipes();
    });
  });
  root.querySelectorAll("[data-edit-mise]").forEach((input) => {
    input.addEventListener("change", () => {
      const recipe = findRecipe(input.dataset.editMise);
      const item = recipe?.[input.dataset.group]?.find((entry) => entry.id === input.dataset.itemId);
      if (item) item.text = input.value;
      persist();
    });
  });
  root.querySelectorAll("[data-delete-mise]").forEach((button) => {
    button.addEventListener("click", () => {
      const recipe = findRecipe(button.dataset.deleteMise);
      if (!recipe) return;
      removeCheckItemFromRecipe(recipe, button.dataset.group, button.dataset.itemId);
      persist();
      render();
    });
  });
  const add = () => {
    const recipe = findRecipe(root.querySelector("[data-mise-dish]")?.value);
    const group = root.querySelector("[data-mise-group]")?.value || "ingredients";
    const input = root.querySelector("[data-quick-mise]");
    const text = input?.value.trim();
    if (!recipe || !text) return;
    addCheckItemToRecipe(recipe, group, text);
    persist();
    state.focusSelector = "#mise-quick-input";
    render();
  };
  root.querySelector("[data-next-mise]")?.addEventListener("click", add);
  root.querySelector("[data-quick-mise]")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      add();
    }
  });
}

function renderPasteCards() {
  els.pasteCards.innerHTML = state.pasteCards
    .map(
      (text, index) => `<article class="paste-card">
        <header>
          <strong>Recipe card ${index + 1}</strong>
          <button type="button" class="btn btn-small btn-danger" data-remove-paste="${index}">Delete</button>
        </header>
        <textarea data-paste-index="${index}" rows="8" placeholder="Paste a recipe card here. Messy website, blog, or Notes text is fine.">${escapeHtml(text)}</textarea>
      </article>`
    )
    .join("");
  els.pasteCards.querySelectorAll("textarea").forEach((area) => {
    area.addEventListener("input", () => {
      state.pasteCards[Number(area.dataset.pasteIndex)] = area.value;
    });
    area.addEventListener("paste", () => {
      setTimeout(() => {
        state.pasteCards[Number(area.dataset.pasteIndex)] = area.value;
      }, 0);
    });
  });
  els.pasteCards.querySelectorAll("[data-remove-paste]").forEach((button) => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.removePaste);
      state.pasteCards.splice(index, 1);
      if (!state.pasteCards.length) state.pasteCards = [""];
      renderPasteCards();
    });
  });
}

function renderRecipes() {
  els.recipeCount.textContent = String(state.recipes.length);
  els.menuSummary.textContent = state.recipes.length
    ? `${state.recipes.length} dish${state.recipes.length === 1 ? "" : "es"} ready for the broadcast.`
    : "No recipes yet. Paste cards or load a sample dinner.";
  els.recipeCards.innerHTML = "";
  state.recipes.forEach((recipe, index) => {
    els.recipeCards.appendChild(buildRecipeCard(recipe, index));
  });
}

function buildRecipeCard(recipe, index) {
  const node = els.recipeTemplate.content.firstElementChild.cloneNode(true);
  node.dataset.recipeId = recipe.id;
  node.style.borderTop = `5px solid ${recipe.color}`;
  node.querySelector(".recipe-index").textContent = String(index + 1);
  const photo = node.querySelector(".recipe-photo");
  photo.src = photoForRecipe(recipe, state.sampleId);
  photo.alt = recipe.name;
  const nameInput = node.querySelector(".recipe-name");
  const courseSelect = node.querySelector(".recipe-course");
  nameInput.value = recipe.name;
  COURSES.forEach((course) => {
    const option = document.createElement("option");
    option.value = course;
    option.textContent = course;
    courseSelect.appendChild(option);
  });
  courseSelect.value = recipe.course;
  node.querySelector(".recipe-oven-temp").value = recipe.ovenTemp ?? "";
  node.querySelector(".recipe-oven-unit").value = recipe.ovenUnit || "F";
  node.querySelector(".recipe-preheat").value = recipe.preheatLeadMinutes ?? "";
  node.querySelector(".recipe-image-url").value = recipe.imageUrl || "";
  const source = node.querySelector(".recipe-source");
  if (recipe.sourceUrl) {
    source.hidden = false;
    source.innerHTML = `Source: <a href="${escapeHtml(recipe.sourceUrl)}" target="_blank" rel="noreferrer">${escapeHtml(recipe.sourceUrl)}</a>`;
  }
  const note = node.querySelector(".recipe-import-note");
  if (recipe.importNote) {
    note.hidden = false;
    note.textContent = recipe.importNote;
  }
  fillCheckEditor(node.querySelector(".ingredients-editor"), recipe, "ingredients");
  fillCheckEditor(node.querySelector(".tools-editor"), recipe, "tools");
  fillCheckEditor(node.querySelector(".prep-editor"), recipe, "prepItems");
  fillStepsEditor(node.querySelector(".steps-editor"), recipe);
  nameInput.addEventListener("input", () => updateRecipe(recipe.id, { name: nameInput.value }));
  courseSelect.addEventListener("change", () => updateRecipe(recipe.id, { course: courseSelect.value }));
  node.querySelector(".recipe-oven-temp").addEventListener("change", (event) => {
    updateRecipe(recipe.id, { ovenTemp: event.target.value ? Number(event.target.value) : null });
  });
  node.querySelector(".recipe-oven-unit").addEventListener("change", (event) => {
    updateRecipe(recipe.id, { ovenUnit: event.target.value });
  });
  node.querySelector(".recipe-preheat").addEventListener("change", (event) => {
    updateRecipe(recipe.id, { preheatLeadMinutes: event.target.value ? Number(event.target.value) : null });
  });
  node.querySelector(".recipe-image-url").addEventListener("change", (event) => {
    updateRecipe(recipe.id, { imageUrl: event.target.value.trim() || null });
    photo.src = photoForRecipe(findRecipe(recipe.id), state.sampleId);
  });
  node.querySelector(".recipe-delete").addEventListener("click", () => {
    state.recipes = state.recipes.filter((item) => item.id !== recipe.id);
    persist();
    render();
  });
  node.querySelector(".recipe-edit").addEventListener("click", () => {
    state.pasteCards = [serializeRecipe(recipe)];
    renderPasteCards();
    els.pasteDeck.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  bindQuickAdd(node.querySelector(".quick-ingredient"), recipe.id, "ingredients");
  bindQuickAdd(node.querySelector(".quick-tool"), recipe.id, "tools");
  bindQuickAdd(node.querySelector(".quick-prep"), recipe.id, "prepItems");
  const stepInput = node.querySelector(".quick-step-input");
  const addStep = () => {
    const text = stepInput.value.trim();
    if (!text) return;
    addStepToRecipe(findRecipe(recipe.id), text);
    persist();
    state.focusSelector = `[data-recipe-id="${recipe.id}"] .quick-step-input`;
    render();
  };
  node.querySelector(".add-step").addEventListener("click", addStep);
  stepInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addStep();
    }
  });
  return node;
}

function bindQuickAdd(wrap, recipeId, key) {
  const input = wrap.querySelector("input");
  const button = wrap.querySelector("button");
  const add = () => {
    const text = input.value.trim();
    if (!text) return;
    addCheckItemToRecipe(findRecipe(recipeId), key, text);
    persist();
    state.focusSelector = `[data-recipe-id="${recipeId}"] .quick-${key === "prepItems" ? "prep" : key === "tools" ? "tool" : "ingredient"} input`;
    render();
  };
  button.addEventListener("click", add);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      add();
    }
  });
}

function fillCheckEditor(container, recipe, key) {
  container.innerHTML = "";
  (recipe[key] || []).forEach((item) => {
    const row = document.createElement("div");
    row.className = "check-row";
    row.innerHTML = `<input type="checkbox" ${item.checked ? "checked" : ""} />
      <input type="text" value="${escapeHtml(item.text)}" />
      <button type="button" class="btn btn-small btn-danger">Delete</button>`;
    const [checkbox, text] = row.querySelectorAll("input");
    checkbox.addEventListener("change", () => {
      item.checked = checkbox.checked;
      persist();
      renderBroadcast();
    });
    text.addEventListener("input", () => {
      item.text = text.value;
      persist();
    });
    row.querySelector("button").addEventListener("click", () => {
      removeCheckItemFromRecipe(recipe, key, item.id);
      persist();
      render();
    });
    container.appendChild(row);
  });
}

function fillStepsEditor(container, recipe) {
  container.innerHTML = "";
  recipe.steps.forEach((step) => {
    const row = document.createElement("div");
    row.className = "step-row";
    row.innerHTML = `
      <input type="text" value="${escapeHtml(step.instruction)}" aria-label="Step instruction" />
      <input type="number" min="0" value="${step.durationMinutes}" aria-label="Duration minutes" />
      <select aria-label="Phase">${PHASES.map((phase) => `<option value="${phase}" ${phase === step.phase ? "selected" : ""}>${phase}</option>`).join("")}</select>
      <select aria-label="Effort">
        <option value="active" ${step.active ? "selected" : ""}>Hands-on</option>
        <option value="passive" ${!step.active ? "selected" : ""}>Unattended</option>
      </select>
      <label><input type="checkbox" ${step.usesOven ? "checked" : ""} /> Oven</label>
      <button type="button" class="btn btn-small btn-danger">Delete</button>`;
    const [instruction, duration, phase, effort] = row.querySelectorAll("input, select");
    const oven = row.querySelector('input[type="checkbox"]');
    instruction.addEventListener("input", () => {
      step.instruction = instruction.value;
      persist();
    });
    duration.addEventListener("change", () => {
      step.durationMinutes = Number(duration.value) || 0;
      persist();
    });
    phase.addEventListener("change", () => {
      step.phase = phase.value;
      persist();
    });
    effort.addEventListener("change", () => {
      step.active = effort.value === "active";
      persist();
    });
    oven.addEventListener("change", () => {
      step.usesOven = oven.checked;
      persist();
    });
    row.querySelector("button").addEventListener("click", () => {
      removeStepFromRecipe(recipe, step.id);
      persist();
      render();
    });
    container.appendChild(row);
  });
}

function findRecipe(id) {
  return state.recipes.find((recipe) => recipe.id === id);
}

function updateRecipe(id, patch) {
  const recipe = findRecipe(id);
  if (!recipe) return;
  Object.assign(recipe, patch);
  persist();
  refreshTimeline();
}

function loadMenu(sampleId) {
  state.recipes = assignColors(loadSampleMenu(sampleId));
  state.sampleId = sampleId;
  state.pasteCards = state.recipes.map((recipe) => serializeRecipe(recipe));
  const hint = SAMPLE_MENUS[sampleId]?.serveHint;
  if (hint) state.serveTime = combineDateAndTime(new Date(), hint);
  if (state.serveTime < new Date()) state.serveTime.setDate(state.serveTime.getDate() + 1);
  persist();
  refreshTimeline();
  state.cookIndex = 0;
  if (state.timeline.events[0]) startTimerFor(state.timeline.events[0]);
  els.parseStatus.textContent = `Loaded ${SAMPLE_MENUS[sampleId]?.name || "sample dinner"}.`;
  setStage("plan", { announce: true, flash: true });
  els.tvFrame.scrollIntoView({ behavior: "smooth", block: "center" });
}

function analyzeAndBuild({ announce = true } = {}) {
  const pasted = state.pasteCards.map((card) => card.trim()).filter(Boolean);
  if (pasted.length) {
    const parsed = parseRecipeCards(pasted);
    if (!parsed.length) {
      els.parseStatus.textContent = "No recipes found. Paste a title plus ingredients or directions and try again.";
      return;
    }
    const previous = state.recipes;
    state.recipes = assignColors(
      parsed.map((recipe, index) => ({
        ...recipe,
        imageUrl: recipe.imageUrl || previous[index]?.imageUrl || photoForRecipe(recipe, state.sampleId),
        sourceUrl: previous[index]?.sourceUrl || recipe.sourceUrl,
        sourceKind: previous[index]?.sourceKind || recipe.sourceKind,
      }))
    );
    state.sampleId = null;
    els.parseStatus.textContent = `Built a game plan from ${parsed.length} recipe${parsed.length === 1 ? "" : "s"}.`;
  } else if (!state.recipes.length) {
    els.parseStatus.textContent = "Paste at least one recipe card first.";
    return;
  }
  persist();
  refreshTimeline();
  state.cookIndex = 0;
  if (state.timeline.events[0]) startTimerFor(state.timeline.events[0]);
  setStage("plan", { announce, flash: true });
  els.tvFrame.scrollIntoView({ behavior: "smooth", block: "center" });
}

function startTimerFor(event) {
  const durationMs = Math.max(0, event.durationMinutes) * 60000;
  state.timer = {
    stepId: event.id,
    remainingMs: durationMs,
    durationMs,
    running: durationMs > 0,
    endsAt: Date.now() + durationMs,
  };
}

function tickTimers() {
  const now = Date.now();
  if (state.timer.running) {
    state.timer.remainingMs = state.timer.endsAt - now;
    if (state.timer.remainingMs <= 0) {
      state.timer.remainingMs = 0;
      state.timer.running = false;
      playChime();
      speakNow("Timer done.");
    }
  }
  const digits = document.getElementById("timer-digits");
  const bar = document.getElementById("timer-bar");
  if (digits) {
    const ms = state.timer.remainingMs;
    const sign = ms < 0 ? "-" : "";
    const abs = Math.abs(ms);
    const totalSeconds = Math.ceil(abs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    digits.textContent = `${sign}${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  if (bar && state.timer.durationMs) {
    bar.style.width = `${Math.max(0, 100 - (state.timer.remainingMs / state.timer.durationMs) * 100)}%`;
  }
  els.ledTimer.classList.toggle("is-on", state.timer.running);
}

function goNext() {
  if (state.tvStage === "recipes") {
    setStage("ingredients");
    return;
  }
  if (state.tvStage === "ingredients") {
    setStage("plan");
    return;
  }
  if (!state.timeline?.events.length) {
    setStage(nextStageId(state.tvStage));
    return;
  }
  if (state.tvStage === "plan") {
    setStage("mise");
    return;
  }
  if (state.tvStage === "mise") {
    setStage("prep");
    return;
  }
  if (state.cookIndex < state.timeline.events.length - 1) {
    state.cookIndex += 1;
    const event = currentEvent();
    startTimerFor(event);
    if (event.phase !== state.tvStage) {
      setStage(event.phase, { announce: false, flash: true });
    } else {
      flashChannel();
      render();
    }
    speakNow(stepAnnouncement(event));
  } else {
    speakNow("Iron Master Chef. All cues complete. Time to serve.");
  }
}

function goBack() {
  if (state.tvStage === "ingredients") {
    setStage("recipes");
    return;
  }
  if (state.tvStage === "plan") {
    setStage("ingredients");
    return;
  }
  if (state.tvStage === "mise") {
    setStage("plan");
    return;
  }
  if (state.cookIndex > 0 && isCookStage(state.tvStage)) {
    state.cookIndex -= 1;
    const event = currentEvent();
    startTimerFor(event);
    if (event.phase !== state.tvStage) setStage(event.phase, { announce: false, flash: true });
    else {
      flashChannel();
      render();
    }
    speakNow(stepAnnouncement(event));
    return;
  }
  const index = stageIndex(state.tvStage);
  if (index > 0) setStage(TV_STAGES[index - 1].id);
}

function narrateCurrent() {
  if (state.tvStage === "plan") {
    readGamePlan();
    return;
  }
  if (["recipes", "ingredients", "mise"].includes(state.tvStage)) {
    speakNow(stageAnnouncement(state.tvStage, state.timeline, currentEvent()));
    return;
  }
  speakNow(stepAnnouncement(currentEvent()));
}

function readGamePlan() {
  speakNow(gamePlanScript(state.timeline, state.recipes));
}

function toggleVoiceover() {
  state.settings.ttsEnabled = !state.settings.ttsEnabled;
  if (!state.settings.ttsEnabled) stopSpeaking();
  persist();
  renderChrome();
  if (state.settings.ttsEnabled) speakNow("Voiceover on.");
}

function togglePause() {
  if (state.timer.running) {
    state.timer.remainingMs = state.timer.endsAt - Date.now();
    state.timer.running = false;
  } else if (state.timer.remainingMs > 0) {
    state.timer.endsAt = Date.now() + state.timer.remainingMs;
    state.timer.running = true;
  }
  renderChrome();
}

function toggleVoice() {
  if (!recognitionSupported()) {
    els.voiceStatus.textContent = "Hands-free mic needs Web Speech Recognition. Dials, buttons, and keyboard still work.";
    return;
  }
  if (!state.voice) {
    state.voice = createVoiceController({
      onCommand: handleVoiceCommand,
      onStatus: ({ listening, message, transcript }) => {
        els.voiceStatus.textContent = `${listening ? "Listening" : "Voice"}: ${message}${transcript ? ` — “${transcript}”` : ""}`;
      },
    });
  }
  state.settings.voiceEnabled = !state.settings.voiceEnabled;
  if (state.settings.voiceEnabled) state.voice.start();
  else state.voice.stop();
  persist();
  renderChrome();
}

function handleVoiceCommand(command) {
  if (command === "next") goNext();
  if (command === "back") goBack();
  if (command === "repeat") narrateCurrent();
  if (command === "pause" && state.timer.running) togglePause();
  if (command === "resume" && !state.timer.running) togglePause();
  if (command === "plan") setStage("plan");
  if (command === "mise") setStage("mise");
  if (command === "time") {
    speakNow(`It is ${formatClock(new Date())}. Target serve time is ${formatClock(state.serveTime)}.`);
  }
}

function cycleAudioMode(delta = 1) {
  state.audioMode = (state.audioMode + delta + AUDIO_MODES.length) % AUDIO_MODES.length;
  flashChannel();
  renderChrome();
}

function activateAudioMode() {
  const mode = AUDIO_MODES[state.audioMode]?.id;
  if (mode === "voice") toggleVoiceover();
  else if (mode === "mic") toggleVoice();
  else togglePause();
}

function placeStageTicks() {
  const compact = window.matchMedia("(max-width: 900px)").matches;
  const tickSpots = compact
    ? [
        { id: "recipes", left: 83.6, top: 22.6, side: "left", short: "REC" },
        { id: "ingredients", left: 83.4, top: 17.8, side: "left", short: "INGR" },
        { id: "plan", left: 83.2, top: 13.2, side: "left", short: "PLAN" },
        { id: "mise", left: 83.8, top: 9.0, side: "left", short: "MISE" },
        { id: "prep", left: 87.6, top: 8.0, side: "top", short: "PREP" },
        { id: "preheat", left: 91.4, top: 9.0, side: "right", short: "HEAT" },
        { id: "assembly", left: 92.0, top: 13.2, side: "right", short: "ASSY" },
        { id: "cook", left: 91.8, top: 17.8, side: "right", short: "COOK" },
        { id: "rest", left: 91.6, top: 22.6, side: "right", short: "REST" },
      ]
    : [
        { id: "recipes", left: 84.1, top: 20.7, side: "left", short: "REC" },
        { id: "ingredients", left: 84.3, top: 16.3, side: "left", short: "INGR" },
        { id: "plan", left: 83.8, top: 12.5, side: "left", short: "PLAN" },
        { id: "mise", left: 84.6, top: 9.7, side: "left", short: "MISE" },
        { id: "prep", left: 87.6, top: 9.15, side: "top", short: "PREP" },
        { id: "preheat", left: 90.7, top: 9.7, side: "right", short: "HEAT" },
        { id: "assembly", left: 91.7, top: 12.5, side: "right", short: "ASSY" },
        { id: "cook", left: 91.5, top: 16.3, side: "right", short: "COOK" },
        { id: "rest", left: 91.3, top: 20.7, side: "right", short: "REST" },
      ];
  els.stageTicks.innerHTML = tickSpots
    .map((spot) => {
      const stage = TV_STAGES.find((entry) => entry.id === spot.id);
      return `<button type="button" class="stage-tick side-${spot.side}" data-stage="${stage.id}" style="left:${spot.left}%;top:${spot.top}%;">${compact ? spot.short : stage.label}</button>`;
    })
    .join("");
  els.stageTicks.querySelectorAll("[data-stage]").forEach((tick) => {
    tick.addEventListener("click", () => setStage(tick.dataset.stage));
  });
  els.stageKeys.innerHTML = TV_STAGES.map(
    (stage) => `<button type="button" class="stage-key" data-stage="${stage.id}">${stage.key} ${stage.label}</button>`
  ).join("");
  els.stageKeys.querySelectorAll("[data-stage]").forEach((button) => {
    button.addEventListener("click", () => setStage(button.dataset.stage));
  });
}

function bindDials() {
  dials.stage = bindRotaryDial(els.dialStage, {
    count: TV_STAGES.length,
    getIndex: () => stageIndex(state.tvStage),
    setIndex: (index) => setStage(TV_STAGES[index].id),
    onPress: () => setStage(nextStageId(state.tvStage)),
  });
  dials.cue = bindRotaryDial(els.dialCue, {
    count: 12,
    snap: false,
    getIndex: () => state.cueAngleIndex,
    setIndex: (index) => {
      state.cueAngleIndex = index;
    },
    onNudge: (dir) => {
      state.cueAngleIndex = (state.cueAngleIndex + dir + 12) % 12;
      if (dir > 0) goNext();
      else goBack();
    },
    onPress: () => narrateCurrent(),
  });
  dials.audio = bindRotaryDial(els.dialAudio, {
    count: AUDIO_MODES.length,
    getIndex: () => state.audioMode,
    setIndex: (index) => {
      state.audioMode = index;
      flashChannel();
      renderChrome();
    },
    onPress: () => activateAudioMode(),
  });
}

function toggleMealsDrawer(open = !state.mealsOpen) {
  state.mealsOpen = open;
  els.mealsDrawer.hidden = !open;
  renderMealsDrawer();
}

function renderMealsDrawer() {
  if (!els.mealsDrawer) return;
  els.mealsDrawer.hidden = !state.mealsOpen;
  const meals = listSavedMeals();
  els.mealNameInput.value = els.mealNameInput.value || suggestedName();
  els.mealsList.innerHTML = meals.length
    ? meals
        .map(
          (meal) => `<article class="saved-meal-card">
            <img src="${escapeHtml(meal.imageUrl || photoForMeal(meal.sampleId, meal.recipes))}" alt="${escapeHtml(meal.name)}" />
            <div>
              <strong>${escapeHtml(meal.name)}</strong>
              <p>${meal.dishCount || meal.recipes.length} dishes · ${new Date(meal.savedAt).toLocaleString()}</p>
            </div>
            <button type="button" class="btn btn-hot" data-load-meal="${escapeHtml(meal.id)}">Load</button>
            <button type="button" class="btn btn-danger" data-delete-meal="${escapeHtml(meal.id)}">Delete</button>
          </article>`
        )
        .join("")
    : `<p class="muted">No saved meals yet. Build a menu, name it, and tap Save Meal.</p>`;
  bindSavedMealControls(els.mealsDrawer);
}

function downloadMeals() {
  const blob = new Blob([exportMealsJson()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "iron-master-chef-meals.json";
  link.click();
  URL.revokeObjectURL(url);
}

function bind() {
  els.openPaste.addEventListener("click", () => {
    setStage("recipes", { announce: false });
    els.pasteDeck.scrollIntoView({ behavior: "smooth" });
  });
  els.openMeals.addEventListener("click", () => toggleMealsDrawer(true));
  els.closeMeals.addEventListener("click", () => toggleMealsDrawer(false));
  els.saveMealBtn.addEventListener("click", () => saveCurrentMeal(els.mealNameInput.value));
  els.exportMeals.addEventListener("click", downloadMeals);
  els.importMeals.addEventListener("click", () => els.importMealsFile.click());
  els.importMealsFile.addEventListener("change", async () => {
    const file = els.importMealsFile.files?.[0];
    if (!file) return;
    try {
      importMealsJson(await file.text());
      state.importStatus = "Imported saved meals.";
    } catch {
      state.importStatus = "Could not import that JSON file.";
    }
    els.importMealsFile.value = "";
    render();
  });
  els.loadSunday.addEventListener("click", () => loadMenu("sundayRoast"));
  els.loadItalian.addEventListener("click", () => loadMenu("weeknightItalian"));
  els.voiceoverToggle.addEventListener("click", toggleVoiceover);
  els.addPasteCard.addEventListener("click", () => {
    state.pasteCards.push("");
    renderPasteCards();
  });
  els.analyzePlan.addEventListener("click", () => analyzeAndBuild());
  els.importUrlBtn.addEventListener("click", () => runUrlImport(els.importUrlInput.value));
  els.importUrlInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      runUrlImport(els.importUrlInput.value);
    }
  });
  els.toggleGuide.addEventListener("click", () => {
    els.formatGuide.hidden = !els.formatGuide.hidden;
  });
  els.addRecipe.addEventListener("click", () => {
    state.recipes = assignColors([...state.recipes, emptyRecipe({ name: `Recipe ${state.recipes.length + 1}` })]);
    persist();
    render();
  });
  els.clearAll.addEventListener("click", () => {
    state.recipes = [];
    state.pasteCards = [""];
    state.sampleId = null;
    persist();
    render();
  });
  els.serveTime.addEventListener("change", () => {
    state.serveTime = combineDateAndTime(new Date(), els.serveTime.value);
    if (state.serveTime < new Date(Date.now() - 12 * 3600000)) state.serveTime.setDate(state.serveTime.getDate() + 1);
    persist();
    render();
  });
  ["fallbackPrev", "deckPrev"].forEach((key) => els[key].addEventListener("click", goBack));
  ["fallbackNext", "deckNext"].forEach((key) => els[key].addEventListener("click", goNext));
  ["fallbackRepeat", "deckRepeat"].forEach((key) => els[key].addEventListener("click", narrateCurrent));
  ["fallbackVoice", "deckVoice"].forEach((key) => els[key].addEventListener("click", toggleVoiceover));
  ["fallbackPause", "deckPause"].forEach((key) => els[key].addEventListener("click", togglePause));
  els.deckMic.addEventListener("click", toggleVoice);

  window.addEventListener("resize", () => {
    placeStageTicks();
    renderChrome();
  });

  document.addEventListener("keydown", (event) => {
    if (event.target.matches("input, textarea, select")) return;
    const stage = stageFromKey(event.key);
    if (stage) {
      event.preventDefault();
      setStage(stage);
    } else if (event.code === "Space" || event.code === "ArrowRight") {
      event.preventDefault();
      goNext();
    } else if (event.code === "ArrowLeft") {
      event.preventDefault();
      goBack();
    } else if (event.key.toLowerCase() === "r") {
      narrateCurrent();
    }
  });
}

function cacheEls() {
  const ids = [
    "open-paste",
    "open-meals",
    "load-sunday",
    "load-italian",
    "voiceover-toggle",
    "tv-frame",
    "crt-content",
    "crt-static",
    "stage-ticks",
    "dial-stage",
    "dial-cue",
    "dial-audio",
    "led-tts",
    "led-mic",
    "led-timer",
    "stage-keys",
    "fallback-prev",
    "fallback-next",
    "fallback-repeat",
    "fallback-voice",
    "fallback-pause",
    "deck-prev",
    "deck-next",
    "deck-repeat",
    "deck-voice",
    "deck-mic",
    "deck-pause",
    "voice-status",
    "paste-deck",
    "serve-time",
    "toggle-guide",
    "format-guide",
    "paste-cards",
    "add-paste-card",
    "analyze-plan",
    "parse-status",
    "import-url-input",
    "import-url-btn",
    "import-status",
    "recipe-count",
    "add-recipe",
    "clear-all",
    "menu-summary",
    "recipe-cards",
    "meals-drawer",
    "close-meals",
    "meal-name-input",
    "save-meal-btn",
    "meals-list",
    "export-meals",
    "import-meals",
    "import-meals-file",
  ];
  ids.forEach((id) => {
    els[id.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = document.getElementById(id);
  });
  els.recipeTemplate = document.getElementById("recipe-card-template");
}

function restore() {
  const saved = loadState();
  if (saved?.recipes?.length) {
    state.recipes = assignColors(saved.recipes);
    state.settings = { ...DEFAULT_SETTINGS, ...saved.settings };
    state.sampleId = saved.sampleId;
    state.tvStage = saved.settings?.tvStage || "recipes";
    const audioId = saved.settings?.audioMode;
    state.audioMode = Math.max(0, AUDIO_MODES.findIndex((mode) => mode.id === audioId));
    if (saved.serveTime) state.serveTime = new Date(saved.serveTime);
    state.pasteCards = state.recipes.map((recipe) => serializeRecipe(recipe));
  }
  els.formatGuide.textContent = PASTE_FORMAT_GUIDE;
  if (!ttsSupported()) els.voiceStatus.textContent = "Speech synthesis is not available in this browser.";
  else els.voiceStatus.textContent = `Voiceover ready with ${currentVoiceName()}. Shortcuts: 1–9 stages, Space or Right Arrow next, Left Arrow back, R repeat.`;
}

function init() {
  cacheEls();
  restore();
  warmVoices();
  placeStageTicks();
  bind();
  bindDials();
  refreshTimeline();
  if (state.timeline.events[0]) startTimerFor(state.timeline.events[0]);
  render();
  setInterval(tickTimers, 250);
}

init();
