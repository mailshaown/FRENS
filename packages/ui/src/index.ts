/**
 * @frens/ui — Approved Brand Tokens & Vector Assets
 * Approved Direction: Logo Concept 1 (Kinetic Overlap) + Visual Concept C (Editorial Raw / Zine Pulse)
 */

export const FRENS_BRAND = {
  name: 'Frens',
  wordmark: 'frens.',
  taglinePrimary: 'Your people. Your vibe.',
  taglineSecondary: 'Chat. Capture. Connect.',
  philosophy: 'Social without the pressure.',
  colors: {
    electricLime: '#D4FC53',
    midnightBlack: '#141414',
    digitalViolet: '#7856FF',
    cloudWhite: '#F7F7F7',
    pureWhite: '#FFFFFF',
    softGray: '#A3A3A3',
    charcoalGray: '#575757',
    coral: '#FF704B',
  },
  radii: {
    card: '10px',
    bubble: '14px',
    button: '8px',
  },
  borderWidth: '1.5px',
} as const;

export interface LogoSvgOptions {
  size?: number;
  monochrome?: boolean;
  darkSurface?: boolean;
  animated?: boolean;
}

/**
 * Renders Approved Logo Concept 1: "Kinetic Overlap" (Interconnected Dual Speech Pebbles)
 * Scales cleanly from 16px favicon to 512px maskable PWA icon.
 */
export function renderFrensLogoSvg(opts: LogoSvgOptions = {}): string {
  const size = opts.size ?? 36;
  const mono = opts.monochrome ?? false;
  const darkSurface = opts.darkSurface ?? true;
  const animClass = opts.animated ? 'frens-logo-anim' : '';
  const cutoutStroke = darkSurface ? '#141414' : '#FFFFFF';
  const monoInk = darkSurface ? '#FFFFFF' : '#141414';

  return `<svg class="${animClass}" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Frens Logo">
    <path class="frens-logo-back" d="M22 14C22 9.58 25.58 6 30 6H36C40.42 6 44 9.58 44 14V22C44 26.42 40.42 30 36 30H33L27 35V30C24.24 30 22 27.76 22 25V14Z" fill="${mono ? monoInk : '#7856FF'}" opacity="${mono ? '0.55' : '1'}"/>
    <path class="frens-logo-front" d="M4 21C4 16.03 8.03 12 13 12H21C25.97 12 30 16.03 30 21V28C30 32.97 25.97 37 21 37H15L8 42.5V37C5.79 37 4 35.21 4 33V21Z" fill="${mono ? monoInk : '#D4FC53'}" stroke="${cutoutStroke}" stroke-width="2.5"/>
    <circle class="frens-logo-spark" cx="17" cy="24.5" r="2.6" fill="${mono ? cutoutStroke : '#141414'}"/>
  </svg>`;
}
