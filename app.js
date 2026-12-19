import { playChime, unlockAudio } from "./audio.js";
import {
  COURSES,
  PHASES,
  allMiseCounts,
  assignColors,
  combineDateAndTime,
  emptyCheckItem,
  emptyRecipe,
  emptyStep,
  escapeHtml,
  formatClock,
  formatDuration,
  formatTimer,
  miseCounts,
  toTimeInputValue,
} from "./model.js";
import { PASTE_FORMAT_GUIDE, parseRecipes } from "./parser.js";
import { SAMPLE_MENUS, loadSampleMenu } from "./samples.js";
import { createVoiceController, recognitionSupported, speak, stopSpeaking, ttsSupported } from "./speech.js";
import { DEFAULT_SETTINGS, loadState, saveState } from "./storage.js";
import { renderStageGraphic, snapshotAllDishes, STAGES } from "./stage-graphics.js";
import { computeTimeline, earliestServeTime } from "./timeline.js";

const state = {
  recipes: [],
  serveTime: defaultServeTime(),
  settings: { ...DEFAULT_SETTINGS },
  sampleId: null,
  view: "recipes",
  timeline: null,
  cookIndex: 0,
  timer: {
    stepId: null,
    remainingMs: 0,
    durationMs: 0,
    running: false,
    endsAt: 0,
  },
  parallel: [],
  wakeLock: null,
  voice: null,
  ingredientsOpen: false,
  showGreeted: false,
  viewStage: "prep",
};

const els = {};

function defaultServeTime() {
  const date = new Date();
  date.setMinutes(date.getMinutes() + 90, 0, 0);
  return date;
}

function persist() {
  saveState({
    recipes: state.recipes,
    serveTime: state.serveTime.toISOString(),
    settings: state.settings,
    sampleId: state.sampleId,
  });
}

function refreshTimeline() {
  state.timeline = computeTimeline(state.recipes, state.serveTime, new Date());
  return state.timeline;
}

function setView(view) {
  state.view = view;
  document.body.classList.toggle("kitchen-mode", view === "kitchen");
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("is-active", tab.dataset.view === view);
  });
  document.querySelectorAll(".view").forEach((section) => {
    section.classList.toggle("is-active", section.id === `view-${view}`);
  });
  window.scrollTo(0, 0);
  if (view === "timeline" || view === "mise" || view === "kitchen") refreshTimeline();
  render();
  if (view === "kitchen") enterKitchen();
  else exitKitchenSoft();
}

function render() {
  renderRecipes();
  renderMise();
  renderTimeline();
  renderKitchen();
}

function renderRecipes() {
  els.menuSummary.textContent = state.recipes.length
    ? `${state.recipes.length} dish${state.recipes.length === 1 ? "" : "es"}`
    : "No recipes yet";

  els.menuGlance.innerHTML = state.recipes.length
    ? state.recipes
        .map((recipe) => {
          const mise = miseCounts(recipe);
          return `<div class="glance-item">
            <strong><span class="dish-dot" style="background:${escapeHtml(recipe.color)}"></span> ${escapeHtml(recipe.name)}</strong>
            <div class="muted">${escapeHtml(recipe.course)} · ${recipe.steps.length} steps · mise ${mise.checked}/${mise.total}</div>
          </div>`;
        })
        .join("")
    : `<p class="muted">Load a sample dinner or paste recipes to begin.</p>`;

  els.recipeCards.innerHTML = "";
  state.recipes.forEach((recipe, index) => {
    els.recipeCards.appendChild(buildRecipeCard(recipe, index));
  });
}

