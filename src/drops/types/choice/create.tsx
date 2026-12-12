"use client";

/** The `choice` creator (make the call, say why) and the owner's config editor. */
import clsx from "clsx";
import { Check, Plus, X } from "lucide-react";
import { useState } from "react";
import { FieldLabel, fieldClass } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { WHY_MAX, allOptions, findOption, splitOption, type ChoiceConfig, type ChoiceEntry } from "./model";

export function Create({ drop, value, onChange, parent }: CreateProps<ChoiceConfig, ChoiceEntry>) {
  const config = drop.config;
  const options = allOptions(config);
  const [custom, setCustom] = useState(() => (value.option_label && !findOption(config, value.option_label) ? value.option_label : ""));
  const len = value.why.trim().length;
  return (
    <div className="flex flex-col gap-5">
      <section aria-label="The call" className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1">
        <div className="flex flex-wrap items-center gap-2">
          {config.event ? <span className="rounded-tag bg-ink px-2 py-1 font-display text-[0.8125rem] uppercase leading-4 tracking-[0.04em] text-paper">{config.event}</span> : null}
          <span className="font-mono text-mono uppercase text-ink-2">{config.moment}</span>
        </div>
        <span className="text-micro uppercase text-volt">Make the call</span>
        <div role="radiogroup" aria-label="Options" className="flex flex-col gap-2">
          {options.map((o) => {
            const on = value.option_label !== "" && value.option_label === o.label;
            const { act, song } = splitOption(o.label);
            return (
              <button key={o.id} type="button" role="radio" aria-checked={on} data-testid="choice-option"
                onClick={() => { setCustom(""); onChange({ ...value, option_id: o.id, option_label: o.label, fan_added: false }); }}
                className={clsx("relative flex min-h-14 flex-col items-start justify-center rounded-field px-4 py-2.5 pr-10 text-left transition-[background-color,box-shadow] duration-[180ms]",
                  on ? "bg-raised shadow-ring-volt" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                {act ? <span className="font-mono text-[0.75rem] uppercase leading-4 tracking-[0.08em] text-ink-2">{act}</span> : null}
                <span className="font-display text-[1.25rem] uppercase leading-6">{song}</span>
                {o.added_by ? <span className="text-caption text-ink-2">Added by a fan</span> : null}
                {on ? <Check aria-hidden size={20} strokeWidth={3} className="absolute right-3 top-1/2 -translate-y-1/2 text-volt" /> : null}
              </button>
            );
          })}
        </div>
        {config.fans_may_add > 0 ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-caption text-ink-2">Or add your own{config.options_rule ? ` (${config.options_rule})` : ""}</span>
            <input value={custom} maxLength={80} data-testid="choice-custom"
              onChange={(e) => { setCustom(e.target.value); onChange({ ...value, option_id: "", option_label: e.target.value, fan_added: e.target.value.trim() !== "" }); }}
              className={clsx(fieldClass, "h-12 text-body")} />
          </label>
        ) : null}
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center justify-between">
            <span className="text-micro uppercase text-volt">Why this one?</span>
            <span className={clsx("nums font-mono text-mono", len > WHY_MAX ? "text-warn" : "text-ink-2")}>{len}/{WHY_MAX}</span>
          </span>
          <textarea value={value.why} rows={2} maxLength={WHY_MAX + 20} data-testid="choice-why"
            onChange={(e) => onChange({ ...value, why: e.target.value })}
            placeholder={parent ? "Your own reason for the call" : "The moment you want, in one line"}
            className={clsx(fieldClass, "resize-none py-3 text-body shadow-ring-volt")} />
        </label>
      </section>
    </div>
  );
}

export function ConfigEditor({ value, onChange }: ConfigEditorProps<ChoiceConfig>) {
  const v: ChoiceConfig = { ...value, options: value.options ?? [], fan_added_options: value.fan_added_options ?? [] };
  const set = (patch: Partial<ChoiceConfig>) => onChange({ ...v, ...patch });
  const [label, setLabel] = useState("");
  const add = () => {
    const l = label.trim();
    if (l !== "" && v.options.length < 10 && !v.options.some((o) => o.label === l)) set({ options: [...v.options, { id: `o${Date.now().toString(36)}`, label: l }] });
    setLabel("");
  };
  return (
    <div className="flex flex-col gap-4" data-testid="choice-config">
      <FieldLabel label="Event (e.g. NYE party, Saturday show)">
        <input value={v.event ?? ""} maxLength={100} onChange={(e) => set({ event: e.target.value })} data-testid="choice-config-event" className={clsx(fieldClass, "h-12 text-body")} />
      </FieldLabel>
      <FieldLabel label="The moment (e.g. 23:56, the song before the countdown)">
        <input value={v.moment ?? ""} maxLength={120} onChange={(e) => set({ moment: e.target.value })} data-testid="choice-config-subject" className={clsx(fieldClass, "h-12 text-body")} />
      </FieldLabel>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">Options (2 to 10)</span>
        {v.options.map((o) => (
          <div key={o.id} className="flex items-center gap-2">
            <input value={o.label} maxLength={80} aria-label="Option" data-testid="choice-config-option"
              onChange={(e) => set({ options: v.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })}
              className={clsx(fieldClass, "h-12 min-w-0 flex-1 text-body")} />
            {v.options.length > 2 ? (
              <button type="button" aria-label={`Remove ${o.label}`} onClick={() => set({ options: v.options.filter((x) => x.id !== o.id) })}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-sunken"><X size={18} aria-hidden /></button>
            ) : null}
          </div>
        ))}
        <div className="flex gap-2">
          <input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            aria-label="New option" className={clsx(fieldClass, "h-12 min-w-0 flex-1 text-body")} />
          <button type="button" onClick={add} className="inline-flex h-12 items-center gap-1.5 rounded-pill bg-sunken px-4 text-chip"><Plus size={16} aria-hidden /> Add</button>
        </div>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-body">
        <input type="checkbox" checked={v.fans_may_add > 0} onChange={(e) => set({ fans_may_add: e.target.checked ? 1 : 0 })} className="h-5 w-5 accent-[var(--volt)]" />
        Fans may add one option of their own
      </label>
    </div>
  );
}
