/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Cisco-inspired colors
        cisco: {
          blue: '#049fd9',
          dark: '#1a1a2e',
          gray: '#6b7280',
        },
        status: {
          healthy: '#22c55e',
          warning: '#eab308',
          critical: '#ef4444',
          unknown: '#6b7280',
        },
      },
    },
  },
  plugins: [],
}
