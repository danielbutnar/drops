/** Fills the `@handle` placeholder of a credit template with the viewer's handle ("@you" when signed out). */
export function fillHandle(text: string, handle: string | null | undefined): string {
  return text.replace(/@handle\b/g, handle ? `@${handle}` : "@you");
}