function buildRecipeCard(recipe, index) {
  const node = els.recipeTemplate.content.firstElementChild.cloneNode(true);
  node.dataset.recipeId = recipe.id;
  node.style.borderTop = `5px solid ${recipe.color}`;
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
  node.querySelector(".add-ingredient").addEventListener("click", () => addCheckItem(recipe.id, "ingredients"));
  node.querySelector(".add-tool").addEventListener("click", () => addCheckItem(recipe.id, "tools"));
  node.querySelector(".add-prep").addEventListener("click", () => addCheckItem(recipe.id, "prepItems"));
  node.querySelector(".add-step").addEventListener("click", () => {
    const target = findRecipe(recipe.id);
    target.steps.push(emptyStep());
    persist();
    render();
  });
  node.dataset.index = String(index);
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
      renderMise();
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

function renderMise() {
  const counts = allMiseCounts(state.recipes);
  const pct = counts.total ? Math.round((counts.checked / counts.total) * 100) : 0;
  els.miseProgressLabel.textContent = `${counts.checked} / ${counts.total}`;
  els.miseProgressBar.style.width = `${pct}%`;
  const timeline = state.timeline || refreshTimeline();
  els.miseDeadline.textContent = state.recipes.length
    ? `Finish mise before heat starts at ${formatClock(timeline.miseDeadline)}. ${counts.remaining} item${counts.remaining === 1 ? "" : "s"} still open.`
    : "Load a menu to see when heat starts.";

  document.querySelectorAll("[data-mise-view]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.miseView === state.settings.miseView);
  });

  if (!state.recipes.length) {
    els.miseBoard.innerHTML = `<p class="muted">No mise items yet. Load a sample menu or add recipe cards.</p>`;
    return;
  }

  if (state.settings.miseView === "perdish") {
    els.miseBoard.innerHTML = state.recipes.map((recipe) => dishMiseHtml(recipe)).join("");
  } else {
    els.miseBoard.innerHTML = consolidatedMiseHtml();
  }

  els.miseBoard.querySelectorAll("input[type=checkbox]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const recipe = findRecipe(checkbox.dataset.recipeId);
      const item = recipe?.[checkbox.dataset.group]?.find((entry) => entry.id === checkbox.dataset.itemId);
      if (item) item.checked = checkbox.checked;
      persist();
      renderMise();
      renderRecipes();
      renderKitchen();
    });
  });
}

function dishMiseHtml(recipe) {
  const counts = miseCounts(recipe);
  return `<article class="dish-mise panel">
    <h3><span class="dish-dot" style="background:${escapeHtml(recipe.color)}"></span> ${escapeHtml(recipe.name)} <span class="muted">${counts.checked}/${counts.total}</span></h3>
    <div class="mise-columns">
      ${miseGroupHtml(recipe, "ingredients", "Ingredients")}
      ${miseGroupHtml(recipe, "tools", "Tools")}
      ${miseGroupHtml(recipe, "prepItems", "Prep items")}
    </div>
  </article>`;
}

function consolidatedMiseHtml() {
  const groups = [
    ["ingredients", "All ingredients"],
    ["tools", "All tools"],
    ["prepItems", "All prep items"],
  ];
  return `<div class="mise-columns">${groups
    .map(([key, label]) => {
      const rows = state.recipes.flatMap((recipe) =>
        (recipe[key] || [])
          .filter((item) => item.text?.trim())
          .map((item) => miseItemHtml(recipe, key, item))
      );
      return `<section class="mise-group"><h4>${label}</h4>${rows.join("") || `<p class="muted">None listed</p>`}</section>`;
    })
    .join("")}</div>`;
}

function miseGroupHtml(recipe, key, label) {
  const rows = (recipe[key] || []).filter((item) => item.text?.trim()).map((item) => miseItemHtml(recipe, key, item));
  return `<section class="mise-group"><h4>${label}</h4>${rows.join("") || `<p class="muted">None listed</p>`}</section>`;
}

function miseItemHtml(recipe, key, item) {
  return `<label class="mise-item ${item.checked ? "checked" : ""}">
    <input type="checkbox" data-recipe-id="${recipe.id}" data-group="${key}" data-item-id="${item.id}" ${item.checked ? "checked" : ""} />
    <span><strong>${escapeHtml(item.text)}</strong><br /><span class="muted">${escapeHtml(recipe.name)}</span></span>
  </label>`;
}

