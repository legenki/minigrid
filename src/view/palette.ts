import type { SceneTheme } from './themes';

export const PALETTE = {
  BG: 0x112236,
  GRID: 0x1b324d,
  GRID_MAJOR: 0x244263,
  BUS: 0xf4f6f8,
  HV_ORANGE: 0xe88d2a,
  PE_GREEN: 0x38b764,
  FAULT_RED: 0xef4444,
  WARN_AMBER: 0xf59e0b,
  UNPOWERED: 0x4a607a,
  PANEL_FILL: 0x13273e,
} as const;

export function lerpColor(c1: number, c2: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;

  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;

  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return (r << 16) | (g << 8) | b;
}

export function getCableColor(temperature: number, theme?: SceneTheme): number {
  const nominal = theme?.cableNominal ?? PALETTE.BUS;
  const warn = theme?.warnAmber ?? PALETTE.WARN_AMBER;
  const fault = theme?.faultRed ?? PALETTE.FAULT_RED;

  if (temperature <= 0) return nominal;
  if (temperature <= 50) {
    return lerpColor(nominal, warn, temperature / 50);
  }
  return lerpColor(warn, fault, (temperature - 50) / 50);
}

export function getCableWidth(rating: number): number {
  if (rating >= 100) return 6.2;
  if (rating >= 63) return 4.6;
  if (rating >= 32) return 3.3;
  return 2.2;
}
