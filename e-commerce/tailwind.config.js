/** @type {import('tailwindcss').Config} */
export default {
  content: ['./resources/**/*.edge', './resources/**/*.{js,ts}', './app/**/*.{js,ts}'],
  theme: {
    extend: {
      fontFamily: {
        schoolbell: ['Schoolbell', 'cursive'],
      },
    },
  },
  plugins: [],
}
