# Dockyard design system

Read this before changing a page. Every colour, size and movement in `src/styles.css` is listed
here with its job. Change both files in the same commit.

## 1. Theme

A dockyard is where ships are built, checked and sent out. The page is a ship seen from the quay:
a dark **hull** carries the name of what you are looking at in wide, heavy letters, a thin
**red line** marks where the hull meets the water, and the work happens on the pale **sea** below.

**The one idea: every team flies its own flags.** Ships identify themselves with signal flags, one
flag per letter, read from top to bottom. A team flies the first three letters or digits of its
address in the real International Code of Signals: `payments` flies P, A, Y. The flags are the
team's icon wherever it appears, so a list of teams can be scanned by colour, and nobody has to
upload a logo. They behave like flags too: they are hoisted, they fly in the wind, and they travel
with you from the list to the team's page.

Everything else stays quiet. People come here to finish a task, so navigation, buttons, lists and
forms look and work the way they do in every good tool.

## 2. Colour

Flags are the only colourful thing on a page. Buttons, borders and text use ink and sea, which
keeps red free to mean "careful". Ratios are WCAG 2.2 contrast against the sea and the deck, the
lower of the two. Text needs 4.5, the edge of a field needs 3.

| Token           | Light     | Dark      | Job                                                 | Light | Dark |
| --------------- | --------- | --------- | --------------------------------------------------- | ----- | ---- |
| `--sea`         | `#E3EBEC` | `#0C1A24` | page background                                     |       |      |
| `--deck`        | `#F6F9F9` | `#132531` | fields, open rows, notices                          |       |      |
| `--ink`         | `#10263B` | `#E6EEF0` | text, main button, status line                      | 12.7  | 13.4 |
| `--muted`       | `#47596A` | `#9DB0BC` | secondary text                                      | 6.0   | 7.0  |
| `--line`        | `#B9C7CC` | `#2C4353` | lines between rows, never the only sign of anything |       |      |
| `--edge`        | `#6B7F8C` | `#6F8896` | edges of fields and quiet buttons                   | 3.4   | 4.2  |
| `--link`        | `#005EB8` | `#8CC1F5` | links, focus ring                                   | 5.3   | 8.3  |
| `--danger`      | `#B00E25` | `#FF9A9F` | text about errors and removal                       | 5.9   | 7.8  |
| `--danger-fill` | `#B00E25` | `#C8102E` | button that removes, with white text                | 7.2   | 5.9  |
| `--hull`        | `#10263B` | `#08131C` | header, with white text                             | 15.4  | 18.8 |
| `--hull-muted`  | `#B7C6D1` | `#A9BAC6` | secondary text on the hull                          | 8.8   | 9.4  |
| `--boot-top`    | `#A63A2B` | `#A63A2B` | the red line, decoration only                       |       |      |

Flag colours are fixed in both modes: red `#C8102E`, blue `#005EB8`, yellow `#FFD100`, black
`#2D2926`, white `#F5F5F5`. Blue, red and black nearly vanish on the hull, white and yellow nearly
vanish on the sea. So every flag has a thin outline, and a flag never says anything that the text
beside it does not also say.

Light or dark follows the computer's setting.

## 3. Type

One family, Archivo, shipped with the app (nothing is loaded from another site). Its width axis
gives two voices:

| Use                          | Size                       | Weight                          | Width | Line height |
| ---------------------------- | -------------------------- | ------------------------------- | ----- | ----------- |
| Name on the hull (`h1`)      | 2.75rem, 2rem on phones    | 750                             | 125%  | 1.05        |
| Name over 40 characters      | 1.5rem on phones           | 750                             | 125%  | 1.05        |
| The word on the sign-in page | 12.5% of the content width | 750                             | 125%  | 1.05        |
| Section heading (`h2`)       | 1.25rem                    | 650                             | 100%  | 1.3         |
| Text, fields, buttons        | 1rem                       | 400, 600 for labels and buttons | 100%  | 1.5         |
| Secondary text               | 0.875rem                   | 400                             | 100%  | 1.45        |

The wide voice belongs to the name on the hull and the word Dockyard. Never on labels or buttons.
Sentences stay under 68 characters per line.

## 4. Components

- **Hull.** Navigation row, then the name, then one sentence about you and this page. The team's
  flags hang on a halyard (a thin vertical rope) at the right. Ends in the 6px red line.
- **Sign-in.** The word Dockyard fills the hull, each letter under its own flag. This is where people
  learn what the flags on the other pages mean.
