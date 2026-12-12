/**
 * Fills a credit template's placeholders: `@handle` is the viewer ("@you" when signed out);
 * `@parent` and `@root` are the remixed entry's author and the chain's first author. Clauses
 * whose placeholders (also `@chain`, everyone before you in the remix chain) cannot be filled (a new entry has no parent) are dropped.
 */
export function fillHandle(text: string, handle: string | null | undefined, chain?: { parent?: string | null; root?: string | null }): string {
  let out = text.replace(/@handle\b/g, handle ? `@${handle}` : "@you");
  if (chain?.parent) out = out.replace(/@parent\b/g, `@${chain.parent}`);
  if (chain?.root) out = out.replace(/@root\b/g, `@${chain.root}`);
  const people = [chain?.parent, chain?.root].filter((h, i, all): h is string => !!h && all.indexOf(h) === i);
  if (people.length) out = out.replace(/@chain\b/g, people.map((h) => `@${h}`).join(" and "));
  out = out.replace(/\s*\([^()]*@(?:parent|root|chain)\b[^()]*\)/g, "");
  out = out.replace(/\s*[,;·]?\s*[^,;·()]*@(?:parent|root|chain)\b[^,;·()]*/g, "");
  return out.replace(/\s{2,}/g, " ").trim();
}
