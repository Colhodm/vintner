import { calYear, dateLabel, doyOf, dow, inHarvestSeason, turnLength, yearIndex } from './calendar';
import { barrelsUsed, cellarValue, estScore, futuresLotCandidates, mailingPrice, pressLot, sellBulk, barrelsFor, EXPAND_BARRELS, EXPAND_COST, EXPAND_TANK_COST } from './cellar';
import { rollEvent } from './events';
import { fmtMoney } from './format';
import { clamp, gauss, nextRand, round5 } from './rng';
import type { Block, GameState, Lot, Region, SummaryLine } from './types';
import { ensureWeather, makeForecast } from './weather';
import { expectedTons, fruitScore, isRed, ripenDay, startRipening } from './vineyard';

export const DAILY_OVERHEAD = 15000;
export const PICK_COST_PER_TON = 300;
export const NIGHT_PICK_COST = 4200;
export const REPLANT_COST_PER_ACRE = 35000;
export const NZ_EXPANSION_COST = 1200000;
export const NZ_EXPANSION_TANKS = 2;
export const NZ_EXPANSION_BARRELS = 80;
export const CREW = 18;
const SAVE_KEY = 'vintner-save-v1';

export const replantCost = (b: Pick<Block, 'acres'>) => Math.round((b.acres * REPLANT_COST_PER_ACRE) / 5000) * 5000;
export const replantReadyYear = (day: number, region: Region = 'napa') =>
  region === 'nz' ? calYear(day) + 2 : calYear(day) + (doyOf(day) < 60 ? 1 : 2);
export const canReplantCab = (b: Block) => b.varietal !== 'Cabernet Sauvignon' && b.status !== 'replanting';

function block(p: Partial<Block> & Pick<Block, 'id' | 'name' | 'short' | 'varietal' | 'acres' | 'tonsPerAcre' | 'terroir' | 'veraisonDoy' | 'startBrix' | 'ripenRate'>): Block {
  return {
    status: 'ripening',
    brix: 20,
    acid: 8,
    seeds: 60,
    rot: 0,
    shrivel: 0,
    brixTrend: 0,
    acidTrend: 0,
    yieldMult: 1,
    qualityMod: 0,
    smoke: 0,
    pickDay: null,
    night: true,
    lastPick: null,
    ...p,
  };
}

function lot(p: Partial<Lot> & Pick<Lot, 'id' | 'vintage' | 'name' | 'blockName' | 'varietal' | 'tons' | 'stage' | 'quality'>): Lot {
  return {
    color: isRed(p.varietal) ? 'red' : 'white',
    barrels: 0,
    cases: 0,
    tank: null,
    fermentDay: 0,
    fermentDays: isRed(p.varietal) ? 14 : 12,
    pressableDays: 0,
    oak: null,
    ageDays: 0,
    targetDays: 0,
    score: null,
    tastedDay: null,
    tasteRange: null,
    tasteNote: null,
    futuresCases: 0,
    futuresPrice: 0,
    releasePrice: null,
    releasedDay: null,
    libraryCases: 0,
    blend: null,
    ...p,
  };
}

