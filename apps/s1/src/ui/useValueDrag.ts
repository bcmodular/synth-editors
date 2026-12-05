// Shared value interaction: relative drag (Shift = fine), double-click reset, wheel steps.
import { useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { getZoom } from "./zoom";

const FINE = 0.15;
const WHEEL_PX_PER_STEP = 8;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface ValueDragOptions {
  value: number;
  max: number;
  onChange: (raw: number) => void;
  defaultValue: number;
  axis: "x" | "y";
  length?: number; // px of travel for the full range; default: the element's own size
  disabled?: boolean;
}

export function useValueDrag<T extends HTMLElement | SVGElement>(o: ValueDragOptions) {
  const opts = useRef(o);
  opts.current = o;
  const ref = useRef<T>(null);

  // Wheel needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: Event) => {
      const w = e as WheelEvent;
      const { value, max, onChange, disabled } = opts.current;
      if (disabled) return;
      w.preventDefault();
      // Mouse wheels report large deltas per notch; trackpads report many small ones.
      const d = Math.abs(w.deltaY) >= 40 ? Math.sign(w.deltaY) * WHEEL_PX_PER_STEP : w.deltaY;
      acc += d;
      const steps = Math.trunc(acc / WHEEL_PX_PER_STEP);
      if (!steps) return;
      acc -= steps * WHEEL_PX_PER_STEP;
      const next = clamp(value - steps, 0, max);
      if (next === value) return;
      // Several wheel events can arrive before React re-renders with the new value.
      opts.current = { ...opts.current, value: next };
      onChange(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // A pointer's position along the drag axis, and the element's size along it.
  const along = (ev: { clientX: number; clientY: number }) => (opts.current.axis === "x" ? ev.clientX : ev.clientY);
  const sizeOf = (el: Element) => {
    if (!(el instanceof HTMLElement)) return 100;
    return opts.current.axis === "x" ? el.offsetWidth : el.offsetHeight;
  };

  const onPointerDown = (e: ReactPointerEvent<T>) => {
    if (opts.current.disabled || e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let last = along(e);
    let acc = opts.current.value;
    const size = sizeOf(el);
    const move = (ev: PointerEvent) => {
      const { axis, max, onChange } = opts.current;
      const length = opts.current.length ?? size;
      const pos = along(ev);
      const delta = (axis === "x" ? pos - last : last - pos) / getZoom() / length;
      last = pos;
      acc = clamp(acc + delta * max * (ev.shiftKey ? FINE : 1), 0, max);
      const next = Math.round(acc);
      if (next !== opts.current.value) onChange(next);
    };
    const up = () => {
      el.removeEventListener("pointermove", move as EventListener);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const onDoubleClick = () => {
    const { disabled, defaultValue, onChange } = opts.current;
    if (!disabled) onChange(defaultValue);
  };

  return { ref, onPointerDown, onDoubleClick };
}
