/** Vintage TV stage channels and rotary-dial helpers. */

export const TV_STAGES = [
  { id: "recipes", label: "RECIPES", title: "Recipe Cards", key: "1" },
  { id: "ingredients", label: "INGREDIENTS", title: "Ingredients List", key: "2" },
  { id: "plan", label: "PLAN", title: "Game Plan", key: "3" },
  { id: "mise", label: "MISE", title: "Mise en Place", key: "4" },
  { id: "prep", label: "PREP", title: "Prep", key: "5" },
  { id: "preheat", label: "PREHEAT", title: "Preheat", key: "6" },
  { id: "assembly", label: "ASSEMBLE", title: "Assemble", key: "7" },
  { id: "cook", label: "COOK", title: "Cook", key: "8" },
  { id: "rest", label: "REST", title: "Rest", key: "9" },
];

export const COOK_PHASES = ["prep", "preheat", "assembly", "cook", "rest"];

export const AUDIO_MODES = [
  { id: "voice", label: "VOICE" },
  { id: "mic", label: "MIC" },
  { id: "timer", label: "TIMER" },
];

/** Photoreal cabinet layout, measured on the cropped 1016×632 walnut TV. */
export const TV_LAYOUT = {
  image: { width: 1016, height: 632 },
  screen: { left: 7.283, top: 10.759, width: 66.831, height: 78.797 },
  dials: {
    stage: { cx: 87.598, cy: 15.665, size: 6.4 },
    cue: { cx: 87.598, cy: 28.956, size: 6.4 },
    audio: { cx: 87.598, cy: 41.772, size: 6.4 },
  },
};

const STAGE_SWEEP = { start: -132, end: 132 };

export function stageById(id) {
  return TV_STAGES.find((stage) => stage.id === id) || TV_STAGES[0];
}

export function stageIndex(id) {
  const index = TV_STAGES.findIndex((stage) => stage.id === id);
  return index < 0 ? 0 : index;
}

export function clampStageIndex(index) {
  const max = TV_STAGES.length - 1;
  return Math.max(0, Math.min(max, Number(index) || 0));
}

export function nextStageId(id) {
  return TV_STAGES[clampStageIndex(stageIndex(id) + 1)].id;
}

export function prevStageId(id) {
  return TV_STAGES[clampStageIndex(stageIndex(id) - 1)].id;
}

export function stageFromKey(key) {
  const stage = TV_STAGES.find((entry) => entry.key === String(key));
  return stage ? stage.id : null;
}

export function detentAngle(index, count = TV_STAGES.length) {
  if (count <= 1) return 0;
  const t = clampStageIndex(index) / (count - 1);
  return STAGE_SWEEP.start + t * (STAGE_SWEEP.end - STAGE_SWEEP.start);
}

export function nearestDetentIndex(angle, count = TV_STAGES.length) {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < count; i += 1) {
    const dist = Math.abs(angle - detentAngle(i, count));
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
}

export function pointerAngle(cx, cy, x, y) {
  return (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
}

export function isCookStage(id) {
  return COOK_PHASES.includes(id);
}

/** Place engraved labels around the stage dial, correcting for the 1016×632 photo aspect. */
export function stageTickPosition(index, count = TV_STAGES.length, radiusPx = 62) {
  const angle = detentAngle(index, count);
  const rad = (angle * Math.PI) / 180;
  const dx = radiusPx * Math.sin(rad);
  const dy = -radiusPx * Math.cos(rad);
  const left = TV_LAYOUT.dials.stage.cx + (dx / TV_LAYOUT.image.width) * 100;
  const top = TV_LAYOUT.dials.stage.cy + (dy / TV_LAYOUT.image.height) * 100;
  return { left, top, angle };
}
