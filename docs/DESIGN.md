# Drops design system: "Night drop" (A) with grafts from B and C

Builder-facing. 390 px design width, one dark mode. Source of truth for tokens is `src/app/globals.css` (§13); components use tokens only, never raw hex.

**The idea in one line:** the app is the dark room, the fans' work is the light. Chrome is black and quiet; saturated grain art and Big Shoulders poster type carry the festival; one neon, **Volt**, is spent on three things only: the action you can take, your vote, and the moment something is made real.

**Decision (12 Dec):** the product owner switched the base from C "Calm premium" to A "Night drop" after the design judge scored A highest for this jury (Beach, Please! / NIBIRU / Global Records fit 5/5, TikTok familiarity 5/5). **Every token and utility name the code uses is unchanged; only values moved.** §2 maps each old name to its Night role.

**What A takes from the other two** (each answers a judge finding):

| Finding | Graft |
|---|---|
| A's plain tilted "Made real" label was weak | B's **double-ring MADE REAL stamp**, now in Volt, tilted -4°, slams in once. |
| "We did that" must be visible | B's **Caveat 700 "we did that"**, only on made-real moments, always with "you + N fans". |
| Vote scarcity unclear | B's **"n left" caption + pips** on the vote disc. B's **burst sticker** for time left, max one per screen. |
| A's home is dense | C's **calm discipline**: 20 px gutters on Drop page and sheets, one proof number per screen, the art left visible. |
| Colour-only signals | C's **icon + colour feedback chips**; never colour alone, never red. |
| "We" must be countable | C's rule: every "we" number is shown (who made it, how many remixed it, how many fans shaped it). |
| C's **record sleeve with the fans' title slot**, per-type accents and saturated art | Kept, re-tuned for dark (§3, §9). |

Proof image of these tokens rendered in the built app: `docs/design-proof.png`.

## 1. Mode
**Dark only.** `color-scheme: dark`; no `dark:` or light classes. Black chrome reads as a festival stage at night and as TikTok at home. Known cost: dark UI washes out in direct sun; we answer with very high text contrast (16-19:1 for `ink`) and Volt, not with a light mode.

## 2. Colour tokens

### 2a. Old name → Night role (names stay valid; values changed)

| Token / utility (unchanged name) | A role | Night value | Notes |
|---|---|---|---|
| `paper` (`bg-paper`) | ink-0, screen background | `#050507` | |
| `surface` (`bg-surface`, `text-surface`) | ink-1, cards, sheets, nav, rail discs | `#0E0E13` | `text-surface` on `bg-ink` is still the inverted pill: 17.8:1 |
| `sunken` (`bg-sunken`) | ink-2, wells, inputs, chips, skeletons, disabled | `#17171F` | lighter than surface: depth = lightness |
| `line` (`border-line`, `var(--line)`) | hairline, field and ghost-button ring | `rgba(255,255,255,.12)` | A's `.08` raised one step because the code uses `line` for field rings |
| `ink` (`text-ink`, `bg-ink`, `var(--ink)`) | text: primary text, icons, display type | `#F6F6F1` | 18.8 paper, 17.8 surface, 16.4 sunken. `bg-ink` = a white pill (toast, picked row) |
| `ink-2` (`text-ink-2`) | text-2: secondary text, inactive tabs and nav | `#ABABB8` | 9.0 paper, 8.5 surface, 7.8 sunken |
| `ink-3` (`bg-ink-3`, `var(--ink-3)`) | text-3: tertiary text >= 11 px, dashed slots, grabber | `#80808E` | 5.2 paper, 4.9 surface, 4.6 sunken; **not text on `raised` (3.9)** |
| `seal` (`text-seal`, `bg-seal`) | "this is real" = Volt | `var(--volt)` | stamp, "we did that", made-real count, live dot |
| `seal-soft` (`bg-seal-soft`) | Volt 12% tint | `rgba(201,255,47,.12)` | ink on it 13.5, Volt on it 12.4 |
| `ok` / `ok-soft` | passed check | Volt / `rgba(201,255,47,.10)` | Volt on it 13.2; always with a check icon |
| `warn` / `warn-soft` | soft warning, error line | Amber `#FFB224` / `rgba(255,178,36,.12)` | 8.7 on its tint; always with an icon |
| `cream` | text on art | `#F6F6F1` | same as `ink`; on art only |
| `art-chip` | pill/panel behind text on art | `rgba(5,5,7,.72)` | cream on it >= 8.0 over any art, even white |
| `dim` | backdrop behind a sheet | `rgba(0,0,0,.62)` | |
| `type` | per-type solid (dots, bars) | §9 | >= 4.7:1 on surface |
| `chart-1…8`, `seq-1…6` | data | §8 Insights | seq runs dark → light |
| `shadow-1` | card edge | 1 px white 8% ring | elevation is lightness + hairline, no drop shadow |
| `shadow-2` | sheets, toasts | hairline + `0 18px 48px rgba(0,0,0,.6)` | |
| `shadow-art` | sleeve, floating art | `0 30px 60px rgba(0,0,0,.55)` | |
| `font-serif` | **Display**: Big Shoulders 900, caps | `--font-big-shoulders` | the name is historical; `text-quote` under it switches to Inter (§11) |
| `font-sans` | Text: Inter | `--font-inter` | |
| `font-poster` | Display (same family as `font-serif`) | `--font-big-shoulders` | |
| `font-hand` | Caveat 700, "we did that" only | `--font-caveat` | |
| `var(--font-anton)`, `--font-fraunces`, `--font-instrument` | aliases kept for old code | Big Shoulders / Big Shoulders / Inter | e.g. the stamp SVG |
| `rounded-well / field / card / sheet / pill` | cells / rows+inputs / cards / sheet top / pill | 12 / 16 / 20 / 28 / 999 | |
| `text-display / title / heading / kpi / numeral / quote / body / label / chip / caption / micro / hand` | see §5 | | same names, Night sizes |
| `animate-*`, `ease-drop`, `ease-stamp`, `art`, `scrim-b`, `scrim-t`, `slot`, `slot-on-art`, `nums`, `pb-safe`, `px-gutter`, `h-nav`, `max-w-app` | unchanged names | §6, §7 | |

