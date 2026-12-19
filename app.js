import { playChannelStatic, playChime, playRotaryClick, unlockAudio } from "./audio.js";
import { gamePlanScript, renderCookChannel, renderMiseChannel, renderPlanChannel, renderWelcomeChannel, stageAnnouncement, stepAnnouncement } from "./broadcast.js";
import {
  AUDIO_MODES,
  TV_STAGES,
  detentAngle,
  isCookStage,
  nextStageId,
  stageFromKey,
  stageIndex,
} from "./channels.js";
import { bindRotaryDial } from "./dials.js";
import {
  COURSES,
  PHASES,
  assignColors,
  combineDateAndTime,
  emptyCheckItem,
  emptyRecipe,
  emptyStep,
  escapeHtml,
  formatClock,
  toTimeInputValue,
} from "./model.js";
import { PASTE_FORMAT_GUIDE, parseRecipeCards, parseRecipes, serializeRecipe } from "./parser.js";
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
  tvStage: "plan",
  audioMode: 0,
  cueAngleIndex: 0,
  timer: { stepId: null, remainingMs: 0, durationMs: 0, running: false, endsAt: 0 },
  parallel: [],
  voice: null,
  staticTimer: null,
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
  const next = TV_STAGES.some((entry) => entry.id === stage) ? stage : "plan";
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
  dials.stage?.refresh();
  dials.cue?.refresh();
  dials.audio?.refresh();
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
}

function renderBroadcast() {
  const timeline = state.timeline;
  if (!state.recipes.length) {
    els.crtContent.innerHTML = renderWelcomeChannel();
    return;
  }
  if (state.tvStage === "plan") {
    els.crtContent.innerHTML = renderPlanChannel(timeline, state.recipes);
    els.crtContent.querySelector("#read-game-plan")?.addEventListener("click", readGamePlan);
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
  });
}

function bindMiseChecks() {
  els.crtContent.querySelectorAll("[data-mise-view]").forEach((button) => {
    button.addEventListener("click", () => {
      state.settings.miseView = button.dataset.miseView;
      persist();
      renderBroadcast();
    });
  });
  els.crtContent.querySelectorAll("input[type=checkbox]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const recipe = findRecipe(checkbox.dataset.recipeId);
      const item = recipe?.[checkbox.dataset.group]?.find((entry) => entry.id === checkbox.dataset.itemId);
      if (item) item.checked = checkbox.checked;
      persist();
      renderBroadcast();
      renderRecipes();
    });
  });
}

function renderPasteCards() {
  els.pasteCards.innerHTML = state.pasteCards
    .map(
      (text, index) => `<article class="paste-card">
        <header>
          <strong>Recipe card ${index + 1}</strong>
          <button type="button" class="btn btn-small btn-ghost" data-remove-paste="${index}">Remove</button>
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
  node.querySelector(".add-ingredient").addEventListener("click", () => addCheckItem(recipe.id, "ingredients"));
  node.querySelector(".add-tool").addEventListener("click", () => addCheckItem(recipe.id, "tools"));
  node.querySelector(".add-prep").addEventListener("click", () => addCheckItem(recipe.id, "prepItems"));
  node.querySelector(".add-step").addEventListener("click", () => {
    findRecipe(recipe.id).steps.push(emptyStep());
    persist();
    render();
  });
  return node;
}

function fillCheckEditor(container, recipe, key) {
  container.innerHTML = "";
  (recipe[key] || []).forEach((item) => {
    const row = document.createElement("div");
    row.className = "check-row";
    row.innerHTML = `<input type="checkbox" ${item.checked ? "checked" : ""} />
      <input type="text" value="${escapeHtml(item.text)}" />
      <button type="button" class="btn btn-small btn-ghost">×</button>`;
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
      recipe[key] = recipe[key].filter((entry) => entry.id !== item.id);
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
      <button type="button" class="btn btn-small btn-ghost">×</button>`;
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
      recipe.steps = recipe.steps.filter((entry) => entry.id !== step.id);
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

function addCheckItem(recipeId, key) {
  findRecipe(recipeId)[key].push(emptyCheckItem(""));
  persist();
  render();
}

function loadMenu(sampleId) {
  state.recipes = assignColors(loadSampleMenu(sampleId));
  state.sampleId = sampleId;
  state.pasteCards = state.recipes.map((recipe) => serializeRecipe(recipe));
  const hint = SAMPLE_MENUS[sampleId]?.serveHint;
  if (hint) state.serveTime = combineDateAndTime(new Date(), hint);
  if (state.serveTime < new Date()) state.serveTime.setDate(state.serveTime.getDate() + 1);
  persist();
  analyzeAndBuild({ announce: true });
}

function analyzeAndBuild({ announce = true } = {}) {
  const pasted = state.pasteCards.map((card) => card.trim()).filter(Boolean);
  if (pasted.length) {
    const parsed = parseRecipeCards(pasted);
    if (!parsed.length) {
      els.parseStatus.textContent = "No recipes found. Paste a title plus ingredients or directions and try again.";
      return;
    }
    state.recipes = assignColors(parsed);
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
  if (state.tvStage === "mise") {
    speakNow(stageAnnouncement("mise", state.timeline, currentEvent()));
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
  const tickSpots = [
    { id: "plan", left: 80.4, top: 18.4 },
    { id: "mise", left: 80.6, top: 13.2 },
    { id: "prep", left: 83.6, top: 9.4 },
    { id: "preheat", left: 87.6, top: 8.8 },
    { id: "assembly", left: 92.0, top: 9.4 },
    { id: "cook", left: 94.4, top: 13.4 },
    { id: "rest", left: 94.2, top: 18.4 },
  ];
  els.stageTicks.innerHTML = tickSpots
    .map((spot) => {
      const stage = TV_STAGES.find((entry) => entry.id === spot.id);
      return `<button type="button" class="stage-tick" data-stage="${stage.id}" style="left:${spot.left}%;top:${spot.top}%;">${stage.label}</button>`;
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

function bind() {
  els.openPaste.addEventListener("click", () => els.pasteDeck.scrollIntoView({ behavior: "smooth" }));
  els.loadSunday.addEventListener("click", () => loadMenu("sundayRoast"));
  els.loadItalian.addEventListener("click", () => loadMenu("weeknightItalian"));
  els.voiceoverToggle.addEventListener("click", toggleVoiceover);
  els.addPasteCard.addEventListener("click", () => {
    state.pasteCards.push("");
    renderPasteCards();
  });
  els.analyzePlan.addEventListener("click", () => analyzeAndBuild());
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
    "recipe-count",
    "add-recipe",
    "clear-all",
    "menu-summary",
    "recipe-cards",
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
    state.tvStage = saved.settings?.tvStage || "plan";
    const audioId = saved.settings?.audioMode;
    state.audioMode = Math.max(0, AUDIO_MODES.findIndex((mode) => mode.id === audioId));
    if (saved.serveTime) state.serveTime = new Date(saved.serveTime);
    state.pasteCards = state.recipes.map((recipe) => serializeRecipe(recipe));
  }
  els.formatGuide.textContent = PASTE_FORMAT_GUIDE;
  if (!ttsSupported()) els.voiceStatus.textContent = "Speech synthesis is not available in this browser.";
  else els.voiceStatus.textContent = `Voiceover ready with ${currentVoiceName()}. Shortcuts: 1–7 stages, Space or Right Arrow next, Left Arrow back, R repeat.`;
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
