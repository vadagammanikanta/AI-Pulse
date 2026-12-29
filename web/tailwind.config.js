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
        canvas: {
          light: "#F7F8FC",
          dark: "#10132A",
        },
        ink: "#14162B",
        indigoPulse: "#4338F5",
        coralSignal: "#FF5A4E",
        brand: {
          50: "#EEF0FF",
          100: "#E0E2FF",
          500: "#4338F5",
          600: "#372CD9",
          700: "#2B21B8",
          900: "#10132A",
        },
      },
    },
  },
  plugins: [],
};
