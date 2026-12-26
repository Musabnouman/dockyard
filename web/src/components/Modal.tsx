import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import type { ComponentProps, ReactNode } from "react";

type Props = {
  open: boolean;
  onClose: () => void;
  className?: string;
  /** Slide in from this side of the screen instead of growing in the middle. */
  side?: "left";
  children: ReactNode;
} & Pick<
  ComponentProps<typeof Dialog.Popup>,
  "role" | "initialFocus" | "finalFocus" | "aria-label"
>;

const OUT = [0.23, 1, 0.32, 1] as const;
const arrive = { duration: 0.2, ease: OUT };
const slide = { duration: 0.28, ease: OUT };
const leave = { duration: 0.13, ease: OUT };

/** A window above the page. Escape, or a press beside it, closes it. */
export function Modal({ open, onClose, className = "", side, children, ...popup }: Props) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="veil" transition={arrive} exitTransition={leave} />
        <Dialog.Viewport className="stand">
          <Dialog.Popup
            className={`dialog ${className}`}
            data-side={side}
            transition={side ? slide : arrive}
            exitTransition={leave}
            {...popup}
          >
            {children}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const ModalTitle = Dialog.Title;
export const ModalText = Dialog.Description;
