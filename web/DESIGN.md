# Dockyard design system

Read this before changing a page. Every colour, size and movement in `src/styles.css` is listed
here with its job. Change both files in the same commit.

## 1. Theme

A dockyard at night, seen from the quay. Steel containers stand on wet ground under one floodlight,
and in front of them a single sentence says what needs somebody today.

**The one idea: every team is a container.** The name of the team is painted on its side, in one of
eight paints. The yard on the overview is the list of teams: a crane sets down the container of a
new team, a click on a container opens its team, and the camera flies there. Seen from the side,
the same container is the team's icon everywhere else. In the chart it is one block, and one block
is one change.

**The other thing people remember is the change from night to day.** The dark page is black goo. It
creeps over the light page from corner to corner with thin strands and pulls itself along them. By
day it draws back into its corner.

Everything else stays quiet. People come here to finish a task, so navigation, lists and forms look
and work the way they do in every good tool.

It starts at night. The sun at the top right changes that, and the choice stays in the browser.
Signing in is always at night.

## 2. Colour

The page is grey, and the teams are the only colourful thing on it. Orange belongs to Dockyard: the
logo and the ring around whatever has the keyboard focus. Green, yellow and red say how something
is, always next to words that say the same.

The numbers are contrast ratios (WCAG 2.2) on the worst of the five surfaces a text can lie on.
Text needs 4.5. Edges of fields and the focus ring need 3. `tests/small-parts.test.tsx` calculates
them from the style sheet, so a colour that is too weak fails the tests.

| Token                    | Night                | Day                   | Job                                                 | Night | Day  |
| ------------------------ | -------------------- | --------------------- | --------------------------------------------------- | ----- | ---- |
| `--ground`               | `#0C0E10`            | `#D8DAD8`             | the sidebar, and around the window                  |       |      |
| `--window`               | `#141618`            | `#E8E9E7`             | the page                                            |       |      |
| `--panel-a`, `--panel-b` | `#1F2326`, `#1A1D20` | `#FDFDFC`, `#F7F7F5`  | a panel, from its upper to its lower edge           |       |      |
| `--well`                 | `#111315`            | `#FFFFFF`             | inside of a field                                   |       |      |
| `--raised`               | `#2A2F33`            | `#E6E8E6`             | chosen, or under the pointer                        |       |      |
| `--face`                 | `#2A2F33`            | black, 9%             | circle behind somebody's first letter               |       |      |
| `--line`                 | white, 7.5%          | black, 10%            | lines between rows, never the only sign of anything |       |      |
| `--line-2`               | white, 15%           | black, 20%            | edges of buttons, menus and windows                 |       |      |
| `--line-3`               | `#70787E`            | `#7E8589`             | edges of fields: an empty one has to be found       | 3.5   | 3.1  |
| `--ink`                  | `#F4F5F5`            | `#15181A`             | text, main button                                   | 14.5  | 12.7 |
| `--ink-2`                | `#AAB2B8`            | `#4B5359`             | explanations                                        | 7.4   | 5.6  |
| `--ink-3`                | `#8B949B`            | `#565F66`             | names of columns, times, examples in fields         | 5.1   | 4.6  |
| `--on-ink`               | `#141618`            | `#FFFFFF`             | text on `--ink`                                     | 16.6  | 17.8 |
| `--brand`                | `#FF7A2F`            | `#C4470D`             | focus ring, edge of the field in use. Never text    | 6.1   | 3.5  |
| `--good`                 | `#63CF9B`            | `#156B45`             | it works                                            | 8.2   | 4.6  |
| `--warn`                 | `#F2B84B`            | `#815400`             | somebody has to look at it                          | 8.8   | 4.7  |
| `--bad`                  | `#FF8577`            | `#B3261E`             | errors, and the button that takes something away    | 6.7   | 4.7  |
| `--on-bad`               | `#1D0A07`            | `#FFFFFF`             | text on `--bad`                                     | 8.1   | 6.5  |
| `--veil`                 | `rgb(8 9 10 / 0.66)` | `rgb(30 34 36 / 0.4)` | over the page while a window is open                |       |      |

**The eight paints.** The API stores only the number. The marks on the page need other shades by day
than at night. The containers in the yard have one paint, and the light does the rest.

| Number | Name    | Night     | Day       | Steel in the yard |
| ------ | ------- | --------- | --------- | ----------------- |
| 0      | Red     | `#DD453E` | `#C42D24` | `#B8412C`         |
| 1      | Orange  | `#DB7334` | `#C76017` | `#DD6B20`         |
| 2      | Yellow  | `#C5960E` | `#B08B13` | `#D8A32A`         |
| 3      | Green   | `#41995E` | `#208245` | `#2C7A4B`         |
| 4      | Teal    | `#12B2AB` | `#008C83` | `#1D8585`         |
| 5      | Sky     | `#3AA6E3` | `#287EB8` | `#3A7AB8`         |
| 6      | Cobalt  | `#5C66D3` | `#3844BE` | `#2B4688`         |
| 7      | Magenta | `#D24D8B` | `#952C6B` | `#97386B`         |

