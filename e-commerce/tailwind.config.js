import defaultTheme from 'tailwindcss/defaultTheme'

export default {
  content: ['./resources/**/*.edge', './resources/**/*.{js,ts}', './app/**/*.{js,ts}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', ...defaultTheme.fontFamily.sans],
        schoolbell: ['Schoolbell', 'cursive'],
      },
    },
  },
  plugins: [],
}
