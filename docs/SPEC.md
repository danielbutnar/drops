# Drops — product spec (builder contract)

Drops is a social network where fans co-create with the entertainment they love. Any account (artist, festival, label, brand, film, club, streamer, fan) can open a **Drop**: a challenge that lets its audience help create part of its world, with rules the owner writes and optional rewards it chooses. Fans create entries, remix each other, everyone votes, and the winner **becomes real** (in the song, on the lineup, on sale). Everyone who took part is credited in the chain and remembers it: "we did that".

Framing: "The artist asks, fans create and remix, everyone votes, the winner becomes real, and every entry is already a vertical clip with its authors in the credits."

Every screen should make that feeling visible: who made it, who remixed it, how many people shaped it, and what became real.

## 1. Vocabulary
- **Drop**: a co-creation challenge owned by an account. Has a `type`, a brief, rules, optional rewards, a lifecycle.
- **Entry**: a fan's creation in a Drop. A parametric JSON object (never a flat file), rendered by its type.
- **Remix**: a new entry forked from another entry (`parent_id`). Chains form trees; the root is generation 0.
- **Vote**: a scarce signal. Each user has `votes_per_user` votes per Drop in the open phase (default 3), at most one per entry, never on their own entry. Distinct from a like.
- **Like**: social appreciation on entries, Drops, comments. Unlimited.
- **Made real**: the moment the owner confirms the winner exists in the world (released, booked, filmed, on the sign, on sale), with proof. Triggers the credit and the notifications.
- **Credit chain**: the winner plus its remix ancestors, with shares.
- **Moment**: a fan's memory of a Drop they shaped (entered, remixed or voted on) that was made real. Shown on profiles.
- **Final**: the `live_final` phase: a one-vote-per-account vote on the shortlist.

## 2. Lifecycle of a Drop
`draft → live → (finalists | live_final) → closed → made_real`
- `live`: entries, remixes, likes, comments and votes open until `closes_at`. Entries can lock earlier (`entries_lock_at`) while open voting continues.
- `finalists` (rule `decision = "artist_pick"`): entries close; the top N (default 3) by votes are shortlisted; the owner picks the winner.
- `live_final` (rule `decision = "live_final"`): the owner taps **Start final** on the top `shortlist_size` (3) by open-phase votes. One vote per account, fresh tally, split hidden until close. Tie: more open-phase votes, then earlier entry. If the final gets fewer than `final_min_votes` (default 5), the open-phase leader wins and the result says "Decided by last night's votes". No votes from fake accounts, ever.
- `closed`: winner chosen (`decision = "crowd"`: most votes, ties broken by earlier entry; must reach `vote_threshold` or the Drop closes with no winner and says so).
- `made_real`: owner adds proof `{kind: release|booking|filming|install|on_sale|announcement, text, url?, at}`. Every participant gets a notification ("You helped make this. It's real now."); the winner chain gets credit notifications; the winner clip becomes available.
- Closing, starting the final and made-real are owner actions in the app (buttons on the Drop page and on `/stage/[id]` for its owner). Seeded Drops may be in any state.

## 3. Rules the owner writes (all shown before anyone enters)
`rules` object, common to all types:
- `closes_at` (deadline), `entries_lock_at` (optional), `votes_per_user` (default 3), `vote_threshold` (min votes for a winner, default 10), `decision`: `crowd` | `artist_pick` (owner picks from top `shortlist_size`) | `live_final`. `artist_pick` is the default for artist-owned Drops. `shortlist_size` default 3. `final_min_votes` default 5.
- `allowed`: free text on what's allowed; `remix_allowed` (default true); `max_entries_per_user` (default 3).
- `rewards`: list of `{label, kind: cash|tickets|merch|meet|credit|royalty|custom, amount?, shared_along_chain: bool}`. Default reward: "credit + the Moment". Zero rewards is valid. The owner funds and delivers rewards; Drops never holds money. Claiming cash needs a secured account. Music Drops state the deal up front: credit only, or a fixed buyout shared along the chain. `royalty` stays in the schema but sits behind an owner toggle labelled "needs a signed split sheet".
- `credit`: how the winner is credited (e.g. "Title by @handle in the release credits").
- `commission_pct` (merch/design types: share of sales to the creator chain).
- `promo_clip` (bool, default true): generate the clips (§7) from what fans made.
- `terms`: the rights text, generated from the rules and shown in the Enter sheet: "If your entry wins, you grant {owner} a licence to use it in {context}; this licence is non-exclusive and limited to that context. You'll always be credited as {credit}. You keep the moral right to be named as author. Others may remix your entry inside Drops, credit kept (platform remix licence). This is my own work. I am 16+ (18+ for age-restricted brand Drops, which guests never see). You may post your clip and the owner may repost it with credit. Entries that used a Spark suggestion are tagged "AI-assisted". Rewards: …". Entering requires ticking it.

