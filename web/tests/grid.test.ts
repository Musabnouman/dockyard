/** The two rules at the top of styles.css, so that nobody has to remember them. */

import { expect, test } from "vitest";
import styles from "../src/styles.css?raw";

// Without the comments, and without the widths that @media and @container ask for.
const rules = styles.replace(/\/\*.*?\*\//gs, "").replace(/@(media|container|supports)[^{]*/g, "");
const lines = Array.from(rules.matchAll(/([\w-]+)\s*:\s*([^;{}]+);/g), ([, name, value]) => ({
  name: name ?? "",
  value: value ?? "",
}));
const SIZES = ["--text", "--title", "--headline", "--number"];

/** All numbers of this unit: "1rem 0.5rem" has 16 and 8 pixels. */
const pixels = (value: string, unit: "rem" | "px") =>
  Array.from(
    value.matchAll(new RegExp(`(?<![\\w.])(\\d*\\.?\\d+)${unit}`, "g")),
    ([, number]) => Number(number) * (unit === "rem" ? 16 : 1),
  );

test("every distance is a multiple of 8 pixels, or of 4 inside small things", () => {
  const fits = (distance: number) => distance % (distance < 16 ? 4 : 8) === 0;
  const off = lines.filter(({ name, value }) => {
    if (SIZES.includes(name)) return false;
    const fine = pixels(value, "px").filter((width) => width > 3); // the others are lines and rings
    return ![...pixels(value, "rem"), ...fine].every(fits);
  });
  expect(off).toEqual([]);
  expect(lines.length).toBeGreaterThan(800); // otherwise this test no longer sees the rules
});

test("there are four sizes of text", () => {
  const used = lines.filter(({ name }) => name === "font-size").map(({ value }) => value);
  const others = ["inherit", "0"]; // form fields, and words that only screen readers need
  expect([...new Set(used)].filter((size) => !others.includes(size))).toEqual(
    expect.arrayContaining(["var(--title)", "var(--headline)", "var(--number)"]),
  );
  const allowed = [...SIZES.map((name) => `var(${name})`), ...others];
  expect(used.filter((size) => !allowed.includes(size))).toEqual([]);
  const written = lines.filter(({ name }) => name === "font").map(({ value }) => value);
  expect(written.filter((font) => !/^inherit$|var\(--text\)/.test(font))).toEqual([]);
});
