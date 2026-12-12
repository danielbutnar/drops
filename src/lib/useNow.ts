"use client";

import { useCallback, useSyncExternalStore } from "react";

type Slot = { subs: Set<() => void>; timer: number };
const slots = new Map<number, Slot>();
const values = new Map<number, number>();

function subscribe(intervalMs: number, callback: () => void): () => void {
  let slot = slots.get(intervalMs);
  if (!slot) {
    const created: Slot = { subs: new Set(), timer: 0 };
    values.set(intervalMs, Date.now());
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
export function useNow(intervalMs = 1000): number | null {
  // A stable subscribe: a new function each render makes React resubscribe every render, and a
  // lone subscriber then recreates its slot, refreshes the clock and re-renders forever.
  const sub = useCallback((cb: () => void) => subscribe(intervalMs, cb), [intervalMs]);
  const get = useCallback(() => snapshot(intervalMs), [intervalMs]);
  return useSyncExternalStore(sub, get, () => null);
}