A paint never says anything that the text beside it does not also say: two teams can have the same
one. In the chart they are stacked in an order that keeps neighbours apart for colour-blind readers
(`paints.ts`).

**Roles** are three shades of the ink: maintainer all of it, developer `--developer` (64% at night,
72% by day), viewer `--viewer` (36%, 48%). Each differs from the next one, and the lightest from the
panel, by at least 2.1.

## 3. Type

One family, Mona Sans, shipped with the app (nothing is loaded from another site). Its width axis
gives two voices. The wide one is painted on the containers, so it belongs to headlines, large
numbers and the word Dockyard. Never to labels or buttons.

1rem is 10 pixels, and up to 11 in a wide window. Whoever chose a larger text size in the browser
gets everything larger.

| Use                                   | Size                            | Weight                          | Width | Line height |
| ------------------------------------- | ------------------------------- | ------------------------------- | ----- | ----------- |
| Headline of the sign-in page          | 6.8rem, 4.6rem on phones        | 620                             | 118%  | 1.03        |
| Name of a team on its page            | 5.6rem, 4rem in a narrow window | 620                             | 118%  | 1.04        |
| The same with more than 24 characters | 3.4rem                          | 620                             | 118%  | 1.15        |
| Other headlines (`h1`)                | 4.2rem, 3.2rem on phones        | 620                             | 118%  | 1.1         |
| Title of a window above the page      | 2.4rem                          | 620                             | 114%  | 3rem        |
| Large numbers                         | 2.6rem                          | 600                             | 115%  | 3rem        |
| The word Dockyard                     | 1.8rem, 2rem at sign-in         | 660                             | 122%  | 2.4rem      |
| Title of a panel (`h2`)               | 1.6rem                          | 600                             | 106%  | 2.2rem      |
| The sentence under a headline         | 1.55rem, 1.7rem at sign-in      | 450                             | 100%  | 2.4rem      |
| Text, fields, buttons                 | 1.45rem                         | 450, 600 for buttons and labels | 100%  | 2.2rem      |
| Second voice                          | 1.3rem                          | 450                             | 100%  | 1.8rem      |

Sentences stay under 70 characters per line. A name is cut with dots only where the whole one is one
click away. An email address is never cut: its end says which company somebody belongs to.

## 4. Components

- **Sidebar.** The logo, the search, the pages, the teams, how Dockyard is doing, and you. One mark
  glides to whatever is under the pointer.
- **Window.** The page lies in it, one step lighter than the ground.
- **Hero.** The yard fills the top of a page. In front of it stand the headline, one sentence and at
  most one button. The headline of the overview is the most urgent thing in this order: Dockyard does
  not answer, the sign-in service is silent, there is no team, a team has no maintainer, nothing.
- **Surface.** Panels, windows and menus use `--panel`: from `--panel-a` to `--panel-b`, with the plain
  `--panel-b` underneath. High contrast mode takes gradients away. A surface that is only a gradient
  then turns to glass, with one text shining through another.
- **Panel.** A title on the left, its key or a short note on the right, then the content up to both
  edges. Never a panel inside a panel.
- **Row.** A line above it, no box. A row that leads somewhere is a link as a whole.
- **Chart.** Eight weeks, one block per change, a line between the older and the newer four. Every
  number above it is a button that shows only this kind. The same numbers are there as a table.
- **Feed.** Who, what, when. A new line comes in at the top and pushes the others down.
- **Buttons.** Round. The main one is `--ink`, the quiet one has an edge, and `--bad` is only for the
  last step of taking something away. Icons without words have a name for screen readers.
- **Field.** Label above, hint or error below, never both. An error has an icon and says how to
  repair it.
- **Role.** A button that opens three choices. Choosing one saves it at once, and the status line
  says so. It asks first if somebody would lose the last say in a team, or lock themself out.
- **Window above the page.** For a question, for a new team and for the search. It starts on the
  harmless answer or the first field. Escape closes it, and the focus returns to where it was.
- **Status line.** Says what has just happened. Good news leaves after seven seconds, but not from
  under the pointer. Bad news stays until somebody dismisses it.
- **Tip.** For a name or a number behind something small. Never the only place where something is said.

