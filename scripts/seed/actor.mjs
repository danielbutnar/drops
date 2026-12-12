// R033: PROMPT.md names actors outright, so the demo has one, a FICTIONAL actor (no real person:
// the name was checked against a web search on 12 Dec), with a designed mark (palette + motif +
// monogram, never a likeness) and one choice Drop. No demo note: in the UI a demo note means a
// DEMO CONCEPT (a real name used with permission, §3.6); a fictional account is covered by the DEMO pill. Profile kind 'actor' comes from
// migration 20261212161010_actor_kind.sql.

export function addActor(c) {
  if (c.accounts.some((a) => a.id === "acc_severmalin")) return;

  c.accounts.push({
    id: "acc_severmalin",
    handle: "severmalin",
    display_name: "Sever Mălin",
    kind: "actor",
    fictional: true,
    bio: "Actor. Theatre in Bucharest, two feature films, one very long beard for a role.",
    city: "Bucharest",
    country_code: "RO",
    lat: 44.4355,
    lng: 26.1025,
    city_basis: "fictional",
    verified: false,
    real_entity: false,
    demo_note: null, // fictional, not a demo concept: the DEMO pill covers seeded people (§6.7)
    official_links: {},
    avatar: { seed: "severmalin", palette: ["#0E0E12", "#C9A227", "#F6F6F1"], motif: "film-strip", monogram: "SM", mark: true },
    accent_color: "#C9A227",
    interests: ["film", "theatre", "acting"],
    consent_insights: true,
    is_test: false,
    joined_days_ago: 35,
  });

  const D = "drop_actor_role";
  c.drops.push({
    id: D,
    owner: "acc_severmalin",
    type: "choice",
    status: "live",
    demo_data: true,
    demo_concept: false,
    title: "Pick my next film role",
    brief: "Two scripts are on my table and two more ideas I can't stop thinking about. Pick the role I audition for in January, or add your own, and say why in one line.",
    timing: { opened_hours_ago: 20, closes_in_hours: 70 },
    cover: { style: "film-noir", palette: ["#0E0E12", "#C9A227", "#F6F6F1"], motif: "clapperboard" },
    config: {
      event: "My next film role",
      moment: "Auditions in January 2027",
      dj_account: null,
      options: [
        { id: "o1", label: "A night-shift taxi driver in Bucharest" },
        { id: "o2", label: "A lighthouse keeper on the Black Sea" },
        { id: "o3", label: "A wedding DJ who hates weddings" },
        { id: "o4", label: "A chess hustler in a Chișinău park" },
      ],
      fans_may_add: 1,
      fan_added_options: [{ id: "o5", label: "A ferry captain in the Danube Delta", added_by: "acc_teo_b" }],
      options_rule: "Roles only; no real films and no real people.",
    },
    rules: {
      votes_per_user: 3,
      vote_threshold: 150,
      decision: "crowd",
      allowed: "Pick one role and say why in one line.",
      remix_allowed: false,
      max_entries_per_user: 1,
      rewards: [{ label: "Credit in the clip", kind: "credit", shared_along_chain: false }],
      credit: "Picked by @handle and the fans",
      commission_pct: null,
      promo_clip: true,
      license_context: "the casting choice and its promotion",
    },
    winner_entry_id: null,
    finalist_entry_ids: [],
    made_real: null,
    tags: ["film", "acting", "choice"],
  });

  const pick = (id, author, at, option, why, caption, fanAdded = false) => ({
    id, drop: D, author, parent: null, root: id, generation: 0, at_hours_after_open: at,
    payload: { option_id: option.id, option_label: option.label, why, fan_added: fanAdded }, caption,
  });
  const [o1, o2, o3, o4] = c.drops.at(-1).config.options;
  const o5 = c.drops.at(-1).config.fan_added_options[0];
  c.entries.push(
    pick("e_ac_1", "acc_andrei_d", 1, o1, "Bucureștiul la 3 noaptea e un film pe care nu l-a făcut nimeni încă.", "Am condus noaptea doi ani. Știu replicile."),
    pick("e_ac_2", "acc_teo_b", 2, o5, "Delta e cel mai frumos platou de filmare din țară și nimeni nu-l folosește.", "Am adăugat eu rolul. Votați-l, merită.", true),
    pick("e_ac_3", "acc_alexia_g", 3, o3, "Toată lumea are o poveste cu un DJ de nuntă. Fă-l să sufere frumos.", "Comedie amară, exact ce lipsește."),
    pick("e_ac_4", "acc_cristina_v", 5, o4, "Am crescut uitându-mă la ei în parc. Merită un film întreg.", "Șah, semințe și strategie."),
    pick("e_ac_5", "acc_raluca_i", 6, o2, "Un far, o furtună, un om care nu vorbește. Barba o ai deja.", "Pentru un rol cu tăceri lungi."),
    pick("e_ac_6", "acc_maria_l", 9, o3, "După atâtea drame, un rol în care râdem de noi.", "Votez nunta, cu toată durerea."),
  );
  c.comments.push(
    { id: "c501", target: D, author_gen: { city: "Bucharest" }, body: "Taximetristul de noapte, fără discuție. Am deja coada de la premieră în minte.", lang: "ro", at_hours_after_open: 4 },
    { id: "c502", target: "e_ac_2", author_gen: { city: "Constanța" }, body: "Căpitan în Deltă! Rolul pe care nu știam că îl vreau.", lang: "ro", at_hours_after_open: 8 },
  );
  c.vote_plan.drops[D] = {
    votes: 700,
    segment_mix: { RO: 0.62, MD: 0.16, diaspora: 0.17, global: 0.05 },
    city_boost: { Bucharest: 1.3 },
    entry_shares: { e_ac_1: 24, e_ac_3: 22, e_ac_5: 18, e_ac_2: 14, e_ac_4: 12, e_ac_6: 10 },
  };
}
