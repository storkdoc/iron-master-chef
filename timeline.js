/** Backward-scheduled, multi-dish synchronized timeline engine. */

import {
  formatClock,
  inferUsesOven,
  recipeDurationMinutes,
} from "./model.js";

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60000);
}

function minutesBetween(later, earlier) {
  return (later.getTime() - earlier.getTime()) / 60000;
}

function cloneDate(date) {
  return new Date(date.getTime());
}

function sequentialSteps(recipe) {
  const steps = recipe.steps || [];
  const withoutPreheat = steps.filter((step) => step.phase !== "preheat");
  return withoutPreheat.length ? withoutPreheat : steps;
}

function firstOvenStep(scheduledSteps, recipe) {
  return (
    scheduledSteps.find((step) => inferUsesOven(step, recipe) && step.phase === "cook") ||
    scheduledSteps.find((step) => inferUsesOven(step, recipe) && step.phase !== "preheat") ||
    null
  );
}

function lastOvenStep(scheduledSteps, recipe) {
  const ovenSteps = scheduledSteps.filter((step) => inferUsesOven(step, recipe) && step.phase !== "preheat");
  return ovenSteps.length ? ovenSteps[ovenSteps.length - 1] : null;
}

function scheduleDish(recipe, serveTime) {
  const work = sequentialSteps(recipe);
  let cursor = cloneDate(serveTime);
  const scheduled = [];

  for (let i = work.length - 1; i >= 0; i -= 1) {
    const step = work[i];
    const duration = Math.max(0, Number(step.durationMinutes) || 0);
    const end = cloneDate(cursor);
    const start = addMinutes(end, -duration);
    scheduled.unshift({
      id: step.id,
      recipeId: recipe.id,
      recipeName: recipe.name,
      course: recipe.course,
      color: recipe.color,
      instruction: step.instruction,
      durationMinutes: duration,
      phase: step.phase,
      active: Boolean(step.active),
      usesOven: inferUsesOven(step, recipe),
      ovenTemp: recipe.ovenTemp,
      ovenUnit: recipe.ovenUnit || "F",
      start,
      end,
      isPreheat: false,
    });
    cursor = start;
  }

  const sequentialStart = cloneDate(cursor);
  const ovenStep = firstOvenStep(scheduled, recipe);
  const explicitPreheat = (recipe.steps || []).find((step) => step.phase === "preheat");
  const lead = Number(recipe.preheatLeadMinutes || explicitPreheat?.durationMinutes || 0);
  let preheat = null;

  if (ovenStep && (lead > 0 || explicitPreheat)) {
    const duration = lead > 0 ? lead : Number(explicitPreheat.durationMinutes) || 10;
    const end = cloneDate(ovenStep.start);
    const start = addMinutes(end, -duration);
    preheat = {
      id: explicitPreheat?.id || `${recipe.id}_preheat`,
      recipeId: recipe.id,
      recipeName: recipe.name,
      course: recipe.course,
      color: recipe.color,
      instruction:
        explicitPreheat?.instruction ||
        `Preheat oven to ${recipe.ovenTemp || ""}°${recipe.ovenUnit || "F"}`.replace(" to °", ""),
      durationMinutes: duration,
      phase: "preheat",
      active: false,
      usesOven: true,
      ovenTemp: recipe.ovenTemp,
      ovenUnit: recipe.ovenUnit || "F",
      start,
      end,
      isPreheat: true,
    };
  }

  const dishStart = preheat && preheat.start < sequentialStart ? cloneDate(preheat.start) : sequentialStart;
  const lastOven = lastOvenStep(scheduled, recipe);
  const ovenWindow =
    recipe.ovenTemp && (preheat || lastOven)
      ? {
          recipeId: recipe.id,
          recipeName: recipe.name,
          ovenTemp: recipe.ovenTemp,
          ovenUnit: recipe.ovenUnit || "F",
          start: preheat ? cloneDate(preheat.start) : cloneDate(firstOvenStep(scheduled, recipe).start),
          end: lastOven ? cloneDate(lastOven.end) : cloneDate(preheat.end),
        }
      : null;

  return {
    recipeId: recipe.id,
    recipeName: recipe.name,
    course: recipe.course,
    color: recipe.color,
    imageUrl: recipe.imageUrl || null,
    start: dishStart,
    sequentialStart,
    end: cloneDate(serveTime),
    durationMinutes: recipeDurationMinutes(recipe),
    steps: preheat ? [preheat, ...scheduled] : scheduled,
    ovenWindow,
  };
}

function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function findOvenConflicts(dishes) {
  const windows = dishes.map((dish) => dish.ovenWindow).filter(Boolean);
  const conflicts = [];
  for (let i = 0; i < windows.length; i += 1) {
    for (let j = i + 1; j < windows.length; j += 1) {
      const a = windows[i];
      const b = windows[j];
      if (a.ovenTemp === b.ovenTemp && a.ovenUnit === b.ovenUnit) continue;
      if (rangesOverlap(a.start, a.end, b.start, b.end)) {
        conflicts.push({
          type: "oven",
          dishes: [a.recipeName, b.recipeName],
          temps: [`${a.ovenTemp}°${a.ovenUnit}`, `${b.ovenTemp}°${b.ovenUnit}`],
          start: new Date(Math.max(a.start.getTime(), b.start.getTime())),
          end: new Date(Math.min(a.end.getTime(), b.end.getTime())),
          message: `${a.recipeName} needs ${a.ovenTemp}°${a.ovenUnit} while ${b.recipeName} needs ${b.ovenTemp}°${b.ovenUnit} (${formatClock(new Date(Math.max(a.start.getTime(), b.start.getTime())))}–${formatClock(new Date(Math.min(a.end.getTime(), b.end.getTime())))}).`,
        });
      }
    }
  }
  return conflicts;
}

