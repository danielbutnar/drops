/**
 * "Add to your calendar" for the moment a Drop closes: an .ics file and a Google Calendar link.
 * The user's own calendar does the reminding (by email too, if their calendar is set up to).
 */
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

export type CalendarEvent = { uid: string; title: string; startsAt: string; url: string; details: string };

const END_MS = 15 * 60_000;

export function icsOf(e: CalendarEvent): string {
  const start = Date.parse(e.startsAt);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Drops//Reminder//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:${e.uid}@drops`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + END_MS)}`,
    `SUMMARY:${esc(`${e.title} ends on Drops`)}`, `DESCRIPTION:${esc(`${e.details}\n${e.url}`)}`, `URL:${e.url}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(`${e.title} ends in 15 minutes`)}`, "TRIGGER:-PT15M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ];
  return `${lines.join("\r\n")}\r\n`;
}

export function googleCalendarUrl(e: CalendarEvent): string {
  const start = Date.parse(e.startsAt);
  const q = new URLSearchParams({ action: "TEMPLATE", text: `${e.title} ends on Drops`, dates: `${stamp(start)}/${stamp(start + END_MS)}`, details: `${e.details}\n${e.url}`, location: e.url });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}
