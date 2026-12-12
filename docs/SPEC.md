# Drops — product spec (builder contract)

Drops is a social network where fans co-create with the entertainment they love. Any account (artist, festival, label, brand, film, club, streamer, fan) can open a **Drop**: a challenge that lets its audience help create part of its world, with rules the owner writes and optional rewards it chooses. Fans create entries, remix each other, everyone votes, and the winner **becomes real** (in the song, on the lineup, on sale). Everyone who took part is credited in the chain and remembers it: "we did that".

Every screen should make that feeling visible: who made it, who remixed it, how many people shaped it, and what became real.

## 1. Vocabulary
- **Drop**: a co-creation challenge owned by an account. Has a `type`, a brief, rules, optional rewards, a lifecycle.
- **Entry**: a fan's creation in a Drop. A parametric JSON object (never a flat file), rendered by its type.
- **Remix**: a new entry forked from another entry (`parent_id`). Chains form trees; the root is generation 0.
- **Vote**: a scarce signal. Each user has `votes_per_user` votes per Drop (default 3), at most one per entry. Distinct from a like.
- **Like**: social appreciation on entries, Drops, comments. Unlimited.
- **Made real**: the moment the owner confirms the winner exists in the world (released, booked, filmed, on the sign, on sale), with proof. Triggers the credit and the notifications.
- **Credit chain**: the winner plus its remix ancestors, with shares.
- **Moment**: a fan's memory of a Drop they shaped (entered, remixed or voted on) that was made real. Shown on profiles.

## 2. Lifecycle of a Drop
`draft → live → (finalists) → closed → made_real`
- `live`: entries, remixes, likes, comments and votes open until `closes_at`.
- `finalists` (optional, rule `decision = "artist_pick"`): entries close; the top N (default 3) by votes are shortlisted; the owner picks the winner.
- `closed`: winner chosen (`decision = "crowd"`: most votes, ties broken by earlier entry; must reach `vote_threshold` or the Drop closes with no winner and says so).
- `made_real`: owner adds proof `{kind: release|booking|filming|install|on_sale|announcement, text, url?, at}`. Every participant gets a notification ("You helped make this. It's real now."); the winner chain gets credit notifications; the promo clip becomes available.
- Closing and made-real are owner actions in the app (buttons on the Drop page for its owner). Seeded Drops may be in any state.

## 3. Rules the owner writes (all shown before anyone enters)
`rules` object, common to all types:
- `closes_at` (deadline), `votes_per_user` (default 3), `vote_threshold` (min votes for a winner, default 10), `decision`: `crowd` | `artist_pick` (owner picks from top `shortlist_size`).
- `allowed`: free text on what's allowed; `remix_allowed` (default true); `max_entries_per_user` (default 3).
- `rewards`: list of `{label, kind: cash|tickets|merch|meet|credit|royalty|custom, amount?, shared_along_chain: bool}`. Optional; zero rewards is valid ("for the credit and the moment").
- `credit`: how the winner is credited (e.g. "Title by @handle in the release credits").
- `commission_pct` (merch/design types: share of sales to the creator chain).
- `promo_clip` (bool, default true): generate a TikTok/Reels-ready clip of the winner.
- `terms`: the rights text, generated from the rules and shown in the Enter sheet: "If your entry wins, you grant {owner} a licence to use it in {context}. You'll always be credited as {credit}. You keep the moral right to be named as author. Rewards: …". Entering requires ticking it.

## 4. Credit split along the remix chain
For a winning entry with ancestors `[root, …, parent]`: winner 50%; the remaining 50% goes up the chain halving per step (parent 25%, grandparent 12.5%, …) and the root takes whatever remains. Cash and royalty rewards with `shared_along_chain` split by these shares; non-divisible rewards go to the winner; every chain author gets the credit line ("Remixed from @b, originally by @a"). Stored in `credits`.

## 5. Data model (stack-agnostic; keep the names)
- `profiles`: id, handle (unique, lowercase), display_name, kind (`fan|artist|festival|venue|label|brand|film|creator|club|studio|streamer|comedian`), bio, avatar (generated params or official URL), accent_color, city, country_code, lat, lng, verified, demo_note (text shown for real-world accounts run by us for the demo, e.g. "Demo profile for HACKSTAGE — not run by the artist"), official_links (json), consent_insights (bool, asked at sign-up), is_test (bool, hidden), created_at.
- `follows`: follower_id, followee_id, created_at (unique pair).
- `drops`: id, owner_id, type, title, brief (the ask, 1–3 sentences), cover (params), config (type-specific json), rules (json, §3), status, opens_at, closes_at, winner_entry_id, made_real (json), counters (entries, remixes, votes, participants, likes, comments), created_at.
- `entries`: id, drop_id, author_id, parent_id, root_id, generation, payload (type-specific json), caption, status (`published|hidden|pending`), moderation (json), counters (likes, votes, comments, remixes), created_at.
- `votes`: id, drop_id, entry_id, voter_id, city, country_code, created_at (unique voter+entry; app enforces votes_per_user).
- `likes`: user_id, target_kind (`entry|drop|comment`), target_id, created_at.
- `comments`: id, target_kind (`entry|drop`), target_id, author_id, body, status, sentiment (nullable, AI), created_at.
- `notifications`: id, user_id, kind (`follow|like|comment|remix|vote_milestone|drop_live|drop_closing|winner|made_real|credit|mention`), actor_id, drop_id, entry_id, data (json), read_at, created_at.
- `credits`: id, drop_id, entry_id, user_id, role (`winner|chain`), share_pct, rewards (json), created_at.
- `reports`: id, reporter_id, target_kind, target_id, reason, created_at.
- `ai_calls`: id, user_id, feature, tokens_in, tokens_out, created_at (rate limits and spend).
- Aggregates for insights are computed in the database (views/functions or precomputed tables), never by shipping raw rows to the browser.

