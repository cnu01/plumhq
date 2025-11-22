/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        plum: {
          50: '#faf5ff',
          100: '#f3e8ff',
          200: '#e9d5ff',
          300: '#d8b4fe',
          400: '#c084fc',
          500: '#a855f7',
          600: '#9333ea',
          700: '#7e22ce',
          800: '#6b21a8',
          900: '#581c87',
          950: '#3b0764',
        },
        cosmic: {
          dark: '#0f0a1e',
          purple: '#6366f1',
          pink: '#ec4899',
          blue: '#3b82f6',
        }
      },
      backgroundImage: {
        'cosmic-gradient': 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        'plum-gradient': 'linear-gradient(135deg, #7e22ce 0%, #a855f7 50%, #ec4899 100%)',
        'subtle-gradient': 'linear-gradient(180deg, #faf5ff 0%, #ffffff 100%)',
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      boxShadow: {
        'plum': '0 4px 20px rgba(168, 85, 247, 0.15)',
        'plum-lg': '0 10px 40px rgba(168, 85, 247, 0.2)',
      },
    },
  },
  plugins: [],
  corePlugins: {
    preflight: false,
  },
}