export function newGame(seed = (Date.now() % 2147483647) | 0): GameState {
  const day = 3 * 365 + 263;
  const s: GameState = {
    version: 1,
    seed,
    day,
    cash: 2410000,
    rep: 72,
    tanks: 4,
    barrelCapacity: 220,
    weather: {},
    weatherGenUntil: day + 9,
    heatWaveLeft: 0,
    stormLeft: 0,
    anomaly: 0,
    forecast: [],
    futures: null,
    events: [],
    eventsSeen: {},
    summary: null,
    yearStartValue: 0,
    collectorDemand: 50,
    lotCounter: 10,
    milestones: [],
    gameOver: false,
    totals: { revenue: 0, casesSold: 0, bestScore: 96 },
    blocks: [
      block({ id: 'hillside', name: 'Hillside Terrace', short: 'Hillside', varietal: 'Cabernet Sauvignon', acres: 8, tonsPerAcre: 2.9, terroir: 95, veraisonDoy: 214, startBrix: 13.5, ripenRate: 0.24, brix: 22.6, acid: 7.4, seeds: 72, brixTrend: 0.25, acidTrend: -0.08 }),
      block({ id: 'volcanic', name: 'Volcanic Knoll', short: 'Volcanic Knoll', varietal: 'Cabernet Franc', acres: 6, tonsPerAcre: 2.8, terroir: 93, veraisonDoy: 218, startBrix: 13, ripenRate: 0.23, brix: 21.4, acid: 8.2, seeds: 66, brixTrend: 0.24, acidTrend: -0.08 }),
      block({ id: 'benchland', name: 'Benchland East', short: 'Benchland', varietal: 'Cabernet Sauvignon', acres: 11.5, tonsPerAcre: 3.13, terroir: 94, veraisonDoy: 210, startBrix: 14, ripenRate: 0.24, brix: 25.8, acid: 5.9, seeds: 82, brixTrend: 0.26, acidTrend: -0.09 }),
      block({ id: 'creekside', name: 'Creekside', short: 'Creekside', varietal: 'Sauvignon Blanc', acres: 5.5, tonsPerAcre: 4, terroir: 89, veraisonDoy: 198, startBrix: 13, ripenRate: 0.22, status: 'picked', brix: 22.8, acid: 7.6, seeds: 80, lastPick: { tons: 22, score: 89 } }),
      block({ id: 'river', name: 'River Flats', short: 'River Flats', varietal: 'Chardonnay', acres: 7, tonsPerAcre: 3.6, terroir: 90, veraisonDoy: 200, startBrix: 13, ripenRate: 0.22, status: 'picked', brix: 23.4, acid: 7.1, seeds: 80, lastPick: { tons: 25, score: 90 } }),
    ],
    lots: [
      lot({ id: 'l1', vintage: 2027, name: '2027 Sauvignon Blanc', blockName: 'Creekside', varietal: 'Sauvignon Blanc', tons: 22, cases: 1364, stage: 'fermenting', tank: 'T1', fermentDay: 9, quality: 89.4 }),
      lot({ id: 'l2', vintage: 2027, name: '2027 Chardonnay', blockName: 'River Flats', varietal: 'Chardonnay', tons: 25, cases: 1550, stage: 'fermenting', tank: 'T2', fermentDay: 4, quality: 90.2 }),
      lot({ id: 'l3', vintage: 2026, name: '2026 Reserve Cabernet', blockName: 'Benchland East', varietal: 'Cabernet Sauvignon', tons: 17.5, barrels: 42, cases: 1050, stage: 'aging', oak: 'reserve', ageDays: 395, targetDays: 669, quality: 93.6 }),
      lot({ id: 'l4', vintage: 2026, name: '2026 Estate Cabernet', blockName: 'Hillside Terrace', varietal: 'Cabernet Sauvignon', tons: 49, barrels: 118, cases: 2950, stage: 'aging', oak: 'estate', ageDays: 395, targetDays: 547, quality: 91.4 }),
      lot({ id: 'l5', vintage: 2026, name: '2026 Cabernet Franc', blockName: 'Volcanic Knoll', varietal: 'Cabernet Franc', tons: 9, barrels: 22, cases: 550, stage: 'aging', oak: 'neutral', ageDays: 335, targetDays: 486, quality: 91.2 }),
      lot({ id: 'l6', vintage: 2025, name: '2025 Estate Cab', blockName: 'Benchland East', varietal: 'Cabernet Sauvignon', tons: 40, barrels: 96, cases: 2400, stage: 'bottled', oak: 'estate', ageDays: 560, targetDays: 547, quality: 94.6, score: 96 }),
      lot({ id: 'l7', vintage: 2024, name: '2024 Estate Cabernet', blockName: 'Benchland East', varietal: 'Cabernet Sauvignon', tons: 30, barrels: 72, cases: 1800, stage: 'released', oak: 'estate', quality: 91, score: 92, releasePrice: 160, releasedDay: day - 520, libraryCases: 150 }),
    ],
  };
  const fixed = [
    [91, 0, 0],
    [94, 0, 0],
    [97, 0, 0],
    [99, 0, 0],
    [98, 0, 5],
    [82, 0, 20],
    [71, 0.45, 70],
    [64, 0.8, 85],
    [70, 0, 30],
    [78, 0, 5],
  ];
  fixed.forEach(([hi, rain], i) => (s.weather[day + i] = { hi, rain }));
  s.forecast = fixed.map(([hi, , rc], i) => ({ day: day + i, hi, rainChance: rc }));
  s.yearStartValue = cellarValue(s) / 1.12;
  return s;
}

