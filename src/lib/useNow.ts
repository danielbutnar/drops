"use client";

import { useSyncExternalStore } from "react";

type Slot = { subs: Set<() => void>; timer: number };
const slots = new Map<number, Slot>();
const values = new Map<number, number>();

function subscribe(intervalMs: number, callback: () => void): () => void {
  let slot = slots.get(intervalMs);
  if (!slot) {
    const created: Slot = { subs: new Set(), timer: 0 };
    // Only seed the value when missing: re-seeding on resubscribe changes the snapshot and
    // makes React re-render → resubscribe → loop ("Maximum update depth exceeded").
    if (!values.has(intervalMs)) values.set(intervalMs, Date.now());
    created.timer = window.setInterval(() => {
      values.set(intervalMs, Date.now());
      for (const fn of created.subs) fn();
    }, intervalMs);
    slots.set(intervalMs, created);
    slot = created;
  }
  slot.subs.add(callback);
  const current = slot;
  return () => {
    current.subs.delete(callback);
    if (current.subs.size === 0) {
      window.clearInterval(current.timer);
      slots.delete(intervalMs);
    }
  };
}

function snapshot(intervalMs: number): number {
  let value = values.get(intervalMs);
  if (value === undefined) {
    value = Date.now();
    values.set(intervalMs, value);
  }
  return value;
}

/**
 * A shared ticking clock. Returns null on the server and during hydration, so nothing
 * time-dependent is prerendered (Cache Components forbids reading the clock in a shell) and
 * countdowns show "–" until the first tick. Never call Date.now() in render; use this.
 */
// Stable subscribe/snapshot functions per interval, so React never resubscribes on re-render.
const subscribers = new Map<number, (cb: () => void) => () => void>();
const snapshots = new Map<number, () => number>();
const serverSnapshot = () => null;

export function useNow(intervalMs = 1000): number | null {
  let sub = subscribers.get(intervalMs);
  if (!sub) {
    sub = (cb: () => void) => subscribe(intervalMs, cb);
    subscribers.set(intervalMs, sub);
  }
  let snap = snapshots.get(intervalMs);
  if (!snap) {
    snap = () => snapshot(intervalMs);
    snapshots.set(intervalMs, snap);
  }
  return useSyncExternalStore(sub, snap, serverSnapshot);
}
