/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'var(--font-sans)',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
        mono: [
          'var(--font-mono)',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'monospace',
        ],
      },
      colors: {
        brand: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          200: '#99f6e4',
          300: '#5eead4',
          400: '#2dd4bf',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
          800: '#115e59',
          900: '#134e4a',
          950: '#042f2e',
        },
        obsidian: {
          950: '#050811',
          900: '#070b14',
          850: '#0c1220',
          800: '#111827',
          700: '#1a2438',
        },
        slate: {
          850: '#172033',
          950: '#0b0f19',
        },
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(15, 23, 42, 0.05)',
        'crh-card': '0 1px 2px rgba(15, 23, 42, 0.04), 0 0 0 1px rgba(15, 23, 42, 0.03)',
        'crh-card-hover': '0 8px 24px -8px rgba(15, 23, 42, 0.10), 0 2px 6px -2px rgba(15, 23, 42, 0.05)',
        'crh-obsidian': '0 16px 40px -12px rgba(5, 8, 17, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        'crh-glow': '0 0 0 1px rgba(45, 212, 191, 0.25), 0 8px 24px -8px rgba(20, 184, 166, 0.35)',
      },
      transitionTimingFunction: {
        'crh-enter': 'cubic-bezier(0.22, 1, 0.36, 1)',
        'crh-move': 'cubic-bezier(0.25, 1, 0.5, 1)',
      },
    },
  },
  plugins: [],
};
