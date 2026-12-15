import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--drs-canvas) / <alpha-value>)",
        "canvas-subtle": "rgb(var(--drs-canvas-subtle) / <alpha-value>)",
        "border-light": "rgb(var(--drs-border-light) / <alpha-value>)",
        "border-faint": "rgb(var(--drs-border-faint) / <alpha-value>)",
        charcoal: "rgb(var(--drs-charcoal) / <alpha-value>)",
        "charcoal-muted": "rgb(var(--drs-charcoal-muted) / <alpha-value>)",
        "charcoal-faint": "rgb(var(--drs-charcoal-faint) / <alpha-value>)",
        // Deep Blue & Red Corporate Theme
        "purple-brand": "rgb(var(--drs-purple-brand) / <alpha-value>)",
        "purple-deep": "rgb(var(--drs-purple-deep) / <alpha-value>)",
        "purple-soft": "rgb(var(--drs-purple-soft) / <alpha-value>)",
        "green-stat": "#16A34A",
        "amber-stat": "#D97706",
        "red-stat": "#CC0000",
        "blue-stat": "#2563EB",
      },
      fontFamily: {
        display: ["var(--font-dm-serif)"],
        body: ["var(--font-outfit)"],
      },
      borderRadius: {
        xl: "0.75rem",
        "2xl": "1rem",
      },
    },
  },
  plugins: [],
};
export default config;

