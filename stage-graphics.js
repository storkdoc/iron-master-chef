/** Custom SVG broadcast stage graphics that integrate every dish at once. */

import { escapeHtml, formatClock } from "./model.js";

export const STAGES = [
  { id: "prep", label: "PREP / MISE", short: "PREP" },
  { id: "preheat", label: "PREHEAT", short: "PREHEAT" },
  { id: "assembly", label: "ASSEMBLY", short: "ASSEMBLY" },
  { id: "cook", label: "COOK", short: "COOK" },
  { id: "rest", label: "REST", short: "REST" },
];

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

function ring(cx, cy, r, progress, color) {
  const circ = 2 * Math.PI * r;
  const dash = Math.max(0.001, progress) * circ;
  return `
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#2a2118" stroke-width="7"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="7"
      stroke-linecap="round" stroke-dasharray="${dash} ${circ}" transform="rotate(-90 ${cx} ${cy})"/>
  `;
}

function statusWord(status) {
  if (status === "active") return "LIVE";
  if (status === "done") return "DONE";
  if (status === "waiting") return "HOLD";
  return "N/A";
}

function stationLabel(name, x, y, width) {
  const clipped = name.length > 22 ? `${name.slice(0, 21)}…` : name;
  return `<text x="${x}" y="${y}" text-anchor="middle" fill="#fff6e4" font-size="12" font-family="Georgia, serif">${escapeHtml(clipped)}</text>`;
}

function prepStation(item, x, y, w) {
  const color = item.dish.color;
  const glow = item.status === "active" ? 1 : 0.55;
  return `
    <g opacity="${glow}">
      <rect x="${x}" y="${y + 78}" width="${w}" height="18" rx="4" fill="#6b4423"/>
      <rect x="${x + 10}" y="${y + 28}" width="${w - 20}" height="54" rx="8" fill="#c4a574" stroke="${color}" stroke-width="4"/>
      <ellipse cx="${x + w / 2}" cy="${y + 22}" rx="${w * 0.28}" ry="14" fill="#efe2c8" stroke="${color}" stroke-width="3"/>
      <rect x="${x + w * 0.62}" y="${y + 40}" width="8" height="28" rx="2" fill="#d9d3c7" transform="rotate(18 ${x + w * 0.62} ${y + 40})"/>
      ${stationLabel(item.dish.recipeName, x + w / 2, y + 118, w)}
      <text x="${x + w / 2}" y="${y + 136}" text-anchor="middle" fill="${color}" font-size="11" font-family="ui-monospace, monospace">${statusWord(item.status)}</text>
    </g>
  `;
}

function preheatStation(item, x, y, w) {
  const color = item.dish.color;
  const temp = item.dish.ovenWindow ? `${item.dish.ovenWindow.ovenTemp}°` : "—";
  const glow = item.status === "active" ? "#ffb347" : item.status === "done" ? "#8fbf88" : "#5a4636";
  return `
    <g>
      <rect x="${x + 8}" y="${y + 18}" width="${w - 16}" height="78" rx="10" fill="#2b2118" stroke="${color}" stroke-width="4"/>
      <rect x="${x + 18}" y="${y + 30}" width="${w - 36}" height="10" rx="2" fill="${glow}"/>
      <rect x="${x + 18}" y="${y + 48}" width="${w - 36}" height="10" rx="2" fill="${glow}" opacity="0.7"/>
      <rect x="${x + 18}" y="${y + 66}" width="${w - 36}" height="10" rx="2" fill="${glow}" opacity="0.45"/>
      <circle cx="${x + w / 2}" cy="${y + 112}" r="16" fill="#1a120c" stroke="${color}" stroke-width="3"/>
      <text x="${x + w / 2}" y="${y + 117}" text-anchor="middle" fill="#ffe7c2" font-size="11" font-family="ui-monospace, monospace">${escapeHtml(temp)}</text>
      ${stationLabel(item.dish.recipeName, x + w / 2, y + 148, w)}
      <text x="${x + w / 2}" y="${y + 166}" text-anchor="middle" fill="${color}" font-size="11" font-family="ui-monospace, monospace">${statusWord(item.status)}</text>
    </g>
  `;
}

function assemblyStation(item, x, y, w) {
  const color = item.dish.color;
  const glow = item.status === "active" ? 1 : 0.55;
  return `
    <g opacity="${glow}">
      <ellipse cx="${x + w / 2}" cy="${y + 58}" rx="${w * 0.36}" ry="28" fill="#d8c3a0" stroke="${color}" stroke-width="4"/>
      <ellipse cx="${x + w / 2}" cy="${y + 50}" rx="${w * 0.28}" ry="16" fill="#f3e6cc"/>
      <rect x="${x + w * 0.18}" y="${y + 78}" width="${w * 0.64}" height="16" rx="3" fill="#8a5a32"/>
      ${stationLabel(item.dish.recipeName, x + w / 2, y + 118, w)}
      <text x="${x + w / 2}" y="${y + 136}" text-anchor="middle" fill="${color}" font-size="11" font-family="ui-monospace, monospace">${statusWord(item.status)}</text>
    </g>
  `;
}