function renderTimeline() {
  const timeline = state.timeline || refreshTimeline();
  els.serveTime.value = toTimeInputValue(state.serveTime);

  els.timelineWarnings.innerHTML = "";
  if (!state.recipes.length) {
    els.timelineWarnings.innerHTML = `<div class="warning">Add recipes to compute a synchronized timeline.</div>`;
  } else if (!timeline.warnings.length) {
    els.timelineWarnings.innerHTML = `<div class="warning ok">All dishes finish together at ${formatClock(timeline.serveTime)}. ${escapeHtml(timeline.firstDish?.recipeName || "A dish")} starts first at ${formatClock(timeline.mealStart)}.</div>`;
  } else {
    els.timelineWarnings.innerHTML = timeline.warnings
      .map((warning) => {
        const shift =
          warning.type === "past" || warning.type === "soon"
            ? `<button type="button" class="btn btn-small" id="shift-earliest">Shift to earliest feasible serve time</button>`
            : "";
        return `<div class="warning">${escapeHtml(warning.message)}${shift}</div>`;
      })
      .join("");
    els.timelineWarnings.querySelector("#shift-earliest")?.addEventListener("click", () => applyPreset("earliest"));
  }

  els.timelineStats.innerHTML = state.recipes.length
    ? `
      <div class="stat-card"><span class="muted">Starts first</span><strong>${escapeHtml(timeline.firstDish?.recipeName || "—")}</strong></div>
      <div class="stat-card"><span class="muted">Meal start</span><strong>${formatClock(timeline.mealStart)}</strong></div>
      <div class="stat-card"><span class="muted">Total duration</span><strong>${formatDuration(timeline.mealDurationMinutes)}</strong></div>
      <div class="stat-card"><span class="muted">Mise deadline</span><strong>${formatClock(timeline.miseDeadline)}</strong></div>`
    : "";

  els.timelineList.innerHTML = timeline.events
    .map(
      (event, index) => `<li class="timeline-item">
        <div class="cue-number">${String(index + 1).padStart(2, "0")}</div>
        <div><strong>${formatClock(event.start)}</strong><div class="muted">${formatClock(event.end)}</div></div>
        <div>
          <span class="dish-badge" style="background:${escapeHtml(event.color)};color:white">${escapeHtml(event.recipeName)}</span>
          <span class="phase-badge phase-${event.phase}">${event.phase}</span>
          <span class="effort-badge">${event.active ? "Hands-on" : "Unattended"}</span>
          <p>${escapeHtml(event.instruction)} · ${formatDuration(event.durationMinutes)}</p>
        </div>
      </li>`
    )
    .join("") || `<li class="timeline-item">Load a menu to print the run of show.</li>`;
}

