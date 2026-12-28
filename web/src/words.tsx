/** How Dockyard says what happened, and when. */

import type { Change, Me, Person, Role } from "./api";

export const roleName = (role: Role) => role.charAt(0).toUpperCase() + role.slice(1);

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "a", "a and b", "a, b and c" */
export const list = (words: string[], type: "conjunction" | "disjunction" = "conjunction") =>
  new Intl.ListFormat("en-GB", { type }).format(words);

/** With spaces that do not break: "1 December" stays on one line. */
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-GB", options);
  return (at: Date) => formatter.format(at).replaceAll(" ", "\u00a0");
};
const dayAndMonth = format({ day: "numeric", month: "long" });
const withYear = format({ day: "numeric", month: "long", year: "numeric" });
const withWeekday = format({ weekday: "long", day: "numeric", month: "long" });
const exact = format({ dateStyle: "long", timeStyle: "short" });
export const clock = format({ hour: "2-digit", minute: "2-digit" });
export const shortDay = format({ day: "numeric", month: "short" });

/** A date without a time, such as "2026-12-24", means that day wherever the reader is. */
export const dayOf = (date: string) => new Date(`${date}T00:00`);

const midnight = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate());
/** 0 is today, 1 is yesterday. Counted by the reader's clock, also when the clocks change. */
export const daysAgo = (at: Date, now = new Date()) =>
  Math.round((midnight(now).getTime() - midnight(at).getTime()) / 864e5);

export const date = (at: Date, now = new Date()) =>
  (at.getFullYear() === now.getFullYear() ? dayAndMonth : withYear)(at);

const DAYS_WE_COUNT = 7;

export function when(at: Date, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${count(minutes, "minute")} ago`;
  const days = daysAgo(at, now);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return days < DAYS_WE_COUNT ? `${days} days ago` : date(at, now);
}

/** The heading above all changes of one day. */
export function dayHeading(at: Date, now = new Date()): string {
  const days = daysAgo(at, now);
  if (days < 2) return days === 0 ? "Today" : "Yesterday";
  return at.getFullYear() === now.getFullYear() ? withWeekday(at) : withYear(at);
}

type WhenProps = {
  at: string;
  /** In the middle of a sentence it is "6 days ago", but "on 21 December". */
  inSentence?: boolean;
};

export function When({ at, inSentence = false }: WhenProps) {
  const moment = new Date(at);
  return (
    <>
      {inSentence && daysAgo(moment) >= DAYS_WE_COUNT && "on "}
      <time dateTime={at} title={exact(moment)}>
        {when(moment)}
      </time>
    </>
  );
}

const same = (a: Person | null, b: Person | Me | undefined) => a !== null && a.id === b?.id;

type SentenceProps = {
  change: Change;
  me?: Me;
  /** On the page of the team itself, its name would only be noise. */
  here?: boolean;
};

/** "You made Omar developer in Search" */
export function Sentence({ change, me, here = false }: SentenceProps) {
  const { action, actor, person, new_role: role } = change;
  const mine = same(actor, me);
  const who = <b>{mine ? "You" : actor.name}</b>;
  const whom = <b>{same(person, me) ? "you" : person?.name}</b>;
  const team = <b>{change.team_name}</b>;
  const toThemself = same(actor, person ?? undefined);

  if (action === "team_created")
    return (
      <>
        {who} created {here ? "the team" : team}
      </>
    );
  if (toThemself) {
    if (action === "member_removed")
      return (
        <>
          {who} left {here ? "the team" : team}
        </>
      );
    const verb = action === "member_added" ? "joined" : "became";
    if (verb === "joined")
      return (
        <>
          {who} joined {here ? "the team" : team} as {role}
        </>
      );
    return (
      <>
        {who} became {role}
        {here ? null : <> in {team}</>}
      </>
    );
  }
  if (action === "member_added") {
    return (
      <>
        {who} added {whom}
        {here ? null : <> to {team}</>} as {role}
      </>
    );
  }
  if (action === "role_changed")
    return (
      <>
        {who} made {whom} {role}
        {here ? null : <> in {team}</>}
      </>
    );
  return (
    <>
      {who} removed {whom}
      {here ? null : <> from {team}</>}
    </>
  );
}
