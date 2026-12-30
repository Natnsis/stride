/**
 * `solid` carries white text on light screens. `glow` is the bright version for towers and the dark skyline.
 */
export const colors = {
  ink: { name: 'Ink', solid: '#000000', glow: '#FFFFFF' },
  slate: { name: 'Slate', solid: '#475569', glow: '#A9BCD6' },
  blue: { name: 'Blue', solid: '#1D4ED8', glow: '#5B93FF' },
  sky: { name: 'Sky', solid: '#0369A1', glow: '#45BDFF' },
  cyan: { name: 'Cyan', solid: '#0E7490', glow: '#37DCF5' },
  teal: { name: 'Teal', solid: '#0F766E', glow: '#35DFC9' },
  mint: { name: 'Mint', solid: '#2F6F5E', glow: '#A6F0D3' },
  emerald: { name: 'Emerald', solid: '#047857', glow: '#2FE39B' },
  green: { name: 'Green', solid: '#15803D', glow: '#55E07A' },
  lime: { name: 'Lime', solid: '#4A7A0E', glow: '#B2EE3A' },
  olive: { name: 'Olive', solid: '#5F6B1F', glow: '#CFDC6A' },
  gold: { name: 'Gold', solid: '#8A6100', glow: '#FFCB3D' },
  amber: { name: 'Amber', solid: '#A84C06', glow: '#FFAA2E' },
  orange: { name: 'Orange', solid: '#C2410C', glow: '#FF8A45' },
  coral: { name: 'Coral', solid: '#C4382C', glow: '#FF7D6E' },
  red: { name: 'Red', solid: '#B91C1C', glow: '#FF5C5C' },
  burgundy: { name: 'Burgundy', solid: '#6B1A2C', glow: '#D9667F' },
  ruby: { name: 'Ruby', solid: '#9F1239', glow: '#FF5681' },
  rose: { name: 'Rose', solid: '#BE185D', glow: '#FF77B5' },
  orchid: { name: 'Orchid', solid: '#A21CAF', glow: '#F07CFF' },
  violet: { name: 'Violet', solid: '#6D28D9', glow: '#A882FF' },
  indigo: { name: 'Indigo', solid: '#4338CA', glow: '#8A8CFF' },
  lavender: { name: 'Lavender', solid: '#6B5AAE', glow: '#C9B8FF' },
  mocha: { name: 'Mocha', solid: '#6F4E37', glow: '#D9AE88' },
} as const;

export type ColorId = keyof typeof colors;
export const colorIds = Object.keys(colors) as ColorId[];

type Rgb = [number, number, number];

const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as Rgb;
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Turns a grey photo into shades of the colour: black stays black, white becomes the glow. */
export function tintMatrix(id: ColorId) {
  const target = mix(parse(colors[id].glow), WHITE, 0.12);
  return [...target.map((c) => [0.3, 0.59, 0.11].map((w) => ((w * c) / 255).toFixed(4)).join(' ') + ' 0 0'), '0 0 0 1 0'].join(' ');
}

/** Recolours the whole app. Tailwind reads these variables as "r g b" triples. */
export function applyTheme(id: ColorId) {
  const solid = parse(colors[id].solid);
  const plain = id === 'ink';
  const gray = (value: number): Rgb => [value, value, value];
  const tint = (amount: number) => mix(WHITE, solid, amount);
  const shade = (amount: number) => mix(solid, BLACK, amount);
  const theme: Record<string, Rgb> = {
    accent: solid,
    'accent-hover': plain ? gray(51) : shade(0.25),
    glow: parse(colors[id].glow),
    heading: shade(0.2),
    text: shade(0.65),
    'text-soft': plain ? gray(82) : shade(0.35),
    page: plain ? WHITE : tint(0.16),
    panel: plain ? WHITE : tint(0.04),
    'tint-low': plain ? gray(245) : tint(0.1),
    'tint-mid': plain ? gray(235) : tint(0.2),
    line: plain ? gray(212) : tint(0.35),
    'line-strong': plain ? gray(115) : tint(0.75),
    deep: shade(0.8),
  };
  for (const [name, rgb] of Object.entries(theme)) document.documentElement.style.setProperty(`--${name}`, rgb.join(' '));
  // Colors the browser bar on phones.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', `rgb(${theme.page.join(',')})`);
}