function renderKitchen() {
  const timeline = state.timeline || refreshTimeline();
  els.kitchenNow.textContent = formatClock(new Date());
  els.kitchenServe.textContent = formatClock(state.serveTime);
  const mise = allMiseCounts(state.recipes);
  els.kitchenMise.textContent = `${mise.checked}/${mise.total}`;

  const hasCook = timeline.events.length > 0;
  els.kitchenEmpty.hidden = hasCook;
  els.kitchenStage.hidden = !hasCook;
  if (!hasCook) return;

  const event = timeline.events[state.cookIndex] || timeline.events[0];
  const total = timeline.events.length;
  els.kitchenProgressBar.style.width = `${((state.cookIndex + 1) / total) * 100}%`;
  els.kitchenProgressLabel.textContent = `Step ${state.cookIndex + 1} of ${total} · ${event.recipeName}`;
  els.cookDishBadge.textContent = event.recipeName;
  els.cookDishBadge.style.background = event.color;
  els.cookDishBadge.style.color = "white";
  state.viewStage = event.phase;
  els.cookPhaseBadge.textContent = event.phase.toUpperCase();
  els.cookPhaseBadge.className = `phase-badge phase-${event.phase}`;
  els.cookEffortBadge.textContent = event.active ? "Hands-on" : "Unattended";
  els.cookStepTime.textContent = `${formatClock(event.start)} – ${formatClock(event.end)} · ${formatDuration(event.durationMinutes)}`;
  els.cookStepText.textContent = event.instruction;
  els.ttsToggle.textContent = state.settings.ttsEnabled ? "TTS" : "MUTE";
  els.voiceToggle.textContent = state.settings.voiceEnabled ? "LIVE" : "MIC";
  els.wakeToggle.textContent = state.settings.wakeLock ? "LIT" : "LAMP";
  els.timerPause.textContent = state.timer.running ? "Pause" : "Resume";
  const hold = document.getElementById("tv-timer-pause");
  if (hold) hold.textContent = state.timer.running ? "HOLD" : "ROLL";
  renderStagePills(event.phase);
  const liveNow = new Date();
  const graphicTime = liveNow > event.start && liveNow < event.end ? liveNow : event.start;
  els.stageGraphic.innerHTML = renderStageGraphic(timeline, event.phase, graphicTime);
  renderDishStatus(timeline, event);
  els.timerDigits.textContent = formatTimer(state.timer.remainingMs);
  const timerPct = state.timer.durationMs
    ? Math.max(0, 100 - (state.timer.remainingMs / state.timer.durationMs) * 100)
    : 0;
  els.timerBar.style.width = `${timerPct}%`;

  const recipe = findRecipe(event.recipeId);
  els.cookIngredients.hidden = !state.ingredientsOpen;
  els.toggleIngredients.textContent = state.ingredientsOpen ? "Hide mise for this dish" : "Show mise for this dish";
  if (recipe) {
    const groups = [
      ["ingredients", "Ingredients"],
      ["tools", "Tools"],
      ["prepItems", "Prep"],
    ];
    els.cookIngredients.innerHTML = groups
      .map(([key, label]) => {
        const rows = (recipe[key] || [])
          .filter((item) => item.text?.trim())
          .map(
            (item) => `<label><input type="checkbox" data-recipe-id="${recipe.id}" data-group="${key}" data-item-id="${item.id}" ${item.checked ? "checked" : ""} /> ${escapeHtml(item.text)} <span class="muted">${label}</span></label>`
          )
          .join("");
        return rows;
      })
      .join("");
    els.cookIngredients.querySelectorAll("input").forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        const item = recipe[checkbox.dataset.group].find((entry) => entry.id === checkbox.dataset.itemId);
        if (item) item.checked = checkbox.checked;
        persist();
        renderKitchen();
        renderMise();
      });
    });
  }

  renderParallel();
  els.upcomingSteps.innerHTML = timeline.events
    .slice(state.cookIndex + 1, state.cookIndex + 6)
    .map((step) => `<li><strong>${formatClock(step.start)}</strong> · ${escapeHtml(step.recipeName)} · ${step.phase} — ${escapeHtml(step.instruction)}</li>`)
    .join("") || "<li>Last step. Plate and serve.</li>";
}

function renderStagePills(activeStage) {
  els.stagePills.innerHTML = STAGES.map(
    (stage) => `<button type="button" class="stage-pill ${stage.id === activeStage ? "is-active" : ""}" data-stage="${stage.id}">${stage.label}</button>`
  ).join("");
  els.stagePills.querySelectorAll("[data-stage]").forEach((button) => {
    button.addEventListener("click", () => jumpToStage(button.dataset.stage));
  });
}

function renderDishStatus(timeline, event) {
  const snapshots = snapshotAllDishes(timeline, event.phase, event.start);
  els.dishStatusStrip.innerHTML = snapshots
    .map((item) => {
      const live = timeline.events.find(
        (step) => step.recipeId === item.dish.recipeId && step.start <= event.start && event.start < step.end
      );
      return `<article class="dish-bug" style="border-left-color:${escapeHtml(item.dish.color)}">
        <span>${escapeHtml(item.dish.recipeName)}</span>
        <strong>${live ? live.phase.toUpperCase() : item.status.toUpperCase()}</strong>
        <div>${escapeHtml(live ? live.instruction : item.label)}</div>
      </article>`;
    })
    .join("");
}

function jumpToStage(stage) {
  const timeline = state.timeline || refreshTimeline();
  const index = timeline.events.findIndex((event) => event.phase === stage);
  if (index < 0) return;
  state.cookIndex = index;
  startTimerFor(timeline.events[index]);
  narrateCurrent();
  renderKitchen();
}

function renderParallel() {
  const now = Date.now();
  const cards = state.parallel
    .map((timer) => {
      const remaining = timer.running ? timer.endsAt - now : timer.remainingMs;
      return `<article class="parallel-card">
        <span>${escapeHtml(timer.recipeName)} · ${timer.phase}</span>
        <strong>${formatTimer(remaining)}</strong>
        <div class="muted">${escapeHtml(timer.instruction)}</div>
      </article>`;
    })
    .join("");
  els.parallelTimers.innerHTML = cards || `<p class="muted">No other unattended timers running.</p>`;
}

