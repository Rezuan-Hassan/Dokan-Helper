/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          950: '#032E25',
          900: '#054437',
          800: '#064E3B',
          700: '#0A5E4B',
          600: '#0D745D',
        },
        canvas: '#F4F7F6',
        cream: {
          50: '#F8FAF9',
          100: '#F4F7F6',
          200: '#E8EFEC',
          300: '#D9E4DF',
          400: '#C5D5CE',
        },
        brand: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          200: '#A7F3D0',
          300: '#6EE7B7',
          400: '#34D399',
          500: '#10B981',
          600: '#16B381',
          700: '#059669',
          800: '#047857',
          900: '#054437',
        },
        coral: {
          50: '#FFF1F2',
          100: '#FFE4E6',
          200: '#FECDD3',
          400: '#FB7185',
          500: '#F43F5E',
          600: '#E11D48',
        },
        amber: {
          50: '#FFFBEB',
          100: '#FEF3C7',
          200: '#FDE68A',
          400: '#FBBF24',
          500: '#F59E0B',
          600: '#D97706',
        }
      },
      boxShadow: {
        'glass': '0 2px 12px -2px rgba(5, 68, 55, 0.05), 0 1px 4px -1px rgba(15, 23, 42, 0.04)',
        'glass-hover': '0 8px 24px -4px rgba(5, 68, 55, 0.09), 0 2px 6px -1px rgba(15, 23, 42, 0.05)',
        'glass-sm': '0 1px 4px 0 rgba(5, 68, 55, 0.04)',
        'glow-emerald': '0 0 20px rgba(16, 185, 129, 0.28)',
        'glow-amber': '0 0 18px rgba(245, 158, 11, 0.24)',
      },
      backdropBlur: {
        'xs': '2px',
      }
    },
  },
  plugins: [],
}
