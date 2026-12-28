import { describe, expect, test } from "vitest";
import { render } from "vitest-browser-react";
import type { Change, Me } from "../src/api";
import { chip } from "../src/gl";
import { PAINTS, rarestPaint } from "../src/paints";
import { suggestAddress, TEAM_ADDRESS } from "../src/rules";
import { count, dayHeading, list, Sentence, when } from "../src/words";
import { cargoOf } from "../src/yard/views";
import { happened } from "./pretend";
import "../src/styles.css";

const plain = (words: string) => words.replaceAll("\u00a0", " ");

test.each([
  ["Payments", "payments"],
  ["  Site Reliability  ", "site-reliability"],
  ["Zahlungen & Rückgabe", "zahlungen-ruckgabe"],
  ["2nd Team!", "nd-team"], // must start with a letter
  ["支付", ""], // nothing usable: the person types an address
  [`${"x".repeat(39)} y`, "x".repeat(39)], // cutting at 40 must not leave a dash at the end
])("%j suggests the address %j", (name, address) => {
  expect(suggestAddress(name)).toBe(address);
  if (address) expect(address).toMatch(TEAM_ADDRESS);
});

describe("dates", () => {
  const now = new Date(2026, 11, 24, 9, 30);

  test.each([
    [new Date(2026, 11, 24, 9, 29, 30), "just now"],
    [new Date(2026, 11, 24, 9, 29), "1 minute ago"],
    [new Date(2026, 11, 24, 8, 45), "45 minutes ago"],
    [new Date(2026, 11, 24, 0, 1), "today"],
    [new Date(2026, 11, 23, 23, 59), "yesterday"], // less than ten hours ago
    [new Date(2026, 11, 18, 23, 0), "6 days ago"],
    [new Date(2026, 11, 17, 9, 0), "17 December"],
    [new Date(2025, 11, 24, 9, 0), "24 December 2025"],
  ])("%s is %j", (at, words) => {
    expect(plain(when(at, now))).toBe(words);
  });

  test("the headings of the log", () => {
    const headings = [24, 23, 22].map((day) => plain(dayHeading(new Date(2026, 11, day), now)));
    expect(headings).toEqual(["Today", "Yesterday", "Tuesday 22 December"]);
    expect(plain(dayHeading(new Date(2025, 0, 3), now))).toBe("3 January 2025");
  });
});

test("numbers and lists read like English", () => {
  expect([count(1, "team"), count(0, "team"), count(2, "person", "people")]).toEqual([
    ...["1 team", "0 teams", "2 people"],
  ]);
  expect(list(["Payments"])).toBe("Payments");
  expect(list(["Payments", "Search", "Data"])).toBe("Payments, Search and Data");
  expect(list(["Bob", "Priya"], "disjunction")).toBe("Bob or Priya");
});

test.each<[string, string, Change]>([
  ["Ada created Payments", "Ada created the team", happened("Ada", "team_created")],
  [
    "You added Dev to Payments as viewer",
    "You added Dev as viewer",
    happened("Mia", "member_added", "Dev", { new_role: "viewer" }),
  ],
  [
    "Ada made you maintainer in Payments",
    "Ada made you maintainer",
    happened("Ada", "role_changed", "Mia", { new_role: "maintainer" }),
  ],
  [
    "Ada removed Dev from Payments",
    "Ada removed Dev",
    happened("Ada", "member_removed", "Dev", { old_role: "viewer" }),
  ],
  [
    "Ada joined Payments as maintainer",
    "Ada joined the team as maintainer",
    happened("Ada", "member_added", "Ada", { new_role: "maintainer" }),
  ],
  [
    "You became viewer in Payments",
    "You became viewer",
    happened("Mia", "role_changed", "Mia", { new_role: "viewer" }),
  ],
  ["You left Payments", "You left the team", happened("Mia", "member_removed", "Mia")],
])("the log says: %s", async (everywhere, here, change) => {
  const me = { id: "id-of-Mia" } as Me;
  const first = await render(<Sentence change={change} me={me} />);
  expect(first.container.textContent).toBe(everywhere);
  const second = await render(<Sentence change={change} me={me} here />);
  expect(second.container.textContent).toBe(here);
});

