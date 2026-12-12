# Drops design system: "Calm premium" (C) with grafts from A and B

Builder-facing. 390 px design width, one light mode. Source of truth for tokens is `src/app/globals.css` (block in §13); components use tokens only, never raw hex.

**The idea in one line:** warm paper, ink and one serif voice. The chrome stays quiet; the fans' work is loud; one seal-red stamp says "we did that".

**Why this differs from the Direction C mockup** (each fix answers a judge finding):

| C's weakness | Fix here |
|---|---|
| Least recognisable chrome | Four signatures on every screen: paper + ink + Fraunces, the **record sleeve** with a dashed fan slot (A), the ink **drop-glyph vote disc**, the **seal-red double-ring stamp** (B). Dashed line = "a slot the fans fill", used nowhere else. |
| Pastel art, faint festival energy | Art is saturated gradient + light shape + grain, Anton caps inside; owner palettes for Beach, Please! and NIBIRU; per-type accents (§9). Pastel art is banned (§3). |
| Gold seal at 2.8 contrast | Gold is removed. `--seal #B5301A` (5.5 on paper, 6.0 on surface) carries the stamp, "we did that" in Caveat 700, the Made real stat and first tab. |
| Glass blur, serif axes | No `backdrop-filter` anywhere (solid surface discs, 72% ink chips, gradient scrims). Fraunces loads its `wght` axis only; `font-variation-settings` is never written. |

Proof image of these tokens rendered from the block in §13: `docs/design-proof.png`.

## 1. Mode
**Light only.** Paper + ink is what Daniel chose, it holds 15.7:1 in sunlight and on a washed-out projector, and one mode halves the build. `color-scheme: light`; no `dark:` classes; dark surfaces exist only as content art.

## 2. Colour tokens

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--paper` | `#F6F1E9` | App background, desktop side rails | |
| `--surface` | `#FFFCF7` | Cards, sheets, nav, rail discs, text on ink | |
| `--sunken` | `#EEE7DB` | Wells, neutral chips, skeletons, disabled | |
| `--line` | `#E3DACB` | 1 px hairline, decorative only | 1.2 |
| `--ink` | `#1C1815` | Text, icons, primary button, vote disc | 15.7 paper, 17.2 surface, 14.4 sunken |
| `--ink-2` | `#5C5349` | Secondary text, inactive nav and tabs | 6.7 paper, 7.4 surface, 6.1 sunken |
| `--ink-3` | `#877D70` | Non-text only: dashed slots, grabber, connectors | 3.6 paper, 4.0 surface |
| `--seal` | `#B5301A` | Stamp, "we did that", made-real count, live dot, unread badge | 5.5 paper, 6.0 surface, 5.0 sunken, 5.1 seal-soft; surface text on seal 6.0 |
| `--seal-soft` | `#FBE6DD` | Tint behind the credit row and a made-real inbox item | ink on it 14.7 |
| `--ok` / `--ok-soft` | `#2C6A4D` / `#E0EEE4` | Passing feedback chip | 5.4 |
| `--warn` / `--warn-soft` | `#8F5410` / `#F9EACD` | Feedback chip that needs a fix, error line | 5.1 |
| `--cream` | `#FFF8EE` | All text on art | see §3 |
| `--art-chip` | `rgba(20,16,12,.72)` | Pill or panel behind text on art | cream on it >= 7.2 over any art, even white |
| `--dim` | `rgba(20,16,12,.46)` | Backdrop behind a sheet | |

Ratios are computed with the WCAG formula from the hex values. There is no red error state: errors use `--warn` + an icon.

## 3. Art (content only, never chrome)
- Recipe, as the `art` utility: `linear-gradient(160deg, --art-a, --art-b)` + one radial light shape (`--art-glow`) + the grain tile at `soft-light` 50%. Set `data-type` for the type accent, then `data-owner` or inline `--art-*` from the entry's cover params.
- **No pastel:** at least one stop with HSL saturation >= 80%, no stop lighter than L 75%. Owner palettes: Beach, Please! `#06140E → #0E5A38`, neon `#4BE37E`; NIBIRU `#140B2E → #5A1E8C`, tube `#FF5FB4`.
- **Text on art** is `--cream` and sits on one of two things only: the bottom scrim (`scrim-b`, text inside its lower 45% where it is >= 78% ink, 9:1 worst case) or an `--art-chip` pill/panel. Never bare on the gradient. Anton poster words inside art are decoration and must repeat as real text elsewhere on the card.
- Generated with CSS/SVG only: no web images, no partner logos or photos.

## 4. Fonts (Google Fonts, OFL, via `next/font/google`)

| Role | Family | Weights | Where |
|---|---|---|---|
| Serif | Fraunces (variable `wght` only, normal + italic) | 400, 600; italic 500 | Titles, numerals, everything a fan wrote |
| Sans | Instrument Sans (variable `wght`) | 400, 500, 600 | Interface, body, labels |
| Poster | Anton 400 | 400 | Inside generated art and the stamp only |
| Hand | Caveat 700 | 700 | The words "we did that" only |

