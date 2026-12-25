// Canonical design tokens for Anajak Donghua's imperial dark theme — an
// obsidian base under the artwork, imperial gold for anything the viewer
// should tap, deep crimson velvet for quiet marks that are not actions,
// and champagne for text. Gold has two jobs: primary action + VIP.
//
// Every value here is also published as a CSS custom property in
// src/index.css (`--nv-*`), which is the form components normally consume
// (`bg-[var(--nv-surface)]`, `text-[var(--nv-gold)]`). This file stays the
// single source of truth in TypeScript for anything that needs a token in
// JS — canvas drawing, inline SVG attributes, Telegram theming calls.
export const theme = {
  colors: {
    primary: '#E5B84B', // imperial gold — CTAs, Play, active tab, checkout
    primaryDark: '#B88A2A',
    primaryLight: '#F6D365',
    secondary: '#9E1B24', // crimson velvet — quiet marks that are not actions
    secondaryLight: '#C9353F',
    accent: '#E5B84B', // gold — VIP / crown / premium
    accentDark: '#B88A2A',
    accentLight: '#F6D365',
    background: '#05061a', // dark galaxy theme
    backgroundDeep: '#050507', // behind the base (scrims, sheets, letterbox)
    surface: '#121018', // cards, bars
    surfaceLight: '#1A1522', // raised card / input
    surfaceHover: '#221A2E',
    border: 'rgba(229, 184, 75, 0.22)',
    text: '#F5F1E8', // champagne
    textMuted: '#A8A29E', // muted ink
    textDim: '#6B6560',
    success: '#2FD98C',
    warning: '#FFC24D',
    error: '#FF6B60',
    champagne: '#FCE8A6',
    blueAccent: '#5b7cff', // new accent blue
    purpleAccent: '#9b6bff', // new accent purple
    goldBadge: '#f5c451', // gold for member badges
  },
  gradients: {
    hero: 'linear-gradient(180deg, rgba(9,10,15,0) 0%, rgba(9,10,15,0.45) 52%, rgba(9,10,15,1) 100%)',
    heroLeft: 'linear-gradient(90deg, rgba(9,10,15,0.92) 0%, rgba(9,10,15,0.5) 50%, rgba(9,10,15,0) 100%)',
    card: 'linear-gradient(180deg, rgba(9,10,15,0) 40%, rgba(9,10,15,0.95) 100%)',
    primary: 'linear-gradient(135deg, #F6D365 0%, #E5B84B 45%, #B88A2A 100%)',
    crimson: 'linear-gradient(135deg, #9E1B24 0%, #1D0B10 100%)',
    vip: 'linear-gradient(135deg, #FCE8A6, #E5B84B 45%, #B88A2A)',
    glow: 'radial-gradient(circle at 50% 0%, rgba(229,184,75,0.22) 0%, rgba(9,10,15,0) 62%)',
    heroGlow:
      'linear-gradient(180deg, rgba(0,0,0,0.94) 0%, rgba(0,0,0,0.55) 16%, rgba(0,0,0,0.05) 36%, rgba(0,0,0,0.15) 70%, rgba(0,0,0,0.8) 90%, rgba(0,0,0,1) 100%)',
    aura: 'radial-gradient(ellipse at 20% 0%, rgba(158,27,36,0.25) 0%, rgba(9,10,15,0) 55%), radial-gradient(ellipse at 80% 10%, rgba(229,184,75,0.18) 0%, rgba(9,10,15,0) 60%)',
    galaxyNebula: 'radial-gradient(circle at 30% 20%, rgba(95,124,255,0.3) 0%, rgba(155,107,255,0.1) 40%, rgba(9,10,26,0.8) 70%)',
    starfield: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.1) 0%, rgba(0,0,0,0) 70%)',
  },
  fonts: {
    display: '"Kantumruy Pro", "Noto Sans Khmer", "Poppins", system-ui, sans-serif',
    body: '"Noto Sans Khmer", "Kantumruy Pro", "Poppins", "Inter", system-ui, -apple-system, sans-serif',
  },
  radius: {
    sm: '6px',
    md: '10px',
    lg: '12px',
    xl: '18px',
    pill: '9999px',
  },
  shadows: {
    card: '0 10px 30px rgba(0,0,0,0.55)',
    elevated: '0 24px 60px rgba(0,0,0,0.68)',
    glow: '0 0 34px rgba(229,184,75,0.3)',
    goldGlow: '0 0 28px rgba(229,184,75,0.32)',
    crimsonGlow: '0 0 28px rgba(158,27,36,0.32)',
  },
} as const;

export type Theme = typeof theme;