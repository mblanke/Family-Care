import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        // Liquid metal, senior-first: Atkinson Hyperlegible body, Sora display.
        sans: ['"Atkinson Hyperlegible"', "system-ui", "Segoe UI", "sans-serif"],
        display: ["Sora", '"Atkinson Hyperlegible"', "system-ui", "sans-serif"],
      },
      fontSize: {
        // Large by design; scales with the rem-based .text-large toggle.
        // Small labels keep a readable floor when compact mode shrinks the rem scale.
        xs: ["max(12px, 0.75rem)", { lineHeight: "1.4" }],
        sm: ["max(13px, 0.875rem)", { lineHeight: "1.45" }],
        base: ["1.375rem", { lineHeight: "1.5" }], // 22px
        // Display sizes clamp on narrow phones so Large text at 390px can't push the page sideways.
        big: ["clamp(1.5rem, 1rem + 3vw, 1.875rem)", { lineHeight: "1.4" }], // 30px max
        title: ["2rem", { lineHeight: "1.3" }], // 32px
        huge: ["clamp(1.75rem, 1rem + 4vw, 3rem)", { lineHeight: "1.2" }], // 48px max (page/dashboard headings)
      },
      colors: {
        // shadcn HSL token system (Bright Care palette) — see index.css :root.
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",

        // Domain tokens (kept from the original design system).
        ink: "hsl(var(--foreground))",
        paper: "hsl(var(--card))",
        brand: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        highlight: { DEFAULT: "hsl(var(--highlight))", foreground: "hsl(var(--highlight-foreground))" },
        confirm: { DEFAULT: "hsl(var(--confirm))", foreground: "hsl(var(--confirm-foreground))" },
        danger: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        dad: "hsl(var(--dad))",
        mom: "hsl(var(--mom))",

        // Daylight Board domain tints (bg / border / ink triplets, see index.css).
        tint: {
          appt: "hsl(var(--tint-appt))",
          "appt-border": "hsl(var(--tint-appt-border))",
          "appt-ink": "hsl(var(--tint-appt-ink))",
          med: "hsl(var(--tint-med))",
          "med-border": "hsl(var(--tint-med-border))",
          "med-ink": "hsl(var(--tint-med-ink))",
          bill: "hsl(var(--tint-bill))",
          "bill-border": "hsl(var(--tint-bill-border))",
          "bill-ink": "hsl(var(--tint-bill-ink))",
          fete: "hsl(var(--tint-fete))",
          "fete-border": "hsl(var(--tint-fete-border))",
          "fete-ink": "hsl(var(--tint-fete-ink))",
          note: "hsl(var(--tint-note))",
          "note-border": "hsl(var(--tint-note-border))",
          "note-ink": "hsl(var(--tint-note-ink))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 4px)",
        sm: "calc(var(--radius) - 8px)",
        "2xl": "calc(var(--radius) + 6px)",
        "3xl": "calc(var(--radius) + 14px)",
        pill: "999px",
        card: "28px",
        square: "20px",
      },
      boxShadow: {
        // Soft, bright elevation scale (no harsh dark shadows).
        card: "inset 0 1px 0 rgba(255,255,255,.95), 0 14px 34px rgba(15,23,32,.10)",
        lift: "inset 0 1px 0 rgba(255,255,255,.95), 0 14px 34px rgba(15,23,32,.10)",
        chrome: "inset 0 1px 0 rgba(255,255,255,.95), inset 0 -1px 0 rgba(15,23,32,.10), 0 4px 12px rgba(15,23,32,.10)",
        dialog: "inset 0 1px 0 rgba(255,255,255,1), 0 40px 90px rgba(15,23,32,.35)",
        focus: "0 0 0 4px hsl(var(--ring) / 0.30)",
      },
      minWidth: { touch: "var(--touch)" },   // 64px, or 46px in compact mode (index.css)
      minHeight: { touch: "var(--touch)" },
      spacing: { touch: "12px" },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [animate],
} satisfies Config;
