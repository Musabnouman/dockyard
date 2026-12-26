/** Night or day. It starts at night; what a person chooses stays in their browser. */

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { Goo, Theme } from "./goo/goo";

export type { Theme };

const KEY = "dockyard:theme"; // public/theme.js reads it too, before the first paint
const root = document.documentElement;
const listeners = new Set<() => void>();

export const currentTheme = (): Theme => (root.classList.contains("day") ? "day" : "night");

export function onThemeChange(tell: () => void) {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
}

export const useTheme = () => useSyncExternalStore(onThemeChange, currentTheme);

function change(to: Theme) {
  root.classList.remove("night", "day");
  root.classList.add(to);
  try {
    localStorage.setItem(KEY, to);
  } catch {
    // The browser stores nothing for this address. Then the choice lasts until the page is closed.
  }
  // At once: right after this, the browser takes its picture of the new page.
  flushSync(() => {
    for (const tell of listeners) tell();
  });
}

// The goo that carries the change over the page. Loaded and compiled while nobody waits.

let goo: Goo | null = null;
let loading: Promise<Goo | null> | null = null;
let goal: Theme | null = null; // where it is going
let button: Element | null = null; // where it comes from

const wantsCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function loadGoo() {
  loading ??= import("./goo/goo").then(({ createGoo }) => {
    const canvas = document.createElement("canvas");
    canvas.className = "goo";
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);
    goo = createGoo(canvas);
    if (!goo) canvas.remove();
    return goo;
  });
  return loading;
}

const middleOf = (element: Element) => {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};

/** Is the page changing right now? Then whatever changes with it must not take time of its own. */
export const isChanging = () => goo?.running ?? false;

/** Call it once the page is idle. */
export function warmUp() {
  if (!wantsCalm()) loadGoo();
}

/** Somebody is about to press the button. */
export async function getReady(from: Element) {
  if (wantsCalm()) return;
  const ready = await loadGoo();
  await ready?.compiled;
  if (!ready?.running) ready?.prepare(middleOf(from));
}

export async function switchTheme(from: Element) {
  goal = (goal ?? currentTheme()) === "night" ? "day" : "night";
  button = from;
  const ready = wantsCalm() ? null : await loadGoo();
  const to = goal;
  if (!ready) {
    goal = null;
    return change(to);
  }
  await ready.play(to, middleOf(from), change);
  goal = null;
}

/**
 * While both pages are visible, the browser sends every click to the root of the page. One on the
 * button turns the goo around. Any other one ends it, and then lands where it was meant to.
 */
addEventListener(
  "click",
  (event) => {
    if (!goo?.running || event.target !== root) return;
    const { clientX: x, clientY: y } = event;
    const home = button?.isConnected ? middleOf(button) : null;
    if (button && home && Math.hypot(home.x - x, home.y - y) < 22) {
      switchTheme(button);
      return;
    }
    goo.finish();
    const meant = document.elementFromPoint(x, y);
    meant
      ?.closest<HTMLElement>("a[href], button, input, [tabindex]")
      ?.focus({ preventScroll: true });
    meant?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
  },
  true,
);
