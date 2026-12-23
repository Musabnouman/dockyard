import { useId } from "react";
import type { Role } from "../api";

// Listed from least to most powerful. If the API ever gains or loses a role, this object stops
// matching the generated Role type and the build fails until somebody describes the new one.
const ABOUT: Record<Role, string> = {
  viewer: "Sees the team and what it runs.",
  developer: "Also deploys to preview and staging.",
  maintainer: "Also approves production releases and decides who is in the team.",
};
const ROLES = Object.keys(ABOUT) as Role[];

export const roleName = (role: Role) => role.charAt(0).toUpperCase() + role.slice(1);

type Props = { legend: string; value: Role; onChange: (role: Role) => void };

export function RoleChoice({ legend, value, onChange }: Props) {
  const id = useId();
  return (
    <fieldset className="roles">
      <legend>{legend}</legend>
      {ROLES.map((role) => (
        <label key={role}>
          <input
            type="radio"
            name={id}
            // Clicking anywhere on the label works, yet the role's name stays short when read out.
            aria-labelledby={`${id}-${role}`}
            aria-describedby={`${id}-${role}-about`}
            value={role}
            checked={role === value}
            onChange={() => onChange(role)}
          />
          <span>
            <span id={`${id}-${role}`}>{roleName(role)}</span>
            <span id={`${id}-${role}-about`} className="hint">
              {ABOUT[role]}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
