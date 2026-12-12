// The seed to the product model v2 (ops/PRODUCT_MODEL.md §0.11, §3.6, §6.7; Changes vs v1 rows 7, 8, 9),
// applied last, on top of content.json and every other patch:
// - Demo concepts (owners with a demo note: Global Records, its artists, Beach, Please!, NIBIRU) stay
//   OPEN for the whole event: live, "Most votes wins", no shortlist, no winner, no proof; their
//   deadline is after 14 Dec 12:00 (the loader's SEED_MIN_CLOSE). Briefs never say who picks.
// - No disclaimers in titles, briefs or reward labels: "demo concept" lives only in the tag (the UI
//   adds " (concept)" after a demo-concept reward). Demo notes say "with the organisers' permission".
// - The made-real sign moves to a fictional resort, Zefira (web-checked 12 Dec: no resort by that
//   name); NIBIRU's own sign Drop is a new OPEN Drop.
// - KOSMA is renamed ZORMAR: a real DJ uses "Kosma" (ra.co/dj/kosma); "Zormar" found no act (12 Dec).
// - Verified ticks: the loader sets verified = false on every seeded account except @drops (§6.7).

const H = 3600e3;
const REF = Date.parse("2026-12-12T16:00:00Z"); // when this file was written; live timings are relative

const PICK_SENTENCES = [
  [" Fans propose the title; the artist picks from the top 3.", " Fans propose the title; most votes wins."],
  [" The festival picks from the top 3.", " Most votes wins."],
  [" The band picks from the fans' top 3.", " Most votes wins."],
  [" The fans' top 3 are in; the artist's pick is pending.", " Most votes wins."],
  ["; Alina picks from the fans' top 3.", "; most votes wins."],
  ["; the fans' top 3 go to the artist.", "; most votes wins."],
];
const strip = (s) => (typeof s === "string" ? s.replace(/\s*\(demo concept\)/gi, "").replace(/\s*\(working title, demo concept\)/gi, " (working title)") : s);

