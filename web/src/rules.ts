/** The API checks everything itself. Checking here first only gives a faster, kinder answer. */

// Copies of two rules in the API. A test there (test_web.py) fails if they ever differ.
export const EMAIL = /^[!-?A-~]+@[!-?A-~]+\.[!-?A-~]+$/;
export const TEAM_ADDRESS = /^[a-z][a-z0-9-]{1,38}[a-z0-9]$/;

/** "Zahlungen & Rückgabe" becomes "zahlungen-ruckgabe". */
export function suggestAddress(name: string): string {
  return name
    .normalize("NFKD") // splits "ü" into "u" and its dots ...
    .replace(/\p{Mark}/gu, "") // ... and drops the dots
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+/, "") // must start with a letter
    .slice(0, 40)
    .replace(/-+$/, "");
}
