/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // `xs` sits between the default base and `sm` (640px) — useful for
      // header/pill layouts that need one extra step on phones without
      // affecting anything already keyed to `sm:` and up.
      screens: {
        xs: '380px',
      },
      // Semantic names for the "Imperial Obsidian" theme (see theme.ts and
      // the --nv-* custom properties in src/index.css). New UI should reach
      // for these instead of pasting hex values into arbitrary classes.
      colors: {
        base: {
          DEFAULT: '#090A0F',
          deep: '#050507',
        },
        surface: {
          DEFAULT: '#121018',
          light: '#1A1522',
          hover: '#221A2E',
        },
        hairline: 'rgba(229,184,75,0.16)',
        // One imperial gold for anything that acts, app and checkout alike.
        brand: {
          DEFAULT: '#E5B84B',
          light: '#F6D365',
          dark: '#B88A2A',
        },
        // Crimson velvet — quiet marks that are not actions ("ongoing",
        // section icons, Coming Soon). Crimson earns attention without
        // being tappable.
        accent: {
          DEFAULT: '#9E1B24',
          light: '#C9353F',
        },
        // Gold has exactly two jobs left: primary action and VIP.
        gold: {
          DEFAULT: '#E5B84B',
          light: '#FCE8A6',
          dark: '#B88A2A',
        },
        champagne: '#FCE8A6',
        muted: '#A8A29E',
        dim: '#6B6560',
        deepCrimson: '#1D0B10',
        // Dark galaxy theme tokens
        galaxy: {
          bg: '#05061a',
          blue: '#5b7cff',
          purple: '#9b6bff',
          gold: '#f5c451',
        },
      },
      fontFamily: {
        khmer: ['"Noto Sans Khmer"', '"Kantumruy Pro"', 'system-ui', 'sans-serif'],
        display: ['"Kantumruy Pro"', '"Noto Sans Khmer"', 'Poppins', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '12px',
        sheet: '18px',
      },
      boxShadow: {
        card: '0 10px 30px rgba(3,1,2,0.6)',
        elevated: '0 24px 60px rgba(3,1,2,0.72)',
        glow: '0 0 34px rgba(229,184,75,0.3)',
        'glow-gold': '0 0 28px rgba(229,184,75,0.28)',
        'glow-crimson': '0 0 28px rgba(158,27,36,0.32)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #F6D365 0%, #E5B84B 45%, #B88A2A 100%)',
        'vip-gradient': 'linear-gradient(135deg, #FCE8A6, #E5B84B 45%, #B88A2A)',
        'crimson-gradient': 'linear-gradient(135deg, #9E1B24 0%, #1D0B10 100%)',
        'aura': 'radial-gradient(ellipse at 20% 0%, rgba(158,27,36,0.25) 0%, rgba(9,10,15,0) 55%), radial-gradient(ellipse at 80% 10%, rgba(229,184,75,0.18) 0%, rgba(9,10,15,0) 60%)',
      },
      keyframes: {
        'glow-pulse': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(229,184,75,0.45)' },
          '50%': { boxShadow: '0 0 0 8px rgba(229,184,75,0)' },
        },
        'badge-pop': {
          '0%': { transform: 'scale(0.6)', opacity: '0' },
          '60%': { transform: 'scale(1.08)', opacity: '1' },
          '100%': { transform: 'scale(1)' },
        },
      },
      animation: {
        'glow-pulse': 'glow-pulse 2.2s ease-in-out infinite',
        'badge-pop': 'badge-pop 0.4s cubic-bezier(0.34,1.56,0.64,1)',
      },
    },
  },
  // Every viewer here is on a touch screen (this is a Telegram Mini App),
  // where `:hover` triggers on tap with no matching "un-hover" — so a
  // poster card's hover-lift/scale/tint fired (and stuck) on every tap,
  // right as the tap itself navigated away. This scopes all `hover:` /
  // `group-hover:` variants to `@media (hover: hover) and (pointer:
  // fine)`, i.e. an actual mouse, so tapping a card just navigates —
  // no lift, no flash, no residual hover state — while desktop keeps
  // the same hover polish it always had.
  future: {
    hoverOnlyWhenSupported: true,
  },
  plugins: [],
};
