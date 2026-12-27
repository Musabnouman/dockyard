import { type FormEvent, type RefObject, useMemo, useRef, useState } from "react";
import { createTeam } from "../api";
import { PAINTS, paint, rarestPaint } from "../paints";
import { EMAIL, suggestAddress, TEAM_ADDRESS } from "../rules";
import { useShell } from "../shell";
import { useSay } from "../status";
import { useSave } from "../useSave";
import { cargoOf } from "../yard/views";
import { expectContainer, Yard } from "../yard/Yard";
import { Field, FormProblem, useFocusFirstError } from "./Field";
import { Crate } from "./Mark";
import { Modal, ModalText, ModalTitle } from "./Modal";

export function NewTeam({ open, onClose }: { open: boolean; onClose: () => void }) {
  const first = useRef<HTMLInputElement>(null); // the name, although the colours stand before it
  return (
    <Modal open={open} onClose={onClose} className="new-team" initialFocus={first}>
      <NewTeamForm first={first} onClose={onClose} />
    </Modal>
  );
}

type Errors = { name?: string; address?: string; maintainer?: string; form?: string };

type FormProps = { first: RefObject<HTMLInputElement | null>; onClose: () => void };

function NewTeamForm({ first, onClose }: FormProps) {
  const teams = useShell()?.teams ?? [];
  const say = useSay();
  const { save, busy } = useSave();
  const [name, setName] = useState("");
  const [typedAddress, setTypedAddress] = useState<string | null>(null);
  const [maintainer, setMaintainer] = useState("");
  const [color, setColor] = useState(() => rarestPaint(teams));
  const [errors, setErrors] = useState<Errors>({});
  const form = useFocusFirstError(errors);
  const address = typedAddress ?? suggestAddress(name); // follows the name until edited by hand
  const cargo = useMemo(() => cargoOf([{ slug: "new", name: name.trim(), color }]), [name, color]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const email = maintainer.trim().toLowerCase();
    const found: Errors = {};
    if (!name.trim()) found.name = "Give the team a name.";
    if (!TEAM_ADDRESS.test(address))
      found.address =
        "Use 3 to 40 small letters, digits and dashes. Start with a letter, end without a dash.";
    if (!EMAIL.test(email)) found.maintainer = "Write an email address, like nina@example.com.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    save({
      async change() {
        const team = await createTeam({ slug: address, name, maintainer: email, color });
        expectContainer(team.slug);
        return team;
      },
      leadsTo: "/",
      done(team) {
        onClose();
        say(`Created ${team.name}. Its maintainer is ${email}.`, "good", "/");
      },
      problems: {
        409: () => setErrors({ address: "Another team already has this address." }),
      },
      explain: (words) => setErrors({ form: words }),
    });
  }

  return (
    <form ref={form} onSubmit={submit} noValidate>
      <div className="new-team-look">
        <Yard look="sample" cargo={cargo} />
        <fieldset className="swatches">
          <legend>Colour of its container</legend>
          {PAINTS.map((one, i) => (
            <label key={one.name} title={one.name}>
              <input
                type="radio"
                name="color"
                checked={i === color}
                onChange={() => setColor(i)}
                aria-label={one.name}
              />
              <Crate color={i} width={32} />
            </label>
          ))}
        </fieldset>
      </div>
      <div className="new-team-words" style={{ "--paint": paint(color) } as React.CSSProperties}>
        <ModalTitle>New team</ModalTitle>
        <ModalText>A team has its own people, and later its own apps.</ModalText>
        <Field
          ref={first}
          label="Name"
          value={name}
          maxLength={100}
          error={errors.name}
          onChange={(event) => setName(event.target.value)}
        />
        <Field
          label="Address"
          hint="Part of every web address of this team. It cannot be changed later."
          value={address}
          maxLength={40}
          autoCapitalize="none"
          error={errors.address}
          onChange={(event) => setTypedAddress(event.target.value.toLowerCase())}
        />
        <Field
          label="First maintainer"
          hint="Their email address. They decide who is in the team."
          type="email"
          autoCapitalize="none"
          value={maintainer}
          error={errors.maintainer}
          onChange={(event) => setMaintainer(event.target.value)}
        />
        <FormProblem>{errors.form}</FormProblem>
        <div className="row row-end">
          <button type="button" className="button button-quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button" aria-disabled={busy}>
            Create team
          </button>
        </div>
      </div>
    </form>
  );
}
