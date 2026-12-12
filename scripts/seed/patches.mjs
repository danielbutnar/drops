// Fixes from the requirements review, applied on top of seed/content.json at load time (the
// content file stays the writers' source; these are the loader's documented changes).
//
// 1. C2-02: the Pescăruș showcase chain reaches generation 3. e_ul_13 remixes the winning
//    e_ul_12 (root e_ul_3 → e_ul_4 → e_ul_12 → e_ul_13) and becomes the credited winner, so
//    credits run 50 / 12.5 / 12.5 / 25 along four people.
// 2. The made-real proof and the comment that named "two hands" follow the longer chain.
// 3. Organisers' rule change (12 Dec, SPEC §10): Global Records artists may own `line` Drops.
//    Two lyric-mode Drops for The Motans (live) and Carla's Dreams (finalists), artist_pick,
//    labelled demo concept, never made real. The surrounding lines are our own concept text
//    (not the artists' lyrics); the entries are fictional fans' lines.

import { addActor } from "./actor.mjs";
import { applyChoiceMoods } from "./choice-moods.mjs";
import { applyModelV2 } from "./model-v2.mjs";
import { addMusicDrops } from "./music.mjs";

export function applyPatches(content) {
  const c = structuredClone(content);

  const pescarus = c.drops.find((d) => d.id === "drop_pescarus_line");
  if (pescarus && !c.entries.some((e) => e.id === "e_ul_13")) {
    c.entries.push({
      id: "e_ul_13",
      drop: "drop_pescarus_line",
      author: "acc_paul_f",
      parent: "e_ul_12",
      root: "e_ul_3",
      generation: 3,
      at_hours_after_open: 150,
      payload: {
        line: "Nimic. Așa ai un motiv să te-ntorci, nu o amintire.",
        delivery: "„Nimic”, a breath, then straight at him",
      },
      caption:
        "Remix la @dorin.caraman: Victor cere ceva de amintit, Ana îi dă un motiv să se întoarcă.",
    });
    pescarus.winner_entry_id = "e_ul_13";
    pescarus.finalist_entry_ids = ["e_ul_13", "e_ul_12", "e_ul_8"];
    pescarus.made_real.text =
      "Filmed on 2 December 2026, on a cold beach near Constanța. Ana says it in episode 3 of „Ultima Vară”, out in spring 2027. Line by @paul.florea · remixed from @dorin.caraman and @mihai.sarbu · originally by @ioana.mrc.";
    delete pescarus.credits; // recomputed from the chain by the loader

    const plan = c.vote_plan.drops.drop_pescarus_line;
    plan.entry_shares = {
      e_ul_13: 21, e_ul_12: 16, e_ul_8: 12, e_ul_5: 9, e_ul_4: 9, e_ul_3: 8, e_ul_7: 8,
      e_ul_9: 6, e_ul_2: 5, e_ul_10: 5, e_ul_6: 4, e_ul_1: 3, e_ul_11: 1,
    };
    plan.share_refs = { e_ul_13: 0.2, e_ul_12: 0.18 };

    const c028 = c.comments.find((x) => x.id === "c028");
    if (c028) {
      c028.target = "e_ul_13";
      c028.body = "Replica mea a trecut prin trei mâini și a ieșit mai bună de fiecare dată. Asta e colaborare.";
      c028.at_hours_after_open = 160;
    }
    c.comments.push(
      {
        id: "c201", target: "e_ul_13", author: "acc_dorin_c", lang: "ro", at_hours_after_open: 154,
        body: "Eu i-am dat un motiv, tu i-ai luat amintirea. Exact asta îi lipsea.",
      },
      {
        id: "c202", target: "e_ul_13", author_gen: { city: "Amsterdam" }, lang: "ro", at_hours_after_open: 171,
        body: "Am plecat și eu așa, fără să zic nimic. Replica asta m-a prins.",
      },
    );
  }
  addGlobalRecordsLineDrops(c);
  addMusicDrops(c); // slice 10: Global Records tracks on line Drops (scripts/seed/music.mjs)
  addActor(c); // R033: one fictional actor and a choice Drop (scripts/seed/actor.mjs)
  // the product model v2, then the choice options' mood details (scripts/seed/model-v2.mjs, choice-moods.mjs)
  return applyChoiceMoods(applyModelV2(c));
}

