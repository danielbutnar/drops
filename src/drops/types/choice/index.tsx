"use client";

/**
 * `choice` — "Call it" (encore, setlist, one decision). The reference implementation of the
 * Drop type contract: small on purpose, but it uses every slot.
 */
import clsx from "clsx";
import { Check, ListChecks, Plus, X } from "lucide-react";
import { z } from "zod";
import { Stamp } from "@/components/ui/Stamp";
import {
  defineDropType, type ClipScene, type ConfigEditorProps, type CreateProps, type EntryViewProps, type RealViewProps,
} from "@/drops/types/types";

const configSchema = z.object({
  /** What is being decided, as it reads after "for": "the encore", "the opening track". */
  subject: z.string().trim().min(1).max(60).default("the encore"),
  options: z.array(z.string().trim().min(1).max(60)).min(2).max(8),
  /** Fans may add an option of their own. */
  allow_custom: z.boolean().default(true),
});
type ChoiceConfig = z.infer<typeof configSchema>;

const entrySchema = z.object({
  option: z.string().trim().min(1).max(60),
  why: z.string().trim().max(140).default(""),
});
type ChoiceEntry = z.infer<typeof entrySchema>;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function ConfigEditor({ value, onChange }: ConfigEditorProps<ChoiceConfig>) {
  const setOption = (index: number, text: string) =>
    onChange({ ...value, options: value.options.map((o, i) => (i === index ? text : o)) });
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-caption text-ink-2">What are fans deciding?</span>
        <input value={value.subject} maxLength={60} onChange={(e) => onChange({ ...value, subject: e.target.value })}
          data-testid="choice-config-subject"
          className="h-12 rounded-field bg-surface px-4 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none" />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-caption text-ink-2">Options (2 to 8)</legend>
        {value.options.map((option, index) => (
          <div key={index} className="flex items-center gap-2">
            <input value={option} maxLength={60} aria-label={`Option ${index + 1}`} onChange={(e) => setOption(index, e.target.value)}
              data-testid="choice-config-option"
              className="h-12 min-w-0 flex-1 rounded-field bg-surface px-4 font-serif text-quote shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none" />
            {value.options.length > 2 ? (
              <button type="button" aria-label={`Remove option ${index + 1}`} onClick={() => onChange({ ...value, options: value.options.filter((_, i) => i !== index) })}
                className="flex h-11 w-11 items-center justify-center rounded-pill bg-sunken text-ink">
                <X size={18} strokeWidth={1.75} aria-hidden />
              </button>
            ) : null}
          </div>
        ))}
        {value.options.length < 8 ? (
          <button type="button" onClick={() => onChange({ ...value, options: [...value.options, ""] })}
            className="inline-flex h-11 items-center gap-2 self-start rounded-pill bg-sunken px-4 text-chip text-ink">
            <Plus size={16} aria-hidden /> Add an option
          </button>
        ) : null}
      </fieldset>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={value.allow_custom} onChange={(e) => onChange({ ...value, allow_custom: e.target.checked })} className="h-6 w-6 accent-[var(--ink)]" />
        <span className="text-body">Fans may add their own option</span>
      </label>
    </div>
  );
}

function Create({ drop, value, onChange, parent }: CreateProps<ChoiceConfig, ChoiceEntry>) {
  const { options, allow_custom, subject } = drop.config;
  const isCustom = value.option !== "" && !options.some((o) => same(o, value.option));
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-caption text-ink-2">Your call for {subject}</legend>
        {options.map((option) => {
          const picked = same(option, value.option);
          return (
            <button key={option} type="button" role="radio" aria-checked={picked} data-testid="choice-option" onClick={() => onChange({ ...value, option })}
              className={clsx("flex min-h-14 items-center gap-3 rounded-field px-4 text-left font-serif text-quote transition-colors duration-[180ms]",
                picked ? "bg-ink text-surface" : "bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--line)]")}>
              <span className={clsx("flex h-6 w-6 shrink-0 items-center justify-center rounded-pill", picked ? "bg-surface text-ink" : "shadow-[inset_0_0_0_1.5px_var(--ink-3)]")}>
                {picked ? <Check size={16} strokeWidth={2.5} aria-hidden /> : null}
              </span>
              {option}
            </button>
          );
        })}
      </fieldset>
      {allow_custom ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Or add your own</span>
          <input value={isCustom ? value.option : ""} maxLength={60} data-testid="choice-custom" onChange={(e) => onChange({ ...value, option: e.target.value })}
            className="h-12 rounded-field bg-surface px-4 font-serif text-quote shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none" />
        </label>
      ) : null}
      <label className="flex flex-col gap-1.5">
        <span className="flex justify-between text-caption text-ink-2">
          <span>{parent ? "Your reason (a remix needs a new one)" : "Why this one? (optional)"}</span>
          <span className="nums">{value.why.length} / 140</span>
        </span>
        <textarea value={value.why} maxLength={140} rows={3} data-testid="choice-why" onChange={(e) => onChange({ ...value, why: e.target.value })}
          className="resize-none rounded-field bg-surface px-4 py-3 font-serif text-quote shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none" />
      </label>
    </div>
  );
}

/** The pick as a poster: Anton word as decoration, the same words as real text on a chip. */
function Preview({ drop, payload, author }: EntryViewProps<ChoiceConfig, ChoiceEntry>) {
  const option = payload.option.trim() === "" ? "Your call" : payload.option;
  return (
    <div data-type="choice" className="art flex h-full min-h-40 w-full flex-col justify-between rounded-[inherit] p-4">
      <p aria-hidden className="line-clamp-3 break-words font-poster text-[2.25rem] uppercase leading-[0.95] opacity-90">{option}</p>
      <div className="flex flex-col gap-1 rounded-field bg-art-chip p-3">
        <span className="text-micro uppercase">Fan pick for {drop.config.subject}</span>
        <span className="font-serif text-quote font-semibold">{option}</span>
        {payload.why !== "" ? <span className="text-caption">&ldquo;{payload.why}&rdquo;</span> : null}
        {author ? <span className="text-caption opacity-80">@{author.handle}</span> : null}
      </div>
    </div>
  );
}