```tsx
// src/app/layout.tsx
import { Fraunces, Instrument_Sans, Anton, Caveat } from "next/font/google";
const fraunces = Fraunces({ subsets: ["latin", "latin-ext"], style: ["normal", "italic"], variable: "--font-fraunces", display: "swap" });
const instrument = Instrument_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-instrument", display: "swap" });
const anton = Anton({ weight: "400", subsets: ["latin", "latin-ext"], variable: "--font-anton", display: "swap", preload: false });
const caveat = Caveat({ weight: "700", subsets: ["latin"], variable: "--font-caveat", display: "swap", preload: false });
// <html lang="en" className={`${fraunces.variable} ${instrument.variable} ${anton.variable} ${caveat.variable}`}>
```
No `axes` option, no `font-variation-settings`, no `font-stretch`. Romanian ă â î ș ț need `latin-ext`. Anton's diacritics are unverified: if a poster word has one, set it in Fraunces 600 caps.

## 5. Type scale (px size/line; Tailwind class in brackets)

| Role | Font | Size/line | Weight | Notes |
|---|---|---|---|---|
| Display [`text-display font-serif`] | Fraunces | 32/36 | 600 | -0.02em. Drop title, feed title. One italic word (500) may carry the emotion. Max 3 lines |
| Title [`text-title`] | Fraunces | 22/26 | 600 | Sheet title, profile name, section |
| Heading [`text-heading`] | Fraunces | 19/24 | 600 | Card headings, empty states |
| KPI [`text-kpi`] | Fraunces | 40/44 | 600 | Insights number, tabular |
| Numeral [`text-numeral nums`] | Fraunces | 24/26 | 600 | Countdown, stats, vote counts, tabular lining |
| Quote [`text-quote font-serif`] | Fraunces | 18/26 | 400 | A fan's words. 600 once made real |
| Body [`text-body`] | Instrument Sans | 15/22 | 400 | |
| Label [`text-label`] | Instrument Sans | 15/20 (16 on 56 px buttons) | 600 | Buttons, tabs, names |
| Chip [`text-chip`] | Instrument Sans | 13/16 | 600 | Chips, small buttons |
| Caption [`text-caption`] | Instrument Sans | 12/16 | 500 | `--ink-2` |
| Micro [`text-micro uppercase`] | Instrument Sans | 11/14 | 600 | +0.08em caps. Smallest text allowed |
| Poster [`font-poster uppercase`] | Anton | 28-48, line .95 | 400 | Art only |
| Hand [`text-hand font-hand`] | Caveat | 28/28 | 700 | "we did that" |

`/stage` multiplies: micro 28, body 36, title 64, display 96, hand 120, total 220.

## 6. Radius, spacing, elevation
- **Radius:** `well` 14 (countdown wells, icon tiles, dashed slots) · `field` 20 (inputs, inner cards, sleeve, grid tiles) · `card` 24 · `sheet` 32 (top corners) · `pill` 999 (buttons, chips, discs). Nothing square, nothing between 0 and 14.
- **Spacing (4-pt):** 4 8 12 16 20 24 32. Gutter 20 (`px-gutter`). Card padding 16. Gap between cards 12, between sections 16. Tap targets >= 44 (rail disc 46, vote disc 56, primary button 56, small button 44).
- **Elevation:** warm shadows, no borders on cards. `shadow-1` cards and rail discs; `shadow-2` sheets, toasts; `shadow-art` under the sleeve and floating art. A 1.5 px inset `--line` ring marks ghost buttons and fields. No blur, no glow.
- **Layout:** app column `max-w-app` (430) centred on `--paper`; bottom nav 64 px + safe area; feed card height `100dvh - nav`.

## 7. Motion
One curve, `ease-drop` `cubic-bezier(.22,.8,.24,1)`. Press 120 ms (scale .97), taps 180 ms, sheets and cards 320 ms. Nothing bounces except the stamp. Only two loops exist: the live dot (2.4 s) and skeletons (1.2 s).

- **MADE REAL (the one big moment, once per moment per device):** 0 ms the card is in place → the stamp lands (`animate-stamp`: scale 1.6 → 1, rotate -14° → -6°, 420 ms, `ease-stamp` with a single overshoot) → at 420 ms one seal-coloured ring ripples out (`animate-ripple`, 380 ms) and `navigator.vibrate?.(30)` → at 620 ms "we did that" writes on left to right (`animate-write`, clip-path, 400 ms) → "you + N fans" fades in 180 ms. Nothing else on screen moves during it.
- **Vote pulse:** disc `animate-vote` (1 → .92 → 1.06 → 1, 320 ms); the drop icon fills from the bottom in 240 ms; the count swaps with `animate-tick`; one pip empties and the caption changes to "2 left"; `vibrate?.(10)`. Optimistic; on failure reverse it and toast.
- **Countdown:** ticks each second; only the digit that changed runs `animate-tick`; wells are fixed width with tabular numerals so nothing shifts. Last hour: wells invert to ink with surface numerals and the label reads "Last hour". At zero the wells are replaced by a chip "Closed · results soon".
- **Karaoke highlight:** one step per beat (`60000 / bpm` ms, 80 ms transition). Sung syllables cream 100%, upcoming cream 72%, current syllable = surface pill with ink text; beat dots underneath fill left to right. No transforms on the text, so the line never reflows.
- **Arrivals:** sheets `animate-sheet` from the bottom; feed card content `animate-rise` (8 px + fade); the rail and nav never move.
- **Reduced motion** (`prefers-reduced-motion: reduce`, global rule in §13): loops stop, every move becomes a 180 ms fade, the stamp and "we did that" simply appear, karaoke shows the whole line with the current-beat pill only.