function findRecipe(id) {
  return state.recipes.find((recipe) => recipe.id === id);
}

function updateRecipe(id, patch) {
  const recipe = findRecipe(id);
  if (!recipe) return;
  Object.assign(recipe, patch);
  persist();
}

function addCheckItem(recipeId, key) {
  findRecipe(recipeId)[key].push(emptyCheckItem(""));
  persist();
  render();
}

function loadMenu(sampleId) {
  state.recipes = assignColors(loadSampleMenu(sampleId));
  state.sampleId = sampleId;
  const hint = SAMPLE_MENUS[sampleId]?.serveHint;
  if (hint) state.serveTime = combineDateAndTime(new Date(), hint);
  if (state.serveTime < new Date()) state.serveTime.setDate(state.serveTime.getDate() + 1);
  persist();
  refreshTimeline();
  render();
}

function applyPreset(preset) {
  refreshTimeline();
  if (preset === "earliest") {
    state.serveTime = earliestServeTime(state.recipes, new Date());
  } else {
    const minutes = Number(preset);
    state.serveTime = new Date(Date.now() + minutes * 60000);
  }
  persist();
  refreshTimeline();
  render();
}

function currentEvent() {
  return state.timeline?.events?.[state.cookIndex] || null;
}

function narrateCurrent() {
  const event = currentEvent();
  if (!event) return;
  const effort = event.active ? "hands-on" : "unattended";
  speak(
    `Iron Master Chef. ${event.recipeName}. ${event.phase} stage. ${event.instruction}. ${formatDuration(event.durationMinutes)}. ${effort}.`,
    { rate: state.settings.speechRate, enabled: state.settings.ttsEnabled }
  );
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
      speak("Timer done.", { rate: state.settings.speechRate, enabled: state.settings.ttsEnabled });
    }
  }
  state.parallel.forEach((timer) => {
    if (!timer.running) return;
    timer.remainingMs = timer.endsAt - now;
    if (timer.remainingMs <= 0) {
      timer.remainingMs = 0;
      timer.running = false;
      playChime();
      speak(`${timer.recipeName} timer done.`, { rate: state.settings.speechRate, enabled: state.settings.ttsEnabled });
    }
  });
  if (state.view === "kitchen") {
    els.timerDigits.textContent = formatTimer(state.timer.remainingMs);
    const pct = state.timer.durationMs ? Math.max(0, 100 - (state.timer.remainingMs / state.timer.durationMs) * 100) : 0;
    els.timerBar.style.width = `${pct}%`;
    els.kitchenNow.textContent = formatClock(new Date());
    renderParallel();
  }
}

function parkPassiveTimer() {
  const event = currentEvent();
  if (!event || event.active || !state.timer.running) return;
  state.parallel.push({
    ...state.timer,
    recipeName: event.recipeName,
    instruction: event.instruction,
    phase: event.phase,
  });
}

function goNext() {
  if (!state.timeline?.events.length) return;
  parkPassiveTimer();
  if (state.cookIndex < state.timeline.events.length - 1) {
    state.cookIndex += 1;
    startTimerFor(currentEvent());
    narrateCurrent();
    renderKitchen();
  } else {
    speak("Iron Master Chef. All cues complete. Time to serve.", { rate: state.settings.speechRate, enabled: state.settings.ttsEnabled });
  }
}

function goBack() {
  if (state.cookIndex > 0) {
    state.cookIndex -= 1;
    startTimerFor(currentEvent());
    narrateCurrent();
    renderKitchen();
  }
}

function enterKitchen() {
  unlockAudio();
  refreshTimeline();
  if (state.timeline.events.length && !state.timer.stepId) {
    state.cookIndex = 0;
    startTimerFor(state.timeline.events[0]);
    if (!state.showGreeted) {
      speak("Welcome to Iron Master Chef. The kitchen broadcast is live.", {
        rate: state.settings.speechRate,
        enabled: state.settings.ttsEnabled,
      });
      state.showGreeted = true;
      setTimeout(() => narrateCurrent(), 2200);
    } else {
      narrateCurrent();
    }
  }
  if (state.settings.wakeLock) requestWakeLock();
  renderKitchen();
}

function exitKitchenSoft() {
  stopSpeaking();
}

