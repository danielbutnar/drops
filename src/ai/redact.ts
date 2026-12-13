/**
 * What leaves for Claude is only the words people wrote for the Drop, never who wrote them:
 * no user ids, handles, emails, cities or links. Callers pass text only; this removes the
 * identifiers people sometimes type into the text itself. Pure, so scripts/test-ai.mjs tests it.
 */
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s]+/giu;
const IBAN = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}\b/gu;
// 7+ digits, optionally grouped with spaces, dots, dashes or brackets (phones, cards, CNP).
const LONG_NUMBER = /\+?\d(?:[\s.\-()]*\d){6,}/gu;
const HANDLE = /(^|[^\p{L}\p{N}_])@[\p{L}\p{N}_.-]{2,}/gu;

export function redact(text: string, maxLength = 600): string {
  return text
    .replace(EMAIL, "[email]")
    .replace(URL_RE, "[link]")
    .replace(IBAN, "[number]")
    .replace(LONG_NUMBER, "[number]")
    .replace(HANDLE, "$1@someone")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/** Lower case, single spaces: the form the database compares (moderation_status). */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * True when a redacted text holds nothing but the placeholders redact() leaves ("[link]",
 * "[email]", "[number]", "@someone") or the "a fan" a mention becomes: no words for a model to
 * judge. Such a text is never sent or cached; one cached guess on a bare "[link]" once held every
 * proof link in the app (13 Dec: Make it real with the winner's link was held as spam).
 */
export function nothingToJudge(redactedText: string): boolean {
  return redactedText
    .replace(/\[(?:link|email|number)\]|@someone|\ba fan\b/giu, "")
    .replace(/[\p{P}\p{S}\s]/gu, "") === "";
}