### 2b. New tokens (A)

| Token | Value | Use | Contrast |
|---|---|---|---|
| `volt` (`bg-volt`, `text-volt`) | `#C9FF2F` | Solid on five things only (rule 1): the one primary button, the "+" key, the vote disc, a ticked box, the made-real stamp or count. Otherwise thin outline, glyph or number | 17.3 paper, 16.3 surface |
| `volt-ink` | `#0A0B05` | Text and icons on Volt | 16.8 on Volt |
| `volt-12` / `volt-30` | Volt at 12% / 30% | Focus halo, Volt borders, live chip fill | decorative |
| `heat` | `#FF3B6B` | Liked heart, unread badge, last-hour countdown | 5.9 paper; badge digits are `text-paper` on Heat (5.9), never white (3.4) |
| `amber` | `#FFB224` | Same as `warn` | 10.7 surface |
| `raised` | `#24242F` | A ink-3: icon tiles, selected segment, pressed | |
| `line-2` | `rgba(255,255,255,.2)` | Chips, tags, glass buttons | decorative |
| `glass` (`bg-glass`, utility `glass`) | `rgba(18,18,24,.55)` + 14 px blur + `line-2` ring | Round buttons and info chips on art | text on glass also sits on a scrim |
| `scrim` | = `scrim-b` | A's name for the bottom scrim | |
| `shadow-volt` | `0 0 0 1px volt-30, 0 10px 34px rgba(201,255,47,.26)` | Glow: primary button and vote disc only | |
| `shadow-ring-volt` | `0 0 0 1.5px volt, 0 0 0 5px volt-12` | Your line / focused field | |
| `shadow-sheet` | `0 -24px 64px rgba(0,0,0,.6)` | Sheet over art | |
| `font-display`, `font-mono` | Big Shoulders 900 caps; JetBrains Mono | Display (new name, same as `font-serif`); counts, ranks, BPM, syllable ratios | |
| `text-display-xl`, `text-display-m`, `text-input`, `text-mono` | §5 | | |
| `rounded-tag` 6, `rounded-thumb` 8 | | Type chips, stamps, role tags; thumbnails | |
| `animate-flash`, `animate-flip`, `ease-sheet` | §7 | | |
| `spark-border` | Volt → aqua → violet 1 px | The Spark card, the only gradient border | |

Ratios are computed with the WCAG formula from the hex values (`#0E0E13` used as the base under tints). There is no red error state: errors use Amber + an icon.

## 3. Art (content only, never chrome)
- Recipe, as the `art` utility: `linear-gradient(160deg, --art-a, --art-b)` + one radial light shape (`--art-glow`) + the grain tile at `overlay` 55%. Set `data-type` for the type accent, then `data-owner` or inline `--art-*` from the entry's cover params.
- **Saturated, never pastel:** cover hues are magenta `#FF2E7E`, violet `#7A1BFF`, cobalt `#2E6BFF`, aqua `#2EE6D6`, orange `#FF7A1F`, sun `#FFE45C`. **No green or lime in art**, so Volt never has a rival. Owner palettes: Beach, Please! sunset `#2A0B5E → #FF2E7E`, sun `#FFB224` (not their `#00FF00`); NIBIRU night `#140B2E → #5A1E8C`, tube `#FF5FB4`.
- **Text on art** is `cream` and sits on one of two things only: the bottom scrim (`scrim-b`, text inside its lower 45% where it is >= 80% ink-0, 11:1 worst case over white) or an `art-chip` / `glass` pill. Never bare on the gradient. Big Shoulders poster words inside art are decoration and must repeat as real text elsewhere on the card.
- Generated with CSS/SVG only: no web images, no partner logos or photos.

### Avatars (every account has a picture, PRODUCT_MODEL §2)

