import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef4ff',
          100: '#dde8ff',
          200: '#bbd0ff',
          300: '#8eaeff',
          400: '#5b85ff',
          500: '#3a62f5',
          600: '#2547d8',
          700: '#1f39b0',
          800: '#1d328c',
          900: '#1d2f6e',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
} satisfies Config;
