/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-space-grotesk)", "system-ui", "sans-serif"],
      },
      colors: {
        darkBg: "#06140F",
        darkSurface: "#0D2119",
        darkText: "#E6F4EC",
        darkAccent: "#2EE6A6",
        urgent: "#FF5C6C",
        lightBg: "#F6F8FB",
        lightText: "#172033",
        lightAccent: "#1F5EFF",
      },
    },
  },
  plugins: [],
};