`<Avatar>` (`src/components/ui/Bits.tsx`, art in `src/components/ui/avatarArt.ts`) picks, in order:
1. **Photo**: `profiles.avatar.photo` = `"<user id>/<file>.webp"` in the public `avatars` bucket (≤ 1 MB, square, AI-checked before it is stored).
2. **Designed mark** for organisers (`avatar.mark = true`, or a non-fan `kind` prop) with an `avatar.palette`: initials in Big Shoulders 900 on palette[0], palette[1] glow, a palette[2] ring.
3. **Illustrated face** for everyone else, from `avatar.seed`: DiceBear **Lorelei** (design by Lisa Wischofsky, **CC0 1.0**; code by Florian Körner, **MIT**), generated locally (`@dicebear/core` + `@dicebear/lorelei` 9.4.3), black line art on a light two-stop disc from the seed's hue. No network call, no bare initial.

## 4. Fonts (Google Fonts, OFL, via `next/font/google`)

| Role | Family | Weights | Where |
|---|---|---|---|
| Display (`font-serif`, `font-display`, `font-poster`) | Big Shoulders (variable, `opsz` axis = the Display cut at large sizes) | 800-900 | Titles, numbers, buttons, type chips, stamps, entry names. Uppercase |
| Text (`font-sans`) | Inter (variable) | 400-700 | Everything a fan reads or types |
| Mono (`font-mono`) | JetBrains Mono (variable) | 500, 700 | Counts, ranks, BPM, syllable ratios |
| Hand (`font-hand`) | Caveat | 700 | The words "we did that" only |

```tsx
// src/app/layout.tsx
import { Big_Shoulders, Caveat, Inter, JetBrains_Mono } from "next/font/google";
const display = Big_Shoulders({ subsets: ["latin", "latin-ext"], axes: ["opsz"], variable: "--font-big-shoulders", display: "swap" });
const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-jetbrains-mono", display: "swap", preload: false });
const caveat = Caveat({ weight: "700", subsets: ["latin"], variable: "--font-caveat", display: "swap", preload: false });
```
Google merged "Big Shoulders Display" into **Big Shoulders** with an `opsz` axis; loading the axis lets the browser's automatic optical sizing pick the Display cut at poster sizes. Romanian ă â î ș ț need `latin-ext` (all three main families have it). Fallbacks: Impact / system-ui / ui-monospace. `globals.css` makes `font-serif`, `font-display` and `font-poster` weight 900 (it beats `font-semibold` on purpose) and uppercase (`normal-case` still wins).

## 5. Type scale (px size/line; Tailwind class in brackets)

| Role | Font | Size/line | Weight | Notes |
|---|---|---|---|---|
| Display XL [`text-display-xl font-display`] | Big Shoulders | 50/45 | 900 | Feed card title, 2 lines max |
| Display [`text-display font-serif`] | Big Shoulders | 43/39 | 900 | Drop title, celebration line. `text-wrap: balance`, 2-3 lines max |
| Display M [`text-display-m font-display`] | Big Shoulders | 32/30 | 900 | Title in the sleeve slot, karaoke line, made-real line |
| Title [`text-title font-serif`] | Big Shoulders | 24/26 | 800 | Sheet title, profile name, section heads |
| Heading [`text-heading font-serif`] | Big Shoulders | 20/22 | 800 | Card headings, entry names, empty states |
| KPI [`text-kpi font-serif nums`] | Big Shoulders | 40/40 | 900 | Insights number |
| Numeral / Stat [`text-numeral font-serif nums`] | Big Shoulders | 30/30 | 900 | Countdown digits, profile stats |
| Quote [`text-quote`] | **Inter** (even with `font-serif`) | 18/24 | 600 | A fan's words while written or voted. Display once sung or made real |
| Input [`text-input`] | Inter | 21/27 | 700 | The line being written, -0.015em |
| Body [`text-body`] | Inter | 15/22 | 400 | |
| Label [`text-label`] | Inter | 15/20 | 600 | Tabs, names, list titles |
| Button [`Button` lg / sm] | Big Shoulders caps | 22 / 17, +0.04em | 900 | Primary and secondary buttons |
| Chip [`text-chip`] | Inter | 13/16 | 600 | Chips, small inline actions |
| Caption [`text-caption`] | Inter | 12/16 | 500 | `ink-2`; rail counts 600 |
| Micro [`text-micro uppercase`] | Inter | 11/14 | 700 | +0.09em caps. Smallest text allowed |
| Mono [`text-mono font-mono`] | JetBrains Mono | 12/16 | 500 | Ranks, counts, BPM, "12/12" |
| Hand [`text-hand font-hand`] | Caveat | 32/32 | 700 | "we did that" |

Display never for sentences over ~8 words. Never text below 11 px. `/stage` multiplies: micro 28, body 36, title 64, display 96, hand 120, total 220.

