import { AnimatePresence, motion } from "motion/react";
import type { Change } from "../api";
import { useShell } from "../shell";
import { Sentence, When } from "../words";
import { Face } from "./Mark";

/** The latest changes. A new one comes in at the top and pushes the others down. */
export function Feed({ changes, here = false }: { changes: Change[]; here?: boolean }) {
  const me = useShell()?.me;
  // Only for teams from before Dockyard wrote anything down: today, creating one is a line itself.
  if (changes.length === 0) return <p className="aside">No change is on record yet.</p>;
  return (
    <ul className="feed">
      <AnimatePresence initial={false}>
        {changes.map((change) => (
          <motion.li
            key={change.id}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.36, ease: [0.23, 1, 0.32, 1] }}
          >
            <div className="feed-line">
              <Face name={change.actor.name} />
              <p>
                <Sentence change={change} me={me} here={here} />
                <small>
                  <When at={change.at} />
                </small>
              </p>
            </div>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
