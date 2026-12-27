/** The chart on the overview: one block is one change, painted like its team. */

import { type CSSProperties, useState } from "react";
import type { Action, Week } from "../api";
import { byPaint, paint } from "../paints";
import { count, dayOf, shortDay } from "../words";
import { Icon } from "./Icon";
import { Crate } from "./Mark";
import { Rolling } from "./Rolling";
import { Tip } from "./Tip";

type Team = { slug: string; name: string; color: number };
type Kind = Action | null; // null: all of them

const KINDS: [Kind, string][] = [
  [null, "All changes"],
  ["member_added", "People added"],
  ["role_changed", "Roles changed"],
  ["member_removed", "People removed"],
  ["team_created", "New teams"],
];

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const total = (week: Week, kind: Kind, team?: string) =>
  sum(
    week.changes
      .filter((one) => (!kind || one.action === kind) && (!team || one.team === team))
      .map((one) => one.count),
  );

/** How many changes there were, of one kind or all, in one team or all. */
export const changesIn = (weeks: Week[], kind: Kind, team?: string) =>
  sum(weeks.map((week) => total(week, kind, team)));

export function Changes({ weeks, teams }: { weeks: Week[]; teams: Team[] }) {
  const [kind, setKind] = useState<Kind>(null);
  const [asTable, setAsTable] = useState(false);
  const [touched, setTouched] = useState(false); // from then on, the blocks fall into place
  const stacked = teams.toSorted(byPaint);
  const half = weeks.length / 2;

  return (
    <section className="panel changes" aria-labelledby="changes">
      <div className="head">
        <h2 id="changes">Changes to the teams</h2>
        <button
          type="button"
          className="only only-small"
          aria-label={asTable ? "Show as a chart" : "Show as a table"}
          onClick={() => {
            setAsTable(!asTable);
            setTouched(true);
          }}
        >
          <Icon name={asTable ? "chart-column-stacked" : "table-2"} />
        </button>
      </div>
      <ul className="legend" aria-label="Colours">
        {stacked.map((team) => (
          <li key={team.slug}>
            <Crate color={team.color} width={16} />
            <span>{team.name}</span>
          </li>
        ))}
      </ul>
      {asTable ? (
        <Table weeks={weeks} teams={teams} kind={kind} />
      ) : (
        <Chart weeks={weeks} teams={stacked} kind={kind} falling={touched} />
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: these buttons choose what is shown, they are no form */}
      <div className="kpis" role="group" aria-label="In the last 4 weeks">
        {KINDS.map(([one, label]) => {
          const now = changesIn(weeks.slice(half), one);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={one === kind}
              onClick={() => {
                setKind(one);
                setTouched(true);
              }}
            >
              <span>{label}</span>
              <b>
                <Rolling number={now} />
              </b>
              <Difference by={now - changesIn(weeks.slice(0, half), one)} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Difference({ by }: { by: number }) {
  const words = by === 0 ? "as many as" : `${Math.abs(by)} ${by > 0 ? "more" : "fewer"} than`;
  return (
    <em>
      <span aria-hidden="true">{by === 0 ? "same" : `${by > 0 ? "+" : "−"}${Math.abs(by)}`}</span>
      <span className="for-screen-readers">, {words} in the 4 weeks before</span>
    </em>
  );
}

const ROOM = 192; // pixels for the week with the most changes
const BLOCK = 20; // the highest a block gets
const GAP = 4;
const THIN = 8; // lower blocks would only be lines, so the changes of a team become one block

type ChartProps = { weeks: Week[]; teams: Team[]; kind: Kind; falling: boolean };

function Chart({ weeks, teams, kind, falling }: ChartProps) {
  // The scale stays when somebody picks one kind of change: the stacks can then be compared.
  const most = Math.max(8, ...weeks.map((week) => total(week, null)));
  const step = Math.min(BLOCK + GAP, ROOM / most);
  const apart = step - GAP >= THIN;
  return (
    <div className="chart">
      <p className="chart-halves" aria-hidden="true">
        <span>The 4 weeks before</span>
        <span>Last 4 weeks</span>
      </p>
      {/* A new key lets the blocks fall again. */}
      <ol className={falling ? "weeks weeks-falling" : "weeks"} key={kind}>
        {weeks.map((week, w) => {
          const parts = teams
            .map((team) => ({ team, changes: total(week, kind, team.slug) }))
            .filter(({ changes }) => changes > 0);
          const blocks = parts.flatMap(({ team, changes }) =>
            apart
              ? Array.from({ length: changes }, () => ({ team, size: 1 }))
              : { team, size: changes },
          );
          const all = sum(parts.map(({ changes }) => changes));
          return (
            <Tip key={week.first_day} text={<WeekTip week={week} parts={parts} />}>
              <li style={{ "--w": w } as CSSProperties}>
                <span className="for-screen-readers">
                  {weekName(week)}: {count(all, "change")}
                  {parts.length > 0 && ". "}
                  {parts.map(({ team, changes }) => `${team.name} ${changes}`).join(", ")}
                </span>
                <span className="blocks" aria-hidden="true">
                  {blocks.map(({ team, size }, n) => (
                    <i
                      // biome-ignore lint/suspicious/noArrayIndexKey: a block is only its place
                      key={n}
                      style={
                        {
                          "--paint": paint(team.color),
                          "--n": n,
                          height: Math.max(2, size * step - GAP),
                        } as CSSProperties
                      }
                    />
                  ))}
                  <b>{all}</b>
                </span>
                <span className="week-name" aria-hidden="true">
                  {shortDay(dayOf(week.first_day))}
                </span>
              </li>
            </Tip>
          );
        })}
      </ol>
    </div>
  );
}

const weekName = (week: Week) =>
  `${shortDay(dayOf(week.first_day))} to ${shortDay(dayOf(week.last_day))}`;

function WeekTip({ week, parts }: { week: Week; parts: { team: Team; changes: number }[] }) {
  return (
    <>
      {weekName(week)}
      {parts.length === 0 && <small>nothing</small>}
      {/* in the order in which they are stacked: the first one is at the bottom */}
      {parts.toReversed().map(({ team, changes }) => (
        <span key={team.slug} className="tip-line">
          <Crate color={team.color} width={16} />
          {team.name}
          <b>{changes}</b>
        </span>
      ))}
    </>
  );
}

function Table({ weeks, teams, kind }: { weeks: Week[]; teams: Team[]; kind: Kind }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: on a phone the keyboard has to scroll this
    <section className="chart chart-table" aria-label="Changes per week" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Week from</th>
            {weeks.map((week) => (
              <th key={week.first_day} scope="col">
                {shortDay(dayOf(week.first_day))}
              </th>
            ))}
            <th scope="col">Sum</th>
          </tr>
        </thead>
        <tbody>
          {teams.map((team) => {
            const counts = weeks.map((week) => total(week, kind, team.slug));
            return (
              <tr key={team.slug}>
                <th scope="row">
                  <span className="name">
                    <Crate color={team.color} width={16} />
                    {team.name}
                  </span>
                </th>
                {counts.map((n, i) => (
                  <td key={weeks[i]?.first_day} className={n === 0 ? "dim" : undefined}>
                    {n}
                  </td>
                ))}
                <td>
                  <b>{sum(counts)}</b>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
