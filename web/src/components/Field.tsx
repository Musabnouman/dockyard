import {
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useRef,
} from "react";
import { Icon } from "./Icon";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  ref?: Ref<HTMLInputElement>;
  label: string;
  hint?: string;
  error?: string;
};

/** A text field whose hint and error are also read out by screen readers. */
export function Field({ label, hint, error, ...input }: Props) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="in"
        aria-describedby={`${id}-hint ${id}-error`}
        aria-invalid={Boolean(error)}
        autoComplete="off"
        spellCheck={false}
        {...input}
      />
      {hint && !error && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="hint hint-bad" id={`${id}-error`}>
          <Icon name="circle-alert" size={14} width={2} />
          {error}
        </p>
      )}
    </div>
  );
}

/** What went wrong with the whole form, not with one field. */
export function FormProblem({ children }: { children: ReactNode }) {
  return (
    <div role="alert">
      {children && (
        <p className="hint hint-bad">
          <Icon name="circle-alert" size={14} width={2} />
          {children}
        </p>
      )}
    </div>
  );
}

/** After a failed check, put the cursor in the first field that needs attention. */
export function useFocusFirstError(errors: object) {
  const form = useRef<HTMLFormElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new set of errors is the trigger
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [errors]);
  return form;
}
