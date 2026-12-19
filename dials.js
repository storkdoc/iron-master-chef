/** Pointer, click, and wheel handling for photoreal rotary dials. */

import { detentAngle, nearestDetentIndex, pointerAngle } from "./channels.js";

export function bindRotaryDial(element, options) {
  const {
    count = 7,
    getIndex,
    setIndex,
    onNudge,
    onPress,
    snap = true,
  } = options;

  let dragging = false;
  let moved = false;
  let startAngle = 0;
  let startIndex = 0;
  let pointerId = null;

  function center() {
    const rect = element.getBoundingClientRect();
    return { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 };
  }

  function applyVisual(index, liveAngle = null) {
    const angle = liveAngle == null ? detentAngle(index, count) : liveAngle;
    element.style.setProperty("--dial-angle", `${angle}deg`);
    element.dataset.index = String(index);
  }

  function commit(index, source) {
    const next = Math.max(0, Math.min(count - 1, index));
    setIndex?.(next, source);
    applyVisual(next);
  }

  element.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    dragging = true;
    moved = false;
    pointerId = event.pointerId;
    element.setPointerCapture?.(pointerId);
    const { cx, cy } = center();
    startAngle = pointerAngle(cx, cy, event.clientX, event.clientY);
    startIndex = getIndex?.() ?? 0;
    element.classList.add("is-turning");
  });

  element.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const { cx, cy } = center();
    const angle = pointerAngle(cx, cy, event.clientX, event.clientY);
    let delta = angle - startAngle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    if (Math.abs(delta) > 6) moved = true;
    if (!snap && onNudge) {
      if (Math.abs(delta) > 18) {
        onNudge(delta > 0 ? 1 : -1, "drag");
        startAngle = angle;
      }
      return;
    }
    const live = detentAngle(startIndex, count) + delta;
    applyVisual(startIndex, live);
    const nearest = nearestDetentIndex(live, count);
    if (nearest !== (getIndex?.() ?? startIndex)) {
      commit(nearest, "drag");
    }
  });

  function endDrag(event) {
    if (!dragging) return;
    dragging = false;
    element.classList.remove("is-turning");
    if (pointerId != null) {
      try {
        element.releasePointerCapture?.(pointerId);
      } catch {
        /* ignore */
      }
    }
    pointerId = null;
    if (!moved) {
      if (onPress) onPress(event);
      else commit(((getIndex?.() ?? 0) + 1) % count, "click");
    } else {
      applyVisual(getIndex?.() ?? 0);
    }
  }

  element.addEventListener("pointerup", endDrag);
  element.addEventListener("pointercancel", endDrag);

  element.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const dir = event.deltaY > 0 || event.deltaX > 0 ? 1 : -1;
      if (onNudge) onNudge(dir, "wheel");
      else commit((getIndex?.() ?? 0) + dir, "wheel");
    },
    { passive: false }
  );

  element.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      if (onNudge) onNudge(1, "key");
      else commit((getIndex?.() ?? 0) + 1, "key");
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      if (onNudge) onNudge(-1, "key");
      else commit((getIndex?.() ?? 0) - 1, "key");
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (onPress) onPress(event);
    }
  });

  applyVisual(getIndex?.() ?? 0);
  return { refresh: () => applyVisual(getIndex?.() ?? 0) };
}
