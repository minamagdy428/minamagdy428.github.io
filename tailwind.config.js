/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        white: v('white'),
        ink: {
          950: v('ink-950'), 900: v('ink-900'), 850: v('ink-850'), 800: v('ink-800'),
          750: v('ink-750'), 700: v('ink-700'), 600: v('ink-600')
        },
        gold: {
          50: v('gold-50'), 100: v('gold-100'), 200: v('gold-200'), 300: v('gold-300'),
          400: v('gold-400'), 500: v('gold-500'), 600: v('gold-600'), 700: v('gold-700')
        },
        slate: {
          100: v('slate-100'), 200: v('slate-200'), 300: v('slate-300'),
          400: v('slate-400'), 500: v('slate-500'), 600: v('slate-600')
        },
        mint: v('mint'),
        coral: v('coral'),
        sky2: v('sky2')
      },
      fontFamily: { sans: ['Cairo', 'Tajawal', 'Segoe UI', 'Tahoma', 'system-ui', 'sans-serif'] },
      boxShadow: { card: '0 10px 30px -18px rgba(0,0,0,.65)' }
    }
  },
  plugins: []
}
