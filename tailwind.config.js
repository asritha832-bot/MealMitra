/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f1f8f4',
          100: '#dceee4',
          200: '#badcc9',
          300: '#8bc3a6',
          400: '#57a27d',
          500: '#33835d',
          600: '#226847',
          700: '#1a5339',
          800: '#16422f',
          900: '#123627',
          950: '#091f16',
        },
        surface: {
          base: '#f6f8f6',
          card: '#ffffff',
          subtle: '#eef2ef',
          border: '#dbe4dd',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
