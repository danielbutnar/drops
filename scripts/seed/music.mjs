// Slice 10: Global Records' own songs on `line` Drops (organisers' OK, 12 Dec: their music may be
// used; "Cupidon" by Guess Who feat. Irina Rimes approved by name and placed on Irina Rimes's Drop).
//
// Audio: 30 s excerpts only, in the PRIVATE `event-media` bucket, made and uploaded outside the
// repo by ops/media-process.mjs + ops/media-upload.mjs (no audio is ever committed). Each excerpt
// starts 2 s before the song's hook, so config.audio.start_s = 2; bpm is the song's tempo
// (onset autocorrelation, confirmed by a web lookup where one exists).
//
// Every Drop here: owned by the artist's demo profile, demo_concept (never made real), no lyrics of
// the song anywhere (lines_before/after empty), fans' lines written fresh for the demo.

const TRACKS = {
  rujul: { title: "Rujul meu", artist: "Alina Eremia", path: "global-records/alina-eremia/rujul-meu-746228f7.mp3", bpm: 120 },
  secrete: { title: "Secrete", artist: "Carla's Dreams", path: "global-records/carla-s-dreams/secrete-f4c3767c.mp3", bpm: 124 },
  vara: { title: "Tu ești vara mea", artist: "Alina Eremia", path: "global-records/alina-eremia/tu-esti-vara-mea-1ae2f5e8.mp3", bpm: 100 },
  tusieu: { title: "Tu și eu", artist: "Carla's Dreams feat. INNA", path: "global-records/carla-s-dreams/tu-si-eu-1d7f3f5e.mp3", bpm: 93 },
  cupidon: { title: "Cupidon", artist: "Guess Who feat. Irina Rimes", path: "global-records/irina-rimes/cupidon-039199ad.mp3", bpm: 92 },
  beau: { title: "Beau", artist: "Irina Rimes", path: "global-records/irina-rimes/beau-79c29ecd.mp3", bpm: 170 },
  poarta: { title: "Poartă-mă", artist: "Alina Eremia", path: "global-records/alina-eremia/poarta-ma-d0ae96cf.mp3", bpm: 148 },
  played: { title: "Played You", artist: "Alina Eremia", path: "global-records/alina-eremia/played-you-09182bb5.mp3", bpm: 105 },
  dreapta: { title: "În dreapta ta", artist: "Vescan feat. Alina Eremia", path: "global-records/alina-eremia/in-dreapta-ta-4e5bfe55.mp3", bpm: 165 },
  terog: { title: "Te rog", artist: "Carla's Dreams", path: "global-records/carla-s-dreams/te-rog-83644734.mp3", bpm: 140 },
};

const ARTIST = { acc_alinaeremia: "Alina Eremia", acc_carlasdreams: "Carla's Dreams", acc_irinarimes: "Irina Rimes" };

function musicDrop({ id, owner, track, title, brief, lang = "ro", syllables, rhyme, sound, hours, closes, cover }) {
  const t = TRACKS[track];
  const ro = lang === "ro";
  return {
    id,
    owner,
    type: "line",
    status: "live",
    demo_data: true,
    demo_concept: true,
    title,
    brief,
    timing: { opened_hours_ago: hours, closes_in_hours: closes },
    cover,
    config: {
      mode: "lyric",
      artist: ARTIST[owner],
      artist_account: owner,
      song: t.title,
      section: "Your line over the hook",
      lines_before: [],
      lines_after: [],
      target_syllables: syllables,
      syllable_tolerance: 1,
      rhyme_target: rhyme,
      rhyme_sound: sound,
      language: lang,
      bpm: t.bpm,
      time_signature: "4/4",
      concept_note: `Demo concept for HACKSTAGE over the official track „${t.title}” (${t.artist}, Global Records). Not a real release; the fans' lines are their own words, not the song's lyrics.`,
      audio: { title: t.title, artist: t.artist, path: t.path, start_s: 2, bpm: t.bpm },
    },
    rules: {
      votes_per_user: 3,
      vote_threshold: 150,
      decision: "artist_pick",
      shortlist_size: 3,
      allowed: ro
        ? `One line in Romanian, about ${syllables} syllables (±1 shows a warning), rhyming with „${rhyme}”. Your own words only.`
        : `One line in English, about ${syllables} syllables (±1 shows a warning), rhyming with „${rhyme}”. Your own words only.`,
      remix_allowed: true,
      max_entries_per_user: 3,
      rewards: [{ label: "Credit in the clip", kind: "credit", shared_along_chain: true }],
      credit: "Additional lyric by @handle (remixed from @parent, originally by @root)",
      promo_clip: true,
      license_context: `a demo concept over „${t.title}” for HACKSTAGE; nothing is released. A credit is not a publishing share.`,
    },
    winner_entry_id: null,
    finalist_entry_ids: [],
    made_real: null,
    tags: ["music", "pop", ro ? "romanian" : "english", "global-records", "official-track", "demo-concept"],
  };
}

