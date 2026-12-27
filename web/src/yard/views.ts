/** What stands in the yard behind each page, and from where the page looks at it. */

import { PAINTS } from "../paints";
import type { Cargo, Place, View } from "./scene";

export type Look = "all" | "log" | "one" | "gate" | "nothing" | "sample";

/** The picture, and where the words of the page are in it. In pixels from its upper left corner. */
export type Room = {
  width: number;
  height: number;
  /** The words stand above or below the containers, not beside them. */
  narrow: boolean;
  words?: { top: number; right: number; bottom: number };
  /** The panels begin here. */
  below?: { top: number };
};

const MOST = 24; // more containers would only be small, and slow

type Team = { slug: string; name: string; color: number; created_at?: string };

/**
 * One container per team, in the order the teams were created. So the same teams always give the
 * same yard, the camera can fly in it, and a new container never moves the others.
 */
export function cargoOf(teams: Team[], needed?: string): Cargo[] {
  const age = ({ created_at: at, slug }: Team) => `${at} ${slug}`; // ISO dates sort as text
  const sorted = teams.toSorted((a, b) => (age(a) < age(b) ? -1 : 1));
  const shown = sorted.slice(0, MOST);
  // No room for all of them? The last place belongs to the team we need, or to the newest one.
  const wanted = sorted.find(({ slug }) => slug === needed) ?? sorted.at(-1);
  if (wanted && !shown.includes(wanted)) shown[MOST - 1] = wanted;
  return shown.map(({ slug, name, color }) => {
    const { steel, ink } = PAINTS[color] ?? PAINTS[0];
    return { id: slug, name, color: steel, ink };
  });
}

/** The teams that need somebody: a lamp flashes on their containers. */
export const needyOf = (teams: { slug: string; has_maintainer: boolean }[]) =>
  teams.filter((team) => !team.has_maintainer).map(({ slug }) => slug);

// Containers that belong to nobody, in the dark behind the sign-in page: colour, stack, level
const STRANGERS = [
  [6, 0, 0],
  [4, 1, 0],
  [7, 1, 1],
  [5, 1, 2],
  [2, 2, 0],
  [3, 2, 1],
  [6, 3, 0],
  [5, 3, 1],
  [0, 3, 2],
] as const;
const strangers: Cargo[] = STRANGERS.map(([color], i) => ({
  id: `stranger-${i}`,
  name: "",
  color: PAINTS[color].steel,
  ink: "#ffffff",
  dark: true,
}));
const theirPlaces: Place[] = STRANGERS.map(([, stack, level]) => ({ stack, level, row: 1 }));
export const DOCKYARD: Cargo = {
  id: "dockyard",
  name: "Dockyard",
  color: PAINTS[1].steel,
  ink: PAINTS[1].ink,
};

export function viewOf(look: Look, room: Room, cargo: Cargo[], only: string | null): View {
  const { width: w, height: h, narrow, words = { top: h, right: 0, bottom: 0 }, below } = room;
  const covered = h - Math.min(h, below?.top ?? h); // by the panels, at the bottom
  if (look === "all" || look === "log") {
    const margins = narrow
      ? { left: 24, right: 24, top: words.bottom + 32, bottom: covered + 40 }
      : { left: words.right + 64, right: 72, top: 104, bottom: covered + 72 };
    // The log looks at the same teams from the other end of the quay.
    return look === "all" ? { cargo, margins } : { cargo, margins, side: -0.42 };
  }
  if (look === "one") {
    const margins = narrow
      ? { left: w * 0.12, right: w * 0.1, top: 96, bottom: h - words.top + 32 }
      : { left: Math.max(w * 0.52, words.right + 48), right: 96, top: 96, bottom: covered + 64 };
    return { cargo, only, side: 0.5, up: 0.06, margins };
  }
  if (look === "gate") {
    const margins = narrow
      ? { left: w * 0.12, right: w * 0.09, top: h * 0.44, bottom: h * 0.26 }
      : { left: w * 0.479, right: w * 0.076, top: h * 0.378, bottom: h * 0.233 };
    return {
      cargo: [...strangers, DOCKYARD],
      places: [...theirPlaces, { stack: 2, level: 0 }],
      only: DOCKYARD.id,
      ...{ side: 0.5, up: 0.05, margins },
    };
  }
  if (look === "nothing") {
    const margins = narrow
      ? { left: -w * 0.3, right: -w * 0.3, top: words.bottom + 40, bottom: h * 0.12 }
      : {
          left: Math.max(w * 0.42, words.right + 24),
          ...{ right: -w * 0.1, top: h * 0.215, bottom: h * 0.24 },
        };
    return { cargo: strangers, places: theirPlaces, side: 0.5, up: 0.05, margins };
  }
  const margins = { left: w * 0.12, right: w * 0.12, top: h * 0.33, bottom: h * 0.24 };
  return { cargo, side: 0.5, up: 0.1, margins };
}