function cookStation(item, x, y, w) {
  const color = item.dish.color;
  const oven = Boolean(item.step?.usesOven || item.dish.ovenWindow);
  const cx = x + w / 2;
  return `
    <g>
      ${oven
        ? `<rect x="${cx - 78}" y="${y + 16}" width="156" height="70" rx="8" fill="#241910" stroke="${color}" stroke-width="4"/>
           <rect x="${cx - 64}" y="${y + 28}" width="128" height="46" rx="4" fill="${item.status === "active" ? "#5a2a12" : "#1a120c"}"/>
           <ellipse cx="${cx}" cy="${y + 54}" rx="28" ry="10" fill="${color}" opacity="${item.status === "active" ? 0.95 : 0.45}"/>`
        : `<ellipse cx="${cx}" cy="${y + 58}" rx="54" ry="18" fill="#1a120c" stroke="${color}" stroke-width="4"/>
           <ellipse cx="${cx}" cy="${y + 54}" rx="34" ry="10" fill="${item.status === "active" ? "#c4511a" : "#3a2a20"}"/>
           <circle cx="${cx - 70}" cy="${y + 58}" r="7" fill="#3a2a20" stroke="${color}" stroke-width="2"/>
           <circle cx="${cx + 70}" cy="${y + 58}" r="7" fill="#3a2a20" stroke="${color}" stroke-width="2"/>`}
      ${ring(cx, y + 108, 18, item.progress, color)}
      <text x="${cx}" y="${y + 113}" text-anchor="middle" fill="#fff6e4" font-size="10" font-family="ui-monospace, monospace">${Math.round(item.progress * 100)}%</text>
      ${stationLabel(item.dish.recipeName, cx, y + 148, w)}
      <text x="${cx}" y="${y + 166}" text-anchor="middle" fill="${color}" font-size="11" font-family="ui-monospace, monospace">${statusWord(item.status)}</text>
    </g>
  `;
}

function restStation(item, x, y, w) {
  const color = item.dish.color;
  const glow = item.status === "active" ? 1 : 0.55;
  return `
    <g opacity="${glow}">
      <rect x="${x + 8}" y="${y + 36}" width="${w - 16}" height="48" rx="10" fill="#3d2a1c" stroke="${color}" stroke-width="4"/>
      <path d="M${x + 22} ${y + 36} Q${x + w / 2} ${y + 8} ${x + w - 22} ${y + 36}" fill="none" stroke="#efe2c8" stroke-width="3"/>
      <rect x="${x + 20}" y="${y + 50}" width="${w - 40}" height="20" rx="6" fill="#c4a574"/>
      ${stationLabel(item.dish.recipeName, x + w / 2, y + 118, w)}
      <text x="${x + w / 2}" y="${y + 136}" text-anchor="middle" fill="${color}" font-size="11" font-family="ui-monospace, monospace">${statusWord(item.status)}</text>
    </g>
  `;
}

function stageBackdrop(stage) {
  if (stage === "prep") {
    return `<rect x="16" y="58" width="928" height="250" rx="18" fill="#3a2718"/>
      <text x="36" y="84" fill="#e2b15a" font-size="14" font-family="Georgia, serif">MISE COUNTER · ALL DISHES</text>`;
  }
  if (stage === "preheat") {
    return `<rect x="16" y="58" width="928" height="250" rx="18" fill="#2a1c14"/>
      <text x="36" y="84" fill="#e2b15a" font-size="14" font-family="Georgia, serif">OVEN BANK · TEMPERATURE DIALS</text>`;
  }
  if (stage === "assembly") {
    return `<rect x="16" y="58" width="928" height="250" rx="18" fill="#332418"/>
      <text x="36" y="84" fill="#e2b15a" font-size="14" font-family="Georgia, serif">PASS · SHEET PANS AND MIXING BOWLS</text>`;
  }
  if (stage === "cook") {
    return `<rect x="16" y="58" width="928" height="250" rx="18" fill="#24160f"/>
      <text x="36" y="84" fill="#e2b15a" font-size="14" font-family="Georgia, serif">RANGE AND OVEN · LIVE PROGRESS RINGS</text>`;
  }
  return `<rect x="16" y="58" width="928" height="250" rx="18" fill="#2c2418"/>
    <text x="36" y="84" fill="#e2b15a" font-size="14" font-family="Georgia, serif">WARMING ZONE · RESTING BOARDS</text>`;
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
  return `<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="16" y="28" width="88" height="36" rx="8" fill="#c4a574" stroke="${color}" stroke-width="4"/><ellipse cx="60" cy="22" rx="28" ry="12" fill="#efe2c8" stroke="${color}" stroke-width="3"/></svg>`;
}

export function renderStageGraphic(timeline, stage, cueTime) {
  const items = snapshotAllDishes(timeline, stage, cueTime);
  const stageMeta = STAGES.find((entry) => entry.id === stage) || STAGES[0];
  const cards = items
    .map(
      (item) => `<article class="station-card status-${item.status}" style="border-color:${escapeHtml(item.dish.color)}">
        ${stationIcon(stage, item)}
        <strong>${escapeHtml(item.dish.recipeName)}</strong>
        <span>${statusWord(item.status)}${stage === "cook" ? ` · ${Math.round(item.progress * 100)}%` : ""}</span>
        <p>${escapeHtml(item.label)}</p>
      </article>`
    )
    .join("");

  return `<section class="stage-board" aria-label="${escapeHtml(stageMeta.label)} across all dishes">
    <header>
      <h3>IRON MASTER CHEF · ${escapeHtml(stageMeta.label)}</h3>
      <p>${items.length} DISHES INTEGRATED</p>
    </header>
    <div class="station-grid">${cards || "<p>Load a menu to light the stage.</p>"}</div>
  </section>`;
}