const lineRules = (rhyme) => ({
  votes_per_user: 3,
  vote_threshold: 150,
  decision: "artist_pick",
  shortlist_size: 3,
  allowed: `One line in Romanian, about 12 syllables (±1 shows a warning), rhyming with „${rhyme}”. Your own words only.`,
  remix_allowed: true,
  max_entries_per_user: 3,
  rewards: [
    { label: "Credit: „Additional lyric by @handle” (demo concept)", kind: "credit", shared_along_chain: true },
  ],
  credit: "Additional lyric by @handle (remixed from @parent, originally by @root)",
  promo_clip: true,
  license_context: "the song, its recordings, live performances and promotion (demo concept). A credit is not a publishing share.",
});

const entry = (id, drop, author, at, line, caption, parent = null, root = id, generation = 0) => ({
  id, drop, author, parent, root, generation, at_hours_after_open: at, payload: { line }, caption,
});

function addGlobalRecordsLineDrops(c) {
  if (c.drops.some((d) => d.id === "drop_motans_verse2")) return;

  c.drops.push(
    {
      id: "drop_motans_verse2",
      owner: "acc_themotans",
      type: "line",
      status: "live",
      demo_data: true,
      demo_concept: true,
      title: "Write the missing line in verse 2",
      brief: "Verse 2 of a new song has one empty line. Write line 3, about 12 syllables, rhyming with „goale”. The band picks from the fans' top 3.",
      timing: { opened_hours_ago: 40, closes_in_hours: 60 },
      cover: { style: "night-drive", palette: ["#0F1A2B", "#E9C46A", "#F1FAEE"], motif: "car-window-city-lights" },
      config: {
        mode: "lyric",
        artist: "The Motans",
        artist_account: "acc_themotans",
        song: "New song (working title, demo concept)",
        section: "Verse 2, line 3",
        lines_before: ["Am lăsat orașul să doarmă fără noi,", "pe bancheta din spate, cu tălpile goale,"],
        lines_after: ["și vara asta nu o mai dăm înapoi."],
        target_syllables: 12,
        syllable_tolerance: 1,
        rhyme_target: "goale",
        rhyme_sound: "-ale",
        rhyme_scheme: "ABBA",
        language: "ro",
        bpm: 96,
        time_signature: "4/4",
        concept_note: "The surrounding lines are concept text written by the Drops team for the demo, not lyrics by The Motans.",
      },
      rules: lineRules("goale"),
      winner_entry_id: null,
      finalist_entry_ids: [],
      made_real: null,
      tags: ["music", "pop", "romanian", "global-records", "demo-concept"],
    },
    {
      id: "drop_carla_verse",
      owner: "acc_carlasdreams",
      type: "line",
      status: "finalists",
      demo_data: true,
      demo_concept: true,
      title: "Write the missing line in verse 1",
      brief: "A new song is missing line 3 of the first verse. About 12 syllables, rhyming with „uitat”. The fans' top 3 are in; the artist's pick is pending.",
      timing: { opened_at: "2026-12-03T18:00:00Z", closes_at: "2026-12-11T20:00:00Z", pick_due_at: "2026-12-17T12:00:00Z" },
      cover: { style: "smoke-portrait", palette: ["#1A1A1A", "#C1121F", "#FDF0D5"], motif: "scarf-on-a-chair" },
      config: {
        mode: "lyric",
        artist: "Carla's Dreams",
        artist_account: "acc_carlasdreams",
        song: "New song (working title, demo concept)",
        section: "Verse 1, line 3",
        lines_before: ["Mi-ai lăsat parfumul pe un fular uitat,", "îl port prin tot orașul ca pe-o scuză,"],
        lines_after: ["și te mai simt doar când îl țin lângă buză."],
        target_syllables: 12,
        syllable_tolerance: 1,
        rhyme_target: "uitat",
        rhyme_sound: "-at",
        rhyme_scheme: "ABAB",
        language: "ro",
        bpm: 88,
        time_signature: "4/4",
        concept_note: "The surrounding lines are concept text written by the Drops team for the demo, not lyrics by Carla's Dreams.",
      },
      rules: lineRules("uitat"),
      winner_entry_id: null,
      finalist_entry_ids: ["e_crd_10", "e_crd_4", "e_crd_2"],
      made_real: null,
      tags: ["music", "pop", "romanian", "global-records", "demo-concept"],
    },
  );

  const m = "drop_motans_verse2";
  const k = "drop_carla_verse";
  c.entries.push(
    entry("e_mt_1", m, "acc_cristina_v", 1, "cu luna după noi, mergând agale", "Drumul spre Vadul lui Vodă la 3 noaptea. Atât."),
    entry("e_mt_2", m, "acc_ana_b", 2, "cu mâna ta pe geam desenând petale", "Toată lumea a desenat măcar o dată pe un geam aburit."),
    entry("e_mt_3", m, "acc_raluca_i", 4, "și-am râs de toate drumurile tale", "Pentru toți care am fugit de acasă doar pentru o vară."),
    entry("e_mt_4", m, "acc_mihai_s", 5, "cu geamurile jos, prin satele de vale", "Am scris-o din tren, cu geamul blocat. Ironic."),
    entry("e_mt_5", m, "acc_larisa_s", 7, "și-am numărat stâlpii ca pe niște petale", "Eu chiar număr stâlpii când nu pot să dorm în mașină."),
    entry("e_mt_6", m, "acc_teo_b", 9, "cu sare-n păr și-un drum fără sfârșit, agale", "Constanța știe: vara se termină cu sare în păr."),
    entry("e_mt_7", m, "acc_dorin_c", 14, "cu degetul pe geam am desenat petale", "Remix la @ana.botnari: desenul e deja făcut, nu se mai face.", "e_mt_2", "e_mt_2", 1),
    entry("e_mt_8", m, "acc_elena_c", 18, "cu geamurile jos și cântecele tale", "Remix la @mihai.sarbu: satele rămân, dar cântecul e al ei.", "e_mt_4", "e_mt_4", 1),
    entry("e_mt_9", m, "acc_gabriel_m", 20, "și-un cântec vechi la radio, cu vorbele tale", "Știu că e lungă. Așa sunt și drumurile din Ontario."),
    entry("e_mt_10", m, "acc_ioana_m", 24, "cu degetul pe geam ți-am desenat petale", "Remix la @dorin.caraman, care pornise de la @ana.botnari: „ți-am” schimbă tot, acum e pentru cineva.", "e_mt_7", "e_mt_2", 2),
    entry("e_mt_11", m, "acc_sofia_r", 28, "cu sare-n păr, pe drumul lung, mergând agale", "Remix la @teo.balanescu, cu pasul mai încet.", "e_mt_6", "e_mt_6", 1),

    entry("e_crd_1", k, "acc_alexia_g", 3, "și n-am avut curaj să-l spăl de când ai plecat", "Toți avem un fular din ăsta. Al meu e în Londra, într-un sertar."),
    entry("e_crd_2", k, "acc_cristina_v", 5, "miroase încă a noi și-a ceai neterminat", "Ceaiul rămas pe masă e cel mai trist obiect din casă."),
    entry("e_crd_3", k, "acc_vlad_o", 9, "și-l strâng la piept ca pe-un bilet necontrolat", "Pentru cine a mers fără bilet în troleibuz doar ca să mai stea cu cineva."),
    entry("e_crd_4", k, "acc_bianca_t", 12, "l-am pus pe scaunul tău, de parcă n-ai plecat", "Nu-l spăl, nu-l mut, nu-l port. Doar îl las acolo."),
    entry("e_crd_5", k, "acc_andrei_d", 20, "e singurul lucru tău ce n-a expirat", "Laptele expiră, mesajele expiră. Fularul, nu."),
    entry("e_crd_6", k, "acc_maria_l", 26, "și-n fiecare seară mă prefac că m-ai sunat", "Prefăcutul e sport național după o despărțire."),
    entry("e_crd_7", k, "acc_stefan_z", 33, "și-i spun noapte bună, ca un om ciudat", "Mi-e rușine cât de des am făcut asta."),
    entry("e_crd_8", k, "acc_paul_f", 41, "miroase a noi, a ploaie și-a ceai neterminat", "Remix la @cristina.vrabie: am adăugat ploaia, că fără ea nu e Chișinău.", "e_crd_2", "e_crd_2", 1),
    entry("e_crd_9", k, "acc_ilinca_d", 50, "l-am pus pe scaunul tău și-am zis că n-ai plecat", "Remix la @bianca.toma: minciuna mică pe care ne-o spunem.", "e_crd_4", "e_crd_4", 1),
    entry("e_crd_10", k, "acc_dorin_c", 80, "l-am pus pe scaunul tău și nimeni n-a-ntrebat", "Remix la @ilinca.dobre, care pornise de la @bianca.toma: nu minți pe nimeni, doar că nu te întreabă nimeni.", "e_crd_9", "e_crd_4", 2),
  );

  const gen = (id, target, city, at, body, lang = "ro") => ({ id, target, author_gen: { city }, body, lang, at_hours_after_open: at });
  const by = (id, target, author, at, body, lang = "ro") => ({ id, target, author, body, lang, at_hours_after_open: at });
  c.comments.push(
    gen("c301", m, "Chișinău", 1, "The Motans cer un vers de la noi? Chișinăul nu mai doarme în seara asta."),
    gen("c302", m, "London", 3, "Writing mine on the night bus. Demo concept or not, this is the dream.", "en"),
    gen("c305", "e_mt_2", "Iași", 6, "Desenul pe geamul aburit e copilăria întreagă."),
    gen("c306", "e_mt_6", "Constanța", 12, "Sare-n păr e exact cum se termină august la noi."),
    gen("c308", "e_mt_4", "Bălți", 8, "Satele de vale! Exact drumul spre bunici."),
    by("c307", "e_mt_9", "acc_alexia_g", 22, "E lungă, dar „vorbele tale” de la final m-a terminat."),
    by("c303", "e_mt_10", "acc_dorin_c", 25, "„Ți-am” în loc de „am”. O literă și devine declarație."),
    gen("c304", "e_mt_10", "Bucharest", 30, "Am votat-o de trei ori în cap. Din păcate, doar o dată pe bune."),
    gen("c311", k, "Chișinău", 2, "Un fular uitat pe un scaun. Asta e toată adolescența mea."),
    gen("c316", "e_crd_1", "London", 6, "Londra, sertar, fular. Same.", "en"),
    gen("c315", "e_crd_2", "Bălți", 8, "Ceaiul neterminat. Cine n-a avut unul?"),
    gen("c312", "e_crd_4", "Cluj-Napoca", 15, "„De parcă n-ai plecat” mi-a stricat seara. În sensul bun."),
    by("c313", "e_crd_10", "acc_bianca_t", 84, "Am pornit cu un scaun gol și a ajuns un oraș întreg care tace. Mulțumesc, Dorin."),
    gen("c314", "e_crd_10", "Madrid", 90, "Ultima versiune e cea bună. Nimeni n-a întrebat, toată lumea a înțeles."),
    gen("c317", k, "Bucharest", 120, "Top 3 e greu de ales. Sper să rămână scaunul."),
  );

  c.vote_plan.drops[m] = {
    votes: 2000,
    segment_mix: { RO: 0.5, MD: 0.24, diaspora: 0.2, global: 0.06 },
    city_boost: { "Chișinău": 1.6, "Bălți": 1.4 },
    entry_shares: { e_mt_10: 21, e_mt_2: 15, e_mt_4: 12, e_mt_7: 10, e_mt_6: 9, e_mt_8: 8, e_mt_1: 7, e_mt_11: 6, e_mt_3: 5, e_mt_5: 4, e_mt_9: 3 },
    skews: [
      { match: { segment: "MD" }, entry: "e_mt_1", x: 1.8 },
      { match: { city: "Constanța" }, entry: "e_mt_6", x: 2.0 },
      { match: { segment: "diaspora" }, entry: "e_mt_9", x: 2.0 },
    ],
    share_refs: { e_mt_10: 0.2 },
  };
  c.vote_plan.drops[k] = {
    votes: 1700,
    segment_mix: { RO: 0.48, MD: 0.25, diaspora: 0.21, global: 0.06 },
    city_boost: { "Chișinău": 1.8 },
    entry_shares: { e_crd_10: 22, e_crd_4: 16, e_crd_2: 13, e_crd_9: 9, e_crd_1: 9, e_crd_5: 8, e_crd_8: 7, e_crd_3: 6, e_crd_6: 5, e_crd_7: 5 },
    skews: [
      { match: { segment: "diaspora" }, entry: "e_crd_1", x: 1.6 },
      { match: { segment: "MD" }, entry: "e_crd_2", x: 1.5 },
      { match: { segment: "MD" }, entry: "e_crd_3", x: 1.6 },
    ],
  };
}