export function save(s: GameState) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* storage full or unavailable */
  }
}

export function load(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as GameState;
    return s.version === 1 ? s : null;
  } catch {
    return null;
  }
}

export const freeTanks = (s: GameState) => s.tanks - s.lots.filter((l) => l.tank).length;

function nextTankName(s: GameState) {
  for (let i = 1; i <= s.tanks; i++) if (!s.lots.some((l) => l.tank === `T${i}`)) return `T${i}`;
  return null;
}

function pickBlock(s: GameState, b: Block, lines: SummaryLine[], forced = false) {
  const tank = nextTankName(s);
  if (!tank) return false;
  const night = b.night && !forced;
  const tons = Math.round(expectedTons(b) * 10) / 10;
  const q = clamp(fruitScore(b, night) + gauss(s) * 0.7, 70, 99.5);
  s.cash -= tons * PICK_COST_PER_TON + (night ? NIGHT_PICK_COST : 0);
  const yr = calYear(s.day);
  const l = lot({
    id: `l${++s.lotCounter}`,
    region: b.region ?? 'napa',
    vintage: yr,
    name: `${yr} ${b.name}`,
    blockName: b.name,
    varietal: b.varietal,
    tons,
    cases: Math.round(tons * 62),
    stage: 'fermenting',
    tank,
    quality: q,
  });
  l.barrels = barrelsFor(l);
  s.lots.push(l);
  b.status = 'picked';
  b.pickDay = null;
  b.lastPick = { tons, score: Math.round(q) };
  lines.push({
    tone: q >= 92 ? 'good' : q >= 88 ? 'info' : 'warn',
    text: `${forced ? 'Rosa pulled in' : 'Picked'} ${b.name}${night ? ' at night' : ''} on ${dow(s.day)}: ${tons.toFixed(1)} t, fruit grading ${Math.round(q)} pts. Into tank ${tank}.`,
  });
  return true;
}

export function schedulePick(s: GameState, blockId: string, offset: number, night: boolean) {
  const b = s.blocks.find((x) => x.id === blockId);
  if (!b || b.status !== 'ripening') return;
  b.pickDay = s.day + offset;
  b.night = night;
}

export function cancelPick(s: GameState, blockId: string) {
  const b = s.blocks.find((x) => x.id === blockId);
  if (b) b.pickDay = null;
}

export function expandBarrels(s: GameState) {
  s.cash -= EXPAND_COST;
  s.barrelCapacity += EXPAND_BARRELS;
}

export function addTank(s: GameState) {
  s.cash -= EXPAND_TANK_COST;
  s.tanks += 1;
}

export function replantCab(s: GameState, blockId: string): string | null {
  const b = s.blocks.find((x) => x.id === blockId);
  if (!b || !canReplantCab(b)) return 'Block is already planted to Cabernet Sauvignon.';
  const cost = replantCost(b);
  if (s.cash < cost) return 'Not enough cash to replant.';
  const region: Region = b.region ?? 'napa';
  s.cash -= cost;
  Object.assign(b, {
    varietal: 'Cabernet Sauvignon' as const,
    tonsPerAcre: Math.min(b.tonsPerAcre, 3),
    terroir: Math.min(95, Math.max(b.terroir + 1, 92)),
    veraisonDoy: region === 'nz' ? 32 : 214,
    startBrix: 13.5,
    ripenRate: 0.24,
    status: 'replanting' as const,
    replantReadyYear: replantReadyYear(s.day, region),
    yieldMult: 1,
    qualityMod: 0,
    smoke: 0,
    rot: 0,
    shrivel: 0,
    pickDay: null,
    lastPick: null,
  });
  return null;
}

