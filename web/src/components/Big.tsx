import type { ReactNode } from "react";
import { Rolling } from "./Rolling";

/** The one number to look at first on a page, and what it counts. Never more than one per page. */
export function Big({ number, children }: { number: number | null; children: ReactNode }) {
  return (
    <p className="big">
      <b>{number === null ? "?" : <Rolling number={number} />}</b>
      <span>{children}</span>
    </p>
  );
}
