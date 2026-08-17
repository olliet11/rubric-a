/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // light product chrome
        page: '#F4F6F8',
        surface: '#FFFFFF',
        raised: '#FAFBFC',
        edge: '#EEF1F3',
        edgestrong: '#E3E8EC',
        ink: '#152530',
        sub: '#4C5C68',
        muted: '#79858F',
        // green is the action colour; soft/ink are the tinted-pill pair
        accent: '#6EBE44',
        accentsoft: '#ECF7E7',
        accentink: '#528F31',
        // annotation-state hues — shared by charts, pills and canvas overlays
        series: '#4C9AC9',
        seriessoft: '#E8F2F8',
        seriesink: '#377FAC',
        violet: '#6B4FD8',
        violetsoft: '#EDEAFA',
        good: '#6EBE44',
        warn: '#A3660C',
        warnsoft: '#F4ECE1',
        serious: '#E0783F',
        critical: '#CE3E3E',
        criticalsoft: '#FAECEC',
        // the editor keeps a dark canvas so media and overlays stay legible
        canvas: '#18242C',
        canvasraised: '#1F2E38',
        canvasedge: '#2C3E4A',
      },
      borderRadius: {
        lg: '8px',
        xl: '10px',
      },
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Inter', 'sans-serif'],
        mono: ['ui-monospace', 'SF Mono', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
}
