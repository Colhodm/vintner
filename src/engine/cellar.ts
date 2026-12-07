import { calYear } from './calendar';
import { clamp, gauss, round25, round5 } from './rng';
import type { GameState, Lot, OakProgram } from './types';
import { shortVarietal } from './vineyard';

export const BARREL_COST = 1100;
export const BOTTLING_COST_PER_CASE = 36;
export const EXPAND_BARRELS = 60;
export const EXPAND_COST = 90000;
export const EXPAND_TANK_COST = 120000;

export const OAK: Record<OakProgram, { label: string; desc: string; months: number; newOak: number }> = {
  steel: { label: 'Stainless steel', desc: 'Fresh and bright, bottle in spring', months: 5, newOak: 0 },
  neutral: { label: 'Neutral oak', desc: 'Old barrels, pure fruit', months: 16, newOak: 0 },
  estate: { label: 'Estate · 40% new French oak', desc: 'Polished, the house style', months: 18, newOak: 0.4 },
  reserve: { label: 'Reserve · 80% new French oak', desc: 'Big, age-worthy, needs great fruit', months: 22, newOak: 0.8 },
};

export function oakBonus(lot: Pick<Lot, 'oak' | 'quality' | 'color'>): number {
  switch (lot.oak) {
    case 'estate':
      return 1.2;
    case 'reserve':
      return lot.quality >= 92 ? 2.4 : 0.4;
    case 'neutral':
      return lot.color === 'white' ? 0.8 : 0;
    default:
      return 0;
  }
}

export const estScore = (lot: Lot) => lot.score ?? clamp(lot.quality + oakBonus(lot), 70, 100);

export const tanksUsed = (s: GameState) => s.lots.filter((l) => l.tank).length;
export const barrelsUsed = (s: GameState) =>
  s.lots.filter((l) => l.stage === "aging" && l.oak !== "steel").reduce((a, l) => a + l.barrels, 0);
export const barrelsFor = (lot: Lot) => (lot.color === 'red' ? Math.max(1, Math.round(lot.tons * 2.4)) : Math.max(1, Math.round(lot.tons * 2.5)));

export function mailingPrice(score: number, rep: number, color: 'red' | 'white') {
  return round5((15 + (score - 80) * 8.5 + rep * 0.5) * (color === 'white' ? 0.3 : 1));
}
export const restaurantPrice = (p: number) => round5(p * 0.76);
export const distributorPrice = (p: number) => round5(p * 0.6);

export function demand(score: number, rep: number, color: 'red' | 'white') {
  const w = color === 'white' ? 1.3 : 1;
  return {
    mailing: Math.max(100, Math.round((rep * 13 + (score - 90) * 60) * w)),
    restaurants: Math.max(60, Math.round((score - 85) * 55 * w + rep * 2)),
  };
}

export function libraryPrice(s: GameState, lot: Lot) {
  if (!lot.releasePrice || lot.releasedDay == null) return 0;
  const years = (s.day - lot.releasedDay) / 365;
  const win = drinkingWindow(lot);
  const yr = calYear(s.day);
  let p = lot.releasePrice * (1 + 0.14 * years);
  if (yr > win.end) p *= 0.7;
  return round5(p);
}

export function drinkingWindow(lot: Lot) {
  const q = estScore(lot);
  if (lot.color === 'white') return { start: lot.vintage + 1, peakStart: lot.vintage + 1, peakEnd: lot.vintage + 3, end: lot.vintage + 5 };
  const big = lot.oak === 'reserve' ? 2 : lot.oak === 'estate' ? 1 : 0;
  const start = lot.vintage + 2 + big;
  const len = Math.max(4, Math.round(6 + (q - 88) * 1.3 + big * 2));
  const peakStart = start + Math.round(len * 0.3);
  return { start, peakStart, peakEnd: peakStart + Math.max(2, Math.round(len * 0.35)), end: start + len };
}

export function cellarValue(s: GameState) {
  let v = 0;
  for (const l of s.lots) {
    const p = mailingPrice(estScore(l), s.rep, l.color);
    if (l.stage === 'fermenting' || l.stage === 'pressable' || l.stage === 'aging') v += (l.cases - l.futuresCases) * 12 * p * 0.22;
    else if (l.stage === 'bottled') v += (l.cases - l.futuresCases) * 12 * p * 0.45;
    else if (l.stage === 'released') v += l.libraryCases * 12 * libraryPrice(s, l) * 0.45;
  }
  return v;
}

function uniqueName(s: GameState, lot: Lot, base: string) {
  const name = `${lot.vintage} ${base}`;
  return s.lots.some((l) => l !== lot && l.name === name) ? `${name} · ${lot.blockName.split(' ')[0]}` : name;
}

export function pressCost(lot: Lot, oak: OakProgram) {
  return Math.round(barrelsFor(lot) * OAK[oak].newOak) * BARREL_COST;
}

