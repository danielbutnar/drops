# Drops — fans co-author what artists and brands release

**HACKSTAGE 2026 · Bucharest · Challenge: Fans & Audience**

Drops turns an audience into co-authors: artists, festivals and brands post a challenge (a "Drop"), fans answer it with a line, a title, a design or a remix, and everyone votes, on their phones or live in the room.
The winning idea is made real and every contributor is credited, so fans get a reason to come back and artists get engagement, content and insights they can act on.

| | |
|---|---|
| ▶ **Live app** | **https://drops-black.vercel.app** · open it on your phone, nothing to install, one tap to join as a guest |
| 🎬 **Demo video** | [docs/drops-demo.mp4](docs/drops-demo.mp4) (93 s, captions, no sound needed) |
| 📑 **Presentation** | [docs/Drops-pitch.pdf](docs/Drops-pitch.pdf) |
| 💻 **Code** | this repository (Next.js + Supabase), built during the event |

## Try it in one minute

1. Open **https://drops-black.vercel.app** on your phone.
2. Open any Drop in the feed: it shows the ask, what you make, what the winner gets and how long is left.
3. Tap **Take part**: read the rules, write your entry (live checks help you), post it. Or just **vote**.
4. Open an entry and tap **Remix**: the credit is shared along the chain.
5. On a laptop, open a Drop's stage: the room scans the QR and votes live; the top entries go to a final; Close reveals the winner with everyone in its credit chain.

## What we built

- **A social network around challenges.** Feed, Discover, profiles, follows, likes, comments, notifications.
- **Seven Drop types, one engine.** Song line, song title, design, festival lineup, merch (with a 3D tee), "pick one", video moment. A new type is one folder in the code.
- **Remix chains with shared credit.** Every remix keeps its ancestors; the winner's credit and reward are shared along the chain (50 / 25 / 25).
- **The room vote.** A QR on the big screen; phones vote live; top entries go to a final; one vote each; the winner is revealed with its whole credit chain and can be marked as made real.
- **Clips.** Every entry becomes a vertical clip with its authors in the credits, made in the browser with the app's own beat.
- **Insights for artists and brands.** What the crowd chose, who took part, a decision card and a taste map.
- **Open a Drop.** Artists and brands open their own Drop in a few steps, with AI help for the first draft.
- **Spark, an AI co-writer that never writes for you.** It suggests ideas; the fan writes the line; entries that used Spark are tagged "AI-assisted".
- **Safety.** Every entry and comment is checked before it is published (AI moderation plus a blocklist, and it holds the post if the check can't run); three reports hide a post until it is reviewed; posting rate limits; handles and Drop rules are checked too.
- **Phone and desktop.** Laid out for both, and checked automatically on 33 screen sizes, from small phones and phones held sideways to short laptop screens and 2560 px monitors.

## Honest notes

- **Demo data.** The fans, most owners and their activity are fictional demo accounts. Real artists, festivals and venues (Global Records artists, Beach, Please!, NIBIRU) appear only as clearly labelled **demo concepts**, made for HACKSTAGE with the organisers' permission: they are not run by them and none of them has endorsed Drops.
- **Real music.** Short excerpts of Global Records tracks are used with the organisers' approval, for this event only, from private storage, and deleted after the event. They are not in this repository or in the video.
- **No AI voice, image or likeness** of any real person.

## Built at the event (rule 5.2)

All code was written during HACKSTAGE, 12–13 December 2026; no earlier code was reused.

- **Libraries:** Next.js 16, React 19, Supabase (Postgres, Auth, Realtime, Storage; supabase-js, @supabase/ssr), TanStack Query, Zod, clsx, Lucide icons, Anthropic TypeScript SDK; our own Romanian/English syllable and rhyme code (lines), three.js (3D tee), WebCodecs, Web Audio and mp4-muxer (clips), qrcode-generator (stage QR), DiceBear Lorelei (avatars).
- **Build and test:** Tailwind CSS 4, TypeScript, ESLint, PGlite, postgres.js, Supabase CLI, Playwright, ffmpeg, GitHub Actions.
- **Fonts (SIL OFL):** Big Shoulders, Inter, JetBrains Mono, Caveat. **Hosting:** Vercel, Supabase.
- **AI tools used to build it:** Claude Code (Anthropic) with Claude models as coding, design, review and testing agents directed by the team. Most of the code, the design system, the demo content, the copy and the deck are AI-generated or AI-assisted; the team set the goals, made the product and design calls, and reviewed and tested the result.
- **AI inside the product:** Claude Haiku and Sonnet (Spark, moderation, Open a Drop drafting).
- **Data:** no external datasets.

## Run it locally

```bash
pnpm install
cp .env.example .env.local   # Supabase URL and keys, Anthropic key
pnpm dev
```

Database migrations are in `supabase/migrations/`.
