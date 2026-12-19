/** Custom SVG broadcast stage graphics that integrate every dish at once. */

import { escapeHtml, formatClock } from "./model.js";
import { TV_STAGES } from "./channels.js";

export const STAGES = TV_STAGES.filter((stage) => !["plan", "mise"].includes(stage.id)).map((stage) => ({
  id: stage.id,
  label: stage.label,
  short: stage.label,
}));

function dishSteps(dish, stage) {
  return (dish.steps || []).filter((step) => step.phase === stage);
}

export function snapshotDishStage(dish, stage, cueTime) {
  const steps = dishSteps(dish, stage);
  if (!steps.length) {
    return { status: "none", progress: 0, label: "Standing by", step: null };
  }
  const t = cueTime.getTime();
  const active = steps.find((step) => step.start.getTime() <= t && t < step.end.getTime());
  if (active) {
    const span = Math.max(1, active.end.getTime() - active.start.getTime());
    const progress = Math.min(1, Math.max(0, (t - active.start.getTime()) / span));
    return { status: "active", progress, label: active.instruction, step: active };
  }
  if (steps.every((step) => step.end.getTime() <= t)) {
    return { status: "done", progress: 1, label: "Stage complete", step: steps[steps.length - 1] };
  }
  const next = steps.find((step) => step.start.getTime() > t) || steps[0];
  return { status: "waiting", progress: 0, label: `Starts ${formatClock(next.start)}`, step: next };
}

export function snapshotAllDishes(timeline, stage, cueTime) {
  return (timeline.dishes || []).map((dish) => ({
    dish,
    ...snapshotDishStage(dish, stage, cueTime),
  }));
}

function statusWord(status, live) {
  if (live && status === "active") return "LIVE";
  if (status === "active") return "RUNNING";
  if (status === "done") return "DONE";
  if (status === "waiting") return "HOLD";
  return "N/A";
}

function stationIcon(stage, item) {
  const color = item.dish.color;
  if (stage === "preheat") {
    return `<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="18" y="8" width="84" height="52" rx="8" fill="#241910" stroke="${color}" stroke-width="4"/><rect x="28" y="18" width="64" height="8" fill="#ffb347"/><rect x="28" y="32" width="64" height="8" fill="#ffb347" opacity="0.6"/><circle cx="60" cy="70" r="8" fill="#1a120c" stroke="${color}" stroke-width="3"/></svg>`;
  }
  if (stage === "assembly") {
    return `<svg viewBox="0 0 120 80" aria-hidden="true"><ellipse cx="60" cy="34" rx="40" ry="20" fill="#d8c3a0" stroke="${color}" stroke-width="4"/><rect x="28" y="54" width="64" height="12" rx="3" fill="#8a5a32"/></svg>`;
  }
  if (stage === "cook") {
    const oven = Boolean(item.step?.usesOven || item.dish.ovenWindow);
    return oven
      ? `<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="22" y="8" width="76" height="52" rx="8" fill="#241910" stroke="${color}" stroke-width="4"/><ellipse cx="60" cy="34" rx="22" ry="10" fill="${color}"/><circle cx="60" cy="70" r="8" fill="none" stroke="${color}" stroke-width="4" stroke-dasharray="${Math.max(2, item.progress * 50)} 50"/></svg>`
      : `<svg viewBox="0 0 120 80" aria-hidden="true"><ellipse cx="60" cy="36" rx="34" ry="14" fill="#1a120c" stroke="${color}" stroke-width="4"/><ellipse cx="60" cy="34" rx="20" ry="8" fill="${item.status === "active" ? "#c4511a" : "#3a2a20"}"/><circle cx="60" cy="68" r="8" fill="none" stroke="${color}" stroke-width="4" stroke-dasharray="${Math.max(2, item.progress * 50)} 50"/></svg>`;
  }
  if (stage === "rest") {
    return `<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="18" y="28" width="84" height="36" rx="10" fill="#3d2a1c" stroke="${color}" stroke-width="4"/><path d="M30 28 Q60 8 90 28" fill="none" stroke="#efe2c8" stroke-width="3"/></svg>`;
  }
  return `<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="16" y="28" width="88" height="36" rx="8" fill="#c4a574" stroke="${color}" stroke-width="4"/><ellipse cx="60" cy="22" rx="28" ry="12" fill="#efe2c8" stroke="#efe2c8" stroke-width="3"/></svg>`;
}

export function renderStageGraphic(timeline, stage, cueTime, liveRecipeId = null) {
  const items = snapshotAllDishes(timeline, stage, cueTime);
  const stageMeta = TV_STAGES.find((entry) => entry.id === stage) || TV_STAGES[2];
  const cards = items
    .map((item) => {
      const live = liveRecipeId ? item.dish.recipeId === liveRecipeId : item.status === "active";
      const word = statusWord(item.status, live);
      return `<article class="station-card status-${item.status} ${live ? "is-live" : ""}" style="border-color:${escapeHtml(item.dish.color)}">
        ${stationIcon(stage, item)}
        <strong>${escapeHtml(item.dish.recipeName)}</strong>
        <span>${word}${item.status === "active" || stage === "cook" ? ` · ${Math.round(item.progress * 100)}%` : ""}</span>
        <p>${escapeHtml(item.label)}</p>
      </article>`;
    })
    .join("");

  return `<section class="stage-board" aria-label="${escapeHtml(stageMeta.title)} across all dishes">
    <header>
      <h3>IRON MASTER CHEF · ${escapeHtml(stageMeta.label)}</h3>
      <p>${items.length} DISHES INTEGRATED</p>
    </header>
    <div class="station-grid">${cards || "<p>Load a menu to light the stage.</p>"}</div>
  </section>`;
}