export function pressLot(s: GameState, lot: Lot, oak: OakProgram): string | null {
  if (lot.stage !== 'pressable') return 'Not ready to press';
  const barrels = oak === 'steel' ? 0 : barrelsFor(lot);
  if (barrels > s.barrelCapacity - barrelsUsed(s)) return 'Not enough barrel space';
  const cost = pressCost(lot, oak);
  s.cash -= cost;
  lot.oak = oak;
  lot.barrels = barrels;
  lot.cases = oak === 'steel' ? Math.round(lot.tons * 62) : barrels * 25;
  lot.stage = 'aging';
  lot.tank = null;
  lot.ageDays = 0;
  lot.targetDays = Math.round(OAK[oak].months * 30.4);
  const sv = shortVarietal(lot.varietal);
  if (oak === 'reserve') lot.name = uniqueName(s, lot, `Reserve ${sv}`);
  else if (oak === 'estate') lot.name = uniqueName(s, lot, `Estate ${sv}`);
  else lot.name = uniqueName(s, lot, `${lot.blockName} ${sv}`);
  return null;
}

export function bulkValue(lot: Lot) {
  return Math.round(lot.tons * (lot.color === 'red' ? 5200 : 2400) * clamp((lot.quality - 80) / 12, 0.4, 1.4));
}

export function sellBulk(s: GameState, lot: Lot) {
  const v = bulkValue(lot);
  s.cash += v;
  s.lots = s.lots.filter((l) => l !== lot);
  return v;
}

export const canBottle = (lot: Lot) => lot.stage === 'aging' && lot.ageDays >= lot.targetDays * 0.7;
export const earlyPenalty = (lot: Lot) => (lot.ageDays >= lot.targetDays ? 0 : (1 - lot.ageDays / lot.targetDays) * 7);

const CRITIC_QUOTES: [number, string[]][] = [
  [97, ['A monument. Napa at its most profound.', 'Flawless and haunting. Clear your cellar for it.']],
  [95, ['A benchmark Oakville vintage. Buy what you can.', 'Seamless, layered and built for decades.']],
  [92, ['Polished and generous, a standout of the vintage.', 'Ripe, precise and thoroughly delicious.']],
  [89, ['Well made and honest, if a touch short.', 'Solid fruit, sound structure, few surprises.']],
  [85, ['Pleasant but simple. The site can do more.', 'Ripe fruit undone by a clumsy finish.']],
  [0, ['Tired and disjointed. A vintage to forget.', 'Flawed. Something went wrong in the cellar.']],
];
const CRITICS = ['The Valley Ledger', 'Napa Cellar Notes', 'The Oakville Review', 'Vinous Weekly'];

export function criticFor(lot: Lot) {
  const sc = lot.score ?? 0;
  const pool = CRITIC_QUOTES.find(([min]) => sc >= min)![1];
  const h = (lot.vintage * 31 + lot.name.length) % 997;
  return { quote: pool[h % pool.length], critic: CRITICS[h % CRITICS.length] };
}

export function bottleLot(s: GameState, lot: Lot) {
  if (!canBottle(lot)) return;
  lot.quality -= earlyPenalty(lot);
  const sc = clamp(Math.round(lot.quality + oakBonus(lot) + gauss(s) * 0.9), 72, 100);
  lot.score = sc;
  lot.stage = 'bottled';
  s.cash -= lot.cases * BOTTLING_COST_PER_CASE;
  s.totals.bestScore = Math.max(s.totals.bestScore, sc);
}

export function tasteLot(s: GameState, lot: Lot) {
  const q = lot.quality + oakBonus(lot);
  const frac = lot.targetDays ? clamp(lot.ageDays / lot.targetDays, 0, 1) : 0;
  const u = 1 + 2.5 * (1 - frac);
  const center = q + gauss(s) * 0.6;
  lot.tasteRange = [Math.round(center - u), Math.min(100, Math.round(center + u))];
  lot.tastedDay = s.day;
  const red = lot.color === 'red';
  if (q >= 95) lot.tasteNote = red ? 'Cassis, graphite and violets. Tannins like cashmere. This is the one.' : 'Electric. Citrus oil, wet stone, endless finish.';
  else if (q >= 92) lot.tasteNote = red ? 'Dark plum and cedar, a long, firm finish. Coming together nicely.' : 'Bright and textured, lovely tension.';
  else if (q >= 89) lot.tasteNote = red ? 'Good fruit, a little blocky mid-palate. Time will help.' : 'Clean and fresh, a bit simple.';
  else lot.tasteNote = red ? 'Some dilution and a hint of green. It will be fine, not special.' : 'Thin. Lacking concentration.';
}

