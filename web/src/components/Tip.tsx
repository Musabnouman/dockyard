/** One small label for the whole app. It goes to whatever the pointer or the keyboard is on. */

import { Tooltip } from "@animate-ui/react/primitives/base-ui/tooltip";
import type { ReactElement, ReactNode } from "react";

const tips = Tooltip.createHandle<ReactNode>();

export function Tip({ text, children }: { text: ReactNode; children: ReactElement }) {
  return <Tooltip.Trigger handle={tips} payload={text} delay={120} render={children} />;
}

export function Tips() {
  return (
    <Tooltip.Root handle={tips}>
      {({ payload }) => (
        <Tooltip.Portal>
          <Tooltip.Positioner sideOffset={10} collisionPadding={10} className="tip-place">
            <Tooltip.Popup className="tip">{payload}</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      )}
    </Tooltip.Root>
  );
}