describe("containers", () => {
  const team = (n: number) => ({
    slug: `team-${n}`,
    name: `Team ${n}`,
    color: 0,
    created_at: `2026-01-${String(n).padStart(2, "0")}T12:00:00Z`,
  });
  const ids = (teams: ReturnType<typeof team>[], needed?: string) =>
    cargoOf(teams, needed).map(({ id }) => id);

  test("a new one never moves the others", () => {
    const before = ids([team(3), team(1), team(2)]);
    expect(before).toEqual(["team-1", "team-2", "team-3"]);
    expect(ids([team(4), team(2), team(3), team(1)])).toEqual([...before, "team-4"]);
  });

  test("when there are too many, the newest and the needed one are still there", () => {
    const many = Array.from({ length: 30 }, (_, i) => team(i + 1));
    expect(ids(many)).toHaveLength(24);
    expect(ids(many).at(-1)).toBe("team-30");
    expect(ids(many, "team-27").at(-1)).toBe("team-27");
    expect(ids(many, "team-5")).toEqual(ids(many, "team-6"));
  });

  test("a new team gets the first colour that the fewest teams have", () => {
    expect(rarestPaint([])).toBe(0);
    expect(rarestPaint([{ color: 0 }, { color: 2 }, { color: 1 }])).toBe(3);
    expect(rarestPaint([...PAINTS.keys(), 0].map((color) => ({ color })))).toBe(1);
  });
});

describe.each(["night", "day"])("the colours at %s", (theme) => {
  // Glass takes on the colour of whatever stands behind it: e2e/for-everybody.spec.ts measures that
  // on the finished pages. Here is what is true everywhere, on the solid ground that people get
  // who asked their system for less transparency.
  type Color = [red: number, green: number, blue: number, alpha: number];

  /** What the browser really makes of a variable. */
  function look(name: string): Color {
    const box = document.createElement("div");
    box.className = theme;
    box.style.background = `var(${name})`;
    document.body.append(box);
    const [r, g, b, alpha = 1] =
      getComputedStyle(box)
        .backgroundColor.match(/[\d.]+/g)
        ?.map(Number) ?? [];
    box.remove();
    if (r === undefined || g === undefined || b === undefined || alpha === 0) {
      throw new Error(`${name} is not a colour`);
    }
    return [r, g, b, alpha];
  }
  const over = (top: Color, below: Color): Color => {
    const mix = (i: 0 | 1 | 2) => top[i] * top[3] + below[i] * (1 - top[3]);
    return [mix(0), mix(1), mix(2), 1];
  };
  const light = ([r, g, b]: Color) => {
    const linear = (part: number) => {
      const c = part / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  };
  const contrast = (name: string, ground: Color) => {
    const [a, b] = [light(over(look(name), ground)), light(ground)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const solid = () => look("--solid");
  // A field, the chosen line of a list, and the round behind a face lie on top of it.
  const grounds = () => [
    solid(),
    ...["--well", "--raised", "--face"].map((name) => over(look(name), solid())),
  ];

  test.each(["--ink", "--ink-2", "--good", "--warn", "--bad"])("%s can be read", (ink) => {
    const weakest = Math.min(...grounds().map((ground) => contrast(ink, ground)));
    expect(weakest).toBeGreaterThanOrEqual(4.5);
  });

  test("an empty field can be found", () => {
    expect(contrast("--line-3", solid())).toBeGreaterThanOrEqual(3);
  });

  test("buttons can be read, and every team's colour can be seen", () => {
    expect(contrast("--on-ink", look("--ink"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast("--on-bad", look("--bad"))).toBeGreaterThanOrEqual(4.5);
    for (const [color] of PAINTS.entries()) {
      expect(contrast(`--paint-${color}`, solid()), `paint ${color}`).toBeGreaterThanOrEqual(2);
    }
  });
});

test.each([
  ["ANGLE (Intel, Intel(R) HD Graphics 530 (0x00001912) Direct3D11 vs_5_0 ps_5_0, D3D11)", true],
  ["Apple GPU", true],
  ["ANGLE (Mesa, llvmpipe (LLVM 20.1.2, 256 bits), OpenGL ES 3.2)", false],
  ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)))", false],
  ["ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11)", false],
])("%s is a graphics chip: %s", (name, really) => {
  const gl = { getExtension: () => null, getParameter: () => name };
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement;
  expect(chip(canvas, {})).toBe(really ? gl : null);
});
