import "server-only";

import { randomBytes, randomInt } from "node:crypto";
import { z } from "zod";

export const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,23}$/;
export const handleSchema = z.string().trim().toLowerCase().regex(HANDLE_RE);
export const joinedViaSchema = z
  .string()
  .regex(/^(drop|entry|share):[0-9a-f-]{36}$/)
  .optional()
  .nullable();

const ADJECTIVES = [
  "coral", "amber", "velvet", "neon", "lunar", "solar", "misty", "golden", "silver", "cobalt",
  "indigo", "mellow", "vivid", "quiet", "wild", "lucky", "sunny", "stormy", "frosty", "dusty",
  "cosmic", "electric", "gentle", "brave", "swift", "bright", "hazel", "ivory", "jade", "ruby",
];
const ANIMALS = [
  "fox", "otter", "lynx", "heron", "wolf", "owl", "hare", "finch", "panda", "tiger", "koala",
  "raven", "swan", "bison", "gecko", "moth", "orca", "stork", "crane", "badger", "falcon",
  "marten", "robin", "seal", "wren", "ibis", "puma", "dove", "lark", "newt",
];

/** e.g. "coral-fox-27": readable on a projector, unique enough to retry on a clash. */
export function generateGuestHandle(): string {
  const a = ADJECTIVES[randomInt(ADJECTIVES.length)];
  const b = ANIMALS[randomInt(ANIMALS.length)];
  return `${a}-${b}-${randomInt(10, 9999)}`;
}

export function displayNameFromHandle(handle: string): string {
  return handle
    .split(/[-_]/)
    .filter((part) => part !== "" && !/^\d+$/.test(part))
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ") || handle;
}

export function randomPassword(): string {
  return randomBytes(24).toString("base64url");
}

export function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