## 6. Radius, spacing, elevation
- **Radius:** `tag` 6 (type chips, stamps, role tags) · `thumb` 8 (thumbnails) · `well` 12 (countdown cells, icon tiles, the "+" key, dashed slots) · `field` 16 (inputs, list rows, inner cards) · `card` 20 (cards, cover art, sleeve) · `sheet` 28 (top corners) · `pill` 999 (buttons, chips, rail). Squarer = a label or sticker; rounder = something you press.
- **Spacing (4-pt):** 4 8 12 16 20 24 32. Gutter 20 (`px-gutter`; the feed card's bottom block may use 16). Card padding 12-16. Gap between cards 12, between sections 16. Tap targets >= 44 (rail disc 46, vote disc 56, primary button 56, small button 44).
- **Elevation is lightness, not shadow:** paper → surface → sunken → raised, each with a hairline (`shadow-1`). Black shadows only where something floats over art (`shadow-art`, `shadow-sheet`). **Glow is Volt only** (`shadow-volt` on the primary button and vote disc; `shadow-ring-volt` on your line / focused field).
- **Layout:** app column `max-w-app` (430) centred on `paper`; bottom nav 64 px + safe area; feed card height `100dvh - nav`.

## 7. Motion
One curve, `ease-drop` `cubic-bezier(.2,.8,.2,1)`. Press 120 ms (scale .97); standard 240 ms; sheets 420 ms with a slight overshoot (`ease-sheet`), drag to dismiss. Stage-grade, but only one big moment. Two loops exist: the live dot (2.4 s) and skeletons (1.6 s).

- **MADE REAL (the one big moment, once per moment per device):** 0 ms the card is in place → the Volt stamp **slams** in (`animate-stamp`: scale 1.4 → 0.96 → 1, rotate -10° → -4°, 480 ms, `ease-stamp`) → at 440 ms one **Volt flash** crosses the card (`animate-flash` on a `bg-volt` overlay, 520 ms, peak 55%) and one Volt ring ripples out (`animate-ripple`), `navigator.vibrate?.(30)` → at 700 ms "we did that" writes on left to right (`animate-write`, 400 ms) → "you + N fans" fades in 180 ms. Nothing else on screen moves during it.
- **Vote pulse:** disc `animate-vote` (1 → .9 → 1.08 → 1 with a Volt ring burst, 340 ms); the count rolls (`animate-tick`); one pip empties and the caption changes to "2 left"; `vibrate?.(10)`. Optimistic; on failure reverse it and toast.
- **Countdown:** digits flip on change (`animate-flip`, only the changed digit); the seconds cell is Volt; cells are fixed width with tabular numerals so nothing shifts. **Last hour: all digits turn Heat** and the label reads "Last hour". At zero the cells are replaced by a chip "Closed · results soon".
- **Karaoke highlight:** one step per beat (`60000 / bpm` ms, 80 ms transition). Sung syllables cream 100%, upcoming cream 60%, the current syllable Volt; beat cells fill left to right. No transforms on the text, so the line never reflows.
- **Arrivals:** sheets `animate-sheet` from the bottom; feed card content `animate-rise` (10 px + fade); the rail and nav never move. Feed art may drift at 0.9× scroll; type does not.
- **Reduced motion** (`prefers-reduced-motion: reduce`, global rule in `globals.css`): loops stop, every move becomes a 180 ms fade, no slam, no flash, the stamp and "we did that" simply appear, karaoke shows the whole line with the current syllable in Volt only.

## 8. Components
Icons: `lucide-react`, 22 px, stroke 1.75 (active nav 2.25). `Droplet` is the vote glyph everywhere (an arrow-up is acceptable inside the Volt disc). Test IDs in backticks are the SPEC §11 contract: never rename.

**Bottom nav.** `surface` (A: ink-0 96%), hairline top, 64 px + `pb-safe`, always solid (also over the feed). Order fixed: Home `nav-home`, Discover `nav-discover`, + `nav-create`, Inbox `nav-inbox`, Profile `nav-profile`. Active = `ink`, heavier stroke, label 600; inactive = `ink-2`. Labels 11/600. The + is a **Volt key** 52 × 40, `rounded-well`, `volt-ink` plus. `inbox-badge` = **Heat** pill min 18 px, `text-paper` 11/700 digits, hidden at 0.

**Feed card + action rail** (`feed-card`, `data-kind`). Full-bleed `art`, one card per screen, vertical scroll snap. `scrim-t` 110 px under the tabs (Following / For you / Live, cream, active 700 + 2 px underline; Live has the Heat dot). `scrim-b` over the bottom 55%.
- `drop`: record sleeve in the upper half; bottom-left block with 84 px right padding: owner row (36 avatar, name 600, verified tick, "demo concept" tag for real artists, Follow ghost), **Display XL** title in cream (2 lines max), 2-line brief, time chip ("2d 14h left", `glass`) + one proof number ("31.6K fans in"), then ONE primary **Volt** button carrying the type verb ("NAME IT +").
- `entry`: the type's `Preview` full-bleed, author row, "in <Drop title>", "remix of @x" when it has a parent; button "Remix" (on-art secondary: 1.5 px cream ring).
- `moment`: sleeve or `RealView` with the Volt stamp (96) on its corner, "we did that" + "you + N fans" in the bottom block; button "See the credits".
- **Rail:** right edge, 12 px in, bottom-aligned, gap 12. Order: like `like-button` (`aria-pressed`; pressed = solid **Heat** heart), comment, remix, vote, share. 46 px `glass` discs (or solid `surface` discs where blur is unavailable), `ink` icon. Each count (`like-count` …) sits under its disc, cream 12/600 on an `art-chip` pill or the scrim, mono digits. **Vote** is the only Volt object on the rail: 56 px Volt disc, `volt-ink` glyph, `shadow-volt`, caption "Vote · 3 left" (`votes-left`) and three pips. Pressed = filled glyph + caption "Voted · 2 left".
- **Burst sticker** (B graft): time left under 24 h only, on the sleeve's top-right corner: 12-point star (three 52 px squares at 0°/30°/60° in `ink`), Display 17 `paper` "14H" + micro "LEFT", tilted +8°. At most one per screen; the Drop page uses the countdown instead.

**Record sleeve.** 232 × 232, `rounded-card`, `art` (same palette, stops swapped), tilted -2°, `shadow-art`. Top-left: a printed type label (`rounded-tag`, `bg-ink text-paper`, Display caps "NAME THE SONG") and a mono rank chip ("#1 of 4,812"). Bottom, on its own `scrim-b`: micro label "TITLE · LEADING RIGHT NOW" (per type: "FAN LINE", "FAN PICK", "FAN DESIGN"), then the **dashed slot** (`slot-on-art`, padding 10 × 12) holding the leading entry in **Display M** caps with a blinking Volt caret. Under the sleeve, one `art-chip` row: avatar, @author, votes (Volt numerals), "2 remixes", then a text-2 chase line "Chasing it: …". No entries yet: the slot holds "YOUR TITLE HERE" at cream 60% and the button reads the type verb. When made real the dashes become a solid Volt line and the stamp lands.

**Drop hero + countdown + "What you get".** Hero: `art` 280 px with `scrim-b`; 40 px `glass` discs for back and share; owner row; type chip; `drop-title` in **Display** cream (2 lines, balanced); 1-line brief. A `paper` panel with radius-28 top corners overlaps the art by 24 px and holds, in this order:
1. Countdown: four `surface` cells 52 × 56 `rounded-well`, Numeral digits + micro unit; the **seconds cell is Volt** (`text-volt`), all digits Heat in the last hour. Beside it the one proof number ("23,418 fans in") in Numeral, mono sub-caption ("61 cities · 2 votes left"), and the badge **"Live · real people"** (Volt dot, `volt-12` pill, Volt text) or **"Demo data"** (`sunken` pill, `ink-2`, flask icon).
2. "What you get" (`drop-rewards`): one `surface` card with `shadow-1`, three rows split by hairlines, each = 36 px `raised` icon tile with a Volt icon + caption + one 600 line + a role tag (Winner / Chain). Reward (gift). **Credit** (pen; row tinted `seal-soft`, icon `seal`; the exact credit string in quotes: "Booked by @you and 23,418 fans"). Terms (document; one plain sentence + "Read all"). It always sits above the entries and above Enter.
3. Entries with a segmented control (Top / New / Remixes: `sunken` track, active = `raised` pill), remix tree, results, owner controls.
- Sticky bar: `surface`, hairline top, `pb-safe`: `votes-left` chip (Droplet + "3 votes left" + pips) and the primary `drop-enter` (56, Volt, "ENTER · BOOK YOUR CLOSER"). `drop-terms-accept` is a 24 px checkbox (Volt when ticked, `accent-[var(--volt)]`) beside the exact credit string. Owner controls `final-start`, `drop-close`, `drop-made-real` are secondary pills; only the next valid one is primary.

**Entry card** (`entry-card`, `data-entry-id`). Row (Drop page): `surface`, `rounded-field`, min 72 high: mono rank, 48 px `Preview` thumb `rounded-thumb`, name in Display (Heading or 16 caps, 1 line), caption "@author · remix of @x", `vote-count` (Numeral 19 or mono, "VOTES" micro under), `vote-button` (44 px, `aria-pressed`). A 3 px vote-share bar fills from the left (`ink-3`; **the leader's bar and 1.5 px ring are Volt**, plus a micro "Leading" tag). Bar hidden during the final. Tile (Discover, profile): `Preview` 4:5 `rounded-card`, caption below; wins carry the 40 px stamp.

**Vote control** (`vote-button`, `vote-count`, `votes-left`, `final-vote`). Idle = 1.5 px Volt-outline disc with a Volt glyph (quiet confirm); pressed = **solid Volt disc**, `volt-ink` check/filled glyph, label "Voted". State is never colour alone: icon fill + label + `aria-pressed`. Exactly one `votes-left` per screen: on the vote disc caption (feed, entry page) or in the sticky bar (Drop page). No votes left: disc `sunken`, `ink-2`, caption "0 left". Your own entry: no disc, caption "Yours". Final: full-width rows, tap = Volt ring + check, one choice.

**Chips.** 30 high, pill, `text-chip`. Neutral: `sunken`, `ink`, `line-2` ring. **Type chip:** printed label = `bg-ink`, `text-paper` Display caps, `rounded-tag`, + 8 px `type` dot where colour helps. **Feedback** (`feedback-check`): `ok` = `ok-soft` bg, `volt-30` ring, Volt text, check icon, numbers in mono ("12/12 syllables"); `warn` = `warn-soft`, Amber text, alert-triangle icon, the hint as text ("12 / 11 syllables"). Never red, never colour alone. On art: `art-chip` or `glass`, cream. Role tags (Winner, Remixed, Voted): micro caps, `rounded-tag`, 1.5 px `line-2` ring; the winner's ring and text are Volt.

**Buttons.** Primary: **Volt pill**, Display caps 22 (17 small), `volt-ink`, `shadow-volt`, 56 (44 small); **one per screen**; identical on art. Secondary: `surface` pill with 1.5 px inset `line` ring, `ink` Display label (on art: cream ring, cream label). Quiet confirm ("Use", un-vote): 1.5 px Volt outline, Volt label. Tertiary: `sunken` pill. Glass round 40 px on art. Disabled: `sunken` + `ink-2`, still 4.5:1, no glow. Loading: label stays, a 16 px spinner replaces the icon. Never gradient, never Heat. (`src/components/ui/Button.tsx` already implements primary + sizes.)

**Create sheet** (`create-sheet`). Radius-28 top, `surface`, `line-2` top edge, `shadow-sheet`, 38 × 5 `ink-3` grabber, `dim` behind, round close button. Fixed order:
1. Header: close, Title in Display ("WRITE THE LINE"), context caption (owner · "demo concept" tag if real artist), "1 of 3 entries".
2. Context + your line: lines before and after in Body with mono line numbers; **your line in `sunken` with `shadow-ring-volt`**, micro "YOUR LINE" in Volt, mono "39 / 60".
3. Live preview (`create-preview`): an `art` card `rounded-card` that performs the entry (karaoke line in Display M, now-playing cover, poster), mono "96 BPM · bar 2". Text sits on an `art-chip` panel. Updates on every keystroke, no debounce over 150 ms.
4. Field: `sunken`, `rounded-field`, 1px `line` ring, Volt ring on focus; the fan's words in `text-input` (Inter 700).
5. Feedback chips (deterministic, instant), one per check, wrapping.
6. **Spark:** `spark-button` = white "Spark" key (`bg-ink text-paper`, Display) with the sparkle icon. `spark-result` = a card with `spark-border` (the only gradient border), micro label "Spark · AI-assisted", the proposal in Quote with the changed words underlined, its own feedback chips, "Another" (tertiary) and "Use" (quiet confirm). It never replaces the field without a tap.
7. Terms tick (Volt when ticked) + the exact credit string + "Entry terms" link. Caption: "Posting as @you · open to remix · credited if it's made real".
8. Pinned bar: "Save draft" (bookmark, secondary round) + `create-submit` (primary, "POST LINE").

**Remix chain** (`remix-chain`). Vertical list, generation 0 first. Node = 32 avatar, @handle (label), role micro ("Original", "Remix", "Winner"), credit share in mono at the right. A 1.5 px `ink-3` line joins the avatars. The winner node carries a 32 px stamp and a Volt role tag. On the Drop page the tree indents 20 px per generation, three levels, then "+ n more".

**Profile header + tabs.** Top bar: back, `profile-handle`, share, menu. Avatar 84 (generated, **2 px Volt ring** once the account has a moment). Three stats in Numeral: **Made real first** (number in Volt), `followers-count`, following. Name in Title + kind tag (`rounded-tag`, `line-2` ring), bio in Body, `demo_note` as a `sunken` notice with an info icon. Two buttons: `follow-button` (`aria-pressed`): primary "FOLLOW" → secondary "FOLLOWING" with a check; or "Edit profile" + "Share my moments" (secondary). Tabs in this order: **Made real** (`profile-tab-made-real`, with a Volt count badge), Created (`profile-tab-created`), Drops, Remixed; active = `ink` 600 + 2 px `ink` underline, inactive `ink-2`.
- **Moment card:** `surface` card `rounded-card`, `shadow-1`; featured = the made line set in Display M with the fan's words in Volt; grid = art on top, one-line caption, role tag. The double-ring stamp (96 featured, 40 in the grid) in Volt, tilted -4°, on a `paper` disc where it overlaps art; caption with role and share ("WINNER · 50%"); then "we did that" (Hand, `seal`) + "you + 6,318 fans" (Chip). Every "we" number is shown: who made it, who remixed it, how many fans.

**MADE REAL stamp.** One SVG, `currentColor` = `seal` (Volt), rotated -4° at rest. On `paper` or `surface` it sits bare; on art it sits on a solid `paper` disc 8 px larger. Sizes 32 / 40 / 96 / 160 (`/live`) / 280 (`/stage`); under 40 px drop the words and keep the two rings + a check. Only on owner-confirmed made-real results.
```html
<svg viewBox="0 0 120 120" role="img" aria-label="Made real" class="text-seal -rotate-6">
  <circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" stroke-width="4"/>
  <circle cx="60" cy="60" r="47" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <text x="60" y="51" text-anchor="middle" fill="currentColor" font-family="var(--font-anton)" font-weight="900" font-size="19" letter-spacing="3">MADE</text>
  <path d="M30 59h60" stroke="currentColor" stroke-width="1.5"/>
  <text x="60" y="88" text-anchor="middle" fill="currentColor" font-family="var(--font-anton)" font-weight="900" font-size="28" letter-spacing="2">REAL</text>
</svg>
```
(`var(--font-anton)` now resolves to Big Shoulders; add `font-weight="900"` when you next touch `Stamp.tsx`.)

**Inbox items** (`notification-item`, `data-kind`). Groups "Today" / "Earlier" in micro. Row min 64: 40 px avatar or `raised` icon tile, one Body line with the actor in 600, caption time. Unread = 8 px **Heat** dot + the line in 600 (two signals). `made_real` kind is a celebration: `surface` card `rounded-card` on `seal-soft`, 40 px Volt stamp, Heading, "we did that", small primary "See it".

**Celebration + toasts.** Toast: `raised` (or the inverted `bg-ink text-surface`) pill above the nav, 13/600, one line, 3 s, one at a time, `role="status"`; success has a Volt check ("Vote counted. 2 left."). Made-real toast: slides down from the top, `surface` card `rounded-card` `shadow-2`, 40 px stamp + "It's real now." (Heading) + "we did that"; 6 s; tap opens the moment. Full `celebration` state (`/live` and in-app): `paper`, 160 px stamp with the §7 sequence and Volt flash, Display "You helped make this. It's real now." (exact string), "we did that", "you + N people in this room", primary "SHARE MY CARD", secondary "Secure account".

**/stage projector view** (1920 × 1080, same dark tokens: white and Volt on black carry across a room). No grain behind text, nothing under 28 px. Left 40%: `stage-qr` card `rounded-card`, **QR always dark modules on white** (globals.css scopes `--ink`/`--surface` back to black-on-white inside `[data-testid="stage-qr"]`), >= 420 px, 24 px quiet zone, short URL under it in Title. Right: Drop title (Display 96), `stage-total` in Big Shoulders 900 at 220 px tabular with the label "votes" (split hidden during the final), joined-avatars wall (56 px circles, newest rises in). Status chips top-right: "Live · real people", and "polling" (`sunken`, refresh icon) when realtime drops. Reveal: the winning line in Display 96/104, credit roll in Body 36, Volt stamp 280 with the §7 sequence, "we did that" at 120, then "N phones got it" in Numeral. Owner buttons bottom-right, 56 px: `final-start`, `drop-close`, `drop-made-real`; only the next step is primary.

**/live light vote page** (under 2 s on 4G). `paper`, system-stack fallback until fonts swap, Big Shoulders + Inter only (Mono and Caveat are not preloaded), no grain, no SVG filters, no images, no `backdrop-filter`; one flat type-gradient band 120 px at the top with the Drop title on `scrim-b`. Body: status line, entries as full-width `surface` rows `rounded-field`, 64 px high, `vote-button` / `final-vote` on each, `votes-left` once, the guest chip "You're @coral-fox-27 · Secure account" (`sunken`), `join-one-tap` as the primary when no action has been taken. Winner known → the `celebration` state above.

**Insights cards + taste map.** `insight-card` = `surface` card `rounded-card`: micro label + "Live" or "Demo data" badge, one KPI (`insights-kpi`, `text-kpi`), one Body sentence saying what it means, an optional chart, and it **ends in a decision verb** as a secondary pill ("Release it", "Clip the top 3"). The lead card (content engine) is a four-step funnel of `seq` bars: entries → clips → shares → votes. Charts: marks in `ink` or `seq-1…6` (dark → light) for magnitude; categories use `chart-1…8` in this fixed order: music `#9D7BFF`, festival `#FFE45C`, film `#4D8BFF`, sport `#2EE6D6`, design `#FF5FB4`, merch `#FF7A1F`, game `#FF2E7E`, brand `#ABABB8` (all >= 5.4:1 on surface). `taste-map`: dots or cells coloured by category, size or `seq` step for strength, every cluster labelled directly in Caption `ink` (no legend-only encoding), hairline grid in `line`. Volt and seal never appear in charts.

**Empty, loading, error.** Empty: centred Heading in Display ("NO ENTRIES YET. BE THE FIRST.") inside a dashed `slot`, one `ink-2` Body sentence, one quiet-confirm (Volt outline) button. Loading: `sunken` skeleton blocks in the final layout with `animate-skeleton` (1.6 s); art slots show a grain-only gradient; numbers show "–" until loaded (never `undefined`, `NaN`, lorem or placeholder text: the smoke checks fail on them). Error: `surface` card, alert-triangle in Amber, one line ("Couldn't load this. Try again.") and a secondary "Retry"; never red, never a raw error string. Offline or polling: the "polling" chip.

## 9. Per-Drop-type accent (art gradient, glow, and the solid for chip dots and bars)

| Type | Verb | `--art-a → --art-b` | `--art-glow` | `--type` (solid; graphic, >= 4.7:1 on surface) |
|---|---|---|---|---|
| `line` | Write it | `#7A1BFF → #2E6BFF` violet → cobalt | `#FF2E7E` | `#9D6BFF` |
| `song_title` | Name it | `#FF2E7E → #7A1BFF` magenta → violet | `#FFE45C` | `#FF2E7E` |
| `lineup` | Book it | `#FF7A1F → #FFE45C` orange → sun | `#FF2E7E` | `#FF7A1F` |
| `choice` | Call it | `#FF7A1F → #FF2E7E` orange → magenta | `#FFE45C` | `#FF5FB4` |
| `design` | Design it | `#2EE6D6 → #FF2E7E` aqua → magenta | `#7A1BFF` | `#2EE6D6` |
| `merch` | Wear it | `#FFE45C → #FF7A1F` sun → orange | `#FF2E7E` | `#FFE45C` |
| `video_moment` | Shape it | `#2E6BFF → #2EE6D6` cobalt → aqua | `#FF2E7E` | `#4D8BFF` |

An owner palette (`data-owner`, or the account's `accent_color` snapped to the nearest hue above) overrides the gradient; the type chip keeps its own dot and icon so the type is still readable. The accent never colours chrome, buttons or text.

## 10. Eight non-negotiable rules
1. **Volt means act, vote or real.** Solid Volt only on the one primary button, the "+" key, the vote disc (and a cast vote), a ticked box, and the made-real stamp or count. Everything else Volt is a thin outline, a glyph or a number (live chip, passed check, seconds digit, your-line ring).
2. **Chrome is monochrome ink; colour is content.** Paper, surface, sunken, raised, ink, hairlines. Colour enters only through art, avatars and posters, always with grain and a scrim under text. No green or lime in art. Heat is for the heart, the unread badge and the last hour only.
3. **Display shouts, Inter talks.** Big Shoulders 900 caps for titles, numbers and buttons, 2 lines max, never a sentence over ~8 words. Everything read or typed is Inter; a fan's words become Display only once sung or made real.
4. **Show the ask and the deal before the button.** Reward, the exact credit string and terms are visible above Enter and Post. Real-artist Drops say "demo concept".
5. **AA always, never colour alone.** Text >= 4.5:1 (`ink-3` text only on paper, surface or sunken), nothing under 11 px, every state has an icon or a label plus `aria-pressed`; feedback chips carry an icon; warnings are Amber, never red.
6. **Keep the thumb map and the test IDs.** Nav order, rail order (like, comment, remix, vote, share), top tabs, one primary per screen, "Made real" as first stat and first tab, 44 px targets, every `data-testid` from SPEC §11 exactly as written.
7. **"Made real" is sacred, and flat everywhere else.** The stamp, the Volt flash and "we did that" appear only on owner-confirmed results: the one big animation. Tokens only (no raw hex, no default Tailwind palette), `backdrop-filter` only through the `glass` utility on art (never on `/live`), two loops, reduced motion honoured.
8. **Honest content.** Every view says "Live · real people" or "Demo data". Real artists (Global Records artists, The Motans included) may own **any** Drop type, `line` included (organisers confirmed, 12 Dec; SPEC fd8e6c9); they are always tagged "demo concept", never shown as made real (no stamp, no "we did that"), and no real lyrics are quoted: lines around a fan's line are our own text. No web images, no copied partner assets. No number and no made-real claim that is not real.

## 11. Display or Inter, in one rule
Display (Big Shoulders 900 caps) for what shouts: titles, numbers, buttons, labels, and a fan's words once they are real. Inter for everything read or typed. Mono for data. Caveat only for "we did that". In code, `font-serif` *is* Display (historical name); `font-serif text-quote` is automatically Inter 600, so existing "fan's words" markup stays readable.

## 12. Checked, and not checked
- Checked: every contrast figure above is computed from the hex values (WCAG formula, script-run). `pnpm typecheck`, `pnpm lint` and `pnpm build` pass with this `globals.css`. `docs/design-proof.png` is a headless-Chromium 390 × 844 render of the home feed on the staging data (dev server, after the `useNow` fix f891bce); `/welcome`, `/d/<seeded id>` and `/stage/<id>` were also checked by eye for light-on-light and dark-on-dark (none found; the stage QR renders black on white).
- Not checked: a real phone or Safari; sunlight; motion (specified, not seen); Big Shoulders' Romanian diacritics on device; the stage view on a real projector; colour-blind simulation of Volt vs Amber chips (they also differ by icon) and of the chart palette (hence direct labels); screens the five builders are still styling.

## 13. `src/app/globals.css` (tokens + Tailwind v4 `@theme`)
The file itself is the source of truth; it is not duplicated here, so the two cannot drift. `--color-*: initial` removes Tailwind's default palette on purpose: only token colours exist (`bg-paper`, `text-ink-2`, `bg-volt`, `text-volt-ink`, `bg-heat`, `bg-seal`, `bg-type`, `bg-chart-3` …). Other mappings: `font-serif | display | sans | poster | mono | hand`, `text-display-xl | display | display-m | title | heading | kpi | numeral | quote | input | body | label | chip | caption | micro | mono | hand`, `rounded-tag | thumb | well | field | card | sheet | pill`, `shadow-1 | 2 | art | sheet | volt | ring-volt`, `px-gutter`, `h-nav`, `max-w-app`, `ease-drop | ease-stamp | ease-sheet`, `animate-stamp | ripple | flash | write | vote | tick | flip | rise | sheet | live | skeleton`, and the utilities `art`, `scrim-b`, `scrim-t`, `glass`, `slot`, `slot-on-art`, `spark-border`, `nums`, `pb-safe`. Section 4 of the file holds the three Display rules (`font-serif/display/poster` = 900 caps; `font-serif text-quote` = Inter).
