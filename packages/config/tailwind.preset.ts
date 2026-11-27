/**
 * Frens Tailwind Preset — Approved Brand Identity:
 * Logo Concept 1 (Kinetic Overlap) + Visual Concept C (Editorial Raw / Zine Pulse)
 */
export const frensTailwindPreset = {
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        frens: {
          lime: '#D4FC53',
          midnight: '#141414',
          violet: '#7856FF',
          cloud: '#F7F7F7',
          white: '#FFFFFF',
          gray: '#A3A3A3',
          charcoal: '#575757',
          coral: '#FF704B',
        },
      },
      borderRadius: {
        card: '10px',
        bubble: '14px',
        btn: '8px',
      },
      borderWidth: {
        zine: '1.5px',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"Manrope"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
} as const;
