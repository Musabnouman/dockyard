# Dockyard design system

Read this before changing a page. Every colour, size and movement in `src/styles.css` is listed
here with its job. Change both files in the same commit.

## 1. Theme

A dockyard, seen from the quay. Steel containers stand on wet ground under one floodlight. The yard
fills the whole window, and everything else floats in front of it on glass.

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

## 2. Six rules

1. **One number first.** A page has exactly one huge number, and it answers the question people come
   with. Overview: how many things need you. Team: how many people, or 0 maintainers. Activity: how
   many changes in four weeks. The next smaller text is six times smaller, so nothing competes with
   it. (`tests/pages.test.tsx`)
2. **An 8-point grid.** Every distance is a multiple of 8 pixels. Inside small things, up to 16
   pixels, a multiple of 4 will do. (`tests/grid.test.ts`)
3. **Four sizes of text:** text, title, headline, number. A second voice comes from weight or colour,
   not from a fifth size. (`tests/grid.test.ts`)
4. **The yard fills the window,** from edge to edge, behind the sidebar, the words and the panels.
   The first panels always show, so everybody sees that there is more below.
5. **Details float on glass.** Two kinds: one for panels in front of the yard, and a thicker one for
   what lies above a page. (`e2e/for-everybody.spec.ts`)
6. **One light, and it has a job.** The upper right edge of all glass catches the light of the page:
   moonlight when all is well, amber when somebody is needed, and the team's own colour on its page.
   (`tests/pages.test.tsx`)

## 3. Colour

The page is grey, and the teams are the only colourful thing on it. Orange belongs to Dockyard: the
logo and the ring around whatever has the keyboard focus. Green, yellow and red say how something
is, always next to words that say the same.

The numbers are contrast ratios (WCAG 2.2) on the worst ground a text can have on `--solid`: plain,
in a field, in a chosen row, or in the circle behind a letter. Text needs 4.5. Edges of fields and
the focus ring need 3. `tests/small-parts.test.tsx` calculates them from the style sheet, so a
colour that is too weak fails the tests.

| Token       | Night                  | Day                    | Job                                                 | Night | Day  |
| ----------- | ---------------------- | ---------------------- | --------------------------------------------------- | ----- | ---- |
| `--ground`  | `#0B0E10`              | `#CFD5D8`              | below the yard, in a narrow window                  |       |      |
| `--sky`     | `#05090D` to `#15232D` | `#AEBDC7` to `#E6E9EA` | behind the containers, until they are there         |       |      |
| `--shade`   | `7 12 16`              | `226 231 233`          | quiets the yard behind the words                    |       |      |
| `--glass`   | `rgb(34 43 51 / 0.54)` | white, 70%             | panels, sidebar, round buttons in front of the yard |       |      |
| `--glass-2` | `rgb(30 38 45 / 0.8)`  | white, 90%             | windows above the page, menus, the status line      |       |      |
| `--solid`   | `#171B1E`              | `#F5F6F6`              | instead of glass, for whoever asked for that        |       |      |
| `--well`    | `rgb(5 7 9 / 0.4)`     | white, 66%             | inside of a field                                   |       |      |
| `--raised`  | white, 9%              | `rgb(14 20 24 / 0.08)` | chosen, or under the pointer                        |       |      |
| `--face`    | white, 12%             | `rgb(14 20 24 / 0.1)`  | circle behind somebody's first letter               |       |      |
| `--line`    | white, 8%              | `rgb(14 20 24 / 0.1)`  | lines between rows, never the only sign of anything |       |      |
| `--line-2`  | white, 18%             | `rgb(14 20 24 / 0.2)`  | edges of buttons                                    |       |      |
| `--line-3`  | white, 46%             | `rgb(14 20 24 / 0.52)` | edges of fields: an empty one has to be found       | 4.6   | 3.7  |
| `--ink`     | `#F6F7F7`              | `#11161A`              | text, main button                                   | 11.3  | 13.7 |
| `--ink-2`   | `#C3CACF`              | `#3C464D`              | the second voice: explanations, times, columns      | 7.3   | 7.3  |
| `--on-ink`  | `#111517`              | `#FFFFFF`              | text on `--ink`                                     | 17.1  | 18.2 |
| `--moon`    | `#8FA6BA`              | `#FFFFFF`              | the light of a page where nobody is needed          |       |      |
| `--brand`   | `#FF7A2F`              | `#B83F08`              | focus ring, edge of the field in use. Never text    | 4.7   | 4.2  |
| `--good`    | `#6FD9A6`              | `#0F5A38`              | it works                                            | 7.0   | 6.2  |
| `--warn`    | `#FFBE4D`              | `#6D4600`              | somebody has to look at it                          | 7.3   | 6.2  |
| `--bad`     | `#FF9789`              | `#A31C14`              | errors, and the button that takes something away    | 5.8   | 5.8  |
| `--on-bad`  | `#1D0A07`              | `#FFFFFF`              | text on `--bad`                                     | 9.1   | 7.7  |
| `--veil`    | `rgb(5 7 9 / 0.6)`     | `rgb(40 48 54 / 0.4)`  | over the page while a window is open                |       |      |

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

