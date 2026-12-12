import type { Config } from "tailwindcss";

// Every colour, font and radius maps to a token in packages/ui/src/tokens.css.
// The default palette is replaced on purpose: there is no way to write a hex value or a "blue-500" here.
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "../../packages/ui/src/**/*.{ts,tsx}"],
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      black: "var(--black)",
      coal: "var(--coal)",
      smoke: "var(--smoke)",
      ash: "var(--ash)",
      "ash-light": "var(--ash-light)",
      "ash-pale": "var(--ash-pale)",
      white: "var(--white)",
      // tone roles: resolve to the right grey on black or on white
      fg: "var(--fg)",
      body: "var(--body)",
      dim: "var(--dim)",
      muted: "var(--muted)",
      line: "var(--line)",
      raise: "var(--raise)",
      bg: "var(--bg)",
    },
    fontFamily: {
      sans: "var(--sans)",
      mono: "var(--mono)",
    },
    borderRadius: {
      none: "0",
      DEFAULT: "var(--radius)",
      full: "9999px",
    },
    extend: {
      fontSize: {
        display: ["clamp(40px, 6vw, 72px)", { lineHeight: "1.02", letterSpacing: "-0.035em", fontWeight: "800" }],
        h2: ["clamp(30px, 3.6vw, 40px)", { lineHeight: "1.05", letterSpacing: "-0.035em", fontWeight: "800" }],
        h3: ["20px", { lineHeight: "1.25", letterSpacing: "-0.01em", fontWeight: "700" }],
        lead: ["19px", { lineHeight: "1.5" }],
        body: ["17px", { lineHeight: "1.55" }],
        ui: ["15px", { lineHeight: "1.5" }],
        mono: ["14px", { lineHeight: "1.55" }],
        "mono-sm": ["13px", { lineHeight: "1.55" }],
        micro: ["11px", { lineHeight: "1.4", letterSpacing: "0.08em", fontWeight: "500" }],
      },
      maxWidth: {
        page: "1120px",
        read: "680px",
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
};
export default config;