## 8. Components
Icons: `lucide-react`, 22 px, stroke 1.75 (active nav 2.25). `Droplet` is the vote glyph everywhere. Test IDs in backticks are the SPEC §11 contract: never rename.

**Bottom nav.** `--surface`, hairline top, 64 px + `pb-safe`, always solid (also over the feed). Order fixed: Home `nav-home`, Discover `nav-discover`, + `nav-create`, Inbox `nav-inbox`, Profile `nav-profile`. Active = ink, heavier stroke, label 600; inactive = `--ink-2`. Labels 11/600. The + is an ink key 52 × 40, radius 16, surface plus. `inbox-badge` = seal pill min 18 px, surface 11/700 digits, hidden at 0.

**Feed card + action rail** (`feed-card`, `data-kind`). Full-bleed `art`, one card per screen, vertical scroll snap. `scrim-t` 110 px under the tabs (For you / Following / Live, cream, active 600 + 2 px underline; Live has the seal dot). `scrim-b` over the bottom 55%.
- `drop`: record sleeve in the upper half; bottom-left block with 84 px right padding: owner row (36 avatar, name 600, verified tick, "demo concept" tag for real artists, Follow ghost), Display title in cream, 2-line brief, status line ("Live · 2d 14h left · 8,412 fans in" with the seal dot), then ONE primary button in its on-art form (surface pill 52 high, ink label) carrying the type verb ("Name it").
- `entry`: the type's `Preview` full-bleed, author row, "in <Drop title>", "remix of @x" when it has a parent; button "Remix" (on-art secondary: 1.5 px cream ring).
- `moment`: sleeve or `RealView` with the stamp (96) on its corner, "we did that" + "you + N fans" in the bottom block; button "See the credits".
- **Rail:** right edge, 12 px in, bottom-aligned, gap 12. Order: like `like-button` (`aria-pressed`; pressed = solid ink heart), comment, remix, vote, share. 46 px solid surface discs, ink icon, `shadow-1`. Each count (`like-count` …) sits under its disc in an `--art-chip` pill, cream 12/600. **Vote** is the only filled disc: 56 px ink, surface `Droplet`, 2 px surface ring, caption "Vote · 3 left" (`votes-left`) and three pips. Pressed = filled droplet + caption "Voted · 2 left".
- **Burst sticker:** time left under 24 h only, on the sleeve's top-right corner: 12-point star (three 52 px surface squares at 0°/30°/60°), Anton 17 ink "14H" + micro "LEFT", tilted +8°. At most one per screen; the Drop page uses the countdown instead.

**Record sleeve.** 232 × 232, radius 20, `art` (same palette, stops swapped), tilted -2°, `shadow-art`. Top-left: owner name in Anton 28 caps. Bottom, on its own `scrim-b`: micro label "FAN TITLE · LEADING" (per type: "FAN LINE", "FAN PICK", "FAN DESIGN"), then the **dashed slot** (`slot-on-art`, padding 10 × 12) holding the leading entry in Fraunces 600 24/26. Under the sleeve, one `--art-chip` row: avatar, @author, votes, "2 remixes". No entries yet: the slot holds the text "Your title here" at cream 72% and the button reads the type verb. When made real the dashes become a solid cream line and the stamp lands.

**Drop hero + countdown + "What you get".** Hero: `art` 280 px with `scrim-b`; 40 px surface discs for back and share; owner row; type chip; `drop-title` in Display cream; 2-line brief. A paper panel with radius-32 top corners overlaps the art by 24 px and holds, in this order:
1. Countdown: four `--sunken` wells 52 × 56 radius 14, Numeral + micro unit; beside it the one proof number ("23,480 fans") in Numeral and the badge **"Live · real people"** (seal dot, surface pill with line ring) or **"Demo data"** (`--sunken` pill, `--ink-2`, flask icon).
2. "What you get" (`drop-rewards`): one surface card, three rows split by hairlines, each = 36 px `--sunken` icon tile + caption + one 600 line. Reward (gift). **Credit** (pen; tile and row tinted `--seal-soft`, icon `--seal`; the exact credit string in quotes: "Booked by @you and 23,480 fans"). Terms (document; one plain sentence + "Read all"). It always sits above the entries and above Enter.
3. Entries with a segmented control (Top / New / Remixes: `--sunken` track, active = surface pill with `shadow-1`), remix tree, results, owner controls.
- Sticky bar: surface, hairline top, `pb-safe`: `votes-left` chip (Droplet + "3 votes left" + pips) and the primary `drop-enter` (56, type verb). `drop-terms-accept` is a 24 px ink checkbox beside the exact credit string. Owner controls `final-start`, `drop-close`, `drop-made-real` are secondary pills; only the next valid one is primary.

