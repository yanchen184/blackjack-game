/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: '#081812',
        felt: { DEFAULT: '#02391f', dark: '#012a16', deep: '#00110f' },
      },
    },
  },
  plugins: [],
}