## 4. Credit split along the remix chain
For a winning entry with ancestors `[root, …, parent]`: winner 50%; root 25%; the remaining 25% shared equally by everyone in between. Two generations (winner + root): 50/50. No ancestors: 100%. For 2- and 3-generation chains this equals the previous rule. Cash and fixed-buyout rewards with `shared_along_chain` split by these shares; non-divisible rewards go to the winner; every chain author gets the credit line ("Remixed from @b, originally by @a"). Stored in `credits`. The split covers credit and the rewards the owner marked as shared. It is **not** a songwriting or publishing share.

## 5. Data model (stack-agnostic; keep the names)
- `profiles`: id, handle (unique, lowercase), display_name, kind (`fan|artist|festival|venue|label|brand|film|creator|club|studio|streamer|comedian`), bio, avatar (generated params or official URL), accent_color, city, country_code, lat, lng, verified, demo_note (text shown for real-world accounts run by us for the demo, e.g. "Demo profile for HACKSTAGE — not run by the artist"), official_links (json), consent_insights (bool, asked at sign-up), is_test (bool, hidden), is_guest (bool), joined_via (null | `drop:<id>` | `entry:<id>` | `share:<id>`: where the account first arrived from), created_at.
- `follows`: follower_id, followee_id, created_at (unique pair).
- `drops`: id, owner_id, type, title, brief (the ask, 1–3 sentences), cover (params), config (type-specific json), rules (json, §3), status, opens_at, closes_at, entries_lock_at, final_started_at, final_closes_at, final_shortlist (entry ids), final_min_votes, result_note (e.g. "Decided by last night's votes"), winner_entry_id, made_real (json), is_live_real (bool: the Room Drop; shown with the "Live" badge), counters (entries, remixes, votes, participants, likes, comments), created_at.
- `entries`: id, drop_id, author_id, parent_id, root_id, generation, payload (type-specific json), caption, ai_assisted (bool), status (`published|hidden|pending`), moderation (json), counters (likes, votes, comments, remixes), created_at.
- `votes`: id, drop_id, entry_id, voter_id, phase (`open|final`), ref_entry_id (nullable: the entry whose shared link brought the voter), city, country_code, created_at (unique voter + entry + phase; app enforces votes_per_user in `open`, one vote per account in `final`, no vote on your own entry).
- `shares`: id, user_id, drop_id, entry_id, kind (`entry_clip|winner_clip|helped_card`), channel (`web_share|link|png|download`), ref_code, created_at. Attribution: votes and joins that arrive via a `ref_code` are counted per share.
- `likes`: user_id, target_kind (`entry|drop|comment`), target_id, created_at.
- `comments`: id, target_kind (`entry|drop`), target_id, author_id, body, status, sentiment (nullable, AI), created_at.
- `notifications`: id, user_id, kind (`follow|like|comment|remix|vote_milestone|drop_live|drop_closing|winner|made_real|credit|mention`), actor_id, drop_id, entry_id, data (json), seen_at (set when the phone shows the notification; feeds "N phones got it"), read_at, created_at.
- `credits`: id, drop_id, entry_id, user_id, role (`winner|chain`), share_pct, rewards (json), created_at.
- `reports`: id, reporter_id, target_kind, target_id, reason, created_at.
- `ai_calls`: id, user_id, feature, tokens_in, tokens_out, created_at (rate limits and spend).
- Aggregates for insights are computed in the database (views/functions or precomputed tables), never by shipping raw rows to the browser.

