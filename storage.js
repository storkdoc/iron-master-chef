/** localStorage persistence for recipes, serve time, and settings. */

const STORAGE_KEY = "iron-master-chef-v1";
const LEGACY_STORAGE_KEY = "master-chef-sync-v1";

export const DEFAULT_SETTINGS = {
  ttsEnabled: true,
  speechRate: 1,
  voiceEnabled: false,
  wakeLock: false,
  miseView: "consolidated",
  tvStage: "recipes",
  audioMode: "voice",
};

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return {
      recipes: Array.isArray(parsed.recipes) ? parsed.recipes : [],
      serveTime: parsed.serveTime || null,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      sampleId: parsed.sampleId || null,
    };
  } catch {
    return null;
  }
}

export function saveState(state) {
  const payload = {
    recipes: state.recipes || [],
    serveTime: state.serveTime || null,
    settings: { ...DEFAULT_SETTINGS, ...(state.settings || {}) },
    sampleId: state.sampleId || null,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export function clearState() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(LEGACY_STORAGE_KEY);
}