function findActiveConflicts(events) {
  const active = events.filter((event) => event.active && event.durationMinutes > 0);
  const conflicts = [];
  for (let i = 0; i < active.length; i += 1) {
    for (let j = i + 1; j < active.length; j += 1) {
      const a = active[i];
      const b = active[j];
      if (a.recipeId === b.recipeId) continue;
      if (rangesOverlap(a.start, a.end, b.start, b.end)) {
        conflicts.push({
          type: "active",
          dishes: [a.recipeName, b.recipeName],
          start: new Date(Math.max(a.start.getTime(), b.start.getTime())),
          end: new Date(Math.min(a.end.getTime(), b.end.getTime())),
          message: `Hands-on overlap: ${a.recipeName} (“${a.instruction}”) and ${b.recipeName} (“${b.instruction}”) at ${formatClock(new Date(Math.max(a.start.getTime(), b.start.getTime())))}.`,
        });
      }
    }
  }
  return conflicts;
}

export function earliestServeTime(recipes, now = new Date()) {
  if (!recipes?.length) return cloneDate(now);
  const probeServe = addMinutes(now, 24 * 60);
  const preview = computeTimeline(recipes, probeServe, now);
  const duration = preview.mealDurationMinutes;
  return addMinutes(now, Math.ceil(duration));
}

export function computeTimeline(recipes, serveTime, now = new Date()) {
  const serve = serveTime instanceof Date ? cloneDate(serveTime) : new Date(serveTime);
  const current = now instanceof Date ? cloneDate(now) : new Date(now);
  const list = Array.isArray(recipes) ? recipes.filter(Boolean) : [];

  if (!list.length) {
    return {
      serveTime: serve,
      mealStart: cloneDate(serve),
      mealDurationMinutes: 0,
      firstDish: null,
      dishes: [],
      events: [],
      warnings: [],
      ovenConflicts: [],
      activeConflicts: [],
      earliestServeTime: cloneDate(current),
      tooSoon: false,
      inPast: serve < current,
      miseDeadline: null,
    };
  }

  const dishes = list
    .map((recipe) => scheduleDish(recipe, serve))
    .sort((a, b) => a.start - b.start || a.recipeName.localeCompare(b.recipeName));

  const events = dishes
    .flatMap((dish) => dish.steps)
    .sort((a, b) => a.start - b.start || Number(b.active) - Number(a.active) || a.recipeName.localeCompare(b.recipeName));

  const mealStart = dishes.reduce((earliest, dish) => (dish.start < earliest ? dish.start : earliest), dishes[0].start);
  const mealDurationMinutes = Math.max(0, minutesBetween(serve, mealStart));
  const firstDish = dishes[0] || null;
  const ovenConflicts = findOvenConflicts(dishes);
  const activeConflicts = findActiveConflicts(events);
  const heatEvents = events.filter((event) => event.phase === "preheat" || event.phase === "cook");
  const miseDeadline = heatEvents.length
    ? heatEvents.reduce((earliest, event) => (event.start < earliest ? event.start : earliest), heatEvents[0].start)
    : cloneDate(mealStart);

  const earliest = addMinutes(current, Math.ceil(mealDurationMinutes));
  const inPast = serve.getTime() < current.getTime();
  const tooSoon = serve.getTime() + 15000 < earliest.getTime();

  const warnings = [];
  if (inPast) {
    warnings.push({
      type: "past",
      message: `Target serve time ${formatClock(serve)} is in the past.`,
    });
  } else if (tooSoon) {
    warnings.push({
      type: "soon",
      message: `Target serve time ${formatClock(serve)} is too soon. Earliest feasible serve time is ${formatClock(earliest)}.`,
    });
  }
  for (const conflict of ovenConflicts) {
    warnings.push({ type: "oven", message: conflict.message, conflict });
  }
  for (const conflict of activeConflicts) {
    warnings.push({ type: "active", message: conflict.message, conflict });
  }

  return {
    serveTime: serve,
    mealStart,
    mealDurationMinutes,
    firstDish,
    dishes,
    events,
    warnings,
    ovenConflicts,
    activeConflicts,
    earliestServeTime: earliest,
    tooSoon,
    inPast,
    miseDeadline,
  };
}

export function serializeTimeline(timeline) {
  return {
    ...timeline,
    serveTime: timeline.serveTime?.toISOString?.() || timeline.serveTime,
    mealStart: timeline.mealStart?.toISOString?.() || timeline.mealStart,
    earliestServeTime: timeline.earliestServeTime?.toISOString?.() || timeline.earliestServeTime,
    miseDeadline: timeline.miseDeadline?.toISOString?.() || timeline.miseDeadline,
  };
}
