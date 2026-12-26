/**
 * The eight colours a team can have. The API only stores their numbers.
 *
 * On the page they are CSS variables, because the marks need other shades by day than at night.
 * The containers in the 3D yard have one paint, and the light does the rest.
 */

export const PAINTS = [
  { name: "Red", steel: "#b8412c", ink: "#ffffff" },
  { name: "Orange", steel: "#dd6b20", ink: "#1d1004" },
  { name: "Yellow", steel: "#d8a32a", ink: "#1b1404" },
  { name: "Green", steel: "#2c7a4b", ink: "#ffffff" },
  { name: "Teal", steel: "#1d8585", ink: "#ffffff" },
  { name: "Sky", steel: "#3a7ab8", ink: "#ffffff" },
  { name: "Cobalt", steel: "#2b4688", ink: "#ffffff" },
  { name: "Magenta", steel: "#97386b", ink: "#ffffff" },
] as const;

/** Stacked in this order, neighbours stay apart for colour-blind readers too (calculated). */
const STACKING = [0, 4, 1, 5, 7, 2, 6, 3];

export const byPaint = (a: { color: number }, b: { color: number }) =>
  STACKING.indexOf(a.color) - STACKING.indexOf(b.color);

export const paint = (color: number) => `var(--paint-${color})`;

/** The first colour that the fewest teams have, so that new teams stand out. */
export function rarestPaint(teams: { color: number }[]): number {
  const uses = PAINTS.map((_, color) => teams.filter((team) => team.color === color).length);
  return uses.indexOf(Math.min(...uses));
}
