/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        nacc: {
          navy:    '#0f172a', // sidebar background
          blue:    '#1d4ed8', // primary action color
          sky:     '#0ea5e9', // accent / hover highlight
          muted:   '#1e3a5f', // sidebar hover state
        },
        cisco: {
          blue: '#1d4ed8',
          dark: '#0f172a',
          gray: '#6b7280',
        },
        status: {
          healthy:  '#22c55e',
          warning:  '#eab308',
          critical: '#ef4444',
          unknown:  '#6b7280',
        },
      },
      backgroundImage: {
        'header-gradient': 'linear-gradient(to right, #1e3a8a, #1d4ed8)',
        'login-gradient':  'linear-gradient(135deg, #0f172a 0%, #1e3a8a 50%, #0f172a 100%)',
      },
    },
  },
  plugins: [],
}