const entry = (id, drop, author, at, line, caption, parent = null, root = id, generation = 0) => ({
  id, drop, author, parent, root, generation, at_hours_after_open: at, payload: { line }, caption,
});
const gen = (id, target, city, at, body, lang = "ro") => ({ id, target, author_gen: { city }, body, lang, at_hours_after_open: at });

const RO_MIX = { RO: 0.56, MD: 0.2, diaspora: 0.19, global: 0.05 };

export function addMusicDrops(c) {
  if (c.drops.some((d) => d.id === "drop_gr_rujul")) return;

  const drops = [
    musicDrop({
      id: "drop_gr_rujul", owner: "acc_alinaeremia", track: "rujul", title: "Write your line over „Rujul meu”",
      brief: "Demo concept for HACKSTAGE, not a real release: write one line of your own over the hook of „Rujul meu”. About 10 syllables, rhyming with „seară”. Press play to hear it on the official track; Alina picks from the fans' top 3.",
      syllables: 10, rhyme: "seară", sound: "-ară|-ara", hours: 8, closes: 64,
      cover: { style: "night-out", palette: ["#B71C1C", "#FFEBEE", "#212121"], motif: "mirror-lights" },
    }),
    musicDrop({
      id: "drop_gr_secrete", owner: "acc_carlasdreams", track: "secrete", title: "Write your line over „Secrete”",
      brief: "Demo concept for HACKSTAGE, not a real release: one line of your own over the hook of „Secrete”. About 10 syllables, rhyming with „știe”. Hear it on the official track before you post; the fans' top 3 go to the artist.",
      syllables: 10, rhyme: "știe", sound: "-ie", hours: 14, closes: 58,
      cover: { style: "smoke-portrait", palette: ["#14141F", "#7B2CBF", "#F1E9FF"], motif: "sealed-envelope" },
    }),
    musicDrop({
      id: "drop_gr_vara", owner: "acc_alinaeremia", track: "vara", title: "Write a summer line over „Tu ești vara mea”",
      brief: "Demo concept for HACKSTAGE, not a real release: write a summer line of your own over the hook of „Tu ești vara mea”. About 9 syllables, rhyming with „mare”.",
      syllables: 9, rhyme: "mare", sound: "-are", hours: 30, closes: 70,
      cover: { style: "sunset-beach", palette: ["#FF7A00", "#FFE8A3", "#0077B6"], motif: "sand-and-sun" },
    }),
    musicDrop({
      id: "drop_gr_tusieu", owner: "acc_carlasdreams", track: "tusieu", title: "Write your line over „Tu și eu”",
      brief: "Demo concept for HACKSTAGE, not a real release: one line of your own over the hook of „Tu și eu” (Carla's Dreams feat. INNA). About 8 syllables, rhyming with „mereu”.",
      syllables: 8, rhyme: "mereu", sound: "-eu", hours: 22, closes: 74,
      cover: { style: "night-drive", palette: ["#0F1A2B", "#FF4D6D", "#FDF0D5"], motif: "two-shadows" },
    }),
    musicDrop({
      id: "drop_gr_cupidon", owner: "acc_irinarimes", track: "cupidon", title: "Write your line over „Cupidon”",
      brief: "Demo concept for HACKSTAGE, not a real release: one line of your own over the hook of „Cupidon” (Guess Who feat. Irina Rimes). About 10 syllables, rhyming with „săgeată”.",
      syllables: 10, rhyme: "săgeată", sound: "-ată|-ata", hours: 18, closes: 66,
      cover: { style: "paper-heart", palette: ["#C9184A", "#FFF0F3", "#590D22"], motif: "arrow-through-heart" },
    }),
    musicDrop({
      id: "drop_gr_beau", owner: "acc_irinarimes", track: "beau", title: "Write your line over „Beau”",
      brief: "Demo concept for HACKSTAGE, not a real release: one line of your own over the hook of „Beau”. About 9 syllables, rhyming with „clar”.",
      syllables: 9, rhyme: "clar", sound: "-ar", hours: 36, closes: 60,
      cover: { style: "terrace-night", palette: ["#1D3557", "#F4A261", "#F1FAEE"], motif: "two-glasses" },
    }),
    musicDrop({
      id: "drop_gr_poarta", owner: "acc_alinaeremia", track: "poarta", title: "Write your line over „Poartă-mă”",
      brief: "Demo concept for HACKSTAGE, not a real release: one line of your own over the hook of „Poartă-mă”. About 9 syllables, rhyming with „departe”.",
      syllables: 9, rhyme: "departe", sound: "-arte", hours: 44, closes: 52,
      cover: { style: "night-road", palette: ["#10002B", "#E0AAFF", "#240046"], motif: "open-road" },
    }),
    musicDrop({
      id: "drop_gr_played", owner: "acc_alinaeremia", track: "played", lang: "en", title: "Write an English line over „Played You”",
      brief: "Demo concept for HACKSTAGE, not a real release: one line of your own, in English, over the hook of „Played You”. About 9 syllables, rhyming with „game”.",
      syllables: 9, rhyme: "game", sound: "-ame", hours: 26, closes: 80,
      cover: { style: "neon-arcade", palette: ["#03071E", "#F72585", "#4CC9F0"], motif: "scoreboard" },
    }),
    musicDrop({
      id: "drop_gr_dreapta", owner: "acc_alinaeremia", track: "dreapta", title: "Write your line over „În dreapta ta”",
      brief: "Demo concept for HACKSTAGE, not a real release: one line of your own over the hook of „În dreapta ta” (Vescan feat. Alina Eremia). About 8 syllables, rhyming with „drum”.",
      syllables: 8, rhyme: "drum", sound: "-um", hours: 40, closes: 56,
      cover: { style: "night-drive", palette: ["#001219", "#EE9B00", "#E9D8A6"], motif: "passenger-seat" },
    }),
    musicDrop({
      id: "drop_gr_terog", owner: "acc_carlasdreams", track: "terog", title: "Write your line over „Te rog”",
      brief: "Demo concept for HACKSTAGE, not a real release: one line of your own over the hook of „Te rog”. About 9 syllables, rhyming with „noapte”.",
      syllables: 9, rhyme: "noapte", sound: "-apte|-oapte", hours: 48, closes: 50,
      cover: { style: "smoke-portrait", palette: ["#1A1A1A", "#9D0208", "#F8EDEB"], motif: "phone-at-night" },
    }),
  ];
  c.drops.push(...drops);

  const R = "drop_gr_rujul", S = "drop_gr_secrete", V = "drop_gr_vara", T = "drop_gr_tusieu", C = "drop_gr_cupidon";
  const B = "drop_gr_beau", P = "drop_gr_poarta", Y = "drop_gr_played", D = "drop_gr_dreapta", G = "drop_gr_terog";
  c.entries.push(
    entry("e_gr_r1", R, "acc_ioana_m", 0.5, "îmi iau curajul și ies afară", "Prima seară după examene. Atât."),
    entry("e_gr_r2", R, "acc_bianca_t", 1, "tocuri grăbite pe ultima scară", "Pentru toate fetele care coboară scările ca pe scenă."),
    entry("e_gr_r3", R, "acc_cristina_v", 2, "nu-mi trebuie voie, plec ușoară", "Din Chișinău, cu tot curajul de vineri seara."),
    entry("e_gr_r4", R, "acc_dorin_c", 3, "îmi iau tocurile și ies afară", "Remix: curajul are tocuri. Se aude pe refren.", "e_gr_r1", "e_gr_r1", 1),
    entry("e_gr_r5", R, "acc_alexia_g", 4, "e gri la Londra, eu port o vară", "Londra în decembrie, dar eu sunt încă în iulie."),
    entry("e_gr_r6", R, "acc_larisa_s", 5, "mă recunosc doar a doua oară", "Oglinda de la baie, înainte de ieșit."),
    entry("e_gr_r7", R, "acc_sofia_r", 6.5, "îmi iau curajul, te las afară", "Remix: curajul rămâne, el nu.", "e_gr_r1", "e_gr_r1", 1),

    entry("e_gr_s1", S, "acc_dorin_c", 1, "ți-am scris secretul doar pe o hârtie", "Hârtia e singura care nu spune nimic."),
    entry("e_gr_s2", S, "acc_alexia_g", 2, "ecranul stins, ascunsă nebunie", "Telefonul cu fața în jos zice tot."),
    entry("e_gr_s3", S, "acc_mihai_s", 3, "un cod al nostru, ca o melodie", "Doi oameni, un fluierat pe care nu-l mai știe nimeni."),
    entry("e_gr_s4", S, "acc_maria_l", 5, "păstrez ce-am fost într-o cutie", "Toți avem o cutie de pantofi plină de bilete."),
    entry("e_gr_s5", S, "acc_ana_b", 7, "secret scris cu lămâie pe hârtie", "Remix: cerneala invizibilă din copilărie. Se vede doar la căldură.", "e_gr_s1", "e_gr_s1", 1),
    entry("e_gr_s6", S, "acc_tudor_p", 10, "un nume scris pe-o singură hârtie", "Remix: un singur nume, o singură foaie.", "e_gr_s1", "e_gr_s1", 1),
    entry("e_gr_s7", S, "acc_vlad_o", 12, "pe scară, doi vecini. Ce ironie", "Locuim pe același palier de trei ani."),

    entry("e_gr_v1", V, "acc_teo_b", 1, "nisip în buzunar și sare", "Constanța, august, buzunarele pline de plajă."),
    entry("e_gr_v2", V, "acc_raluca_i", 3, "un pepene rece, o răcoare", "Galați, curtea bunicii, august."),
    entry("e_gr_v3", V, "acc_sofia_r", 4, "și-n Madrid te port ca pe-o floare", "Vara de acasă, dusă cu mine."),
    entry("e_gr_v4", V, "acc_andrei_d", 8, "nisip în tenși și-n palme sare", "Remix: nisipul ajunge peste tot, mai ales în tenși.", "e_gr_v1", "e_gr_v1", 1),
    entry("e_gr_v5", V, "acc_larisa_s", 11, "tren spre Vama, două chitare", "Trenul de noapte din Sibiu, cu toată gașca."),
    entry("e_gr_v6", V, "acc_gabriel_m", 20, "nisip în tenși, în suflet sare", "Remix din Toronto: plaja rămâne în tenși, dorul în suflet.", "e_gr_v4", "e_gr_v1", 2),

    entry("e_gr_t1", T, "acc_ilinca_d", 1, "doi stropi pe-același curcubeu", "Doi oameni, aceeași ploaie."),
    entry("e_gr_t2", T, "acc_paul_f", 3, "Berlin sau Chișinău, tot al meu", "Distanța nu schimbă adresa."),
    entry("e_gr_t3", T, "acc_cristina_v", 4, "ne certăm ușor, ne iertăm greu", "Orice cuplu, orice duminică."),
    entry("e_gr_t4", T, "acc_stefan_z", 9, "ne certăm des, ne iertăm greu", "Remix: „des” e mai cinstit decât „ușor”.", "e_gr_t3", "e_gr_t3", 1),
    entry("e_gr_t5", T, "acc_ana_b", 11, "un zmeu legat de degetul meu", "Bălți, câmpul de lângă bloc, primăvara."),
    entry("e_gr_t6", T, "acc_daria_n", 16, "tu, zmeul legat de dorul meu", "Remix: zmeul devine el.", "e_gr_t5", "e_gr_t5", 1),

    entry("e_gr_c1", C, "acc_ioana_m", 1, "m-a prins din zbor, așa, deodată", "Cum se întâmplă mereu: fără avertisment."),
    entry("e_gr_c2", C, "acc_dorin_c", 2, "inima mea, ținta ta preferată", "Cupidon are și el favoriți."),
    entry("e_gr_c3", C, "acc_alexia_g", 3, "el trage, eu fug, ca altă dată", "Fug de fiecare dată. Aproape."),
    entry("e_gr_c4", C, "acc_raluca_i", 6, "el trage, eu stau, nu ca altă dată", "Remix: de data asta nu mai fug.", "e_gr_c3", "e_gr_c3", 1),
    entry("e_gr_c5", C, "acc_tudor_p", 8, "o inimă, un loc, rezervată", "Ca la teatru: locul e ținut."),
    entry("e_gr_c6", C, "acc_daria_n", 12, "tu tragi, eu stau, nu ca altă dată", "Remix la remix: acum el e Cupidon.", "e_gr_c4", "e_gr_c3", 2),

    entry("e_gr_b1", B, "acc_maria_l", 2, "ciocnim, dar dorul tot e amar", "Brașov, o terasă, un prieten plecat."),
    entry("e_gr_b2", B, "acc_radu_ene", 4, "o zi încercuită-n calendar", "Cluj, ziua în care ne-am cunoscut."),
    entry("e_gr_b3", B, "acc_elena_c", 6, "Torino doarme, eu rămân la bar", "Ultima masă ocupată din oraș."),
    entry("e_gr_b4", B, "acc_bianca_t", 10, "ciocnim, dar gustul tot e amar", "Remix: nu e dorul, e gustul.", "e_gr_b1", "e_gr_b1", 1),
    entry("e_gr_b5", B, "acc_mihai_s", 14, "numărul tău, pe-un șervet de bar", "Iași, 2 noaptea, pix împrumutat."),
    entry("e_gr_b6", B, "acc_vlad_o", 20, "numărul tău, șters pe-un șervet de bar", "Remix: șervetul s-a udat. Ghinion.", "e_gr_b5", "e_gr_b5", 1),

    entry("e_gr_p1", P, "acc_stefan_z", 2, "ca pe-o scrisoare-ntr-o carte", "Cea mai bună ascunzătoare."),
    entry("e_gr_p2", P, "acc_larisa_s", 5, "unde nici frica nu ne desparte", "Oriunde, numai departe de frică."),
    entry("e_gr_p3", P, "acc_gabriel_m", 8, "bilet doar dus, nicio altă parte", "Am plecat și eu așa, acum șase ani."),
    entry("e_gr_p4", P, "acc_maria_l", 12, "ca pe-o floare presată-ntr-o carte", "Remix: scrisoarea devine floare. Ține mai mult.", "e_gr_p1", "e_gr_p1", 1),
    entry("e_gr_p5", P, "acc_andrei_d", 18, "până nu mai știm ce ne desparte", "Bucureștiul la 4 dimineața."),
    entry("e_gr_p6", P, "acc_sofia_r", 26, "ca pe-o floare uscată-ntr-o carte", "Remix la remix: și uscată, tot frumoasă.", "e_gr_p4", "e_gr_p1", 2),

    entry("e_gr_y1", Y, "acc_alexia_g", 1, "I kept the score, you kept the blame", "London, a scoreboard in my head."),
    entry("e_gr_y2", Y, "acc_emre_k", 3, "your phone lit up, I didn't say your name", "Istanbul, a quiet café, one notification."),
    entry("e_gr_y3", Y, "acc_amara_o", 5, "I danced alone and loved it all the same", "Lagos, Friday, no plus-one needed."),
    entry("e_gr_y4", Y, "acc_lucas_m", 8, "I kept the photos, you kept the blame", "Remix: the photos say more than a score.", "e_gr_y1", "e_gr_y1", 1),
    entry("e_gr_y5", Y, "acc_yuki_t", 12, "Tokyo lights don't ever look the same", "After a break-up, the city changes colour."),
    entry("e_gr_y6", Y, "acc_elena_c", 18, "I kept the photos, you can keep the blame", "Remix of a remix: generous, kind of.", "e_gr_y4", "e_gr_y1", 2),

    entry("e_gr_d1", D, "acc_vlad_o", 2, "geamul jos și-un pic de parfum", "Locul din dreapta, vara, pe centură."),
    entry("e_gr_d2", D, "acc_radu_ene", 4, "nu știu unde, știu doar că acum", "Fără GPS, fără plan."),
    entry("e_gr_d3", D, "acc_ilinca_d", 6, "lângă tine, totul e fum", "Restul orașului dispare."),
    entry("e_gr_d4", D, "acc_teo_b", 10, "geamul jos, în aer parfum", "Remix: parfumul e peste tot, nu doar un pic.", "e_gr_d1", "e_gr_d1", 1),
    entry("e_gr_d5", D, "acc_paul_f", 14, "harta-i ruptă, mergem oricum", "Berlin–Timișoara, cu mașina, fără hartă."),
    entry("e_gr_d6", D, "acc_ioana_m", 22, "harta arde, mergem oricum", "Remix: n-o rupem, o ardem.", "e_gr_d5", "e_gr_d5", 1),

    entry("e_gr_g1", G, "acc_daria_n", 3, "mai stai o oră, până la șapte", "Ora la care pleacă primul tramvai."),
    entry("e_gr_g2", G, "acc_mihai_s", 6, "mesaje vocale, doar în șoapte", "Colegii de cameră dorm."),
    entry("e_gr_g3", G, "acc_cristina_v", 9, "ți-am păstrat cana cu lapte", "Detaliile mici rămân cel mai mult."),
    entry("e_gr_g4", G, "acc_sofia_r", 14, "mai stai un pic, până la șapte", "Remix: „un pic” e mai greu de refuzat decât „o oră”.", "e_gr_g1", "e_gr_g1", 1),
    entry("e_gr_g5", G, "acc_raluca_i", 20, "vorbe mari, dar puține fapte", "Pentru toți care promit mult."),
  );

  c.comments.push(
    gen("c401", R, "Bucharest", 1, "Rujul meu cu versurile noastre. Demo sau nu, am pus-o pe repeat."),
    gen("c402", "e_gr_r7", "Cluj-Napoca", 7, "„Te las afară” e exact finalul care lipsea."),
    gen("c403", S, "Chișinău", 2, "Secrete pe refren, cu versul tău. Chișinăul votează."),
    gen("c404", "e_gr_s5", "Iași", 9, "Cerneala cu lămâie! Am făcut asta în clasa a treia."),
    gen("c405", "e_gr_v6", "Constanța", 22, "Nisip în tenși e realitatea fiecărui constănțean."),
    gen("c406", "e_gr_c4", "Timișoara", 8, "„Nu ca altă dată” mi-a dat fiori pe refren."),
    gen("c407", "e_gr_y3", "London", 7, "Danced alone and loved it, over the real track. Chills.", "en"),
  );

  const plan = (votes, shares, mix = RO_MIX, extra = {}) => ({ votes, segment_mix: mix, entry_shares: shares, ...extra });
  Object.assign(c.vote_plan.drops, {
    [R]: plan(3400, { e_gr_r1: 19, e_gr_r7: 17, e_gr_r2: 15, e_gr_r4: 15, e_gr_r3: 12, e_gr_r5: 12, e_gr_r6: 10 }, RO_MIX, { city_boost: { Bucharest: 1.4 }, share_refs: { e_gr_r7: 0.18 } }),
    [S]: plan(3000, { e_gr_s1: 30, e_gr_s6: 16, e_gr_s5: 16, e_gr_s2: 11, e_gr_s3: 10, e_gr_s7: 9, e_gr_s4: 8 }, { RO: 0.48, MD: 0.28, diaspora: 0.19, global: 0.05 }, { city_boost: { "Chișinău": 1.6 } }),
    [V]: plan(2200, { e_gr_v6: 28, e_gr_v1: 18, e_gr_v2: 16, e_gr_v3: 14, e_gr_v5: 14, e_gr_v4: 10 }, RO_MIX, { city_boost: { "Constanța": 2.0 } }),
    [T]: plan(900, { e_gr_t3: 24, e_gr_t4: 18, e_gr_t1: 16, e_gr_t2: 14, e_gr_t6: 14, e_gr_t5: 14 }),
    [C]: plan(900, { e_gr_c3: 20, e_gr_c6: 18, e_gr_c1: 18, e_gr_c4: 14, e_gr_c2: 16, e_gr_c5: 14 }),
    [B]: plan(700, { e_gr_b1: 22, e_gr_b4: 16, e_gr_b3: 18, e_gr_b2: 16, e_gr_b6: 14, e_gr_b5: 14 }),
    [P]: plan(600, { e_gr_p1: 20, e_gr_p4: 16, e_gr_p2: 18, e_gr_p5: 16, e_gr_p3: 14, e_gr_p6: 16 }),
    [Y]: plan(500, { e_gr_y1: 22, e_gr_y4: 18, e_gr_y3: 18, e_gr_y2: 14, e_gr_y5: 14, e_gr_y6: 14 }, { RO: 0.3, MD: 0.1, diaspora: 0.35, global: 0.25 }),
    [D]: plan(500, { e_gr_d1: 22, e_gr_d4: 16, e_gr_d5: 18, e_gr_d6: 16, e_gr_d2: 14, e_gr_d3: 14 }),
    [G]: plan(500, { e_gr_g1: 26, e_gr_g4: 26, e_gr_g2: 18, e_gr_g3: 16, e_gr_g5: 14 }),
  });
}