async function requestWakeLock() {
  if (!("wakeLock" in navigator)) {
    els.voiceStatus.textContent = "Screen Wake Lock is not supported in this browser. Keep the device awake manually.";
    return;
  }
  try {
    state.wakeLock = await navigator.wakeLock.request("screen");
    state.settings.wakeLock = true;
    persist();
  } catch {
    els.voiceStatus.textContent = "Wake Lock could not be started. The browser may require a tap or a secure context.";
  }
}

async function releaseWakeLock() {
  try {
    await state.wakeLock?.release();
  } catch {
    /* ignore */
  }
  state.wakeLock = null;
  state.settings.wakeLock = false;
  persist();
}

function handleVoiceCommand(command) {
  if (command === "next") goNext();
  if (command === "back") goBack();
  if (command === "repeat") narrateCurrent();
  if (command === "pause" && state.timer.running) togglePause();
  if (command === "resume" && !state.timer.running) togglePause();
  if (command === "time") {
    speak(`Iron Master Chef. It is ${formatClock(new Date())}. Target serve time is ${formatClock(state.serveTime)}.`, {
      rate: state.settings.speechRate,
      enabled: true,
    });
  }
}

function togglePause() {
  if (state.timer.running) {
    state.timer.remainingMs = state.timer.endsAt - Date.now();
    state.timer.running = false;
  } else if (state.timer.remainingMs > 0) {
    state.timer.endsAt = Date.now() + state.timer.remainingMs;
    state.timer.running = true;
  }
  renderKitchen();
}

function bind() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => setView(tab.dataset.view));
  });
  els.loadSunday.addEventListener("click", () => loadMenu("sundayRoast"));
  els.loadItalian.addEventListener("click", () => loadMenu("weeknightItalian"));
  els.addRecipe.addEventListener("click", () => {
    state.recipes = assignColors([...state.recipes, emptyRecipe({ name: `Recipe ${state.recipes.length + 1}` })]);
    persist();
    render();
  });
  els.clearAll.addEventListener("click", () => {
    state.recipes = [];
    state.sampleId = null;
    persist();
    render();
  });
  els.toggleGuide.addEventListener("click", () => {
    els.formatGuide.hidden = !els.formatGuide.hidden;
  });
  els.parsePaste.addEventListener("click", () => {
    const parsed = parseRecipes(els.pasteInput.value);
    if (!parsed.length) {
      els.parseStatus.textContent = "No recipes found. Check the format guide and try again.";
      return;
    }
    state.recipes = assignColors(parsed);
    state.sampleId = null;
    els.parseStatus.textContent = `Parsed ${parsed.length} recipe${parsed.length === 1 ? "" : "s"}.`;
    persist();
    refreshTimeline();
    render();
  });
  els.serveTime.addEventListener("change", () => {
    state.serveTime = combineDateAndTime(new Date(), els.serveTime.value);
    if (state.serveTime < new Date(Date.now() - 12 * 3600000)) {
      state.serveTime.setDate(state.serveTime.getDate() + 1);
    }
    persist();
    refreshTimeline();
    render();
  });
  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
  });
  document.querySelectorAll("[data-mise-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.miseView = btn.dataset.miseView;
      persist();
      renderMise();
    });
  });
  els.miseCheckAll.addEventListener("click", () => setAllMise(true));
  els.miseUncheckAll.addEventListener("click", () => setAllMise(false));
  els.startCookFromTimeline.addEventListener("click", () => setView("kitchen"));
  els.kitchenGotoRecipes.addEventListener("click", () => setView("recipes"));
  els.exitKitchen.addEventListener("click", () => setView("timeline"));
  els.cookNext.addEventListener("click", goNext);
  els.cookBack.addEventListener("click", goBack);
  els.cookRepeat.addEventListener("click", narrateCurrent);
  els.timerPause.addEventListener("click", togglePause);
  document.getElementById("tv-timer-pause")?.addEventListener("click", togglePause);
  els.timerPlus1.addEventListener("click", () => addTimerMinutes(1));
  els.timerPlus5.addEventListener("click", () => addTimerMinutes(5));
  els.timerReset.addEventListener("click", () => {
    const event = currentEvent();
    if (event) startTimerFor(event);
    renderKitchen();
  });
  els.toggleIngredients.addEventListener("click", () => {
    state.ingredientsOpen = !state.ingredientsOpen;
    renderKitchen();
  });
  els.ttsToggle.addEventListener("click", () => {
    state.settings.ttsEnabled = !state.settings.ttsEnabled;
    if (!state.settings.ttsEnabled) stopSpeaking();
    persist();
    renderKitchen();
  });
  els.speechRate.addEventListener("input", () => {
    state.settings.speechRate = Number(els.speechRate.value);
    persist();
  });
  els.voiceToggle.addEventListener("click", toggleVoice);
  els.wakeToggle.addEventListener("click", async () => {
    if (state.settings.wakeLock) await releaseWakeLock();
    else await requestWakeLock();
    renderKitchen();
  });

  document.addEventListener("keydown", (event) => {
    if (state.view !== "kitchen") return;
    if (event.target.matches("input, textarea, select")) return;
    if (event.code === "Space" || event.code === "ArrowRight") {
      event.preventDefault();
      goNext();
    } else if (event.code === "ArrowLeft") {
      event.preventDefault();
      goBack();
    } else if (event.key.toLowerCase() === "r") {
      narrateCurrent();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.settings.wakeLock && state.view === "kitchen") {
      requestWakeLock();
    }
  });
}

