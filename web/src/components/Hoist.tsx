import { type CSSProperties, useEffect, useRef, ViewTransition } from "react";
import { COLOURS, callSign, FLAGS } from "../flags";

type Props = {
  address: string;
  /** Which way the flags hang: down a rope, side by side in a list, or along a line. */
  layout: "rope" | "row" | "line";
  length?: number;
  /** Flags glide into place when they change, for example while a team is being named. */
  moving?: boolean;
  /** The next page shows the same flags, so they travel there instead of jumping. */
  travelling?: boolean;
};

/** A team's flags. Decoration only: the words next to them say the same thing. */
export function Hoist({ address, layout, length, moving = false, travelling = false }: Props) {
  const hoist = useRef<HTMLSpanElement>(null);
  const flags = callSign(address, length).join("");

  useEffect(() => {
    if (layout === "row" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let end = () => {};
    let gone = false;
    // The page is complete without the wind, so its code is only fetched afterwards.
    import("../wind").then(({ raiseWind }) => {
      if (hoist.current && !gone) end = raiseWind(hoist.current, [...flags], layout === "line");
    });
    return () => {
      gone = true;
      end();
    };
  }, [flags, layout]);

  return (
    <span
      ref={hoist}
      className={`hoist hoist-${layout} ${moving ? "hoist-moving" : ""}`}
      aria-hidden="true"
    >
      {[...flags].map((character, position) => (
        <ViewTransition
          // biome-ignore lint/suspicious/noArrayIndexKey: with letter and position as the key, only a flag that changed counts as new and glides in
          key={`${position}${character}`}
          name={travelling ? `flag-${address}-${position}` : undefined}
          default="none"
          share={`travelling-flag travelling-flag-${position}`}
        >
          <Flag character={character} position={position} />
        </ViewTransition>
      ))}
    </span>
  );
}

function Flag({ character, position }: { character: string; position: number }) {
  const shapes = FLAGS[character] ?? [];
  return (
    <svg
      className="flag"
      viewBox="0 0 240 180"
      style={{ "--position": position } as CSSProperties}
      aria-hidden="true"
    >
      {shapes.map(([colour, path]) => (
        <path key={colour + path} fill={COLOURS[colour]} d={path} />
      ))}
      <path className="flag-outline" d={shapes[0]?.[1]} />
    </svg>
  );
}
