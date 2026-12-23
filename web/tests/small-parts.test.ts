import { expect, test } from "vitest";
import { callSign, FLAGS } from "../src/flags";
import { suggestAddress, TEAM_ADDRESS } from "../src/rules";

test("every letter and digit has a flag", () => {
  expect(Object.keys(FLAGS).sort().join("")).toBe("0123456789abcdefghijklmnopqrstuvwxyz");
});

test.each([
  ["payments", "pay"],
  ["k8s-tools", "k8s"],
  ["a-team", "ate"], // there is no flag for a dash
  ["a-b", "ab"],
])("%s flies %s", (address, flags) => {
  expect(callSign(address).join("")).toBe(flags);
});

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