| Size                                       | Value                                |
| ------------------------------------------ | ------------------------------------ |
| Height of buttons                          | 5rem, 4rem, 3.4rem                   |
| Height of fields                           | 4.2rem, 3.4rem for the role in a row |
| Buttons with only an icon                  | 3.6rem, 3.2rem, 2.6rem in a row      |
| Rows                                       | 5.4rem, 6.2rem with a second line    |
| Corners of the window and windows above it | 2.2rem                               |
| Corners of panels, menus, fields           | 1.8rem, 1.4rem, 1.1rem               |
| Focus ring                                 | 2px, 2px away, `--brand`             |

## 5. Layout

- The sidebar is 25.2rem wide, the window takes the rest and keeps 1rem distance from the edges.
- A hero is at least 50rem high, 36rem on a team's page. The words are at most 41rem wide, and the
  yard measures them, so a container never stands behind a sentence.
- Below it a wide column and one of 35.2rem, 1.6rem apart, 2.4rem from the edge.
- The activity page is a single column of at most 92rem.

## 6. Depth and movement

Depth comes from light: ground, window and panel are one step lighter each. Only what lies above the
page has a shadow. No frosted glass, no glowing edges.

Something moves for one of three reasons: the page has just arrived, a person has changed something
and should see where it went, or it would move in a dockyard. **Whatever starts by itself is at rest
within five seconds**, because movement next to a text makes it hard to read for some people
(WCAG 2.2.2), and because a dashboard stays open all day.

| What moves                                  | When                                       | How long                             |
| ------------------------------------------- | ------------------------------------------ | ------------------------------------ |
| Words and panels arrive, 1.2rem upwards     | a page opens                               | 300ms, up to 150ms apart             |
| The camera flies                            | to a team and back                         | 950ms                                |
| The crane sets a container down and leaves  | a team was created                         | 1.2s and 1s                          |
| The crane brings Dockyard's container       | the sign-in page opens                     | 1.5s, then 3.3s until it hangs still |
| Dust drifts in the floodlight               | a page opens, the pointer is over the yard | 4.8s after the last of these         |
| The yard turns a little after the pointer   | the pointer is over the page               | follows it                           |
| The goo                                     | the sun or the moon is pressed             | 2.1s, less on a phone                |
| Blocks fall into the chart                  | another kind was chosen                    | 340ms, 24 to 30ms apart              |
| Digits roll                                 | a number has changed                       | 400ms                                |
| A new line in a feed pushes the others down | something happened                         | 360ms                                |
| A person comes into or leaves a list        | added or removed                           | 260ms                                |
| Windows above the page                      | opened, closed                             | 200ms (menu 280ms), 130ms            |
| A button gives way to 97%                   | pressed                                    | 120ms                                |

- Everything that arrives uses `--out`: quick at first, then soft.
- With reduced motion switched on, nothing moves at all. A test looks for it.
- Nobody waits for a movement. During the goo a click ends it and still lands where it was meant to.
- Without a graphics chip there is a still picture of the yard, and the theme simply changes.
- `src/yard` draws the yard, `src/goo` the goo. Both are loaded after the page itself.

## 7. Words

- Say what happened and what to do next: "Max is already in Payments."
- A button names its result ("Add to Payments"), and the status line repeats it ("Added ...").
- The other button names the harmless choice: "Keep Max", not "Cancel", wherever something would be lost.
- Sentence case. No exclamation marks, no "oops", no apologies.
- Nobody's pronouns are known: use the name or "they".
- Never invent a number to fill a space.

## 8. Do and do not

| Do                                                   | Do not                                        |
| ---------------------------------------------------- | --------------------------------------------- |
| Put the team's name next to its container            | Use a paint as a warning                      |
| Say which team in every sentence that changes access | "Are you sure?"                               |
| Show a viewer who can help them                      | Show controls that will be refused            |
| Keep what was typed when saving fails                | Clear a form after an error                   |
| Test with a name of 100 characters                   | Rows of identical cards with a number in each |
| Move things to show what changed                     | Add an effect because it looks nice           |
| Give a title and then the content                    | Small labels in capitals above a title        |

## 9. Small windows

The page looks at the width of its own window, not of the screen.

| Narrower than | What changes                                                                        |
| ------------- | ----------------------------------------------------------------------------------- |
| 980px         | the narrow column moves below the wide one                                          |
| 900px, screen | the sidebar becomes a menu                                                          |
| 860px         | the words get the whole width, the yard stands below them                           |
| 760px, screen | windows above the page have one column, the eight colours stand in two rows of four |
| 760px, screen | signing in shows the yard above the words                                           |
| 640px         | one column: teams or people first, then what is new                                 |
| 380px, screen | "New team" is only a plus                                                           |
| 360px         | the role moves below the name                                                       |

## 10. Before merging a page

Look at it at night and by day, 320px and 1280px wide, at 200% zoom, with the keyboard only, with
reduced motion, in high contrast (Windows calls it a contrast theme), with a slow answer, a failed
answer and an empty list. `npm test` and `npm run e2e` check most of this, but not whether it looks
good.
