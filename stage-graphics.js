/** Photoreal broadcast stage cards that integrate every dish at once. */

import { escapeHtml, formatClock } from "./model.js";
import { TV_STAGES } from "./channels.js";
import { photoForRecipe } from "./photos.js";

export const STAGES = TV_STAGES.filter((stage) => !["recipes", "ingredients", "plan", "mise"].includes(stage.id)).map((stage) => ({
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

export function renderStageGraphic(timeline, stage, cueTime, liveRecipeId = null, sampleId = null) {
  const items = snapshotAllDishes(timeline, stage, cueTime);
  const stageMeta = TV_STAGES.find((entry) => entry.id === stage) || TV_STAGES[4];
  const cards = items
    .map((item) => {
      const live = liveRecipeId ? item.dish.recipeId === liveRecipeId : item.status === "active";
      const word = statusWord(item.status, live);
      const photo = photoForRecipe(
        { name: item.dish.recipeName, course: item.dish.course, imageUrl: item.dish.imageUrl },
        sampleId
      );
      return `<article class="station-card status-${item.status} ${live ? "is-live" : ""}" style="border-color:${escapeHtml(item.dish.color)}">
        <img class="station-photo" src="${escapeHtml(photo)}" alt="${escapeHtml(item.dish.recipeName)}" />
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
