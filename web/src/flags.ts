/**
 * The International Code of Signals: one flag per letter, one tapered pennant per digit.
 *
 * Each flag is a list of [colour, shape]. The first shape is the whole outline, the next ones are
 * painted over it. The drawing area is 240 by 180, and the rope is at x = 0. Real pennants are
 * three times as long as a flag; these are shortened so that a row of flags stays even.
 */

export const COLOURS = {
  red: "#c8102e",
  blue: "#005eb8",
  yellow: "#ffd100",
  black: "#2d2926",
  white: "#f5f5f5",
};

type Shape = [colour: keyof typeof COLOURS, path: string];

const FULL = "M0 0H240V180H0z";
const SWALLOWTAIL = "M0 0H240L180 90L240 180H0z";
const PENNANT = "M0 0L240 60V120L0 180z";

const NEAR_HALF = "M0 0H120V180H0z";
const TOP_HALF = "M0 0H240V90H0z";
const TWO_QUARTERS = "M0 0H120V90H0zM120 90H240V180H120z";
const MIDDLE = "M0 36H240V144H0z";
const CENTRE = "M60 45H180V135H60z";
const CROSS = "M102 0H138V180H102zM0 72H240V108H0z";
const DIAGONAL_CROSS = "M0 0H30L240 157.5V180H210L0 22.5zM210 0H240V22.5L30 180H0V157.5z";
const CHEQUER =
  "M0 0H60V45H0zM120 0H180V45H120zM60 45H120V90H60zM180 45H240V90H180z" +
  "M0 90H60V135H0zM120 90H180V135H120zM60 135H120V180H60zM180 135H240V180H180z";

const PENNANT_TOP = "M0 0L240 60V90H0z";
const PENNANT_CROSS = "M64 16L96 24V156L64 164zM0 72H240V108H0z";
const PENNANT_DISC = "M20 90a40 40 0 1 0 80 0a40 40 0 1 0 -80 0z";

export const FLAGS: Record<string, Shape[]> = {
  a: [
    ["blue", SWALLOWTAIL],
    ["white", NEAR_HALF],
  ],
  b: [["red", SWALLOWTAIL]],
  c: [
    ["blue", FULL],
    ["white", MIDDLE],
    ["red", "M0 72H240V108H0z"],
  ],
  d: [
    ["yellow", FULL],
    ["blue", MIDDLE],
  ],
  e: [
    ["red", FULL],
    ["blue", TOP_HALF],
  ],
  f: [
    ["white", FULL],
    ["red", "M120 0L240 90L120 180L0 90z"],
  ],
  g: [
    ["yellow", FULL],
    ["blue", "M40 0H80V180H40zM120 0H160V180H120zM200 0H240V180H200z"],
  ],
  h: [
    ["red", FULL],
    ["white", NEAR_HALF],
  ],
  i: [
    ["yellow", FULL],
    ["black", "M66 90a54 54 0 1 0 108 0a54 54 0 1 0 -108 0z"],
  ],
  j: [
    ["blue", FULL],
    ["white", "M0 60H240V120H0z"],
  ],
  k: [
    ["blue", FULL],
    ["yellow", NEAR_HALF],
  ],
  l: [
    ["black", FULL],
    ["yellow", TWO_QUARTERS],
  ],
  m: [
    ["blue", FULL],
    ["white", DIAGONAL_CROSS],
  ],
  n: [
    ["white", FULL],
    ["blue", CHEQUER],
  ],
  o: [
    ["yellow", FULL],
    ["red", "M0 0H240V180z"],
  ],
  p: [
    ["blue", FULL],
    ["white", CENTRE],
  ],
  q: [["yellow", FULL]],
  r: [
    ["red", FULL],
    ["yellow", CROSS],
  ],
  s: [
    ["white", FULL],
    ["blue", CENTRE],
  ],
  t: [
    ["blue", FULL],
    ["white", "M0 0H160V180H0z"],
    ["red", "M0 0H80V180H0z"],
  ],
  u: [
    ["white", FULL],
    ["red", TWO_QUARTERS],
  ],
  v: [
    ["white", FULL],
    ["red", DIAGONAL_CROSS],
  ],
  w: [
    ["blue", FULL],
    ["white", "M40 30H200V150H40z"],
    ["red", "M80 60H160V120H80z"],
  ],
  x: [
    ["white", FULL],
    ["blue", CROSS],
  ],
  y: [
    ["red", FULL],
    [
      "yellow",
      "M0 0H48L0 36zM96 0H144L0 108V72zM192 0H240L0 180V144zM240 36V72L96 180H48zM240 108V144L192 180H144z",
    ],
  ],
  z: [
    ["yellow", FULL],
    ["black", "M0 0L120 90L0 180z"],
    ["blue", "M240 0V180L120 90z"],
    ["red", "M0 180L120 90L240 180z"],
  ],
  0: [
    ["yellow", PENNANT],
    ["red", "M70 17.5L140 35V145L70 162.5z"],
  ],
  1: [
    ["white", PENNANT],
    ["red", PENNANT_DISC],
  ],
  2: [
    ["blue", PENNANT],
    ["white", PENNANT_DISC],
  ],
  3: [
    ["blue", PENNANT],
    ["white", "M0 0L140 35V145L0 180z"],
    ["red", "M0 0L70 17.5V162.5L0 180z"],
  ],
  4: [
    ["red", PENNANT],
    ["white", PENNANT_CROSS],
  ],
  5: [
    ["blue", PENNANT],
    ["yellow", "M0 0L100 25V155L0 180z"],
  ],
  6: [
    ["white", PENNANT],
    ["black", PENNANT_TOP],
  ],
  7: [
    ["red", PENNANT],
    ["yellow", PENNANT_TOP],
  ],
  8: [
    ["white", PENNANT],
    ["red", PENNANT_CROSS],
  ],
  9: [
    ["yellow", PENNANT],
    ["black", PENNANT_TOP],
    ["white", "M0 0L100 25V90H0z"],
    ["red", "M0 90H100V155L0 180z"],
  ],
};

/** The letters and digits a team flies: "e2e-tests" flies e, 2, e. Dashes have no flag. */
export function callSign(address: string, length = 3): string[] {
  return [...address].filter((character) => character in FLAGS).slice(0, length);
}
