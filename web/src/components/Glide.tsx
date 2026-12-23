import { Component, createRef, type ReactNode } from "react";

/**
 * When a part of the page opens, appears or goes, its neighbours glide to their new places.
 *
 * The page itself changes at once and can be used at once; only the picture takes time. That is
 * why this does not use <ViewTransition>: React ignores every key and click while the browser
 * prepares one. Between two pages nobody notices, but in the middle of work it loses input.
 *
 * A class, because only a class can look at the page just before React changes it.
 */
export class Glide extends Component<{ className: string; children: ReactNode }> {
  box = createRef<HTMLDivElement>();

  /** Everything marked with data-glide, and how far from the top it is right now. */
  places() {
    const parts = this.box.current?.querySelectorAll("[data-glide]") ?? [];
    return new Map([...parts].map((part) => [part, part.getBoundingClientRect().top]));
  }

  override getSnapshotBeforeUpdate() {
    return this.places();
  }

  override componentDidUpdate(_props: unknown, _state: unknown, before: Map<Element, number>) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const part of before.keys()) {
      for (const unfinished of part.getAnimations()) unfinished.cancel();
    }
    for (const [part, now] of this.places()) {
      const was = before.get(part);
      if (was === now) continue;
      const start =
        was === undefined
          ? { opacity: 0, transform: "translateY(-16px)" } // new here: comes out from under the row above
          : { transform: `translateY(${was - now}px)` };
      part.animate([start, {}], { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  }

  override render() {
    return (
      <div className={this.props.className} ref={this.box}>
        {this.props.children}
      </div>
    );
  }
}
