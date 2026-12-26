import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { isChanging, useTheme } from "../theme";
import type { Cargo } from "./scene";
import type { Stage } from "./stage";
import { type Look, type Room, viewOf } from "./views";

type Props = {
  look: Look;
  cargo?: Cargo[];
  /** The container that the page is about. */
  only?: string;
  /** The words of the page: the yard stays clear of them. */
  words?: RefObject<HTMLElement | null>;
  below?: RefObject<HTMLElement | null>;
  /** What to say about a container under the pointer. */
  about?: (id: string) => string | undefined;
  onPick?: (id: string) => void;
  alwaysNight?: boolean;
};

const none: Cargo[] = [];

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
 * The 3D yard behind the words of a page, or a still picture if the browser cannot draw in 3D.
 * Everything in the yard is also on the page as text, so screen readers skip it.
 */
export function Yard(props: Props) {
  const { look, cargo = none, only, words, below, about, onPick, alwaysNight = false } = props;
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
    if (!stage || !box) return;
    let last = "";
    const look3d = () => {
      const room = measure(box, words?.current, below?.current);
      if (room.width === 0 || JSON.stringify(room) === last) return;
      last = JSON.stringify(room);
      const view = viewOf(look, room, cargo, only ?? null);
      if (entered.current) stage.show(view);
      else stage.enter(box, view, isNight.current);
      entered.current = true;
    };
    look3d();
    if (expected && cargo.some(({ id }) => id === expected)) {
      stage.setDown(expected);
      expected = null;
    }
    const watch = new ResizeObserver(look3d);
    for (const part of [box, words?.current, below?.current]) if (part) watch.observe(part);
    return () => watch.disconnect();
  }, [stage, look, cargo, only, words, below]);

  useLayoutEffect(() => stage?.setNight(night, isChanging() ? 0 : 0.7), [stage, night]);

  function onPointerMove({ clientX, clientY, currentTarget }: PointerEvent) {
    if (!onPick) return;
    const found = stage?.at(clientX, clientY);
    const cargo = found && found.id !== only ? found : null;
    stage?.mark(cargo?.id ?? null);
    const box = currentTarget.getBoundingClientRect();
    setOver(cargo && { cargo, x: clientX - box.left, y: clientY - box.top });
  }
  function onPointerLeave() {
    stage?.mark(null);
    setOver(null);
  }

  return (
    <div
      className={over ? "yard yard-over" : "yard"}
      aria-hidden="true"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onClick={() => over && onPick?.(over.cargo.id)}
    >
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

function measure(box: Element, words?: Element | null, below?: Element | null): Room {
  const { left, top, width, height } = box.getBoundingClientRect();
  const [w, b] = [words?.getBoundingClientRect(), below?.getBoundingClientRect()];
  return {
    width: Math.round(width),
    height: Math.round(height),
    words: w && {
      top: Math.round(w.top - top),
      right: Math.round(w.right - left),
      bottom: Math.round(w.bottom - top),
    },
    below: b && { top: Math.round(b.top - top) },
  };
}
