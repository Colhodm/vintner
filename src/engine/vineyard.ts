import { doyOf } from './calendar';
import { clamp } from './rng';
import type { Block, DayWeather, GameState, Region, Varietal } from './types';
import { climateHi, forecastFor } from './weather';

export const isRed = (v: Varietal) =>
  v === 'Cabernet Sauvignon' || v === 'Cabernet Franc' || v === 'Merlot' || v === 'Pinot Noir' || v === 'Syrah';

export const shortVarietal = (v: Varietal) =>
  ({
    'Cabernet Sauvignon': 'Cabernet',
    'Cabernet Franc': 'Cabernet Franc',
    Merlot: 'Merlot',
    'Pinot Noir': 'Pinot Noir',
    Syrah: 'Syrah',
    'Sauvignon Blanc': 'Sauvignon Blanc',
    Chardonnay: 'Chardonnay',
  })[v];

export const ph = (b: Pick<Block, 'acid' | 'brix'>) => 3.95 - (b.acid - 4) * 0.12 + (b.brix - 24) * 0.01;

const ranges = (v: Varietal) =>
  isRed(v)
    ? { blo: 24.5, bhi: 26.8, alo: 5.4, ahi: 7.2 }
    : { blo: 21.8, bhi: 24, alo: 6.4, ahi: 8.6 };

type Fruit = Pick<Block, 'brix' | 'acid' | 'seeds' | 'rot' | 'shrivel' | 'smoke'>;

export function ripenDay(b: Fruit & { ripenRate: number }, w: DayWeather) {
  const hf = clamp((w.hi - 60) / 30, 0, 1.5);
  b.brix += b.ripenRate * (0.4 + 0.6 * hf);
  b.acid = Math.max(3.6, b.acid - (0.035 + 0.05 * hf));
  b.seeds = Math.min(100, b.seeds + 0.55 + 0.35 * hf);
  if (b.brix > 27) b.shrivel += (b.brix - 27) * 0.004 + (w.hi > 95 ? 0.004 : 0);
  if (w.rain > 0 && b.brix > 22) {
    b.rot = Math.min(0.6, b.rot + w.rain * (0.03 + Math.max(0, b.brix - 24) * 0.012) * (1 + b.rot * 3));
    b.brix -= w.rain * 0.5;
  } else if (b.rot > 0) {
    b.rot = w.hi < 82 ? Math.min(0.6, b.rot * 1.06) : b.rot * 0.97;
  }
}

export function fruitScore(b: Block | (Fruit & { terroir: number; qualityMod: number; varietal: Varietal }), night = false): number {
  const r = ranges(b.varietal);
  let s = b.terroir + b.qualityMod;
  if (b.brix < r.blo) s -= (r.blo - b.brix) * 2;
  if (b.brix > r.bhi) s -= (b.brix - r.bhi) * 1.1;
  if (b.acid < r.alo) s -= (r.alo - b.acid) * 3;
  if (b.acid > r.ahi) s -= (b.acid - r.ahi) * 1.4;
  if (isRed(b.varietal)) s += clamp((b.seeds - 90) * 0.3, -9, 1.5);
  else s += clamp((b.seeds - 75) * 0.1, -3, 0.5);
  s -= b.rot * 35;
  s -= Math.max(0, b.shrivel - 0.03) * 30;
  s -= b.smoke * 6;
  if (night) s += 0.8;
  return clamp(s, 70, 99.5);
}

export function expectedTons(b: Pick<Block, 'acres' | 'tonsPerAcre' | 'yieldMult' | 'rot' | 'shrivel'>) {
  return b.acres * b.tonsPerAcre * b.yieldMult * (1 - b.rot) * (1 - Math.min(0.5, b.shrivel * 3));
}

export function isReady(b: Block) {
  if (b.status !== 'ripening') return false;
  const r = ranges(b.varietal);
  return b.brix >= r.blo - 0.3 && (!isRed(b.varietal) || b.seeds >= 78);
}

export function isAtRisk(b: Block) {
  if (b.status !== 'ripening') return false;
  const r = ranges(b.varietal);
  return b.rot > 0.04 || b.brix > r.bhi + 1.2 || b.shrivel > 0.05;
}

function wxFor(s: GameState, day: number, mode: 'exp' | 'dry' | 'wet', region: Region = 'napa'): DayWeather {
  const f = forecastFor(s, region).find((x) => x.day === day);
  if (f) {
    if (mode === 'exp') return { hi: f.hi, rain: f.rainChance >= 50 ? (f.rainChance / 100) * 0.7 : 0 };
    if (mode === 'dry') return { hi: f.hi - 2, rain: f.rainChance >= 80 ? 0.2 : 0 };
    return { hi: f.hi + 2, rain: f.rainChance >= 25 ? 0.8 : 0 };
  }
  return { hi: climateHi(doyOf(day), region), rain: 0 };
}

export function simulateTo(s: GameState, b: Block, days: number, mode: 'exp' | 'dry' | 'wet') {
  const c = { ...b };
  const region = b.region ?? 'napa';
  for (let i = 0; i < days; i++) ripenDay(c, wxFor(s, s.day + i, mode, region));
  return c;
}

export interface PickOption {
  offset: number;
  label: string;
  scoreLo: number;
  scoreHi: number;
  yieldLo: number;
  yieldHi: number;
  style: string;
  risk: 'LOW RISK' | 'MEDIUM RISK' | 'HIGH RISK';
  mid: number;
}

export function projectPick(s: GameState, b: Block, offset: number, night: boolean): PickOption {
  const sims = (['exp', 'dry', 'wet'] as const).map((m) => simulateTo(s, b, offset, m));
  const scores = sims.map((c) => fruitScore(c, night));
  const yields = sims.map((c) => expectedTons(c));
  const unc = 0.8 + offset * 0.12;
  const lo = Math.round(Math.min(...scores) - unc);
  const hi = Math.round(Math.max(...scores) + unc);
  const e = sims[0];
  const red = isRed(b.varietal);
  let style: string;
  if (hi - lo >= 7) style = 'Gamble';
  else if (red) style = e.brix > 26.6 ? 'Opulent' : e.brix > 26.2 ? 'Ripe' : e.acid >= 5.8 ? 'Classic' : 'Supple';
  else style = e.brix < 22.5 ? 'Crisp' : e.brix > 23.8 ? 'Rich' : 'Bright';
  const width = hi - lo;
  return {
    offset,
    label: offset === 0 ? 'Pick now' : `Wait ${offset} day${offset === 1 ? '' : 's'}`,
    scoreLo: lo,
    scoreHi: Math.min(100, hi),
    yieldLo: Math.round(Math.min(...yields)),
    yieldHi: Math.round(Math.max(...yields)),
    style,
    risk: width <= 4 ? 'LOW RISK' : width <= 7 ? 'MEDIUM RISK' : 'HIGH RISK',
    mid: scores[0],
  };
}

export function daysToReady(s: GameState, b: Block): number | null {
  if (b.status !== 'ripening') return null;
  if (isReady(b)) return 0;
  const c = { ...b };
  const region = b.region ?? 'napa';
  for (let i = 0; i < 70; i++) {
    ripenDay(c, wxFor(s, s.day + i, 'exp', region));
    if (isReady({ ...b, ...c })) return i + 1;
  }
  return null;
}

export function startRipening(b: Block, jitter: (n: number) => number) {
  b.status = 'ripening';
  b.brix = b.startBrix + jitter(0.6);
  b.acid = (isRed(b.varietal) ? 11 : 12) + jitter(0.4);
  b.seeds = 35 + jitter(3);
  b.rot = 0;
  b.shrivel = 0;
}
