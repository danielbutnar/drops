"use client";

import clsx from "clsx";
import { useState } from "react";
import { Avatar } from "@/components/ui/Bits";
import { pickerSeeds, type FaceSet } from "@/components/ui/avatarArt";

const SETS: { value: FaceSet; label: string }[] = [
  { value: "man", label: "Man" },
  { value: "woman", label: "Woman" },
  { value: "any", label: "Any" },
];

/**
 * "Faces for you: Man · Woman · Any" over six illustrated faces (Daniel 13 Dec). The chip only
 * filters the six on screen: it is kept in this component's state and never stored or sent; the
 * chosen face's seed is all the profile keeps. Switching re-rolls the six in place; the face you
 * picked stays picked until you tap another.
 */
export function FacePicker({ handle, name, value, onChange, testId }: {
  handle: string; name: string; value: string; onChange: (seed: string) => void; testId?: string;
}) {
  const [set, setSet] = useState<FaceSet>("any");
  const seeds = pickerSeeds(handle, set);
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div role="radiogroup" aria-label="Faces for you" className="flex items-center gap-2">
        <span className="text-caption text-ink-2">Faces for you:</span>
        {SETS.map((s) => (
          <button key={s.value} type="button" role="radio" aria-checked={set === s.value} onClick={() => setSet(s.value)}
            data-testid={`face-set-${s.value}`}
            className={clsx("flex h-11 items-center rounded-pill px-3.5 text-label font-semibold transition-colors duration-[120ms]",
              set === s.value ? "bg-ink text-paper" : "text-ink-2 shadow-[inset_0_0_0_1.5px_var(--line-2)]")}>
            {s.label}
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Pick a face" className="grid grid-cols-6 gap-2">
        {seeds.map((seed, i) => (
          <button key={seed} type="button" role="radio" aria-checked={value === seed} aria-label={`Face ${i + 1}`} onClick={() => onChange(seed)}
            data-testid={testId} className={clsx("flex h-12 w-12 items-center justify-center rounded-pill transition-shadow duration-[120ms]", value === seed && "shadow-[0_0_0_2px_var(--ink)]")}>
            <Avatar name={name || handle} avatar={{ seed }} size={42} />
          </button>
        ))}
      </div>
    </div>
  );
}
