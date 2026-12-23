import { type InputHTMLAttributes, useEffect, useId, useRef } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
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
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      <input
        id={id}
        aria-describedby={`${id}-hint ${id}-error`}
        aria-invalid={Boolean(error)}
        autoComplete="off"
        spellCheck={false}
        {...input}
      />
      {error && (
        <p className="error" id={`${id}-error`}>
          <Warning /> {error}
        </p>
      )}
    </div>
  );
}

export function Warning() {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 2 19 18H1zM9 8v5h2V8zm0 6.5v2h2v-2z" fill="currentColor" fillRule="evenodd" />
    </svg>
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
