"use client";

/** "Run your Drop" → Sound: the owner changes the Drop's sound later (set_drop_sound). */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import { getSupabase } from "@/lib/supabase/browser";
import { chosenSound, suggestMood, type DropSound } from "./model";
import { SoundPicker, soundSummary } from "./SoundPicker";

type RunDrop = { id: string; type: string; title: string; brief: string; config: unknown; cover?: unknown; tags?: unknown };

export function RunSound({ drop }: { drop: RunDrop }) {
  const queryClient = useQueryClient();
  const { toast, toastError } = useToast();
  const saved = chosenSound(drop.config);
  const suggested = suggestMood({ type: drop.type, title: drop.title, brief: drop.brief, tags: drop.tags, palette: (drop.cover as { palette?: unknown } | null)?.palette });
  const save = useMutation({
    mutationFn: async (sound: DropSound | null) => {
      const rpc = (getSupabase() as unknown as { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: unknown }> }).rpc;
      const { error } = await rpc.call(getSupabase(), "set_drop_sound", { p_drop_id: drop.id, p_sound: sound });
      if (error) throw error;
      return sound;
    },
    onSuccess: (sound) => {
      toast(`Sound: ${soundSummary(sound, suggested)}. The feed plays it now.`);
      void queryClient.invalidateQueries({ queryKey: ["drop", drop.id] });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
    onError: toastError,
  });
  return (
    <div data-testid="run-sound" className="flex flex-col gap-2 border-t border-line pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-micro uppercase text-ink-2">Sound</h3>
        <span className="text-caption text-ink-3" data-testid="run-sound-now">{soundSummary(saved, suggested)}</span>
      </div>
      <SoundPicker value={saved === undefined ? undefined : saved} suggested={suggested} disabled={save.isPending}
        onChange={(sound) => save.mutate(sound)} testId="run-sound-picker" />
    </div>
  );
}
