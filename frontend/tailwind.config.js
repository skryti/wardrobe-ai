/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#FAFAFA', // primary background (warm alabaster)
        surface: '#FFFFFF', // raised surfaces
        ivory: '#F4F4F6', // secondary surface / cards
        line: '#E5E7EB', // 1px borders
        ink: { DEFAULT: '#111827', soft: '#374151' }, // primary text
        muted: { DEFAULT: '#6B7280', light: '#9CA3AF' }, // secondary text
        accent: {
          50: '#EEF2FF',
          100: '#E0E7FF',
          200: '#C7D2FE',
          300: '#A5B4FC',
          400: '#818CF8',
          500: '#6366F1',
          DEFAULT: '#4F46E5', // editorial indigo — primary AI actions
          600: '#4F46E5',
          700: '#4338CA',
          800: '#3730A3',
        },
        sage: { 50: '#ECFDF5', 100: '#D1FAE5', DEFAULT: '#10B981', 600: '#059669', 700: '#047857' }, // Clean / Ready
        amber: { 50: '#FFFBEB', 100: '#FEF3C7', DEFAULT: '#F59E0B', 600: '#D97706', 700: '#B45309' }, // In Laundry / highlights
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['"Instrument Serif"', '"Playfair Display"', 'ui-serif', 'Georgia', 'serif'],
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.25rem',
        '3xl': '1.75rem',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(17,24,39,0.04), 0 4px 16px -4px rgba(17,24,39,0.06)',
        lift: '0 2px 4px rgba(17,24,39,0.04), 0 18px 40px -12px rgba(17,24,39,0.16)',
        glow: '0 0 0 4px rgba(79,70,229,0.12)',
        inset: 'inset 0 1px 0 rgba(255,255,255,0.7)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-400px 0' },
          '100%': { backgroundPosition: '400px 0' },
        },
        scan: {
          '0%': { top: '0%' },
          '50%': { top: '100%' },
          '100%': { top: '0%' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.6s linear infinite',
        scan: 'scan 2.4s cubic-bezier(0.45, 0, 0.55, 1) infinite',
        'pulse-soft': 'pulse-soft 2s ease-in-out infinite',
        float: 'float 5s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
