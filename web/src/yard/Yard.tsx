import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isChanging, useTheme } from "../theme";
import type { Cargo } from "./scene";
import type { Stage } from "./stage";
import { type Look, type Room, viewOf } from "./views";

type Props = {
  look: Look;
  cargo?: Cargo[];
  /** The container that the page is about. */
  only?: string;
  /** Containers whose teams need somebody. */
  needy?: string[];
  /** The words of the page: the yard stays clear of them. */
  words?: RefObject<HTMLElement | null>;
  below?: RefObject<HTMLElement | null>;
  /** What to say about a container under the pointer. */
  about?: (id: string) => string | undefined;
  onPick?: (id: string) => void;
  alwaysNight?: boolean;
};

const none: Cargo[] = [];
const nobody: string[] = [];

/** The browser has shown the page: first the words, then the yard behind them. */
const painted = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));

async function openStage() {
  const [module] = await Promise.all([import("./stage"), painted()]);
  return module.openStage();
}
let shared: Promise<Stage | null> | null = null;

/** The container of a new team. The crane brings it, once, as soon as a page shows it. */
let expected: string | null = null;
export function expectContainer(id: string) {
  expected = id;
}

/**
 * The 3D yard behind a page, or a still picture if the browser cannot draw in 3D. Everything in the
 * yard is also on the page as text, so screen readers skip it.
 */
export function Yard(props: Props) {
  const { look, cargo = none, only, needy = nobody, words, below } = props;
  const { about, onPick, alwaysNight = false } = props;
  const host = useRef<HTMLDivElement>(null);
  const night = useTheme() === "night" || alwaysNight;
  const [stage, setStage] = useState<Stage | null>(null);
  const [flat, setFlat] = useState(false);
  const [over, setOver] = useState<{ cargo: Cargo; x: number; y: number } | null>(null);

  useEffect(() => {
    let gone = false;
    // The small one in a dialog is its own: the page behind it still needs the other one.
    const own = look === "sample";
    if (!own) shared ??= openStage().catch(() => null);
    const opening = own ? openStage().catch(() => null) : shared;
    opening?.then((opened) => {
      if (gone) return;
      setStage(opened);
      setFlat(!opened);
      // Then this page goes on with the still picture. The next one tries again.
      opened?.lost.then(() => {
        if (opening === shared) shared = null;
        if (gone) return;
        setStage(null);
        setFlat(true);
      });
    });
    return () => {
      gone = true;
      if (own) opening?.then((opened) => opened?.close());
    };
  }, [look]);

  // Into the page as soon as both are there, and out again with the page.
  const isNight = useRef(night);
  isNight.current = night;
  const entered = useRef(false);
  useLayoutEffect(() => {
    const box = host.current;
    if (!stage || !box) return;
    return () => {
      entered.current = false;
      stage.leave(box);
    };
  }, [stage]);

  useLayoutEffect(() => {
    const box = host.current;
    if (!box) return;
    let last = "";
    const arrange = () => {
      const room = measure(box, words?.current, below?.current);
      if (room.width === 0 || JSON.stringify(room) === last) return;
      last = JSON.stringify(room);
      // The yard is quiet behind the words, and so is the still picture.
      const { style } = box.parentElement as HTMLElement;
      const { top = 0, right = 0, bottom = 0 } = room.words ?? {};
      style.setProperty("--words", `${right}px`);
      style.setProperty("--words-top", `${top}px`);
      style.setProperty("--words-bottom", `${bottom}px`);
      if (!stage) return;
      const view = { ...viewOf(look, room, cargo, only ?? null), needy };
      if (entered.current) stage.show(view);
      else stage.enter(box, view, isNight.current);
      entered.current = true;
    };
    arrange();
    if (stage && expected && cargo.some(({ id }) => id === expected)) {
      stage.setDown(expected);
      expected = null;
    }
    const watch = new ResizeObserver(arrange);
    for (const part of [box, words?.current, below?.current]) if (part) watch.observe(part);
    return () => watch.disconnect();
  }, [stage, look, cargo, only, needy, words, below]);

  useLayoutEffect(() => stage?.setNight(night, isChanging() ? 0 : 0.7), [stage, night]);

  // The page lies in front of the yard. Where it is empty, the pointer means what stands behind it.
  useEffect(() => {
    const box = host.current;
    const page = box?.closest("main") ?? box?.closest(".app")?.querySelector("main");
    if (!stage || !box || !page) return;
    const at = ({ target, clientX, clientY }: MouseEvent) => {
      const covered = target instanceof Element && target.closest(".panel, .say, .bar");
      const found = covered || !onPick ? null : stage.at(clientX, clientY);
      return found?.id === only ? null : found;
    };
    const point = (cargo: Cargo | null, { clientX, clientY }: MouseEvent) => {
      const { left, top } = box.getBoundingClientRect();
      stage.mark(cargo?.id ?? null);
      page.toggleAttribute("data-over", cargo !== null);
      setOver(cargo && { cargo, x: clientX - left, y: clientY - top });
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      // On a panel one reads. Then the yard behind it stands still.
      if (event.target instanceof Element && !event.target.closest(".panel")) {
        stage.lookAround(event.clientX, event.clientY);
      }
      point(at(event), event);
    };
    const leave = (event: PointerEvent) => point(null, event);
    const pick = (event: MouseEvent) => {
      const cargo = at(event);
      if (cargo) onPick?.(cargo.id);
    };
    page.addEventListener("pointermove", move, { passive: true });
    page.addEventListener("pointerleave", leave);
    page.addEventListener("click", pick);
    return () => {
      page.removeEventListener("pointermove", move);
      page.removeEventListener("pointerleave", leave);
      page.removeEventListener("click", pick);
      page.removeAttribute("data-over");
    };
  }, [stage, only, onPick]);

  return (
    <div className="yard" data-look={look} aria-hidden="true">
      {flat && <div className={look === "gate" ? "yard-still yard-still-gate" : "yard-still"} />}
      <div className="yard-host" ref={host} />
      {over && (
        <span className="tip yard-tip" style={{ left: over.x, top: over.y }}>
          {over.cargo.name}
          <small>{about?.(over.cargo.id)}</small>
        </span>
      )}
    </div>
  );
}

/** Where the words are while the page is scrolled to its top. */
function measure(box: Element, words?: Element | null, below?: Element | null): Room {
  const { left, top: edge, width, height } = box.getBoundingClientRect();
  const [w, b] = [words?.getBoundingClientRect(), below?.getBoundingClientRect()];
  const top = edge - ((words ?? below)?.closest("main")?.scrollTop ?? 0);
  return {
    width: Math.round(width),
    height: Math.round(height),
    narrow: matchMedia("(width < 72rem)").matches, // as in styles.css, so page and camera agree
    words: w && {
      top: Math.round(w.top - top),
      right: Math.round(w.right - left),
      bottom: Math.round(w.bottom - top),
    },
    below: b && { top: Math.round(b.top - top) },
  };
}
