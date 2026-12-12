# Insight stories planted in the seed

**Demo data.** All of it is planted by `content.json → vote_plan`. None of it describes the real audience of any artist, festival or venue. Every card that shows these numbers must carry the "Demo data" badge.

Each story lists four things:
- **Shows:** what the dashboard should show.
- **Planted in:** the Drop, entry and vote_plan keys behind it.
- **Decision:** what a label, festival or venue would do about it.
- **Check:** the `vote_plan.expect` id that proves it after seeding.

The numbers below are targets. A card must read the generated numbers, and the expect checks keep them inside the stated ranges.

Ground rules for every card:
- Profiles with `consent_insights=false` are left out.
- A city with fewer than 20 consenting voters on a Drop is hidden.
- Votes never rank superfans.

| # | One line | Owner who acts |
|---|---|---|
| I1 | One fan's clip brought 38% of the top line's votes and 140 new members, so promote the fans' clips, not your own teaser. | Nora Vânt (fictional artist) |
| I2 | Remixes are 22% of entries but take a third of all votes and won 5 of the 6 decided Drops, so keep remixing open until the last day. | Every Drop owner |
| I3 | Moldova casts 21% of the votes on Irina Rimes's title Drop (2.6× baseline) and prefers a different title, so plan release week in Chișinău too. | Global Records (demo concept) |
| I4 | The diaspora votes for English or bilingual titles about half the time (vs a third in Romania), so give diaspora markets a bilingual title. | Global Records (demo concept) |
| I5 | 44% of the votes on INNA's title Drop come from global fans and Istanbul is the #2 city, so lead with the Black Sea title and pitch Turkish and Latin playlists. | Global Records (demo concept) |
| I6 | The Sunday closing vote splits by city: Constanța wants KOSMA, Bucharest ZETA 21, Cluj and Timișoara Ceață pe Someș, so pair the close and sell it city by city. | Beach, Please! (demo concept) |
| I7 | A Drop opened at the final whistle got 41% of its votes in 2 hours, and one opened on a Tuesday morning got 5% in a day, so open Drops at live moments. | Every Drop owner |
| I8 | The diaspora gives 68% of its tee votes to the "your city → Costinești" design (Romania 39%), so sell it as a ship-abroad pre-order and the glow tee at the gate. | Beach, Please! (demo concept) |

---

## I1: Fan clips are the growth engine (lead card)

**Shows**
- On "Write the next line" for Nora Vânt, 38% of the votes on the leading line `e_nv_5` arrived through `@sofia.rusu`'s share clip (`votes.ref_entry_id = e_nv_5`).
- 140 people joined Drops from that clip (`profiles.joined_via.entry_id = e_nv_5`).
- Madrid votes at 2.5× its usual weight on this Drop.
- Across the seed, 478 sign-ups come from fan shares.

**Planted in**
- `vote_plan.drops.drop_nora_verse2`: `share_refs.e_nv_5 = 0.38`, `share_rows.e_nv_5 = 46`, `share_signups.e_nv_5 = 140`, `city_boost.Madrid = 2.5`.
- Smaller versions of the same pattern: `e_tee_5` (0.33, 60 sign-ups), `e_irt_2` (0.30, 55), `e_inn_3` (0.28, 45), `e_bp_1` (0.25, 70).
- Supporting comments: c003, c004, c013, c152.

**Decision:** in the last day, Nora's team reposts the top 3 fan clips instead of making its own teaser, and gives every finalist a ready-made clip to share. For the platform pitch, this is the proof that fans do the marketing.

**Check:** x07.

## I2: Remixes win

**Shows**
- 31 of 138 entries (22%) are remixes, and they take about a third of all votes.
- 5 of the 6 decided Drops were won by a remix. The only exception is the KOSMA title, `e_ks_1`, an original. The remix winners:

  | Winner | Generation |
  |---|---|
  | `e_ul_12` | 2 |
  | `e_ct_3` | 2 |
  | `e_sign_g4` | 4 |
  | `e_ch_2` | 1 |
  | `e_cm_6` | 1 |

- The winning remixes arrived late:

  | Winner | Posted at |
  |---|---|
  | `e_ct_3` | hour 70 |
  | `e_ul_12` | hour 96 |
  | `e_sign_g4` | hour 260 |

**Planted in**
- Entry `parent` / `root` / `generation` fields.
- `entry_shares` for every Drop.
- `time_curve` rules that give a chain a ×1.6 lift for 48 h after each new link: `drop_pescarus_line`, `drop_nibiru_sign`, `drop_holymolly_title` and `time_curve_default`.

**Decision:** keep remixing open until close, and send a "remix the leader" prompt 48 h before the end. Never close entries early, because the winner is often still being written.

**Check:** x08, plus x04 and x05 for the winners.

## I3: Moldova over-indexes on Irina Rimes's title Drop (demo concept)

**Shows**
- 21% of the votes come from Chișinău and Bălți. The platform baseline for Moldova is 8%.
- Moldovan voters give 25% of their votes to `e_irt_4` „Ne-am ratat frumos” by `@dorin.caraman` (Chișinău). Romania gives it 12%.

**Planted in**
- `vote_plan.drops.drop_irina_title.segment_mix.MD = 0.21`.
- Skews: MD × `e_irt_4` 2.4, `e_irt_5` 1.6, `e_irt_9` 1.8.
- Comments: c050, c056, c057, c064, c067.

