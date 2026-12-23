import type { CSSProperties } from "react";

const LINES = 13;
const STROKES = [1.7, 0.3, 0.6, 0.4, 2.6, 0.5, 1.1, 0.7]; // drawn, gap, drawn, gap...

/**
 * Water the way old sea charts engraved it: broken lines that widen as they come closer.
 * For pages without work on them: signing in, or an address with nothing behind it.
 */
export function Sea() {
  return (
    <svg className="sea" aria-hidden="true">
      {Array.from({ length: LINES }, (_, line) => {
        const near = line / (LINES - 1); // 0 is far away, 1 is right in front of you
        const top = 12 + 300 * near ** 1.45;
        const half = 26 + 120 * near; // half the length of one wave
        const height = 3 + 13 * near;
        const crests = Math.ceil(5000 / half); // enough for the widest screens
        // Every line starts elsewhere in the pattern, or the gaps would line up into a stripe.
        const turn = (2 * line) % STROKES.length;
        const strokes = [...STROKES.slice(turn), ...STROKES.slice(0, turn)];
        return (
          <path
            key={near}
            style={{ "--wave": `${2 * half}px`, "--near": near } as CSSProperties}
            strokeDasharray={strokes.map((part) => part * half).join(" ")}
            strokeDashoffset={line * 70}
            d={`M${-2 * half - 40 * line} ${top}q${half / 2} ${-height} ${half} 0${`t${half} 0`.repeat(crests)}`}
          />
        );
      })}
    </svg>
  );
}
