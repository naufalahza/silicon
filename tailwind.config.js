/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{svelte,js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        atom: {
          dark: {
            bg: '#282C34',
            secondary: '#21252B',
            surface: '#2C313A',
            hover: '#323842',
            border: '#181A1F',
            divider: '#3E4451',
            text: '#ABB2BF',
            muted: '#5C6370',
            blue: '#61AFEF',
            green: '#98C379',
            red: '#E06C75',
            yellow: '#E5C07B',
            orange: '#D19A66',
            purple: '#C678DD',
            cyan: '#56B6C2'
          },
          light: {
            bg: '#FAFAFA',
            secondary: '#EAEAEB',
            surface: '#E5E5E6',
            hover: '#DBDBDC',
            border: '#D3D4D5',
            divider: '#E5E5E6',
            text: '#383A42',
            muted: '#A0A1A7',
            mutedDark: '#696C77',
            blue: '#4078F2',
            green: '#50A14F',
            red: '#E45649',
            yellow: '#C18401',
            orange: '#986801',
            purple: '#A626A4',
            cyan: '#0184BC'
          }
        }
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'Roboto', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['var(--font-mono)', '"Roboto Mono"', '"Cascadia Code"', 'Consolas', 'monospace']
      }
    }
  },
  plugins: []
}