- **Sea.** Thirteen broken lines, the way old sea charts engraved water. Only on pages without work on
  them: signing in, no teams yet, an address with nothing behind it. It takes the space that is left
  under the text, never the space behind it.
- **List.** Rows separated by lines, no boxes. A row under the mouse turns `--deck`. A row that is being edited opens in place on
  `--deck`. No pop-ups: the person keeps seeing what they are changing.
- **Main button.** Ink with deck-coloured text, `--muted` under the mouse. At most one per form.
- **Quiet button.** `--edge` outline, no fill, `--line` under the mouse.
- **Danger button.** Filled red, only for the last step of a removal. The step that leads there is
  a quiet button with danger text.
- **Field.** Label above, hint below the label, error below the field with an icon and words.
  Examples go in the hint, never in the field as grey text.
- **Role choice.** Three radio buttons, each with a sentence that says what the role allows. Never
  a menu that saves by itself.
- **Status line.** A bar at the bottom edge that says what just happened. It stays until the next
  action or until it is dismissed, because some people read slowly.
- All controls are at least 44px high with 6px corners. The focus ring is 3px, 2px away from the
  control, `--link` on the page and white on the hull.

Every control has: normal, hover, focus, pressed, busy, error. A busy button keeps its place and
its focus, says what it is doing, and ignores a second click.

## 5. Layout

- Content is at most 68rem wide, everything aligned to the same left edge.
- Spacing steps: 4, 8, 12, 16, 24, 32, 48, 64px. More space above a heading than below it.
- Wide screens: the list on the left, the form that adds to it on the right (20rem). Under 56rem
  the form moves below the list.

## 6. Depth and movement

No shadows, no gradients, no blur. Depth comes from the hull, the sea and the deck. Only the flags
have light and shade, because cloth has folds.

Something moves for one of two reasons: it would move in a dockyard, or the person just changed it and
should see where it went. Nothing loops. Whatever starts by itself is at rest within five seconds,
because movement beside a text makes it hard to read for some people (WCAG 2.2.2).

| What moves                                  | When                                      | How long                        |
| ------------------------------------------- | ----------------------------------------- | ------------------------------- |
| Flags are hoisted                           | sign-in page opens, a team is being named | 220ms, 45ms apart               |
| Flags fly in the wind                       | once hoisted, and under the mouse         | 4s, then soft folds stay        |
| The sea drifts                              | its page opens                            | 4.8s, once                      |
| Flags travel between the list and the rope  | going to a team and back                  | 460ms, 50ms apart               |
| The name on the hull changes                | going to another page                     | old one out 90ms, new one 240ms |
| A row opens like a drawer, others make room | changing, adding or removing somebody     | 240ms                           |
| A button gives way by 1px                   | pressed                                   | 80ms                            |

- With reduced motion switched on, nothing moves at all. Without WebGL, the flags are flat.
- Nobody waits for a movement. The page changes at once and only the picture catches up, so whatever
  opens can be used from the first moment.
- `src/wind.ts` draws the cloth, and `Glide.tsx` moves rows inside a page. React's `<ViewTransition>`
  is only for going from one page to another: while the browser prepares one, React ignores every key
  and click.
- We use no animation library and no ready-made effects: they look like every other site that uses
  them, and every library is code that somebody has to keep safe.

## 7. Words

- Say what happened and what to do next: "Payments already has bob@example.com. Change their role
  in the list."
- A button names its result ("Add to Payments"), and the status line repeats it ("Added ...").
- Sentence case. No exclamation marks, no "oops", no apologies.
- An empty list explains how it gets filled.
- Nobody's pronouns are known: use the name or "they".

## 8. Do and do not

| Do                                                   | Do not                                 |
| ---------------------------------------------------- | -------------------------------------- |
| Put the team's name next to its flags                | Use a flag as a button or as a warning |
| Say which team in every sentence that changes access | "Are you sure?"                        |
| Show a viewer who can help them                      | Show controls that will be refused     |
| Keep what was typed when saving fails                | Clear a form after an error            |
| Test with a 100 character team name                  | Cut names off with dots                |
| Move things to show what changed                     | Add an effect because it looks nice    |

## 9. Checks before merging a page

Light and dark, 360px and 1280px wide, 200% zoom, keyboard only, reduced motion, a slow answer, a
failed answer, an empty list. `npm run e2e` runs the automatic part.
