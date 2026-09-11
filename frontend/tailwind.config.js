/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      colors: {
        // Charcoal Canvas System
        ch: {
          canvas:       '#0B0B0C',
          'canvas-alt': '#0E0E0F',
          panel:        '#141416',
          'panel-alt':  '#161618',
          card:         '#1A1A1C',
          'card-hover': '#1E1E20',
          input:        '#0E0E0F',
          pill:         '#1E1E22',
          'pill-hover': '#242428',
          border:       '#232326',
          'border-alt': '#1F1F23',
          'border-hov': '#2E2E32',
          'border-foc': '#39FF14',
        },
        // Text Hierarchy
        tx: {
          primary:   '#FFFFFF',
          secondary: '#E4E4E7',
          muted:     '#A1A1AA',
          subtle:    '#71717A',
          disabled:  '#52525B',
        },
        // Accent Colors
        accent: {
          DEFAULT:    '#39FF14',
          dim:        'rgba(57,255,20,0.12)',
          border:     'rgba(57,255,20,0.25)',
          emerald:    '#00E676',
        },
      },
      borderRadius: {
        outer:  '20px',
        card:   '14px',
        inner:  '10px',
        btn:    '9px',
        pill:   '999px',
      },
      boxShadow: {
        card:   '0 4px 20px rgba(0,0,0,0.5), 0 1px 0 rgba(255,255,255,0.03) inset',
        'card-lg': '0 16px 48px rgba(0,0,0,0.65)',
        'neon-sm': '0 0 12px rgba(57,255,20,0.2)',
        'neon-md': '0 0 24px rgba(57,255,20,0.3)',
      },
      spacing: {
        sidebar:   '260px',
        subsidebar:'240px',
        navbar:    '56px',
      },
    },
  },
  plugins: [],
}
