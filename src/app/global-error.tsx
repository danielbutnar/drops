"use client";

/** Last-resort boundary (replaces the root layout, so it carries its own minimal styles). */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F6F1E9", color: "#1C1815", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <div style={{ maxWidth: 360, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px", fontFamily: "ui-serif, Georgia, serif" }}>Drops hit a snag</h1>
          <p style={{ margin: "0 0 16px", color: "#5C5349" }}>Nothing you made is lost. Reload to carry on.</p>
          <button type="button" onClick={reset} style={{ height: 56, padding: "0 24px", borderRadius: 999, border: 0, background: "#1C1815", color: "#FFFCF7", fontWeight: 600, fontSize: 16 }}>
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
