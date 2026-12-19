/** CRT channel renderers for the integrated multi-dish broadcast. */

import { allMiseCounts, escapeHtml, formatClock, formatDuration, formatTimer, miseCounts } from "./model.js";
import { renderStageGraphic } from "./stage-graphics.js";
import { stageById } from "./channels.js";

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

export function renderPlanChannel(timeline, recipes) {
  if (!recipes.length) {
    return `<div class="channel-empty">
      <p class="channel-kicker">CHANNEL 1 · PLAN</p>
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

  return `<div class="channel-plan">
    <header class="channel-head">
      <div>
        <p class="channel-kicker">CHANNEL 1 · GAME PLAN</p>
        <h2>All dishes, one serve time</h2>
      </div>
      <button type="button" class="crt-btn crt-btn-hot" id="read-game-plan">Read Game Plan</button>
    </header>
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
  return `<label class="crt-check ${item.checked ? "checked" : ""}">
    <input type="checkbox" data-recipe-id="${recipe.id}" data-group="${key}" data-item-id="${item.id}" ${item.checked ? "checked" : ""} />
    <span><strong>${escapeHtml(item.text)}</strong> <em>${escapeHtml(recipe.name)}</em></span>
  </label>`;
}

export function renderMiseChannel(recipes, miseView = "consolidated") {
  const counts = allMiseCounts(recipes);
  const pct = counts.total ? Math.round((counts.checked / counts.total) * 100) : 0;
  if (!recipes.length) {
    return `<div class="channel-empty"><p class="channel-kicker">CHANNEL 2 · MISE</p><h2>Mise en place</h2><p>Build a game plan to light the checklist.</p></div>`;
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
        <p class="channel-kicker">CHANNEL 2 · MISE EN PLACE</p>
        <h2>${counts.checked} / ${counts.total} ready · ${pct}%</h2>
      </div>
      <div class="channel-actions">
        <button type="button" class="crt-btn" data-mise-view="consolidated">All dishes</button>
        <button type="button" class="crt-btn" data-mise-view="perdish">Per dish</button>
      </div>
    </header>
    <div class="crt-progress"><div style="width:${pct}%"></div></div>
    <div class="mise-board ${miseView}">${body}</div>
  </div>`;
}

export function renderCookChannel({ timeline, stage, event, cookIndex, timer, upcoming }) {
  const cueTime = event?.start || new Date();
  const graphic = renderStageGraphic(timeline, stage, cueTime, event?.recipeId);
  const upNext = (upcoming || [])
    .map((step) => `<li><strong>${formatClock(step.start)}</strong> ${escapeHtml(step.recipeName)} · ${escapeHtml(step.instruction)}</li>`)
    .join("") || "<li>Last cue. Plate and serve.</li>";
  const stageMeta = stageById(stage);

  return `<div class="channel-cook">
    <header class="channel-head">
      <div>
        <p class="channel-kicker">CHANNEL ${stageMeta.key} · ${escapeHtml(stageMeta.label)}</p>
        <h2>${escapeHtml(event?.recipeName || stageMeta.title)}</h2>
      </div>
      <p class="cue-count">Cue ${(cookIndex || 0) + 1} / ${timeline.events.length}</p>
    </header>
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
    <p>Paste recipe cards below, load a sample dinner, then Analyze and Build Game Plan. The stage dial tunes every channel.</p>
  </div>`;
}
