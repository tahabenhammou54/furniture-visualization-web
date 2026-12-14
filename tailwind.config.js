/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    "./src/**/*.{html,ts}"
  ],
  theme: {
    extend: {
      colors: {
        // Drafting-sheet palette, shared with the landing page.
        // Legacy token names are kept so every template restyles from here.
        primary:         '#e8480c',   // signal orange
        'primary-shade': '#b83605',
        'primary-tint':  '#ff6a2b',

        forest:          '#0b1f33',   // navy ink (dark surfaces)
        'forest-light':  '#12293f',

        cream:           '#f2f1ec',   // chalk ground
        'cream-dark':    '#e9e7e0',

        sage:            '#dfe6ec',   // paper blue
        'sage-dark':     '#a9bccd',

        navy:  { DEFAULT: '#0b1f33', 2: '#12293f' },
        ink:   { 1: '#0b1f33', 2: '#3d5266', 3: '#57697a' },
        panel: '#fbfaf7',

        // accents used for step / status chips, mapped onto navy and orange
        violet: { 50: '#eef2f6', 100: '#dfe6ec', 200: '#c9d4de', 300: '#a9bccd', 400: '#7d94a8', 500: '#3d5266', 600: '#12293f', 700: '#0b1f33', 800: '#0b1f33', 900: '#071624' },
        purple: { 50: '#eef2f6', 100: '#dfe6ec', 200: '#c9d4de', 300: '#a9bccd', 400: '#7d94a8', 500: '#3d5266', 600: '#12293f', 700: '#0b1f33', 800: '#0b1f33', 900: '#071624' },
        amber:  { 50: '#fdf1ea', 100: '#fbe0d2', 200: '#f6c3a8', 300: '#f79a6c', 400: '#ff6a2b', 500: '#e8480c', 600: '#b83605', 700: '#922a04', 800: '#6e2003', 900: '#4a1602' },
      },
      fontFamily: {
        sans:    ['-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
        display: ['-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
        mono:    ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', '"Liberation Mono"', 'monospace'],
      },
      // squarer corners everywhere: drafting panels, not bubbles
      borderRadius: {
        sm: '2px', DEFAULT: '2px', md: '3px', lg: '4px', xl: '4px', '2xl': '6px', '3xl': '8px',
      },
      animation: {
        'fade-in':       'fadeIn 0.3s ease-out both',
        'slide-up':      'slideUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) both',
        'card-entrance': 'cardEntrance 0.4s cubic-bezier(0.16, 1, 0.3, 1) both',
      },
      keyframes: {
        fadeIn:       { '0%': { opacity: '0', transform: 'translateY(6px)' },           '100%': { opacity: '1', transform: 'translateY(0)' } },
        slideUp:      { '0%': { opacity: '0', transform: 'translateY(24px)' },          '100%': { opacity: '1', transform: 'translateY(0)' } },
        cardEntrance: { '0%': { opacity: '0', transform: 'translateY(16px) scale(0.97)' }, '100%': { opacity: '1', transform: 'translateY(0) scale(1)' } },
      },
    },
  },
  plugins: [],
}