## 4. Glass

Glass takes on the colour of whatever stands behind it. That makes it beautiful, and it can make
words disappear: a colour that is fine on a dark wall fails in front of a yellow container.

- **It is tinted, not only blurred.** `--glass-look` blurs by 24px. At night it also makes what
  shines through darker (56%) and richer (190%), by day a little lighter (110%).
- **The yard goes quiet behind the words**, exactly as far as they reach. The page measures them and
  sets `--words`, `--words-top` and `--words-bottom`. The camera uses the same measure, so no
  container that belongs to a team stands behind a sentence. The still picture has no camera: it
  grows until its containers begin next to the words, and in a narrow window it begins below them.
- **Its edge is the only place with a glow**: one pixel, brightest at the upper right, where the
  lamp hangs. Shadows are wide, soft and only below.
- **`e2e/contrast.ts` measures it.** It takes a picture of the finished page without its words and
  calculates the contrast of every word with the dots behind it: night and day, wide and narrow, with
  3D and without, at every scroll position. Text needs 4.5, large text 3.

Glass costs the graphics chip time. The yard therefore draws at most 1.3 million dots, only when
something in it changes, and stands still while nothing does.

Three groups of people get something else instead: `--solid` for whoever asked their system for less
transparency, plain system colours and no yard in high contrast, and a still picture of the yard on
computers without a graphics chip. Some browsers do not admit that there is none and let the
processor paint, two pictures per second. `gl.ts` therefore asks for the name of the painter.

## 5. Type

One family, Mona Sans, shipped with the app (nothing is loaded from another site). Its width axis
gives two voices. The wide one is painted on the containers, so it belongs to headlines, numbers
and the word Dockyard. Never to labels or buttons.

1rem is 16 pixels. Whoever chose a larger text size in the browser gets everything larger.

| Size         | Value                  | Line height  | Weight                  | Width      | For                                                   |
| ------------ | ---------------------- | ------------ | ----------------------- | ---------- | ----------------------------------------------------- |
| `--number`   | 16rem, 9rem on phones  | 0.8          | 640                     | 112%       | the one number of a page                              |
| `--headline` | 2.5rem, 2rem on phones | 3rem, 2.5rem | 620                     | 118%       | `h1`                                                  |
| `--title`    | 1.25rem                | 1.5rem       | 600, 660 for "Dockyard" | 108%, 122% | titles of panels, numbers above the chart, the search |
| `--text`     | 0.9375rem              | 1.5rem       | 450, 500, 600           | 100%       | everything else                                       |

"Phones" are windows below 48rem (768px).

Sentences stay under 70 characters per line. A name is cut with dots only where the whole one is one
click away. An email address is never cut: its end says which company somebody belongs to.

## 6. Components

- **Sidebar.** The logo, the search, the pages, the teams, how Dockyard is doing, and you. One mark
  glides to whatever is under the pointer.
- **Top of a page.** The number and what it counts, the headline, one sentence and at most one
  button. The headline of the overview is the most urgent thing in this order: Dockyard does not
  answer, the sign-in service is silent, there is no team, a team has no maintainer, nothing. When
  Dockyard does not answer, the number is a question mark: whoever cannot ask cannot count.
- **Lamp.** Amber, on the container of every team that needs somebody. It flashes when the page
  opens, and after five seconds it only shines.
- **Panel.** A title on the left, its key or a short note on the right, then the content up to both
  edges. Never a panel inside a panel.
- **Row.** A line above it, no box. A row that leads somewhere is a link as a whole.
- **Chart.** Eight weeks, one block per change, a line between the older and the newer four. Every
  number below it is a button that shows only this kind. The same numbers are there as a table.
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

| Size                                       | Value                                   |
| ------------------------------------------ | --------------------------------------- |
| Buttons and fields                         | 2.5rem high, 2rem inside of a row       |
| Rows                                       | 3.5rem, 4.5rem with a second line       |
| Icons                                      | 1rem. A team's container is 1.5rem wide |
| Corners of panels, the sidebar and windows | 1.5rem                                  |
| Corners of menus                           | 1rem                                    |
| Corners of fields and links in the sidebar | 0.75rem                                 |
| Corners of whatever lies inside of these   | 0.5rem                                  |
| Focus ring                                 | 2px, 2px away, `--brand`                |

## 7. Layout

- The sidebar is 16rem wide and floats 1rem away from the edges of the window.
- The top of a page takes the whole window except its last 13rem. There the first panels begin.
- The words are at most 27rem wide and stand at the lower left. The containers get all the room
  beside them.
- Below it a wide column and one of 22rem, 1rem apart. Every panel has 1.5rem of air inside.
- The activity page is a single column of at most 54rem.

