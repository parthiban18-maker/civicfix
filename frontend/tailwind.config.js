/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'sans-serif'],
      },
      colors: {
        deepnavy: '#102B4E',
        civicblue: '#1769E0',
        brightblue: '#3288FF',
        tealaccent: '#08A88A',
        mint: '#DDF8EF',
        skyblue: '#EAF5FF',
        warmamber: '#FFAA24',
        violetaccent: '#8054E9',
        lightbg: '#F4F8FD',
        maintext: '#183153',
        mutedtext: '#687A91',
        cardborder: '#E2E8F0',
      },
      boxShadow: {
        '2xs': '0 1px 2px 0 rgb(0 0 0 / 0.03)',
        xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
      },
      backdropBlur: {
        xs: '2px',
      },
    },
  },
  plugins: [],
};
