"use client";

import { Camera, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Spinner } from "@/components/auth/ui";
import { Avatar } from "@/components/ui/Bits";
import { removePhoto, squarePhoto, uploadPhoto } from "@/lib/auth/photo";
import { friendlyError } from "@/lib/errors";
import type { AvatarParams } from "@/lib/types";

/**
 * Add, change or remove your profile photo (Edit profile, onboarding). The photo is cropped to a
 * square here, checked by AI on the server and only then stored; `onChange` gets the new avatar.
 */
export function PhotoPicker({ name, avatar, kind, size = 96, onChange, label = "Add a photo" }: {
  name: string; avatar: AvatarParams | null; kind?: string | null; size?: number;
  onChange: (avatar: AvatarParams) => void; label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hasPhoto = typeof avatar?.photo === "string";

  const onPick = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy("upload");
    setError(null);
    try {
      const photo = await uploadPhoto(await squarePhoto(file));
      onChange({ ...(avatar ?? {}), photo });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  };
  const onRemove = async () => {
    if (busy) return;
    setBusy("remove");
    setError(null);
    try {
      await removePhoto();
      const rest = { ...(avatar ?? {}) };
      delete rest.photo;
      onChange(rest);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3" data-testid="photo-picker">
      <div className="relative">
        <Avatar name={name} avatar={avatar} kind={kind} size={size} className="shadow-art" />
        {busy === "upload" ? (
          <span className="absolute inset-0 flex items-center justify-center rounded-pill bg-paper/60" aria-live="polite">
            <Spinner /><span className="sr-only">Checking your photo</span>
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => input.current?.click()} disabled={busy !== null} data-testid="photo-pick"
          className="inline-flex h-11 items-center gap-2 rounded-pill bg-surface px-4 text-label text-ink shadow-1 disabled:text-ink-2">
          <Camera size={18} strokeWidth={1.75} aria-hidden />{busy === "upload" ? "Checking…" : hasPhoto ? "Change photo" : label}
        </button>
        {hasPhoto ? (
          <button type="button" onClick={() => void onRemove()} disabled={busy !== null} aria-label="Remove photo" data-testid="photo-remove"
            className="inline-flex h-11 w-11 items-center justify-center rounded-pill text-ink-2 disabled:opacity-50">
            <Trash2 size={18} strokeWidth={1.75} aria-hidden />
          </button>
        ) : null}
      </div>
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden data-testid="photo-input"
        onChange={(e) => void onPick(e.target.files?.[0])} />
      {error ? <p role="alert" className="max-w-72 text-center text-caption text-amber" data-testid="photo-error">{error}</p> : null}
    </div>
  );
}