function addTimerMinutes(minutes) {
  const extra = minutes * 60000;
  state.timer.remainingMs += extra;
  state.timer.durationMs += extra;
  if (state.timer.running) state.timer.endsAt += extra;
  renderKitchen();
}

function setAllMise(checked) {
  state.recipes.forEach((recipe) => {
    ["ingredients", "tools", "prepItems"].forEach((key) => {
      (recipe[key] || []).forEach((item) => {
        item.checked = checked;
      });
    });
  });
  persist();
  render();
}

function toggleVoice() {
  if (!recognitionSupported()) {
    els.voiceStatus.textContent =
      "This browser does not support Web Speech Recognition. Use the giant Next button or Space / Right Arrow instead.";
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
  renderKitchen();
}

function cacheEls() {
  const ids = [
    "menu-summary",
    "menu-glance",
    "recipe-cards",
    "format-guide",
    "paste-input",
    "parse-status",
    "toggle-guide",
    "parse-paste",
    "load-sunday",
    "load-italian",
    "add-recipe",
    "clear-all",
    "mise-progress-label",
    "mise-progress-bar",
    "mise-deadline",
    "mise-board",
    "mise-check-all",
    "mise-uncheck-all",
    "serve-time",
    "timeline-warnings",
    "timeline-stats",
    "timeline-list",
    "stage-pills",
    "stage-graphic",
    "dish-status-strip",
    "start-cook-from-timeline",
    "kitchen-now",
    "kitchen-serve",
    "kitchen-mise",
    "kitchen-progress-bar",
    "kitchen-progress-label",
    "kitchen-empty",
    "kitchen-stage",
    "kitchen-goto-recipes",
    "cook-dish-badge",
    "cook-phase-badge",
    "cook-effort-badge",
    "cook-step-time",
    "cook-step-text",
    "toggle-ingredients",
    "cook-ingredients",
    "timer-digits",
    "timer-bar",
    "timer-pause",
    "timer-plus1",
    "timer-plus5",
    "timer-reset",
    "parallel-timers",
    "upcoming-steps",
    "cook-back",
    "cook-next",
    "cook-repeat",
    "tts-toggle",
    "speech-rate",
    "voice-toggle",
    "wake-toggle",
    "exit-kitchen",
    "voice-status",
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
    if (saved.serveTime) state.serveTime = new Date(saved.serveTime);
  }
  els.formatGuide.textContent = PASTE_FORMAT_GUIDE;
  els.speechRate.value = String(state.settings.speechRate || 1);
  if (!ttsSupported()) els.ttsToggle.title = "Speech synthesis is not available in this browser.";
  if (!recognitionSupported()) {
    els.voiceStatus.textContent =
      "Hands-free voice needs Web Speech Recognition. The television knobs and keyboard shortcuts still work.";
  }
}

function init() {
  cacheEls();
  restore();
  bind();
  refreshTimeline();
  render();
  setInterval(tickTimers, 250);
}

init();