**Entry card** (`entry-card`, `data-entry-id`). Row (Drop page): surface, radius 20, min 72 high: rank (Numeral), 48 px `Preview` thumb radius 14, title or line in Fraunces 16/22 (1 line), caption "@author · remix of @x", `vote-count` (Numeral 19), `vote-button` (44 px, `aria-pressed`). The leader gets a 2 px ink ring and a micro "Leading" tag. A 3 px ink vote-share bar runs along the bottom (hidden during the final). Tile (Discover, profile): `Preview` 4:5 radius 20, caption below; wins carry the 40 px stamp.

**Vote control** (`vote-button`, `vote-count`, `votes-left`, `final-vote`). Idle = ink ring disc with outline Droplet; pressed = solid ink disc, filled Droplet, label "Voted". State is never colour alone: icon fill + label + `aria-pressed`. Exactly one `votes-left` per screen: on the vote disc caption (feed, entry page) or in the sticky bar (Drop page). No votes left: disc `--sunken`, `--ink-2`, caption "0 left". Your own entry: no disc, caption "Yours". Final: full-width rows, tap = ink fill + check, one choice.

**Chips.** 30 high, pill, `text-chip`. Neutral: `--sunken`, ink. **Type chip:** neutral + type icon + 8 px `--type` dot. **Feedback** (`feedback-check`): `ok` = `--ok-soft` bg, `--ok` text, check icon; `warn` = `--warn-soft`, `--warn`, alert-circle icon, with the hint as text ("12 / 11 syllables"). Never red, never colour alone. On art: `--art-chip`, cream. Role tags (Winner, Remixed, Voted): micro caps, ink, 1.5 px line ring.

**Buttons.** Primary: ink pill, surface label, 56 (44 small); **one per screen**; on art it inverts to surface pill + ink label. Secondary: surface pill with 1.5 px inset `--line` ring (on art: cream ring, cream label). Tertiary: `--sunken` pill. Disabled: `--sunken` + `--ink-2`, still 4.5:1. Loading: label stays, a 16 px spinner replaces the icon. Never coloured, never gradient, never seal.

**Create sheet** (`create-sheet`). Radius-32 top, surface, `shadow-2`, 38 × 5 `--ink-3` grabber, `--dim` behind. Fixed order:
1. Header: close, Title ("Write the line"), context caption (owner · "demo concept" if real artist), "1 of 3 entries".
2. Live preview (`create-preview`): an `art` card radius 24 that performs the entry (karaoke line, now-playing cover, poster). Text sits on an `--art-chip` panel radius 20. Updates on every keystroke, no debounce over 150 ms.
3. Field: surface, radius 20, 1.5 px `--line` ring, 2 px ink ring on focus; the fan's words in Quote.
4. Feedback chips (deterministic, instant), one per check, wrapping.
5. **Spark:** `spark-button` = secondary pill with the sparkle icon. `spark-result` = a card with the dashed `slot` border on `--paper`: micro label "Spark · AI-assisted", the proposal in Quote with the changed words underlined, its own feedback chips, "Another" (tertiary) and "Use this" (small primary). It never replaces the field without a tap.
6. Caption: "Posting as @you · open to remix · credited if it's made real".
7. Pinned bar: "Save draft" (secondary) + `create-submit` (primary, "Post line").

**Remix chain** (`remix-chain`). Vertical list, generation 0 first. Node = 32 avatar, @handle (label), role micro ("Original", "Remix", "Winner"), credit share in Numeral 19 at the right. A 1.5 px `--ink-3` line joins the avatars. The winner node carries a 32 px stamp. On the Drop page the tree indents 20 px per generation, three levels, then "+ n more".

**Profile header + tabs.** Top bar: back, `profile-handle`, share. Avatar 84 (generated, 2 px seal ring once the account has a moment). Three stats in Numeral: **Made real first** (number in `--seal` with a 16 px stamp glyph), `followers-count`, following. Name in Title + kind badge chip, bio in Body, `demo_note` as a `--sunken` notice with an info icon. `follow-button` (`aria-pressed`): primary "Follow" → secondary "Following" with a check. Tabs in this order: **Made real** (`profile-tab-made-real`, with count), Created (`profile-tab-created`), Drops, Remixed; active = ink 600 + 2 px ink underline, inactive `--ink-2`.
- **Moment card:** surface card radius 24; art on top; the stamp (96 featured, 40 in the grid) on a surface disc overlapping the art's bottom-right; Heading ("Her logo is on the NIBIRU sign"); caption with role and source; then "we did that" (Hand, `--seal`) + "you + 6,318 fans" (Chip). Every "we" number is shown: who made it, who remixed it, how many fans.

**MADE REAL stamp.** One SVG, `currentColor` = `--seal`, rotated -6°. On paper or surface it sits bare; on art it sits on a solid surface disc 8 px larger. Sizes 32 / 40 / 96 / 160 (`/live`) / 280 (`/stage`); under 40 px drop the words and keep the two rings + a check. Only on owner-confirmed made-real results.
```html
<svg viewBox="0 0 120 120" role="img" aria-label="Made real" class="text-seal -rotate-6">
  <circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" stroke-width="4"/>
  <circle cx="60" cy="60" r="47" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <text x="60" y="51" text-anchor="middle" fill="currentColor" font-family="var(--font-anton)" font-size="19" letter-spacing="3">MADE</text>
  <path d="M30 59h60" stroke="currentColor" stroke-width="1.5"/>
  <text x="60" y="88" text-anchor="middle" fill="currentColor" font-family="var(--font-anton)" font-size="28" letter-spacing="2">REAL</text>
</svg>
```