## 6. Drop type contract (new type = one folder + one registry line)
Each type lives in `src/drops/types/<key>/` and exports a `DropTypeDef`:
- `key`, `label`, `verb` ("Name it", "Write it", "Book it"), `icon`, `category` (`music|festival|film|brand|design|merch|sport|game`), `tier` (P0–P2 below; sorting in Open-a-Drop; merch is last and says it's the least impactful).
- `suggestions`: 3–6 ready-made Drop ideas shown when opening one (title, brief, default config, default rules).
- `configSchema` + `ConfigEditor` (owner sets the type-specific parts, e.g. verse context).
- `entrySchema` (zod) + `Create` component (full-screen, playful, with an instant live preview and live feedback) + `Preview` (card in feeds and grids) + `Full` (entry page).
- `remix(entryPayload) → draft payload` (default: copy; types may reset some fields). A remix must differ from its parent: each type provides a deterministic `differs(parent, draft)` check, enforced on post (guard against credit sniping).
- `RealView`: how the winner looks once made real (release card, booked poster, sign mockup, product page).
- `clip(drop, entry, chain, kind) → ClipScene[]`: scenes for the 9:16 clip engine; `kind` is `entry_clip | winner_clip | helped_card` (§7).
- `feedback(payload, drop) → {score?, checks: [{label, ok, hint}]}`: deterministic live checks while creating (AI coaching is separate).

Types and tiers (build order; a lower tier starts only when the one above is green):
1. **P0** `line` — "Write the line" (hero; lyric or script mode; script mode covers film). Config: lines before/after, target syllables, rhyme target, language, bpm; script mode: scene, character, cue line. Entry: the line (+ optional note). Feedback: syllable count vs target (approximate for RO and EN: show "about N syllables", tolerance ±1), rhyme vs target word, length. Preview: karaoke view that highlights syllables on a beat. Real: "In the final lyrics, verse 2" / "Said on screen in episode 3".
2. **P0** `song_title` — "Name the song" (foundation type; also the fallback for the Room Drop). Config: artist, working title, mood tags, a lyric snippet, official audio/video link. Entry: title + generated cover-art params. Preview: streaming-style now-playing card with the cover. Feedback: length, uniqueness vs other entries, fits mood tags. Real: "Out now as '<title>' — named by @handle and N fans".
3. **P1** `lineup` — "Book the lineup". Config: festival, stage, slot ("Sunday closing, Main Stage"), candidate pool or open suggestions. Candidates only from the Global Records roster or fictional acts. Entry: artist pick for the slot + reason + poster style. Preview: festival-poster card. Real: "Booked — on the official lineup, picked by the fans".
4. **P2** `choice` — "Call it" (encore, setlist, one decision). Config: options from the owner; fans may add one. Entry: an option (+ why). Real: "Played as the encore". Built after 22:00.
5. **P2** `design` — "Design it" (NIBIRU sign; the visual remix showcase). Config: which dimensions are open (colour, shape, lettering, pattern, animation) and which are locked. Entry: parametric SVG params. Preview: the design on mockups (sign, wristband, poster). Real: "Now on the sign at the resort".
6. **P2** `merch` — "Wear it" (3D). Kept because it demos well; built only after P0/P1 are green. Config: garment(s), colours allowed, print areas. Entry: garment, colour, print (text, pattern or a winning `design` entry), placement. Preview: real-time 3D. Real: "On sale" product page with simulated checkout. It must say it is the least impactful type (in its `suggestions`, its Open-a-Drop listing and the pitch notes), and is listed last among the full types.
7. **P2, stretch, last** `video_moment` — "Shape the video" (music video or film scene). Config: song/film, the moment (timestamp range), open dimensions (location, action, outfit, palette, ending). Entry: chosen values + one-line scene description. Preview: storyboard frame with the song timeline. Real: "Filmed — watch at 1:42". Only if everything else is green.

## 7. Screens (mobile-first, 390 px; desktop shows the same app centred with side rails)
Bottom nav: **Home**, **Discover**, **+** (enter a Drop / open a Drop), **Inbox**, **Profile**.
- Onboarding (≤ 30 s): value screen → sign up (email + password + handle; no email confirmation) → pick what you love (genres/artists/festivals → auto-follows) → city + consent for anonymous insights → straight into a live Drop. For guests, onboarding and consent come after the first action.
- Action-first guest join: any deep link (e.g. a QR to a Drop) renders the Drop page and `/live/[id]` without an account. The first Vote, Like or Enter tap silently creates a server-created guest account (generated handle and avatar; no Supabase anonymous sign-ins) and performs the action. A chip shows "You're @coral-fox-27 · Secure account"; "Secure account" (email + password) upgrades it later without losing anything. The explicit "Join in one tap" button (`join-one-tap`) stays. The pitch depends on the jury voting within 15 seconds of scanning.
- `/live/[id]`: a light vote page (target under 2 s on 4G, no heavy libraries). Phones hold no realtime connection there: they poll one public, edge-cached state endpoint (status, total votes, winner after close). At the made-real moment the page flips to "You helped make this. It's real now." (`celebration`).
- `/stage/[id]`: projector view. Big QR, joined-avatars wall, vote total (split hidden during the final), reveal, the clip, and "N phones got it" (count of made-real notifications with `seen_at`). Owner buttons on it: Start final, Close, Make it real. Polls every 1–2 s and shows "polling" if realtime drops.
- Live: on the main app, votes, counters and notifications update in real time on open screens; a new notification shows a toast without a reload.
- Home: tabs For you / Following / Live. Vertical full-screen cards (Drops, entries, made-real moments, remix chains) with an action rail: like, comment, remix, vote, share.
- Discover: search (accounts, Drops), trending Drops by type, a Pinterest-style grid of entries.
- Drop page: hero (owner, title, brief, countdown, participants, "Live" or "Demo data" badge), "What you get" (rewards, credit, terms) before the Enter button, entries (Top / New / Remixes), remix tree, results, owner controls (start final, close, pick, made real).
- Create sheet: the type's `Create` with live preview, live feedback checks, AI "Spark" helper, then "Post".
- Entry page: full render, credit chain (ancestors), remixes (descendants), votes, comments, Remix button, share (real share sheet).
- Profile: header (avatar, kind badge, bio, followers/following, demo_note if any), tabs **Made real** (moments), **Created** (entries, wins highlighted), **Drops** (opened by this account), **Remixed**. Follow button.
- Inbox: notifications grouped (today / earlier), with made-real moments styled as celebrations.
- Open a Drop: one sentence → AI drafts type, title, brief, rules, rewards (editable) → preview of the Drop page → publish. Or pick a suggestion from the type list.
- Insights (owner accounts): lead card is the content engine (entries → clips → shares → votes and joins from shared links). Then "which ideas win and why" with the "worth releasing?" verdict, the taste map (global, for everyone), and superfans (ranked by public contributions, never by votes). Every card ends in a decision verb. Cut: comment-theme summary, leaderboards, trend breadth. Each insights view carries a "Live" badge (real people, e.g. the Room Drop) or "Demo data".
- Clips (core, one engine, 9:16, ~10 s, rendered in the browser): the entry clip (ends on "vote for mine" + link), the winner clip (credit roll: "hook by @a · remixed from @b · originally @c · voted by N people in this room"), and the personal "I helped make this" card. Clip audio is the app's own procedural beat by default; an external beat is used only if a human has read its licence and it is disclosed.
- Sharing: the real share sheet (Web Share with the file; fallback: link + a 1080×1920 PNG card; desktop: download). The app never posts by itself and nothing on the demo path is simulated. Shares are logged in `shares` with a `ref_code`.

## 8. AI (Claude API, server-side only)
- Spark (in every Create) → more viewers become creators: ideas and rewrites that fit the brief; critique of the current draft. Rate-limited per user and per day; failure shows "Spark is offline — you can keep creating" and never blocks.
- Moderation before publish → brand safety: classify user text (entries, comments, bios) in Romanian and English, blocklist fallback if the API fails; no named real people, no insults. Offensive content is held, not published.
- Open-a-Drop drafting from one sentence → an owner launches in under a minute.
- Verdict from aggregates → a release decision ("worth releasing?"; never individual data).
- Anything that used a Spark suggestion is labelled "AI-assisted". No AI voice, likeness or music, even for Global Records artists: the fans are the content, and clips are edited by code from what fans made. Every call is logged in `ai_calls`.

## 9. Privacy and safety
- Insights show aggregates only, with a minimum bucket size of 5 (smaller buckets fold into "Other"). Individual votes are never exposed, not even to owners.
- Consent toggle at sign-up and in settings; users without consent are excluded from geographic aggregates. Guests are excluded from city aggregates until they tap "Add my city to the map".
- No free image uploads for fan accounts (entries are parametric), so no image moderation is needed.
- Report button on entries, comments and profiles; owners can hide entries in their Drops.

## 10. Seed (feels alive; fictional people, real partner brands)
- Accounts: ~120 fictional fans (Romanian and international names, cities worldwide with a Romania/Moldova/diaspora weight), Beach, Please! (festival), NIBIRU (resort), Global Records artists (real names, `demo_note`, official links, media loaded from official channels only, never committed), a few fictional accounts for breadth (a film studio, a football club, a game studio, a streamer, a comedian, a brand).
- Drops: several of each shipped type across states: live (with countdowns), finalists, closed, made real. At least one finished Drop made real with a credited winner. Made-real claims are only made for Drops owned by fictional accounts or by Beach, Please!/NIBIRU where they approved; real artists' Drops stay live or finalists and say "demo concept".
- Real-artist rules (organisers confirmed on 12 Dec that Global Records artists may be used; rule 9.1): Global Records artists, The Motans included, may own Drops of any shipped type, `line` included (lyric mode for a new verse), with `decision = artist_pick`. Each is labelled "demo concept" and never shown as made real: no claim that a real release happened. Brief text is our own concept text; never quote real lyrics (copyright); fan entries are the fans' words. `lineup` candidates come only from the Global Records roster or fictional acts. No AI voice or likeness. Music (organisers confirmed 12 Dec): Global Records artists' own music may be used (theirs only; never other artists' music; no AI-generated music). Audio comes only from official sources: files sent by the organisers/Global Records (stored in a private Supabase Storage bucket `event-media`, served by short-lived signed URLs, never committed to git, deleted after the event per rule 9.3) and official Spotify/YouTube embeds on artist profiles. Per Drop, `config.audio` = {track title, artist, storage path, start_s, bpm}; when present, karaoke previews, entry clips and winner clips use it; otherwise the procedural beat. No other real person beyond Global Records artists and the approved brands (Beach, Please!, NIBIRU).
- The Room Drop (§12) is never seeded.
- Entries with remixes (one chain of 3+ generations ending in a winner), votes (~10–30k with city/country/time spread for insights), comments with realistic tone, likes, follows, notifications for demo users. All seeded Drops and insights show the "Demo data" badge; only real activity shows "Live".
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
- Final, stage and clips (new): `final-start` (owner's Start final), `final-vote` (a vote in the final phase), `stage-qr`, `stage-total`, `clip-canvas`, `clip-share`, `celebration` (the "You helped make this. It's real now." state).
- No console errors on any of these screens; no text matching /lorem|TODO|placeholder|undefined|NaN/ visible.

## 12. The Room Drop (the live moment, for builders)
A real Drop owned by the `@drops` account, type `line`, titled "Write the hook of the HACKSTAGE anthem" (fallback title "The 24h anthem", if an organiser objects). It is the only honest source of real Impact numbers, so it is **never seeded** and carries the "Live · real people" badge; every seeded Drop carries "Demo data".
- **Rules text (true whether or not we reach the final):** "The winning hook gets its official lyric clip on Drops, credited to everyone in its chain. If we reach the final, the room decides it on stage." `decision = live_final`, `final_min_votes` 5, 3 votes per user in the open phase.
- **Timeline:** opens at the 20:00 draft round; evaluators, hackers and anyone in the building write, remix and vote overnight (QR at our table only; ask an organiser before placing it elsewhere); entries lock at 09:00 (`entries_lock_at`), open voting continues; the owner reads top entries only for offence (hide, never pick). When we are called to pitch, the owner taps **Start final** (top 3, one vote per account, fresh tally, split hidden). On `/stage/[id]`: close → reveal → Make it real → the clip renders and plays → phones flip to the celebration.
- **Honest fallbacks (none fakes anything):** fewer than 5 final votes → the overnight leader wins and the screen says "Decided by last night's votes"; venue Wi-Fi → the laptop runs on a hotspot and the QR points to the production URL; realtime drops → the stage polls every 1–2 s and shows "polling"; clip fails to render → show the winner's RealView card and credit chain and say the clip is still rendering; full outage → the 09:00 rehearsal recording, labelled "Recorded 13 Dec 09:00"; projector dies → run on the phone in hand; `line` not solid by 19:00 → open it as `song_title` ("Name the HACKSTAGE anthem"), decided at 19:00; few participants → state the real number once, or none.
- **Rehearsal rule:** the final runs only once on the real Room Drop. Rehearse on a clone owned by a test account (`is_test`), with real phones, at 06:30 and 09:00.
- Never show a number or a made-real claim for it that is not real.