function Full(props: EntryViewProps<ChoiceConfig, ChoiceEntry>) {
  return (
    <div className="aspect-[4/5] w-full overflow-hidden rounded-card shadow-art">
      <Preview {...props} />
    </div>
  );
}

function RealView({ drop, payload, chain }: RealViewProps<ChoiceConfig, ChoiceEntry>) {
  const winner = chain[chain.length - 1];
  return (
    <div className="relative overflow-hidden rounded-card bg-surface shadow-1">
      <div data-type="choice" className="art flex min-h-44 flex-col justify-end p-4">
        <div className="rounded-field bg-art-chip p-3">
          <span className="text-micro uppercase">The fans called {drop.config.subject}</span>
          <p className="font-serif text-title">{payload.option}</p>
        </div>
      </div>
      <div className="flex items-center gap-3 p-4">
        <Stamp size={40} />
        <p className="text-body">
          {drop.made_real?.text ?? "Made real"}
          {winner ? <span className="text-ink-2"> &middot; called by @{winner.author.handle}</span> : null}
        </p>
      </div>
    </div>
  );
}

export default defineDropType<ChoiceConfig, ChoiceEntry>({
  key: "choice",
  label: "Call the shot",
  verb: "Call it",
  noun: "pick",
  blurb: "One decision, made by the fans: the encore, the opener, the next city.",
  icon: ListChecks,
  category: "music",
  tier: 2,

  suggestions: [
    {
      title: "Call the encore",
      brief: "One song closes the night. Pick the encore and tell us why it has to be that one.",
      config: { subject: "the encore", options: ["The first single", "The slow one", "The newest track"], allow_custom: true },
      rules: { votes_per_user: 3, vote_threshold: 10, credit: "Encore called by @handle and the fans" },
    },
    {
      title: "Pick the opening track",
      brief: "The album is finished except for one thing: what plays first. Make the call.",
      config: { subject: "the opening track", options: ["Start loud", "Start quiet", "Start with the intro skit"], allow_custom: false },
      rules: { votes_per_user: 3, vote_threshold: 10, credit: "Track one chosen by @handle and the fans" },
    },
    {
      title: "Choose the next tour city",
      brief: "One extra date, one city. Tell us where, and what makes that crowd the one.",
      config: { subject: "the extra tour date", options: ["Cluj-Napoca", "Iași", "Timișoara", "Chișinău"], allow_custom: true },
      rules: { votes_per_user: 3, vote_threshold: 25, credit: "Extra date picked by @handle and the fans" },
    },
  ],

  configSchema,
  ConfigEditor,

  entrySchema,
  emptyEntry: () => ({ option: "", why: "" }),
  entryText: (payload) => payload.option,
  termsContext: (drop) => `the announcement of ${drop.config.subject}`,

  Create,
  Preview,
  Full,
  RealView,

  // A remix keeps the pick and asks for a new reason.
  remix: (payload) => ({ option: payload.option, why: "" }),
  differs: (parent, draft) => !same(parent.option, draft.option) || (draft.why.trim() !== "" && !same(parent.why, draft.why)),

  clip: (drop, entry, chain, kind): ClipScene[] => {
    const credits = chain.map((link, i) => `${i === 0 ? "originally" : i === chain.length - 1 ? "called by" : "remixed by"} @${link.author.handle}`).reverse();
    if (kind === "helped_card") {
      return [{ kind: "stat", durationMs: 4000, label: "I helped make this", text: entry.payload.option, lines: [drop.title] }];
    }
    return [
      { kind: "title", durationMs: 2000, label: drop.title, text: `The call for ${drop.config.subject}` },
      { kind: "entry", durationMs: 4000, label: "Fan pick", text: entry.payload.option, lines: entry.payload.why ? [entry.payload.why] : [] },
      kind === "winner_clip"
        ? { kind: "credits", durationMs: 4000, label: "Made real", lines: credits }
        : { kind: "cta", durationMs: 3000, text: "Vote for mine", lines: [drop.title] },
    ];
  },

  feedback: (payload, drop, { others, parent }) => {
    const option = payload.option.trim();
    const listed = drop.config.options.some((o) => same(o, option));
    const sameCall = others.filter((o) => same(o.option, option)).length;
    const checks = [
      {
        label: "Pick",
        ok: option !== "" && (listed || drop.config.allow_custom),
        hint: option === "" ? "Choose an option" : listed ? "On the owner's list" : drop.config.allow_custom ? "Your own option" : "Pick one from the list",
      },
      {
        label: "Reason",
        ok: payload.why.trim().length >= 12,
        hint: payload.why.trim().length >= 12 ? "A reason gets more votes" : "Add a reason (12+ characters) to stand out",
      },
      {
        label: "Fresh",
        ok: sameCall === 0 || payload.why.trim().length >= 12,
        hint: sameCall === 0 ? "Nobody has made this call yet" : `${sameCall} ${sameCall === 1 ? "fan has" : "fans have"} made this call: your reason sets you apart`,
      },
    ];
    if (parent) {
      const differs = !same(parent.option, option) || (payload.why.trim() !== "" && !same(parent.why, payload.why));
      checks.push({ label: "Remix", ok: differs, hint: differs ? "Different from the original" : "Change the pick or write a new reason" });
    }
    return { score: Math.round((checks.filter((c) => c.ok).length / checks.length) * 100), checks };
  },
});
