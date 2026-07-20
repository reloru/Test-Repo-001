/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Assistant brand color, used for the mic button and accents.
        accent: {
          DEFAULT: "#6d5ef2",
          dark: "#5646e8",
          light: "#8f84f6",
        },
      },
    },
  },
  plugins: [],
};
