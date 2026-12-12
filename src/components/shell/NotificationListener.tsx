"use client";

import { useNotificationChannel } from "@/lib/realtime/useNotificationChannel";

/**
 * Mounts the signed-in user's private notification channel. Lives in the app shell only:
 * /live and /stage hold no per-user realtime connection (they poll the cached state).
 */
export function NotificationListener() {
  useNotificationChannel();
  return null;
}