**Decision** (what the data would support, demo only): plan release-week promotion in Chișinău as well as Bucharest, and use „Ne-am ratat frumos” as the line in the Moldovan campaign copy.

**Check:** x09.

## I4: The diaspora votes in two languages

**Shows**
- On the Irina Rimes Drop, diaspora voters give about half their votes to the English or bilingual titles (`e_irt_2`, `e_irt_3`, `e_irt_8`, `e_irt_10`). Romania gives them about a third.
- The chain `e_irt_1 → e_irt_2 → e_irt_3` turned a Romanian title into a bilingual one, and it holds the two leading places.
- On Antonia's Drop (live, not asserted), Madrid, Castellón de la Plana and Mexico City give about 70% to the Spanish titles (`e_ant_1`, `e_ant_3`, `e_ant_7`). Romania gives them about 44%.

**Planted in**
- `drop_irina_title.skews`: diaspora × `e_irt_2` 1.9, `e_irt_3` 2.2, `e_irt_8` 1.5, `e_irt_10` 1.5.
- `drop_antonia_title.city_boost` and its skews.
- Comments: c053, c055, c058, c066.

**Decision** (demo): use a bilingual title on store pages in the UK, Spain and Italy: the Romanian title with the English one as a subtitle, the shape of `e_irt_3`. For a summer single aimed at Spain and Mexico, a Spanish title costs nothing in Romania.

**Check:** x10.

## I5: INNA's title Drop is global first (demo concept)

**Shows**
- 44% of the votes come from global fans, outside Romania, Moldova and the diaspora. That is 3.4× the platform's 13%.
- Istanbul is the #2 city after Bucharest.
- 51% of Istanbul's votes go to the Black Sea chain: `e_inn_2` „Karadeniz Nights” → `e_inn_3` „Black Sea Nights”.
- Mexico City pushes „Mar Negro”.

**Planted in**
- `vote_plan.drops.drop_inna_title.segment_mix.global = 0.44`.
- `city_boost`: Istanbul 2.6, Mexico City 2.0.
- Skews: Istanbul × `e_inn_2` 3.0 and × `e_inn_3` 2.0; Latin cities × `e_inn_4` 3.0.
- Comments: c068, c070, c071, c072, c151.

**Decision** (demo): lead with the English title that keeps the Black Sea, and pitch Turkish and Latin American playlists in release week, before the Romanian push.

**Check:** x11.

## I6: One festival, four audiences (Beach, Please! Sunday closing, demo concept)

**Shows**
- KOSMA leads overall with 26%, counting the poster remix `e_bp_2`.
- The map splits by city:

  | City | Strongest pick |
  |---|---|
  | Constanța | KOSMA, 47% of its votes |
  | Bucharest | ZETA 21 at #1 |
  | Cluj-Napoca + Timișoara | Ceață pe Someș, 38% (15% overall) |
  | Chișinău | Carla's Dreams + Irina Rimes, 32% (16% overall) |
  | Diaspora | INNA, about 2× its overall share |

**Planted in**
- `vote_plan.drops.drop_bp_sunday_close.skews`.
- `artist_totals_target_pct`.
- Comments: c101, c103, c104, c105, c106, c107, c113.

**Decision** (what the data would support; not a booking): KOSMA closes at sunrise, with Ceață pe Someș in the slot before. Sunday tickets are sold in Cluj and Timișoara on that pairing, and the Chișinău push leads with the Moldovan favourites.

**Check:** x12.

## I7: Open at the moment, not at the office

**Shows**
- FC Cometa's chant Drop opened at the final whistle. It took 41% of all its votes in the first 2 hours, and 80% of those came from Bucharest.
- KOSMA's title Drop opened on a Tuesday at 10:00. It got 5% of its votes in the first 24 hours and only took off on Friday evening.

**Planted in**
- `drop_cometa_chant.time_curve`.
- `drop_kosma_title.time_curve`.
- Drop `timing.opened_note`.
- Comments: c040, c149.

**Decision:** open a Drop straight after a live moment (the final whistle, the last song of a gig) or between 20:00 and 22:00 local time. Never open on a weekday morning.

**Check:** x13.

## I8: The diaspora wants home on its back (Beach, Please! tee, demo concept)

**Shows**
- Diaspora voters give 68% of their votes to the coordinates chain: `e_tee_1` → `e_tee_4` → `e_tee_5` "{CITY} → COSTINEȘTI · {KM} KM". Romania gives it 39%.
- Romania prefers the glow-in-the-dark sign tee `e_tee_2` (Constanța 2×) and the slogan tee `e_tee_3`.
- `e_tee_5`'s clip brought 60 sign-ups.

**Planted in**
- `vote_plan.drops.drop_bp_tee.skews`.
- `share_refs.e_tee_5`.
- Comments: c135, c136, c137, c139, c140, c142.

**Decision** (demo): sell the personalised "{CITY} → COSTINEȘTI" tee as a pre-order shipped abroad before the festival, and sell the glow sign tee at the gate.

**Check:** x14.

---

### Smaller patterns (not asserted)

- **CODRU trailer.** The folklore scene `e_cd_3` wins in Romania, while the frozen-lake scare `e_cd_1` does better with global players. This points to two trailer openings, one per market.
- **Pescăruș Films.** Amsterdam and Brussels boost the "goodbye in Dutch" lines `e_ul_8` and `e_ul_9`, so the series' leaving-for-the-Netherlands story lands with the people who left.
- **The NIBIRU sign.** Each new link in the remix chain `g0 → g4` lifted the whole chain's votes for two days.