export function expandToNZ(s: GameState): string | null {
  if (s.nzUnlocked) return 'Already expanded to New Zealand.';
  if (s.cash < NZ_EXPANSION_COST) return 'Not enough cash to expand to New Zealand.';
  s.cash -= NZ_EXPANSION_COST;
  s.nzUnlocked = true;
  s.tanks += NZ_EXPANSION_TANKS;
  s.barrelCapacity += NZ_EXPANSION_BARRELS;
  s.weatherNZ = {};
  s.weatherNZGenUntil = s.day - 1;
  s.nzAnomaly = 0;
  s.nzHeatWaveLeft = 0;
  s.nzStormLeft = 0;
  const doy = doyOf(s.day);
  const nzInit = (veraisonDoy: number, isRedGrape: boolean) => {
    if (doy >= 160 && doy < 243) return { status: 'dormant' as const };
    if (doy >= 136 && doy < 160) return { status: 'picked' as const };
    if (doy >= veraisonDoy && doy < 136) {
      const progress = clamp((doy - veraisonDoy) / 55, 0, 1);
      return {
        status: 'ripening' as const,
        brix: Math.round((14 + progress * (isRedGrape ? 10.5 : 8.5)) * 10) / 10,
        acid: Math.round((10.5 - progress * (isRedGrape ? 4.2 : 3.2)) * 10) / 10,
        seeds: Math.round(45 + progress * 42),
        brixTrend: 0.22,
        acidTrend: -0.07,
      };
    }
    return { status: 'growing' as const };
  };
  s.blocks.push(
    block({ id: 'wairau', region: 'nz', name: 'Wairau Valley', short: 'Wairau', varietal: 'Sauvignon Blanc', acres: 9, tonsPerAcre: 4.2, terroir: 94, veraisonDoy: 18, startBrix: 13, ripenRate: 0.22, ...nzInit(18, false) }),
    block({ id: 'bannockburn', region: 'nz', name: 'Bannockburn', short: 'Bannockburn', varietal: 'Pinot Noir', acres: 7, tonsPerAcre: 2.6, terroir: 95, veraisonDoy: 28, startBrix: 13.5, ripenRate: 0.23, ...nzInit(28, true) }),
    block({ id: 'gimblett', region: 'nz', name: 'Gimblett Gravels', short: 'Gimblett', varietal: 'Syrah', acres: 6.5, tonsPerAcre: 3.1, terroir: 93, veraisonDoy: 34, startBrix: 13.5, ripenRate: 0.24, ...nzInit(34, true) }),
  );
  ensureWeather(s, s.day + 12);
  s.forecastNZ = makeForecast(s, 'nz');
  return null;
}

