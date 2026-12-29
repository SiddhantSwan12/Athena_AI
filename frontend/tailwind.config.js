const channel = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./src/**/*.{js,jsx,ts,tsx}", "./public/index.html"],
  theme: {
    extend: {
      // Every colour is a CSS variable, so the two themes live in index.css alone.
      colors: {
        void: channel("void"),
        paper: channel("paper"),
        surface: channel("surface"),
        border: channel("border"),
        muted: channel("muted"),
        primary: channel("primary"),
        secondary: channel("secondary"),
        tertiary: channel("tertiary"),
        brand: { DEFAULT: channel("brand"), ink: channel("brand-ink") },
      },
      fontFamily: {
        sans: ["'Schibsted Grotesk'", "system-ui", "sans-serif"],
        serif: ["'Source Serif 4'", "Georgia", "serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
