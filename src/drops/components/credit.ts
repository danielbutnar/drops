/**
 * Fills a credit template's placeholders: `@handle` is the viewer ("@you" when signed out);
 * `@parent` and `@root` are the remixed entry's author and the chain's first author. Clauses
 * whose placeholders cannot be filled (a new entry has no parent) are dropped.
 */
export function fillHandle(text: string, handle: string | null | undefined, chain?: { parent?: string | null; root?: string | null }): string {
  let out = text.replace(/@handle\b/g, handle ? `@${handle}` : "@you");
  if (chain?.parent) out = out.replace(/@parent\b/g, `@${chain.parent}`);
  if (chain?.root) out = out.replace(/@root\b/g, `@${chain.root}`);
  out = out.replace(/\s*\([^()]*@(?:parent|root)\b[^()]*\)/g, "");
  out = out.replace(/\s*[,;·]?\s*[^,;·()]*@(?:parent|root)\b[^,;·()]*/g, "");
  return out.replace(/\s{2,}/g, " ").trim();
}