function simulateDay(s: GameState, lines: SummaryLine[], stats: { picksByRegion: Record<Region, number> }) {
  const day = s.day;
  const doy = doyOf(day);
  const w = s.weather[day];
  if (doy === 0) {
    lines.push({ tone: 'info', text: `Happy new year. Year ${yearIndex(day)} (${calYear(day)}) begins.` });
    s.yearStartValue = cellarValue(s);
    const drift = Math.round((s.rep - 62) * 0.12);
    if (drift > 0) {
      s.rep -= drift;
      lines.push({ tone: 'warn', text: `Buzz fades: reputation −${drift}. Keep releasing great wine.` });
    }
    s.lots = s.lots.filter((l) => !(l.stage === 'released' && l.libraryCases <= 0));
  }
  for (const b of s.blocks) {
    const isNZ = b.region === 'nz';
    const budbreakDoy = isNZ ? 243 : 60;
    const harvestEndDoy = isNZ ? 136 : 318;
    const wBlock = isNZ ? (s.weatherNZ?.[day] ?? w) : w;
    if (doy === budbreakDoy && b.status === 'replanting') {
      const cropYear = isNZ ? calYear(day) + 1 : calYear(day);
      if (cropYear >= (b.replantReadyYear ?? 0)) {
        Object.assign(b, { status: 'growing', replantReadyYear: null, yieldMult: 1, qualityMod: 0, smoke: 0, rot: 0, shrivel: 0, pickDay: null, lastPick: null });
        lines.push({ tone: 'good', text: `First crop on ${b.name}: the new Cabernet Sauvignon vines broke bud.` });
      } else {
        lines.push({ tone: 'info', text: `Young Cabernet vines in ${b.name} are establishing (first crop ${b.replantReadyYear}).` });
      }
    }
    if (doy === budbreakDoy && b.status === 'dormant') {
      Object.assign(b, { status: 'growing', yieldMult: 1, qualityMod: 0, smoke: 0, rot: 0, shrivel: 0, pickDay: null, lastPick: null });
      if (b.id === s.blocks[0].id) lines.push({ tone: 'info', text: 'Budbreak in Napa. Green shoots across the estate.' });
      if (b.id === 'wairau') lines.push({ tone: 'info', text: 'Spring budbreak in New Zealand. Shoots emerging in Marlborough and Otago.' });
    }
    if (b.status === 'growing' && doy >= b.veraisonDoy && doy < harvestEndDoy) {
      startRipening(b, (n) => gauss(s) * n);
      lines.push({ tone: 'info', text: `Veraison in ${b.name}: the ${isRed(b.varietal) ? 'berries are turning purple' : 'berries are softening'}.` });
    }
    if (b.status === 'picked' && (isNZ ? doy >= 160 && doy < 243 : doy >= 340)) b.status = 'dormant';
    if (b.status === 'ripening') {
      const before = { brix: b.brix, acid: b.acid };
      ripenDay(b, wBlock);
      b.brixTrend = b.brix - before.brix;
      b.acidTrend = b.acid - before.acid;
    }
  }
  const due = s.blocks.filter((b) => b.status === 'ripening' && b.pickDay != null && b.pickDay <= day).sort((a, b) => (a.pickDay ?? 0) - (b.pickDay ?? 0));
  for (const b of due) {
    const reg: Region = b.region ?? 'napa';
    if (stats.picksByRegion[reg] >= 1) {
      b.pickDay = day + 1;
      lines.push({ tone: 'warn', text: `The crew can only pick one block a day. ${b.name} slid to ${dow(day + 1)}.` });
      continue;
    }
    if (!pickBlock(s, b, lines)) {
      b.pickDay = day + 1;
      lines.push({ tone: 'bad', text: `No free tank for ${b.name} on ${dow(day)}. The fruit hangs another day.` });
      continue;
    }
    stats.picksByRegion[reg]++;
  }
  if (doy >= 318) {
    for (const b of s.blocks.filter((x) => x.status === 'ripening' && x.region !== 'nz')) {
      if (!pickBlock(s, b, lines, true)) {
        b.status = 'picked';
        b.lastPick = null;
        lines.push({ tone: 'bad', text: `${b.name} rotted on the vine. No tank was ever free.` });
      }
    }
  }
  if (doy >= 136 && doy < 160) {
    for (const b of s.blocks.filter((x) => x.status === 'ripening' && x.region === 'nz')) {
      if (!pickBlock(s, b, lines, true)) {
        b.status = 'picked';
        b.lastPick = null;
        lines.push({ tone: 'bad', text: `${b.name} rotted on the vine. No tank was ever free.` });
      }
    }
  }
  for (const l of s.lots) {
    if (l.stage === 'fermenting') {
      l.fermentDay++;
      if (l.fermentDay >= l.fermentDays) {
        l.stage = 'pressable';
        l.pressableDays = 0;
        lines.push({ tone: 'good', text: `${l.name} finished fermenting in ${l.tank}. Ready to press.` });
      }
    } else if (l.stage === 'pressable') {
      l.pressableDays++;
      if (l.pressableDays > 7) {
        const err = pressLot(s, l, l.color === 'white' ? 'steel' : 'neutral');
        if (err) {
          const v = sellBulk(s, l);
          lines.push({ tone: 'bad', text: `No barrel space for ${l.name}. Rosa sold it as bulk wine for ${fmtMoney(v)}.` });
        } else lines.push({ tone: 'warn', text: `Rosa needed the tank and pressed ${l.name} into ${l.oak === 'steel' ? 'steel' : 'neutral oak'}.` });
      }
    } else if (l.stage === 'aging') {
      l.ageDays++;
      if (l.ageDays === l.targetDays) lines.push({ tone: 'good', text: `${l.name} has finished aging. Ready to bottle.` });
      if (l.ageDays > l.targetDays + 120 && (l.oak === 'reserve' || l.oak === 'estate')) l.quality -= 0.01;
    } else if (l.stage === 'bottled') l.ageDays++;
  }
  s.cash -= DAILY_OVERHEAD;
  if (s.cash < 0) s.cash += s.cash * 0.0003;
  s.day++;
}

