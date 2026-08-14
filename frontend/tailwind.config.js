/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        page: '#0d0d0d',
        surface: '#1a1a19',
        raised: '#232322',
        edge: '#2c2c2a',
        ink: '#ffffff',
        sub: '#c3c2b7',
        muted: '#898781',
        accent: '#7C5CFF',
        series: '#3987e5',
        good: '#0ca30c',
        warn: '#fab219',
        serious: '#ec835a',
        critical: '#d03b3b',
      },
    },
  },
  plugins: [],
}
