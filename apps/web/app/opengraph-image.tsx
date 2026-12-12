import { ImageResponse } from "next/og";

// Share card: black, the mark, and the line in the display style. Uses the renderer's built-in font (no font download).
export const alt = "Reclaim: your storage deposit is yours.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0b0b0b", color: "#ffffff", padding: 80 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg viewBox="0 0 32 32" width="72" height="72">
            <path d="M17 5H5v22h22V15" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="square" />
            <rect x="20" y="3" width="9" height="9" fill="#ffffff" />
          </svg>
          <span style={{ fontSize: 56, fontWeight: 800, letterSpacing: "-0.04em" }}>reclaim</span>
        </div>
        <div style={{ display: "flex", fontSize: 92, fontWeight: 800, letterSpacing: "-0.035em", lineHeight: 1.02, maxWidth: 980 }}>Your storage deposit is yours.</div>
        <div style={{ display: "flex", fontSize: 26, color: "#8e8e8a", fontFamily: "monospace" }}>Scan · Protect · Reclaim · Guard</div>
      </div>
    ),
    { ...size },
  );
}
