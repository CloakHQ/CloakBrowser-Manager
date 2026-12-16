import type { Config } from "tailwindcss";

// Every colour points at a CSS custom property defined per theme in
// src/styles/globals.css (light / dark / poster). Components therefore never
// carry a hard-coded palette value, and switching data-theme repaints the app.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        surface: {
          0: "var(--bg)",
          1: "var(--bg-sidebar)",
          2: "var(--panel)",
          3: "var(--panel-2)",
          4: "var(--row-hover)",
        },
        border: {
          DEFAULT: "var(--border)",
          hover: "var(--border-strong)",
          soft: "var(--border-soft)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-2)",
          soft: "var(--accent-soft)",
        },
        ink: {
          DEFAULT: "var(--text)",
          2: "var(--text-2)",
          dim: "var(--text-dim)",
          muted: "var(--text-muted)",
          faint: "var(--text-faint)",
        },
        onaccent: "var(--on-accent)",
        ok: "var(--ok)",
        warn: "var(--warn)",
        err: "var(--err)",
        info: "var(--info)",
        highlight: "var(--highlight)",
      },
      borderRadius: {
        sm: "var(--r-sm)",
        DEFAULT: "var(--r)",
        md: "var(--r-md)",
        lg: "var(--r-lg)",
        xl: "var(--r-lg)",
        "2xl": "var(--r-lg)",
        full: "9999px",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
        display: ["var(--font-display)"],
      },
    },
  },
  plugins: [],
} satisfies Config;