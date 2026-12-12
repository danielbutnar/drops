"use client";

/** Last-resort boundary (replaces the root layout, so it carries its own minimal styles). */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: "#050507", color: "#F6F6F1", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
        <div style={{ maxWidth: 360, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px", fontFamily: "Impact, 'Arial Narrow', sans-serif", textTransform: "uppercase" }}>Drops hit a snag</h1>
          <p style={{ margin: "0 0 16px", color: "#ABABB8" }}>Nothing you made is lost. Reload to carry on.</p>
          <button type="button" onClick={reset} style={{ height: 56, padding: "0 24px", borderRadius: 999, border: 0, background: "#F4F1EA", color: "#0B0B0D", fontWeight: 700, fontSize: 16 }}>
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