**Inbox items** (`notification-item`, `data-kind`). Groups "Today" / "Earlier" in micro. Row min 64: 40 px avatar or icon tile, one Body line with the actor in 600, caption time. Unread = 8 px seal dot + the line in 600 (two signals). `made_real` kind is a celebration: surface card radius 24 on `--seal-soft`, 40 px stamp, Heading, "we did that", small primary "See it".

**Celebration + toasts.** Toast: ink pill above the nav, surface 13/600, one line, 3 s, one at a time, `role="status"` ("Vote counted. 2 left."). Made-real toast: slides down from the top, surface card radius 24 `shadow-2`, 40 px stamp + "It's real now." (Heading) + "we did that"; 6 s; tap opens the moment. Full `celebration` state (`/live` and in-app): paper, 160 px stamp with the §7 sequence, Display "You helped make this. It's real now." (exact string), "we did that", "you + N people in this room", primary "Share my card", secondary "Secure account".

**/stage projector view** (1920 × 1080, same light tokens: ink on paper survives room light). No art gradients behind text, no grain, nothing under 28 px. Left 40%: `stage-qr` on a surface card radius 24, QR in ink on surface, >= 420 px, 24 px quiet zone, short URL under it in Title. Right: Drop title (Display 96), `stage-total` in Fraunces 600 at 220 px tabular with the label "votes" (split hidden during the final), joined-avatars wall (56 px circles, newest rises in). Status chips top-right: "Live · real people", and "polling" (`--sunken`, refresh icon) when realtime drops. Reveal: the winning line in Fraunces 600 96/104, credit roll in Body 36, stamp 280 with the §7 sequence, "we did that" at 120, then "N phones got it" in Numeral. Owner buttons bottom-right, 56 px: `final-start`, `drop-close`, `drop-made-real`; only the next step is primary.

**/live light vote page** (under 2 s on 4G). Paper, system-stack fallback until fonts swap, Fraunces + Instrument Sans only (Anton and Caveat are not preloaded), no grain, no SVG filters, no images; one flat type-gradient band 120 px at the top with the Drop title on `scrim-b`. Body: status line, entries as full-width surface rows radius 20, 64 px high, `vote-button` / `final-vote` on each, `votes-left` once, the guest chip "You're @coral-fox-27 · Secure account" (`--sunken`), `join-one-tap` as the primary when no action has been taken. Winner known → the `celebration` state above.

**Insights cards + taste map.** `insight-card` = surface card radius 24: micro label + "Live" or "Demo data" badge, one KPI (`insights-kpi`, `text-kpi`), one Body sentence saying what it means, an optional chart, and it **ends in a decision verb** as a secondary pill ("Release it", "Clip the top 3"). The lead card (content engine) is a four-step funnel of `--seq` bars: entries → clips → shares → votes. Charts: marks in ink or `--seq-1…6` for magnitude; categories use `--chart-1…8` in this fixed order: music `#5F3DC4`, festival `#946200`, film `#3B5BDB`, sport `#0B7285`, design `#B41FD1`, merch `#3A7A12`, game `#C2255C`, brand `#5C5349` (all >= 4.5:1 on surface). `taste-map`: dots or cells coloured by category, size or `--seq` step for strength, every cluster labelled directly in Caption ink (no legend-only encoding), hairline grid in `--line`. Seal never appears in charts.

**Empty, loading, error.** Empty: no colour. A dashed `slot` box with a Heading ("No entries yet. Be the first."), one Body sentence, one button. Loading: `--sunken` skeleton blocks in the final layout with `animate-skeleton`; art slots are plain `--sunken`; numbers show "–" until loaded (never `undefined`, `NaN`, lorem or placeholder text: the smoke checks fail on them). Error: surface card, alert-circle in `--warn`, one line ("Couldn't load this. Try again.") and a secondary "Retry"; never red, never a raw error string. Offline or polling: the "polling" chip.

## 9. Per-Drop-type accent (art gradient, glow, and the solid for chip dots and bars)

| Type | Verb | `--art-a → --art-b` | `--art-glow` | `--type` (solid; a graphic at >= 3:1, never text) |
|---|---|---|---|---|
| `line` | Write it | `#5B2BFF → #2E6BFF` violet → cobalt | `#FFC46B` | `#5B2BFF` |
| `song_title` | Name it | `#FF2E7E → #FF8A1F` magenta → orange | `#FFE45C` | `#E0246F` |
| `lineup` | Book it | `#FF6A1F → #FFD23F` orange → sun | `#FFF3B0` | `#946200` |
| `choice` | Call it | `#0A8F7F → #2EE6D6` teal → aqua | `#F4FF7A` | `#0A8F7F` |
| `design` | Design it | `#7A1BFF → #FF3DB0` violet → pink | `#8FA4FF` | `#B41FD1` |
| `merch` | Wear it | `#1FA84F → #B6F23A` green → lime | `#FFF3B0` | `#3A7A12` |
| `video_moment` | Shape it | `#2E6BFF → #38D6FF` cobalt → sky | `#FF8FB8` | `#1F6BE0` |

