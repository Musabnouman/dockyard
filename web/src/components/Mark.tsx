/** Containers as small marks: Dockyard's own, and one for every team. */

import type { ComponentProps } from "react";
import { paint } from "../paints";

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size * 0.72} viewBox="0 0 28 20" aria-hidden="true">
      <rect width="28" height="20" rx="3" fill="#ff7a2f" />
      <path
        d="M6.2 4v12M11.4 4v12M16.6 4v12M21.8 4v12"
        stroke="#7c2f06"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A team's container from the side, in the colour of the team. */
export function Crate({ color, width = 24 }: { color: number; width?: number }) {
  const height = width / 2;
  const ribs = Math.round(width / 4.4);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <rect width={width} height={height} rx={Math.min(2.5, height / 6)} fill={paint(color)} />
      {Array.from({ length: ribs }, (_, i) => (
        <rect
          // biome-ignore lint/suspicious/noArrayIndexKey: the ribs never move
          key={i}
          x={((i + 0.62) * width) / ribs}
          y={height * 0.14}
          width={Math.max(0.9, width / 60)}
          height={height * 0.72}
          fillOpacity=".24"
        />
      ))}
    </svg>
  );
}

/** Somebody's first letter. Their name is always next to it, or in the tip. */
export function Face({ name, ...rest }: { name: string } & ComponentProps<"span">) {
  return (
    <span className="face" aria-hidden="true" {...rest}>
      {[...name][0]?.toUpperCase()}
    </span>
  );
}