export function applyModelV2(input) {
  // ZORMAR, everywhere the act is named (ids stay: acc_kosma, drop_kosma_title keep their uuids)
  const c = JSON.parse(JSON.stringify(input)
    .replaceAll("KOSMA", "ZORMAR").replaceAll("Kosma", "Zormar").replaceAll("@kosma", "@zormar")
    .replaceAll('"handle":"kosma"', '"handle":"zormar"').replaceAll('"seed":"kosma"', '"seed":"zormar"'));

  const accounts = new Map(c.accounts.map((a) => [a.id, a]));
  for (const a of c.accounts) {
    if (a.demo_note) a.demo_note = `A demo concept made for HACKSTAGE with the organisers' permission. Not run by ${a.display_name}.`;
  }

  // Zefira: the fictional resort that owns the made-real sign
  c.accounts.push({
    id: "acc_zefira", handle: "zefira", display_name: "Zefira", kind: "venue", fictional: true,
    bio: "A small resort on the Black Sea coast. One beach, one stage, one very large sign.",
    city: "Constanța", country_code: "RO", lat: 44.1598, lng: 28.6348, verified: false, real_entity: false,
    demo_note: null, official_links: {},
    avatar: { seed: "zefira", palette: ["#0B2B3B", "#F2A541", "#F4F1DE"], mark: true },
    accent_color: "#F2A541", interests: ["festivals", "design", "nightlife"], consent_insights: true,
    is_test: false, joined_days_ago: 140,
  });
  const sign = c.drops.find((d) => d.id === "drop_nibiru_sign");
  const nibiruSign = JSON.parse(JSON.stringify(sign));
  const signEntries = new Set(c.entries.filter((e) => e.drop === sign.id).map((e) => e.id));
  const toZefira = (s) => (typeof s === "string" ? s.replaceAll("NIBIRU is a planet. Give it a ring", "ZEFIRA is named after a wind. Give it a ring").replaceAll("NIBIRU e o planetă!", "ZEFIRA e un vânt de mare!").replaceAll("NIBIRU", "ZEFIRA") : s);
  Object.assign(sign, {
    owner: "acc_zefira",
    demo_concept: false,
    title: "Redesign the Zefira sign",
    brief: "The sign at the resort entrance, 14 metres of light. Colours, shape, lettering, pattern and animation are open; the name stays. We pick from the top 3, and the winner gets built for the 2027 season.",
    tags: ["design", "resort", "sign"],
  });
  sign.config.locked.text = "ZEFIRA";
  sign.rules.allowed = "Parametric designs only. The word ZEFIRA stays readable from 100 m.";
  sign.rules.rewards = sign.rules.rewards.map((r) => ({ ...r, label: r.label.replace("NIBIRU", "Zefira") }));
  sign.made_real = { ...sign.made_real, demo_disclaimer: "Demo scenario: Zefira is a fictional resort made for the HACKSTAGE demo." };
  for (const e of c.entries) if (signEntries.has(e.id)) e.caption = toZefira(e.caption);
  for (const m of c.comments) if (m.target === sign.id || signEntries.has(m.target)) m.body = toZefira(m.body);
  for (const credit of sign.credits ?? []) if (credit.rewards?.tickets) credit.rewards.tickets = "Zefira 2027 season pass";

  // NIBIRU's own sign Drop: OPEN, four fresh designs, no remixes yet
  const nib = {
    ...nibiruSign,
    id: "drop_nibiru_sign_open",
    status: "live",
    brief: "The sign at the resort entrance, 14 metres of light. Colours, shape, lettering, pattern and animation are open; the name stays. Most votes wins.",
    timing: { opened_hours_ago: 44, closes_in_hours: 70 },
    winner_entry_id: null, finalist_entry_ids: [], made_real: null,
    tags: ["design", "festival", "sign", "demo-concept"],
  };
  delete nib.credits;
  nib.rules = {
    ...nibiruSign.rules, vote_threshold: 150,
    rewards: [
      { label: "Credit + the Moment: every chain author named on the plaque under the sign", kind: "credit", shared_along_chain: true },
      { label: "NIBIRU 2027 season pass", kind: "tickets", amount: 1, shared_along_chain: false },
    ],
  };
  c.drops.push(nib);
  const pay = (id) => JSON.parse(JSON.stringify(c.entries.find((e) => e.id === id).payload));
  const design = (id, from, author, at, name, caption, tweak) => {
    const payload = { ...pay(from), name };
    tweak?.(payload);
    return { id, drop: nib.id, author, parent: null, root: id, generation: 0, at_hours_after_open: at, payload, caption };
  };
  c.entries.push(
    design("e_nsn_1", "e_sign_g0", "acc_radu_ene", 2, "Saturn Gate", "NIBIRU is a planet, so the sign gets its ring. Slow orbit, warm gold.", (p) => { p.colors.accent = "#F2C14E"; }),
    design("e_nsn_2", "e_sign_wave", "acc_larisa_s", 6, "Low Tide", "One thin line of sea under the name. Calm, like 7 am after the last set."),
    design("e_nsn_3", "e_sign_motel", "acc_ilinca_d", 11, "Night Drive", "Bulbs that chase towards the beach, like the road there at 2 am."),
    design("e_nsn_4", "e_sign_minimal", "acc_paul_f", 19, "Plain Light", "White letters, nothing else. The crowd is the show."),
  );
  c.comments.push(
    { id: "c601", target: nib.id, author_gen: { city: "Constanța" }, body: "Inelul de planetă, clar. NIBIRU fără inel nu e NIBIRU.", lang: "ro", at_hours_after_open: 9 },
    { id: "c602", target: "e_nsn_4", author_gen: { city: "Cluj-Napoca" }, body: "Lumina albă e curajoasă. Îmi place că nu se agită.", lang: "ro", at_hours_after_open: 25 },
  );
  c.vote_plan.drops[nib.id] = {
    votes: 520,
    segment_mix: { RO: 0.7, MD: 0.04, diaspora: 0.18, global: 0.08 },
    city_boost: { "Constanța": 2.2 },
    entry_shares: { e_nsn_1: 34, e_nsn_2: 27, e_nsn_3: 22, e_nsn_4: 17 },
  };

  // Row 29 / §6.10: the CODRU video_moment Drop (an unregistered type, so never loaded) becomes a choice
  // Drop. Same owner, state (FINALISTS, the team picks), entries, remix and votes; each entry is now a pick.
  const codru = c.drops.find((d) => d.id === "drop_codru_trailer");
  if (codru && codru.type === "video_moment") {
    const options = [
      { id: "o1", label: "A frozen lake: eyes open under the ice" },
      { id: "o2", label: "Fog in a beech forest: wolves circle closer" },
      { id: "o3", label: "A frozen village hora: every mask turns at once" },
      { id: "o4", label: "An empty wooden church: the bell rings by itself" },
      { id: "o5", label: "A shepherd's hut: the legend, then the teller is gone" },
    ];
    Object.assign(codru, {
      type: "choice",
      title: "Pick the first 20 seconds of the CODRU trailer",
      brief: "CODRU's reveal trailer opens in silence. Pick the opening scene and say why in one line. The team animates one of the fans' top 3.",
      config: {
        event: "CODRU reveal trailer", moment: "The first 20 seconds, before the title", dj_account: null,
        options, fans_may_add: 0, fan_added_options: [], options_rule: "Openings only; no real people, no other games.",
      },
    });
    codru.rules.allowed = "Pick one opening and say why in one line.";
    const picks = {
      e_cd_1: ["o1", "Horror is the silence after the crack: two eyes under the ice, then nothing."],
      e_cd_2: ["o2", "Classic, but embers drifting through the fog make it ours."],
      e_cd_3: ["o3", "Folklore that looks back at you. Every mask turning at once gives me chills."],
      e_cd_4: ["o4", "Show the game fast: one bell, falling dust, then straight to gameplay."],
      e_cd_5: ["o3", "Same hora, but the child's laugh becomes the sound of the title slam."],
      e_cd_6: ["o5", "The quietest scare is the best one: a whisper, a candle, an empty chair."],
    };
    for (const e of c.entries) {
      const p = picks[e.id];
      if (e.drop !== codru.id || !p) continue;
      e.payload = { option_id: p[0], option_label: options.find((o) => o.id === p[0]).label, why: p[1], fan_added: false };
    }
  }

  // Every demo-concept Drop: OPEN for the event, most votes wins, no disclaimers in its copy
  for (const d of c.drops) {
    if (!accounts.get(d.owner)?.demo_note) continue;
    if (d.status !== "live") {
      const opened = Date.parse(d.timing.opened_at);
      d.timing = { opened_hours_ago: Math.max(1, Math.round((REF - opened) / H)), closes_in_hours: 60 };
      d.status = "live";
    }
    d.winner_entry_id = null;
    d.finalist_entry_ids = [];
    d.made_real = null;
    delete d.credits;
    d.demo_concept = true;
    d.rules.decision = "crowd";
    delete d.rules.shortlist_size;
    d.title = strip(d.title);
    for (const [from, to] of PICK_SENTENCES) d.brief = d.brief.replace(from, to);
    d.brief = strip(d.brief);
    d.rules.rewards = (d.rules.rewards ?? []).map((r) => ({ ...r, label: strip(r.label) }));
    d.rules.license_context = strip(d.rules.license_context);
    if (d.config && typeof d.config.song === "string") d.config.song = strip(d.config.song);
    if (/\b(artist|band|festival|NIBIRU|Alina|team|we|I)\s+picks?\b|artist'?s pick|top 3/i.test(d.brief)) throw new Error(`model v2: ${d.id} brief still says who picks: ${d.brief}`);
  }
  // §0.10: a credit is not a publishing share; no reward promises royalties or a cut of sales
  for (const d of c.drops) {
    d.rules.rewards = (d.rules?.rewards ?? []).map((r) => {
      if (/royalt/i.test(r.label) || r.kind === "royalty") return { label: "Credit on the single", kind: "credit", shared_along_chain: true };
      if (/% of net tee sales/i.test(r.label)) return { label: "Your design printed on the 2027 festival tee", kind: "credit", shared_along_chain: true };
      return r;
    });
  }
  addSponsoredDrop(c);
  addFinalVoteExample(c);
  for (const d of c.drops) {
    for (const r of d.rules?.rewards ?? []) if (/royalt|%/i.test(r.label)) throw new Error(`model v2: share-like reward on ${d.id}: ${r.label}`);
    for (const s of [d.title, d.brief, ...(d.rules?.rewards ?? []).map((r) => r.label)]) {
      if (/demo concept/i.test(s ?? "")) throw new Error(`model v2: disclaimer left in ${d.id}: ${s}`);
    }
  }
  return c;
}

// Row 28 / §4.4: one seeded sponsored Drop. A fictional brand (VÂRTEJ) funds a fictional artist's
// Drop (Nora Vânt): "Presented by VÂRTEJ" under the owner row. Shape for the UI:
//   drops.config.sponsor = { handle, display_name, label, funds }   drops.cover.presented_by = display_name
function addSponsoredDrop(c) {
  const d = c.drops.find((x) => x.id === "drop_nora_verse2");
  const brand = c.accounts.find((a) => a.id === "acc_vartej");
  if (!d || !brand || brand.demo_note || c.accounts.find((a) => a.id === d.owner)?.demo_note) throw new Error("model v2: the sponsored Drop needs a fictional owner and a fictional brand");
  d.config.sponsor = {
    handle: brand.handle, display_name: brand.display_name, label: `Presented by ${brand.display_name}`,
    funds: "the €400 buyout and the tee run",
  };
  d.cover = { ...d.cover, presented_by: brand.display_name };
  d.brief = `${d.brief} Presented by ${brand.display_name}: the winning line is also printed on their winter tee.`;
  d.rules.rewards = [...d.rules.rewards, { label: "Your line printed on VÂRTEJ's winter tee", kind: "merch", shared_along_chain: false }];
  d.tags = [...new Set([...(d.tags ?? []), "sponsored"])];
}

// §3.2 / §12 row 5: one FINAL VOTE example on a fictional owner (§3.6: never a demo concept). It loads
// as a live live_final Drop; the loader then starts its final (scripts/seed/run.mjs, step 8a): status
// finalists, phase final, the top 3 by open votes, final_started_at = now − started_minutes_ago, and
// `votes` one-per-account final votes from seeded fans who took no part in the open round.
function addFinalVoteExample(c) {
  if (c.drops.some((d) => d.id === "drop_comedian_encore")) return;
  const D = "drop_comedian_encore";
  c.drops.push({
    id: D, owner: "acc_anamaria", type: "line", status: "live", demo_data: true, demo_concept: false,
    title: "Write Mum's last line for tonight's show",
    brief: "Tonight in Cluj I close with a new bit about Mum. The setup is below; you write her answer. The room votes the final live, from the stage, and I say the winner's line at the end.",
    timing: { opened_hours_ago: 30, closes_in_hours: 8 },
    cover: { style: "spotlight", palette: ["#111111", "#FF3D7F", "#F7F5F0"], motif: "microphone" },
    config: {
      mode: "script", production: "Stand-up special „Sec” (tour preview, Cluj)", scene: "Encore. House lights half up.",
      character: "Mama",
      cue: { character: "Ana-Maria", line: "I-am zis mamei că m-am apucat de stand-up. Că oamenii plătesc bilet ca să râdă de viața mea. Și ea a zis:" },
      language: "ro", max_words: 14,
    },
    rules: {
      votes_per_user: 3, vote_threshold: 1, decision: "live_final", shortlist_size: 3, final_min_votes: 5,
      allowed: "Mum's answer, up to 14 words. Funny, warm, no insults.",
      remix_allowed: true, max_entries_per_user: 3,
      rewards: [
        { label: "Your line in tonight's encore, your name on the screen", kind: "credit", shared_along_chain: true },
        { label: "Two seats at the Bucharest show", kind: "tickets", amount: 2, shared_along_chain: false },
      ],
      credit: "Punchline by @handle", commission_pct: null, promo_clip: true,
      license_context: "tonight's encore, the special „Sec” and its promotion",
    },
    winner_entry_id: null, finalist_entry_ids: [], made_real: null,
    final: { started_minutes_ago: 25, votes: 312, split: [0.41, 0.34, 0.25] },
    tags: ["comedy", "stand-up", "live-final"],
  });
  const line = (id, author, at, text, delivery, caption, parent = null) => ({
    id, drop: D, author, parent, root: parent ?? id, generation: parent ? 1 : 0, at_hours_after_open: at,
    payload: { line: text, delivery }, caption,
  });
  c.entries.push(
    line("e_ce_1", "acc_teo_b", 1, "Și eu de ce n-am primit bilet? Eu am fost acolo.", "offended", "Mama vrea drepturi de autor."),
    line("e_ce_2", "acc_cristina_v", 3, "Bine, dar măcar spune-le că ai mâncat.", "worried", "Se întoarce mereu la mâncare."),
    line("e_ce_3", "acc_vlad_o", 4, "Atunci să-mi dai și mie jumătate. Eu am scris primii treizeci de ani.", "flat", "Contabilitate de mamă."),
    line("e_ce_4", "acc_raluca_i", 6, "Spune-le și de vecina, că pe ea n-o știe nimeni.", "conspiratorial", "Vecina merită și ea un minut."),
    line("e_ce_5", "acc_ana_b", 9, "Jumătate din bilete și locul din față. Eu te-am crescut, nu publicul.", "firm", "Remix: mama negociază mai bine.", "e_ce_3"),
    line("e_ce_6", "acc_daria_n", 11, "Ia-ți o geacă, că la râs se face curent.", "worried", "Geaca e obligatorie în orice situație."),
    line("e_ce_7", "acc_paul_f", 14, "Și eu care credeam că te faci doctoriță.", "disappointed", "Clasic."),
    line("e_ce_8", "acc_alexia_g", 17, "Atunci vin și eu. Dar stau în spate, să nu mă vadă lumea.", "whispering", "Mama incognito."),
  );
  c.comments.push(
    { id: "c611", target: D, author_gen: { city: "Cluj-Napoca" }, body: "Sunt în sală. Votăm de pe telefon, e nebunie.", lang: "ro", at_hours_after_open: 29 },
    { id: "c612", target: "e_ce_5", author_gen: { city: "Cluj-Napoca" }, body: "„Eu te-am crescut, nu publicul.” Mama mea, cuvânt cu cuvânt.", lang: "ro", at_hours_after_open: 20 },
  );
  c.vote_plan.drops[D] = {
    votes: 900,
    segment_mix: { RO: 0.8, MD: 0.05, diaspora: 0.12, global: 0.03 },
    city_boost: { "Cluj-Napoca": 2 },
    entry_shares: { e_ce_3: 27, e_ce_5: 19, e_ce_1: 16, e_ce_8: 12, e_ce_2: 9, e_ce_4: 7, e_ce_6: 6, e_ce_7: 4 },
  };
}