export function endTurn(s: GameState) {
  if (s.gameOver) return;
  const len = turnLength(s.day, !!s.nzUnlocked);
  const start = s.day;
  ensureWeather(s, s.day + len + 12);
  const lines: SummaryLine[] = [];
  const cashBefore = s.cash;
  const repBefore = s.rep;
  let maxHi = -99;
  let rain = 0;
  for (let i = 0; i < len; i++) {
    const w = s.weather[s.day];
    maxHi = Math.max(maxHi, w.hi);
    rain += w.rain;
    const stats = { picksByRegion: { napa: 0, nz: 0 } };
    simulateDay(s, lines, stats);
  }
  const wxLine: SummaryLine = {
    tone: maxHi >= 97 || rain > 0.8 ? 'warn' : 'info',
    text: `Napa weather: highs up to ${maxHi}°F${rain > 0 ? `, ${rain.toFixed(1)}" of rain` : ', dry'}.`,
  };
  lines.unshift(wxLine);
  if (s.futures && s.futures.expiresDay <= s.day) {
    lines.push({ tone: 'info', text: 'The futures offer expired.' });
    s.futures = null;
  }
  if (!s.futures && nextRand(s) < 0.28) {
    const cands = futuresLotCandidates(s);
    if (cands.length) {
      const l = cands[Math.floor(nextRand(s) * cands.length)];
      const cases = Math.max(50, Math.round((l.cases * (0.1 + nextRand(s) * 0.06)) / 50) * 50);
      const price = round5(mailingPrice(estScore(l), s.rep, l.color) * 0.8);
      s.futures = { lotId: l.id, cases, price, expiresDay: s.day + turnLength(s.day, !!s.nzUnlocked) };
      lines.push({ tone: 'good', text: `A merchant wants futures on the ${l.name}. See Market.` });
    }
  }
  const ev = rollEvent(s);
  if (ev) s.events.push(ev);
  s.collectorDemand = Math.round(s.rep * 0.7 * (turnLength(s.day, !!s.nzUnlocked) / 7));
  s.forecast = makeForecast(s, 'napa');
  if (s.nzUnlocked) s.forecastNZ = makeForecast(s, 'nz');
  lines.push({ tone: s.cash - cashBefore >= 0 ? 'good' : 'info', text: `Cash ${fmtMoney(s.cash - cashBefore, { sign: true })} (payroll and farming ${fmtMoney(-len * DAILY_OVERHEAD)}).` });
  if (s.rep !== repBefore) lines.push({ tone: s.rep > repBefore ? 'good' : 'bad', text: `Reputation ${s.rep > repBefore ? '+' : ''}${s.rep - repBefore}.` });
  if (s.cash < 0) lines.push({ tone: 'bad', text: `You are drawing on the bank's credit line (${fmtMoney(s.cash)}). Sell wine soon.` });
  if (s.cash < -1500000) s.gameOver = true;
  if (s.rep >= 100 && !s.milestones.includes('cult')) {
    s.milestones.push('cult');
    lines.push({ tone: 'good', text: 'Calloway Ridge is now a cult winery. Reputation 100.' });
  }
  const title = len === 7 ? `Week of ${dateLabel(start)}` : `${dateLabel(start)} – ${dateLabel(s.day - 1)}`;
  s.summary = { title, lines };
}

export const turnWord = (s: GameState) =>
  inHarvestSeason(s.day, 'napa') || (s.nzUnlocked && inHarvestSeason(s.day, 'nz'))
    ? 'week'
    : turnLength(s.day, !!s.nzUnlocked) === 28
      ? 'month'
      : 'weeks';
export { barrelsUsed };
