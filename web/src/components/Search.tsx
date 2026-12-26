import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useOpen, useShell, useSignOut } from "../shell";
import { switchTheme, useTheme } from "../theme";
import { roleName } from "../words";
import { Icon } from "./Icon";
import { Crate } from "./Mark";
import { Modal } from "./Modal";

type Found = { id: string; glyph: ReactNode; name: string; note?: string; go: () => void };

/** Goes to a team, or does something, without looking for the right button. */
export function Search({ open, onClose }: { open: boolean; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <Modal
      open={open}
      onClose={onClose}
      className="finder"
      aria-label="Search"
      initialFocus={input}
    >
      <Finder input={input} onDone={onClose} />
    </Modal>
  );
}

type FinderProps = {
  input: React.RefObject<HTMLInputElement | null>;
  onDone: () => void;
};

function Finder({ input, onDone }: FinderProps) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const groups = useFinds(query, onDone);
  const all = groups.flatMap(([, finds]) => finds);
  const current = all[at];

  // biome-ignore lint/correctness/useExhaustiveDependencies: moving the mark is the trigger
  useEffect(() => {
    document.getElementById(`${id}-${current?.id}`)?.scrollIntoView({ block: "nearest" });
  }, [current?.id]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return; // still choosing a Chinese or Japanese word
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && all.length > 0) setAt((at + step + all.length) % all.length);
    else if (event.key === "Enter") current?.go();
    else return;
    event.preventDefault();
  }

  return (
    <>
      <label className="finder-field">
        <Icon name="search" size={20} />
        <input
          ref={input}
          role="combobox"
          aria-label="Go to a team, or do something"
          aria-expanded="true"
          aria-controls={id}
          aria-autocomplete="list"
          aria-activedescendant={current && `${id}-${current.id}`}
          autoComplete="off"
          spellCheck={false}
          placeholder="Go to a team, or do something"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
        />
        <span className="keys" aria-hidden="true">
          Esc
        </span>
      </label>
      <div className="finder-list" role="listbox" id={id} aria-label="Found">
        {groups.map(([title, finds]) => (
          // biome-ignore lint/a11y/useSemanticElements: a group inside a list box, not a form
          <div key={title} role="group" aria-label={title}>
            <p className="finder-title" aria-hidden="true">
              {title}
            </p>
            {finds.map((find) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: the field above has the keys
              <div
                key={find.id}
                role="option"
                id={`${id}-${find.id}`}
                aria-selected={find === current}
                tabIndex={-1}
                className="finder-row"
                onPointerMove={() => setAt(all.indexOf(find))}
                onClick={find.go}
              >
                <span className="finder-glyph">{find.glyph}</span>
                <b>{find.name}</b>
                <span className="sub">{find.note}</span>
              </div>
            ))}
          </div>
        ))}
        {all.length === 0 && <p className="finder-none">Nothing is called “{query.trim()}”.</p>}
      </div>
    </>
  );
}

function useFinds(query: string, onDone: () => void): [string, Found[]][] {
  const shell = useShell();
  const theme = useTheme();
  const open = useOpen();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const visit = (page: string) => () => {
    onDone();
    navigate(page);
  };

  const teams: Found[] = (shell?.teams ?? []).map((team) => ({
    id: `team-${team.slug}`,
    glyph: <Crate color={team.color} />,
    name: team.name,
    note: team.my_role ? roleName(team.my_role) : undefined,
    go: visit(`/teams/${team.slug}`),
  }));
  const things: Found[] = [
    {
      id: "activity",
      glyph: <Icon name="history" />,
      name: "See all activity",
      go: visit("/activity"),
    },
    {
      id: "theme",
      glyph: <Icon name={theme === "day" ? "moon" : "sun"} />,
      name: theme === "day" ? "Switch to night" : "Switch to daylight",
      go() {
        onDone();
        const button = document.querySelector("[data-theme-button]");
        // Once this window is gone: the browser takes a picture of the page as it is.
        if (button) setTimeout(() => switchTheme(button), 220);
      },
    },
    {
      id: "sign-out",
      glyph: <Icon name="log-out" />,
      name: "Sign out",
      go() {
        onDone();
        signOut();
      },
    },
  ];
  if (shell?.me.is_platform_admin) {
    things.unshift({
      id: "new-team",
      glyph: <Icon name="plus" />,
      name: "New team",
      go: () => open("new-team"),
    });
  }

  const wanted = query.trim().toLowerCase();
  const fits = ({ name, id }: Found) => `${name} ${id}`.toLowerCase().includes(wanted);
  const groups: [string, Found[]][] = [
    ["Teams", teams.filter(fits)],
    ["Do", things.filter(({ name }) => name.toLowerCase().includes(wanted))],
  ];
  return groups.filter(([, finds]) => finds.length > 0);
}
