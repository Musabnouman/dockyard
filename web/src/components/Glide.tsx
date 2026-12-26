import { Highlight, HighlightItem } from "@animate-ui/react/primitives/effects/highlight";
import type { ReactElement, ReactNode } from "react";

/** Rows with one mark for all of them: it glides to the row under the pointer. */
export function Glide({ children }: { children: ReactNode }) {
  return (
    <Highlight
      mode="parent"
      controlledItems
      hover
      click={false}
      exitDelay={0}
      className="glide"
      containerClassName="glides"
    >
      {children}
    </Highlight>
  );
}

export function GlideRow({ value, children }: { value: string; children: ReactElement }) {
  return (
    <HighlightItem asChild value={value}>
      {children}
    </HighlightItem>
  );
}