## 8. Movement

Something moves for one of three reasons: the page has just arrived, a person has changed something
and should see where it went, or it would move in a dockyard. **Whatever starts by itself is at rest
within five seconds**, because movement next to a text makes it hard to read for some people
(WCAG 2.2.2), and because a dashboard stays open all day.

| What moves                                  | When                                       | How long                             |
| ------------------------------------------- | ------------------------------------------ | ------------------------------------ |
| Words and panels arrive, 0.75rem upwards    | a page opens                               | 300ms, up to 150ms apart             |
| The camera flies, and the light changes     | to a team and back                         | 950ms                                |
| The crane sets a container down and leaves  | a team was created                         | 1.2s and 1s                          |
| The crane brings Dockyard's container       | the sign-in page opens                     | 1.5s, then 3.3s until it hangs still |
| The lamp of a team in need flashes          | its page or the overview opens             | 4.4s, then it only shines            |
| Dust drifts in the floodlight               | a page opens, the pointer is over the yard | 4.8s after the last of these         |
| The yard turns a little after the pointer   | the pointer is over the page               | follows it                           |
| The goo                                     | the sun or the moon is pressed             | 2.1s, less on a phone                |
| Blocks fall into the chart                  | another kind was chosen                    | 340ms, 24 to 30ms apart              |
| Digits roll                                 | a number has changed                       | 400ms, the large ones 800ms          |
| A new line in a feed pushes the others down | something happened                         | 360ms                                |
| A person comes into or leaves a list        | added or removed                           | 260ms                                |
| Windows above the page                      | opened, closed                             | 200ms (menu 280ms), 130ms            |
| A button gives way to 97%                   | pressed                                    | 120ms                                |

- Everything that arrives uses `--out`: quick at first, then soft.
- With reduced motion switched on, nothing moves at all. A test looks for it.
- Nobody waits for a movement. During the goo a click ends it and still lands where it was meant to.
- Without a graphics chip there is a still picture of the yard, and the theme simply changes. The
  same happens when the system takes the chip away in the middle of the work.
- `src/yard` draws the yard, `src/goo` the goo. Both are loaded after the page itself.

## 9. Words

- Say what happened and what to do next: "Max is already in Payments."
- A button names its result ("Add to Payments"), and the status line repeats it ("Added ...").
- The other button names the harmless choice: "Keep Max", not "Cancel", wherever something would be lost.
- Sentence case. No exclamation marks, no "oops", no apologies.
- Nobody's pronouns are known: use the name or "they".
- Never invent a number to fill a space.

## 10. Do and do not

| Do                                                   | Do not                                        |
| ---------------------------------------------------- | --------------------------------------------- |
| Ask what a person needs first, and make that large   | A second large number on the same page        |
| Put the team's name next to its container            | Use a paint as a warning                      |
| Say which team in every sentence that changes access | "Are you sure?"                               |
| Show a viewer who can help them                      | Show controls that will be refused            |
| Keep what was typed when saving fails                | Clear a form after an error                   |
| Test with a name of 100 characters                   | Rows of identical cards with a number in each |
| Move things to show what changed                     | Add an effect because it looks nice           |
| Look at glass in front of the brightest container    | Trust a colour because it looked fine once    |
| Give a title and then the content                    | Small labels in capitals above a title        |

## 11. Narrow windows

There is one limit for the page as a whole, and the style sheet, the shade behind the words and the
camera all use it. When they had three different ones, windows between them showed a container
behind the words. If you change it, change `yard/Yard.tsx` as well; a test looks at both sides of it.

Letters are not equally wide on every computer, and some people set them further apart. So the page
does not guess how high the words are: below 72rem it keeps 12rem free for the containers, after the
words or before them, and grows if it must. The test uses the wide letters of WCAG 1.4.12.

| Window narrower than | What changes                                                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **72rem (1152px)**   | the sidebar becomes a menu, the page scrolls as a whole, and the words stand above the containers (on a team's page and at sign-in below them) |
| 48rem (768px)        | headline and number are smaller. Windows above the page have one column, and the eight colours stand in two rows of four                       |
| 24rem (384px)        | "New team" is only a plus                                                                                                                      |

Panels look at the room they really have, not at the window:

| Room for the page or panel below | What changes                                               |
| -------------------------------- | ---------------------------------------------------------- |
| 960px                            | the narrow column moves below the wide one                 |
| 720px, the chart                 | the numbers below it stand in two columns                  |
| 640px                            | one column: teams or people first, then what is new        |
| 480px, the chart                 | only every second week has a name                          |
| 360px                            | the role moves below the name, the button below the fields |

## 12. Before merging a page

Look at it at night and by day, 320px, 1150px and 1536px wide, at 200% zoom, with the keyboard only,
with reduced motion, in high contrast (Windows calls it a contrast theme), with a slow answer, a
failed answer and an empty list. `npm test` and `npm run e2e` check most of this, but not whether it
looks good.