## 6. Drop type contract (new type = one folder + one registry line)
Each type lives in `src/drops/types/<key>/` and exports a `DropTypeDef`:
- `key`, `label`, `verb` ("Name it", "Write it", "Book it"), `icon`, `category` (`music|festival|film|brand|design|merch|sport|game`), `tier` (sorting in Open-a-Drop; merch is last and says it's the least impactful).
- `suggestions`: 3–6 ready-made Drop ideas shown when opening one (title, brief, default config, default rules).
- `configSchema` + `ConfigEditor` (owner sets the type-specific parts, e.g. verse context).
- `entrySchema` (zod) + `Create` component (full-screen, playful, with an instant live preview and live feedback) + `Preview` (card in feeds and grids) + `Full` (entry page).
- `remix(entryPayload) → draft payload` (default: copy; types may reset some fields).
- `RealView`: how the winner looks once made real (release card, booked poster, sign mockup, product page).
- `clip(drop, entry, chain) → ClipScene[]`: scenes for the 9:16 promo clip engine.
- `feedback(payload, drop) → {score?, checks: [{label, ok, hint}]}`: deterministic live checks while creating (AI coaching is separate).

Types, in priority order:
1. `song_title` — "Name the song". Config: artist, working title, mood tags, a lyric snippet, official audio/video link. Entry: title + generated cover-art params. Preview: streaming-style now-playing card with the cover. Feedback: length, uniqueness vs other entries, fits mood tags. Real: "Out now as '<title>' — named by @handle and N fans".
2. `line` — "Write the line" (lyric or script mode). Config: lines before/after, target syllables, rhyme target, language, bpm; script mode: scene, character, cue line. Entry: the line (+ optional note). Feedback: syllable count vs target, rhyme vs target word, length. Preview: karaoke view that highlights syllables on a beat. Real: "In the final lyrics, verse 2" / "Said on screen in episode 3".
3. `lineup` — "Book the lineup". Config: festival, stage, slot ("Sunday closing, Main Stage"), candidate pool or open suggestions. Entry: artist pick for the slot + reason + poster style. Preview: festival-poster card. Real: "Booked — on the official lineup, picked by the fans".
4. `video_moment` — "Shape the video" (music video or film scene). Config: song/film, the moment (timestamp range), open dimensions (location, action, outfit, palette, ending). Entry: chosen values + one-line scene description. Preview: storyboard frame with the song timeline. Real: "Filmed — watch at 1:42".
5. `design` — "Design it" (logo, cover, poster, sign). Config: which dimensions are open (colour, shape, lettering, pattern, animation) and which are locked. Entry: parametric SVG params. Preview: the design on mockups (sign, wristband, poster). The remix showcase. Real: "Now on the sign at the resort".
6. `choice` — "Call it" (encore, setlist, one decision). Config: options from the owner; fans may add one. Entry: an option (+ why). Real: "Played as the encore".
7. `merch` — "Wear it" (3D). Config: garment(s), colours allowed, print areas. Entry: garment, colour, print (text, pattern or a winning `design` entry), placement. Preview: real-time 3D. Real: "On sale" product page with simulated checkout. The least impactful type: listed last.

## 7. Screens (mobile-first, 390 px; desktop shows the same app centred with side rails)
Bottom nav: **Home**, **Discover**, **+** (enter a Drop / open a Drop), **Inbox**, **Profile**.
- Onboarding (≤ 30 s): value screen → sign up (email + password + handle; no email confirmation) → pick what you love (genres/artists/festivals → auto-follows) → city + consent for anonymous insights → straight into a live Drop.
- One-tap join: any deep link (e.g. a QR to a Drop) offers "Join in one tap": a real guest account with a generated handle and avatar, able to vote, like, comment and enter; "Secure your account" (email + password) upgrades it later without losing anything. The pitch depends on the jury voting within 15 seconds of scanning.
- Live: votes, counters and notifications update in real time on open screens; a new notification shows a toast ("You helped make this real") without a reload.
- Home: tabs For you / Following / Live. Vertical full-screen cards (Drops, entries, made-real moments, remix chains) with an action rail: like, comment, remix, vote, share.
- Discover: search (accounts, Drops), trending Drops by type, a Pinterest-style grid of entries, leaderboards (top creators this week, most "made real").
- Drop page: hero (owner, title, brief, countdown, participants), "What you get" (rewards, credit, terms) before the Enter button, entries (Top / New / Remixes), remix tree, results, owner controls (close, pick, made real).
- Create sheet: the type's `Create` with live preview, live feedback checks, AI "Spark" helper, then "Post".
- Entry page: full render, credit chain (ancestors), remixes (descendants), votes, comments, Remix button, share (Web Share API + copy link + clip).
- Profile: header (avatar, kind badge, bio, followers/following, demo_note if any), tabs **Made real** (moments), **Created** (entries, wins highlighted), **Drops** (opened by this account), **Remixed**. Follow button.
- Inbox: notifications grouped (today / earlier), with made-real moments styled as celebrations.
- Open a Drop: one sentence → AI drafts type, title, brief, rules, rewards (editable) → preview of the Drop page → publish. Or pick a suggestion from the type list.
- Insights (owner accounts): overview KPIs, trends over time, by city/country (map), superfans, which ideas win and why, remix flow, comment themes (AI summary), "worth releasing?" verdict; global taste map for everyone.
- Promo clip: 9:16, ~10 s, rendered in the browser, downloadable; "Post to TikTok/Reels" opens a simulated post screen, clearly labelled simulated. Never posts to real accounts.

## 8. AI (Claude API, server-side only)
- Spark (in every Create): ideas and rewrites that fit the brief; critique of the current draft. Rate-limited per user and per day; failure shows "Spark is offline — you can keep creating" and never blocks.
- Open-a-Drop drafting from one sentence.
- Insights: comment-theme summary and the "worth releasing?" verdict from aggregates (never individual data).
- Moderation: classify user text (entries, comments, bios) before publish; blocklist fallback if the API fails. Offensive content is held, not published.
- Anything AI-generated is labelled "AI-assisted". No AI voice, image or likeness of any real person.

## 9. Privacy and safety
- Insights show aggregates only, with a minimum bucket size of 5 (smaller buckets fold into "Other"). Individual votes are never exposed, not even to owners.
- Consent toggle at sign-up and in settings; users without consent are excluded from geographic aggregates.
- No free image uploads for fan accounts (entries are parametric), so no image moderation is needed.
- Report button on entries, comments and profiles; owners can hide entries in their Drops.

## 10. Seed (feels alive; fictional people, real partner brands)
- Accounts: ~120 fictional fans (Romanian and international names, cities worldwide with a Romania/Moldova/diaspora weight), Beach, Please! (festival), NIBIRU (resort), Global Records artists (real names, `demo_note`, official links, media loaded from official channels only, never committed), a few fictional accounts for breadth (a film studio, a football club, a game studio, a streamer, a comedian, a brand).
- Drops: several of each shipped type across states: live (with countdowns), finalists, closed, made real. At least one finished Drop made real with a credited winner. Made-real claims are only made for Drops owned by fictional accounts or by Beach, Please!/NIBIRU where they approved; real artists' Drops stay live or finalists and say "demo concept".
- Entries with remixes (one chain of 3+ generations ending in a winner), votes (~10–30k with city/country/time spread for insights), comments with realistic tone, likes, follows, notifications for demo users.
- Demo accounts: a fan and a brand account for the pitch, with a demo login only behind a secret URL parameter.

## 11. Test-ID contract (the smoke checks depend on these; never rename)
Put `data-testid` on these elements. The checks live outside the repo and drive the deployed app on a 390 px viewport.
- Auth: `join-one-tap`, `signup-open`, `signup-email`, `signup-password`, `signup-handle`, `signup-submit`, `login-open`, `login-email`, `login-password`, `login-submit`, `logout`, `onboarding-next`, `onboarding-skip`, `consent-insights`.
- Nav: `nav-home`, `nav-discover`, `nav-create`, `nav-inbox`, `nav-profile`, `inbox-badge` (unread count as text).
- Feed: `feed-card` (each card, with `data-kind` = drop|entry|moment), `like-button` (with `aria-pressed`), `like-count`.
- Drop page: `drop-title`, `drop-enter`, `drop-terms-accept`, `drop-rewards`, `entry-card` (each, with `data-entry-id`), `vote-button` (with `aria-pressed`), `vote-count`, `votes-left`, `drop-close` (owner), `drop-made-real` (owner).
- Create: `create-sheet`, `create-preview`, `create-submit`, `spark-button`, `spark-result`, `feedback-check` (each check).
- Entry page: `entry-title`, `remix-button`, `remix-chain` (ancestors list), `comment-input`, `comment-submit`, `comment-item`, `share-button`.
- Profile: `profile-handle`, `follow-button` (with `aria-pressed`), `followers-count`, `profile-tab-made-real`, `profile-tab-created`.
- Inbox: `notification-item` (with `data-kind`).
- Search: `search-input`, `search-result`.
- Insights: `insights-kpi`, `taste-map`, `insight-card`.
- No console errors on any of these screens; no text matching /lorem|TODO|placeholder|undefined|NaN/ visible.