An owner palette (`data-owner`, or the account's `accent_color` snapped to the nearest stop above) overrides the gradient; the type chip keeps its own dot and icon so the type is still readable. The accent never colours chrome, buttons or text.

## 10. Eight non-negotiable rules
1. **The chrome has no colour.** Paper, surface, sunken, ink, hairlines. Colour enters only through a Drop's art. No content yet means no colour yet.
2. **Seal means real, and nothing else.** `--seal` is for the MADE REAL stamp, "we did that", the made-real count, the live dot and the unread badge. Never a button, never an error, never decoration. The stamp and Caveat appear only on owner-confirmed made-real results.
3. **One ink primary per screen.** Everything else is ghost or sunken. The vote disc is the only other filled control, because the vote is the scarce act.
4. **Art is loud and legible.** Saturated gradient + grain, no pastel; text on art is cream on the scrim or an `--art-chip`, never bare. Art is CSS/SVG only.
5. **AA always, never colour alone.** Text >= 4.5:1, nothing under 11 px, every state has an icon or a label plus `aria-pressed`; feedback chips carry an icon; warnings are amber-brown, never red.
6. **Keep the thumb map and the test IDs.** Nav order, rail order (like, comment, remix, vote, share), top tabs, "Made real" as first stat and first tab, 44 px targets, every `data-testid` from SPEC §11 exactly as written.
7. **Flat and cheap.** Tokens only (no raw hex, no default Tailwind palette), no `backdrop-filter`, no `font-variation-settings`, no new fonts, one big animation (the stamp), two loops, reduced motion honoured.
8. **Honest content.** The deal (reward, exact credit string, terms) is visible above Enter and Post. Every view says "Live · real people" or "Demo data". Real artists: `song_title` only, tagged "demo concept", never stamped; **never a `line` Drop for a real artist; no Drop for The Motans**; `line` Drops use fictional artists and our own text. No number and no made-real claim that is not real.

## 11. Serif or sans, in one rule
Serif for what people made and for what counts (titles, numerals, a fan's words). Sans for the interface. Anton only inside art and the stamp. Caveat only for "we did that".

## 12. Checked, and not checked
- Checked: every contrast figure above is computed from the hex values (WCAG formula). The §13 block compiles with this repo's Tailwind 4.3.3 and emits every class named here; `bg-white` / `bg-red-500` are intentionally gone. `docs/design-proof.png` is a headless-Chromium render of a feed card, sleeve, burst, rail, vote disc, stamp, "we did that", chips, countdown wells and an empty slot from that compiled CSS, with all four fonts loaded and no console errors.
- Not checked: a real phone or Safari; the proof is two static panels, not the built app; motion is specified, not seen; Anton with Romanian diacritics; the stage view on a real projector; colour-blind simulation of the chart palette (hence direct labels); no independent judge has scored this merged system.

## 13. Ready-to-paste `src/app/globals.css` (tokens + Tailwind v4 `@theme`)
`--color-*: initial` removes Tailwind's default palette on purpose: only token colours exist (`bg-paper`, `text-ink-2`, `bg-seal`, `bg-type`, `bg-chart-3` …). Other mappings: `font-serif | sans | poster | hand`, `text-display | title | heading | kpi | numeral | quote | body | label | chip | caption | micro | hand`, `rounded-well | field | card | sheet | pill`, `shadow-1 | 2 | art`, `px-gutter`, `h-nav`, `max-w-app`, `ease-drop | ease-stamp`, `animate-stamp | ripple | write | vote | tick | rise | sheet | live | skeleton`, and the utilities `art`, `scrim-b`, `scrim-t`, `slot`, `slot-on-art`, `nums`, `pb-safe`.

```css
@import "tailwindcss";

/* ── 1. Tokens ─────────────────────────────────────────────── */
:root {
  color-scheme: light;

  /* chrome: no hue */
  --paper: #F6F1E9;      /* app background */
  --surface: #FFFCF7;    /* cards, sheets, nav, rail discs, text on ink */
  --sunken: #EEE7DB;     /* wells, neutral chips, skeletons, disabled */
  --line: #E3DACB;       /* 1px hairline, decorative only */
  --ink: #1C1815;        /* text, icons, primary button, vote disc */
  --ink-2: #5C5349;      /* secondary text, inactive nav and tabs */
  --ink-3: #877D70;      /* non-text only: dashed slots, grabber, connectors */

  /* seal: "this is real" and nothing else */
  --seal: #B5301A;
  --seal-soft: #FBE6DD;

  /* feedback: always with an icon */
  --ok: #2C6A4D;
  --ok-soft: #E0EEE4;
  --warn: #8F5410;
  --warn-soft: #F9EACD;

  /* on art */
  --cream: #FFF8EE;
  --art-chip: rgba(20, 16, 12, 0.72);
  --dim: rgba(20, 16, 12, 0.46);
  --scrim-b: linear-gradient(to top, rgba(20, 16, 12, 0.86) 0%, rgba(20, 16, 12, 0.78) 45%, rgba(20, 16, 12, 0) 100%);
  --scrim-t: linear-gradient(to bottom, rgba(20, 16, 12, 0.6) 0%, rgba(20, 16, 12, 0) 100%);
  --grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");

  /* art defaults (overridden per type, then per owner) */
  --art-a: #5B2BFF;
  --art-b: #2E6BFF;
  --art-glow: #FFC46B;
  --type: #5B2BFF;

  /* data */
  --chart-1: #5F3DC4;
  --chart-2: #946200;
  --chart-3: #3B5BDB;
  --chart-4: #0B7285;
  --chart-5: #B41FD1;
  --chart-6: #3A7A12;
  --chart-7: #C2255C;
  --chart-8: #5C5349;
  --seq-1: #EEE7DB;
  --seq-2: #D9CDB9;
  --seq-3: #B8A88F;
  --seq-4: #8A7A64;
  --seq-5: #5C5349;
  --seq-6: #1C1815;

  /* depth */
  --sh-1: 0 1px 2px rgba(64, 44, 20, 0.05), 0 6px 18px rgba(64, 44, 20, 0.06);
  --sh-2: 0 2px 4px rgba(64, 44, 20, 0.06), 0 18px 44px rgba(64, 44, 20, 0.12);
  --sh-art: 0 24px 48px -16px rgba(20, 16, 12, 0.45);

  /* layout */
  --nav-h: 64px;
  --app-w: 430px;
}

/* per-Drop-type accent: art gradient (a → b), light shape (glow), solid for dots and bars */
[data-type="line"]         { --art-a: #5B2BFF; --art-b: #2E6BFF; --art-glow: #FFC46B; --type: #5B2BFF; }
[data-type="song_title"]   { --art-a: #FF2E7E; --art-b: #FF8A1F; --art-glow: #FFE45C; --type: #E0246F; }
[data-type="lineup"]       { --art-a: #FF6A1F; --art-b: #FFD23F; --art-glow: #FFF3B0; --type: #946200; }
[data-type="choice"]       { --art-a: #0A8F7F; --art-b: #2EE6D6; --art-glow: #F4FF7A; --type: #0A8F7F; }
[data-type="design"]       { --art-a: #7A1BFF; --art-b: #FF3DB0; --art-glow: #8FA4FF; --type: #B41FD1; }
[data-type="merch"]        { --art-a: #1FA84F; --art-b: #B6F23A; --art-glow: #FFF3B0; --type: #3A7A12; }
[data-type="video_moment"] { --art-a: #2E6BFF; --art-b: #38D6FF; --art-glow: #FF8FB8; --type: #1F6BE0; }

/* owner palettes override the type gradient (never the chrome) */
[data-owner="beach-please"] { --art-a: #06140E; --art-b: #0E5A38; --art-glow: #4BE37E; }
[data-owner="nibiru"]       { --art-a: #140B2E; --art-b: #5A1E8C; --art-glow: #FF5FB4; }

/* ── 2. Tailwind v4 mapping ────────────────────────────────── */
@theme inline {
  --color-*: initial;
  --color-paper: var(--paper);
  --color-surface: var(--surface);
  --color-sunken: var(--sunken);
  --color-line: var(--line);
  --color-ink: var(--ink);
  --color-ink-2: var(--ink-2);
  --color-ink-3: var(--ink-3);
  --color-seal: var(--seal);
  --color-seal-soft: var(--seal-soft);
  --color-ok: var(--ok);
  --color-ok-soft: var(--ok-soft);
  --color-warn: var(--warn);
  --color-warn-soft: var(--warn-soft);
  --color-cream: var(--cream);
  --color-art-chip: var(--art-chip);
  --color-dim: var(--dim);
  --color-type: var(--type);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --color-chart-6: var(--chart-6);
  --color-chart-7: var(--chart-7);
  --color-chart-8: var(--chart-8);
  --color-seq-1: var(--seq-1);
  --color-seq-2: var(--seq-2);
  --color-seq-3: var(--seq-3);
  --color-seq-4: var(--seq-4);
  --color-seq-5: var(--seq-5);
  --color-seq-6: var(--seq-6);

  --font-serif: var(--font-fraunces), ui-serif, Georgia, serif;
  --font-sans: var(--font-instrument), ui-sans-serif, system-ui, sans-serif;
  --font-poster: var(--font-anton), Impact, "Arial Narrow", sans-serif;
  --font-hand: var(--font-caveat), "Segoe Print", cursive;

  /* type scale: text-display, text-title … (size, line, tracking, weight) */
  --text-display: 2rem;
  --text-display--line-height: 2.25rem;
  --text-display--letter-spacing: -0.02em;
  --text-display--font-weight: 600;
  --text-title: 1.375rem;
  --text-title--line-height: 1.625rem;
  --text-title--letter-spacing: -0.01em;
  --text-title--font-weight: 600;
  --text-heading: 1.1875rem;
  --text-heading--line-height: 1.5rem;
  --text-heading--font-weight: 600;
  --text-kpi: 2.5rem;
  --text-kpi--line-height: 2.75rem;
  --text-kpi--font-weight: 600;
  --text-numeral: 1.5rem;
  --text-numeral--line-height: 1.625rem;
  --text-numeral--font-weight: 600;
  --text-quote: 1.125rem;
  --text-quote--line-height: 1.625rem;
  --text-quote--font-weight: 400;
  --text-body: 0.9375rem;
  --text-body--line-height: 1.375rem;
  --text-label: 0.9375rem;
  --text-label--line-height: 1.25rem;
  --text-label--font-weight: 600;
  --text-chip: 0.8125rem;
  --text-chip--line-height: 1rem;
  --text-chip--font-weight: 600;
  --text-caption: 0.75rem;
  --text-caption--line-height: 1rem;
  --text-caption--font-weight: 500;
  --text-micro: 0.6875rem;
  --text-micro--line-height: 0.875rem;
  --text-micro--letter-spacing: 0.08em;
  --text-micro--font-weight: 600;
  --text-hand: 1.75rem;
  --text-hand--line-height: 1.75rem;
  --text-hand--font-weight: 700;

  --radius-well: 14px;
  --radius-field: 20px;
  --radius-card: 24px;
  --radius-sheet: 32px;
  --radius-pill: 999px;

  --spacing-gutter: 20px;
  --spacing-nav: var(--nav-h);
  --container-app: var(--app-w);

  --shadow-1: var(--sh-1);
  --shadow-2: var(--sh-2);
  --shadow-art: var(--sh-art);

  --ease-drop: cubic-bezier(0.22, 0.8, 0.24, 1);
  --ease-stamp: cubic-bezier(0.2, 1.3, 0.4, 1);

  --animate-stamp: stamp 420ms cubic-bezier(0.2, 1.3, 0.4, 1) both;
  --animate-ripple: ripple 380ms cubic-bezier(0.22, 0.8, 0.24, 1) 420ms both;
  --animate-write: write 400ms cubic-bezier(0.22, 0.8, 0.24, 1) 620ms both;
  --animate-vote: vote 320ms cubic-bezier(0.22, 0.8, 0.24, 1);
  --animate-tick: tick 180ms cubic-bezier(0.22, 0.8, 0.24, 1);
  --animate-rise: rise 320ms cubic-bezier(0.22, 0.8, 0.24, 1) both;
  --animate-sheet: sheet 320ms cubic-bezier(0.22, 0.8, 0.24, 1) both;
  --animate-live: live 2.4s ease-in-out infinite;
  --animate-skeleton: skeleton 1.2s ease-in-out infinite;

  @keyframes stamp {
    0% { opacity: 0; transform: rotate(-14deg) scale(1.6); }
    100% { opacity: 1; transform: rotate(-6deg) scale(1); }
  }
  @keyframes ripple {
    0% { opacity: 0.35; transform: scale(1); }
    100% { opacity: 0; transform: scale(1.6); }
  }
  @keyframes write {
    0% { clip-path: inset(0 100% 0 0); }
    100% { clip-path: inset(0 0 0 0); }
  }
  @keyframes vote {
    0% { transform: scale(1); }
    35% { transform: scale(0.92); }
    70% { transform: scale(1.06); }
    100% { transform: scale(1); }
  }
  @keyframes tick {
    0% { opacity: 0; transform: translateY(6px); }
    100% { opacity: 1; transform: translateY(0); }
  }
  @keyframes rise {
    0% { opacity: 0; transform: translateY(8px); }
    100% { opacity: 1; transform: translateY(0); }
  }
  @keyframes sheet {
    0% { transform: translateY(100%); }
    100% { transform: translateY(0); }
  }
  @keyframes live {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }
  @keyframes skeleton {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.55; }
  }
}

/* ── 3. Base ───────────────────────────────────────────────── */
html {
  background: var(--paper);
}
body {
  background: var(--paper);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 0.9375rem;
  line-height: 1.375rem;
  -webkit-font-smoothing: antialiased;
  -webkit-tap-highlight-color: transparent;
}
:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}
.on-art :focus-visible {
  outline-color: var(--cream);
}

/* ── 4. The few custom utilities ───────────────────────────── */
/* saturated gradient + light shape + grain. Content only, never chrome. */
@utility art {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  color: var(--cream);
  background:
    radial-gradient(60% 45% at 72% 22%, var(--art-glow) 0%, transparent 70%),
    linear-gradient(160deg, var(--art-a) 0%, var(--art-b) 100%);
  &::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    background-image: var(--grain);
    background-size: 160px 160px;
    mix-blend-mode: soft-light;
    opacity: 0.5;
    pointer-events: none;
  }
}
@utility scrim-b {
  background-image: var(--scrim-b);
}
@utility scrim-t {
  background-image: var(--scrim-t);
}
/* dashed = a slot the fans fill (sleeve title, empty states, Spark proposal) */
@utility slot {
  border: 1.5px dashed var(--ink-3);
  border-radius: var(--radius-well);
}
@utility slot-on-art {
  border: 1.5px dashed var(--cream);
  border-radius: var(--radius-well);
}
@utility nums {
  font-variant-numeric: tabular-nums lining-nums;
}
@utility pb-safe {
  padding-bottom: env(safe-area-inset-bottom);
}

/* ── 5. Reduced motion: no loops, no moves, fades only ─────── */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 180ms !important;
    animation-delay: 0ms !important;
    animation-iteration-count: 1 !important;
    animation-name: fade !important;
    transition-duration: 120ms !important;
    transition-property: opacity, background-color, color !important;
    scroll-behavior: auto !important;
  }
}
@keyframes fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
```
