import { useState } from "react";
import { useLoaderData, useSearchParams } from "react-router";
import type { Action, Change } from "../api";
import { Choice } from "../components/Choice";
import { Crate, Face } from "../components/Mark";
import { Page } from "../components/Page";
import { type Filter, getLog, type loadActivity, readFilter, writeFilter } from "../loaders";
import { useShell } from "../shell";
import { useSave } from "../useSave";
import { clock, dayHeading, daysAgo, Sentence } from "../words";

const KINDS: [Action | "", string][] = [
  ["", "All kinds of change"],
  ["team_created", "New teams"],
  ["member_added", "People added"],
  ["role_changed", "Roles changed"],
  ["member_removed", "People removed"],
];

export function ActivityPage() {
  const log = useLoaderData<typeof loadActivity>();
  const teams = useShell()?.teams ?? [];
  const [search, setSearch] = useSearchParams();
  const filter = readFilter(search);
  const choose = (changed: Filter) =>
    setSearch(writeFilter({ ...filter, ...changed }), { preventScrollReset: true });

  return (
    <Page title="Activity" className="window-log">
      <div className="log">
        <h1>Every change, in order</h1>
        <p>
          Who did what, in which team, and when. Lines can be added here, but never edited or
          deleted.
        </p>
        <div className="row">
          <Choice
            label="Team"
            className="pick pick-round"
            value={filter.team ?? ""}
            options={[
              ["", "All teams"],
              ...teams.map(({ slug, name }) => [slug, name] as [string, string]),
            ]}
            onChange={(team) => choose({ team })}
          />
          <Choice
            label="Kind of change"
            className="pick pick-round"
            value={filter.action ?? ""}
            options={KINDS}
            onChange={(action) => choose({ action: action || undefined })}
          />
        </div>
        {/* A new key: with another filter, or after a new change, the list starts from the top. */}
        <Lines key={`${search} ${log.lines[0]?.id}`} {...log} filter={filter} />
      </div>
    </Page>
  );
}

type LinesProps = Awaited<ReturnType<typeof getLog>> & { filter: Filter };

function Lines({ lines: newest, more: isMore, filter }: LinesProps) {
  const [lines, setLines] = useState(newest);
  const [more, setMore] = useState(isMore);
  const { save: load, busy } = useSave();
  if (lines.length === 0) return <p className="log-empty">Nothing like this has happened yet.</p>;

  const days = Map.groupBy(lines, ({ at }) => daysAgo(new Date(at)));
  return (
    <>
      {[...days.values()].map((day) => (
        <Day key={day[0]?.at} changes={day} />
      ))}
      {more && (
        <div className="log-more">
          <button
            type="button"
            className="button button-quiet"
            aria-disabled={busy}
            onClick={() =>
              load({
                change: () => getLog(filter, lines.at(-1)?.id),
                done: (older) => {
                  setLines([...lines, ...older.lines]);
                  setMore(older.more);
                },
              })
            }
          >
            Show older changes
          </button>
        </div>
      )}
    </>
  );
}

function Day({ changes }: { changes: Change[] }) {
  const shell = useShell();
  const [first] = changes;
  if (!first) return null;
  return (
    <section>
      <h2>{dayHeading(new Date(first.at))}</h2>
      <ul>
        {changes.map((change) => (
          <li key={change.id} className="log-line">
            <time className="sub" dateTime={change.at}>
              {clock(new Date(change.at))}
            </time>
            <Face name={change.actor.name} />
            <p>
              <Sentence change={change} me={shell?.me} />
            </p>
            <span className="name" aria-hidden="true">
              <Crate
                color={shell?.teams.find(({ slug }) => slug === change.team_slug)?.color ?? 0}
              />
              <span>{change.team_name}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