export function blendTargets(s: GameState, lot: Lot) {
  return s.lots.filter((l) => l !== lot && l.stage === 'aging' && l.color === lot.color && l.vintage === lot.vintage && l.oak !== 'steel');
}

export function blendInto(s: GameState, src: Lot, dst: Lot) {
  const total = src.barrels + dst.barrels;
  const r = src.barrels / total;
  let q = (src.quality * src.barrels + dst.quality * dst.barrels) / total;
  if (src.varietal !== dst.varietal && r <= 0.35) q += 1.0 - Math.abs(r - 0.15) * 2;
  const delta = q - dst.quality;
  dst.quality = q;
  dst.barrels = total;
  dst.cases = total * 25;
  dst.tons += src.tons;
  dst.futuresCases += src.futuresCases;
  dst.blend = dst.blend ? `${dst.blend}, ${shortVarietal(src.varietal)}` : shortVarietal(src.varietal);
  s.lots = s.lots.filter((l) => l !== src);
  return delta;
}

export interface Allocation {
  mailing: number;
  restaurants: number;
  distributors: number;
  hold: number;
}

export function defaultAllocation(s: GameState, lot: Lot): Allocation {
  const avail = lot.cases - lot.futuresCases;
  const d = demand(lot.score ?? 90, s.rep, lot.color);
  let mailing = Math.min(round25(avail * 0.375), round25(d.mailing));
  let restaurants = Math.min(round25(avail * 0.208), round25(d.restaurants));
  let distributors = round25(avail * 0.25);
  if (mailing + restaurants + distributors > avail) distributors = Math.max(0, avail - mailing - restaurants);
  mailing = Math.max(0, mailing);
  restaurants = Math.max(0, restaurants);
  return { mailing, restaurants, distributors, hold: avail - mailing - restaurants - distributors };
}

export function releaseQuote(s: GameState, lot: Lot, a: Allocation) {
  const score = lot.score ?? 90;
  const mp = mailingPrice(score, s.rep, lot.color);
  const rp = restaurantPrice(mp);
  const dp = distributorPrice(mp);
  const d = demand(score, s.rep, lot.color);
  const soldM = Math.min(a.mailing, d.mailing);
  const soldR = Math.min(a.restaurants, d.restaurants);
  const soldD = a.distributors;
  return {
    mp,
    rp,
    dp,
    d,
    soldM,
    soldR,
    soldD,
    revM: a.mailing * 12 * mp,
    revR: a.restaurants * 12 * rp,
    revD: a.distributors * 12 * dp,
    revenue: (soldM * mp + soldR * rp + soldD * dp) * 12,
    projected: (a.mailing * mp + a.restaurants * rp + a.distributors * dp) * 12,
    unsold: a.mailing - soldM + (a.restaurants - soldR),
    repDelta: clamp(Math.round((score - 91) * 0.8), -6, 5) - Math.floor(a.distributors / 1000) - (a.mailing + a.restaurants - soldM - soldR > 200 ? 1 : 0),
  };
}

export function releaseLot(s: GameState, lot: Lot, a: Allocation) {
  const q = releaseQuote(s, lot, a);
  s.cash += q.revenue;
  s.rep = clamp(s.rep + q.repDelta, 0, 100);
  lot.stage = 'released';
  lot.releasePrice = q.mp;
  lot.releasedDay = s.day;
  lot.libraryCases = a.hold + q.unsold;
  s.totals.revenue += q.revenue;
  s.totals.casesSold += q.soldM + q.soldR + q.soldD;
  return q;
}

export function sellLibrary(s: GameState, lot: Lot, cases: number) {
  const n = Math.min(cases, lot.libraryCases, s.collectorDemand);
  if (n <= 0) return 0;
  const rev = n * 12 * libraryPrice(s, lot);
  lot.libraryCases -= n;
  s.collectorDemand -= n;
  s.cash += rev;
  s.totals.revenue += rev;
  s.totals.casesSold += n;
  return rev;
}

export function futuresLotCandidates(s: GameState) {
  return s.lots.filter((l) => ['fermenting', 'pressable', 'aging'].includes(l.stage) && l.color === 'red' && estScore(l) >= 90 && l.futuresCases === 0);
}

export function acceptFutures(s: GameState, price?: number) {
  const f = s.futures;
  if (!f) return;
  const lot = s.lots.find((l) => l.id === f.lotId);
  if (lot) {
    const p = price ?? f.price;
    s.cash += f.cases * 12 * p;
    lot.futuresCases += f.cases;
    lot.futuresPrice = p;
    s.totals.revenue += f.cases * 12 * p;
  }
  s.futures = null;
}

export function counterFutures(s: GameState, rnd: number): boolean {
  const f = s.futures;
  if (!f) return false;
  const ok = rnd < 0.3 + s.rep / 250;
  if (ok) acceptFutures(s, f.price + 25);
  else s.futures = null;
  return ok;
}
