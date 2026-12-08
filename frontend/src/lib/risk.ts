import type { RiskName } from '../api/types';

export interface RiskLevel {
  name: RiskName;
  /** Matches the backend's risk_score / heatmap risk value. */
  score: number;
  label: string;
  /** Hex colour used everywhere: cards, chips, map, heatmap. */
  color: string;
  /** RGB triple of `color`, for deck.gl and the heatmap raster. */
  rgb: [number, number, number];
  /** Text colour that stays readable on `color`. */
  contrastText: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function level(name: RiskName, score: number, label: string, color: string, contrastText: string): RiskLevel {
  return { name, score, label, color, rgb: hexToRgb(color), contrastText };
}

/** Ordered from lowest to highest risk; index === score. */
export const RISK_LEVELS: readonly RiskLevel[] = [
  level('LOW', 0, 'Low', '#2e7d32', '#ffffff'),
  level('MODERATE', 1, 'Moderate', '#f2b705', '#1f1f1f'),
  level('HIGH', 2, 'High', '#ef6c00', '#ffffff'),
  level('SEVERE', 3, 'Severe', '#c62828', '#ffffff'),
  level('NO_TRAVEL', 4, 'No Travel', '#4a148c', '#ffffff'),
];

const BY_NAME = Object.fromEntries(RISK_LEVELS.map((l) => [l.name, l])) as Record<RiskName, RiskLevel>;

export function riskLevel(name: RiskName): RiskLevel {
  return BY_NAME[name];
}

export function riskByScore(score: number): RiskLevel {
  return RISK_LEVELS[Math.max(0, Math.min(RISK_LEVELS.length - 1, Math.round(score)))];
}
