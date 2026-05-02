/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans", "system-ui", "sans-serif"],
        display: ["Outfit", "system-ui", "sans-serif"],
      },
      colors: {
        surface: {
          50: "#fafbfc",
          100: "#f1f5f9",
          200: "#e2e8f0",
          950: "#0a0c10",
          900: "#0f1218",
          800: "#161b24",
          700: "#1e2533",
        },
        accent: {
          DEFAULT: "#0d9488",
          soft: "#ccfbf1",
          muted: "#0f766e",
        },
        danger: "#dc2626",
        warn: "#d97706",
      },
      boxShadow: {
        glow: "0 0 40px -10px rgba(13, 148, 136, 0.2)",
        card: "0 1px 2px rgba(15, 23, 42, 0.06), 0 4px 16px rgba(15, 23, 42, 0.04)",
      },
    },
  },
  plugins: [],
};
