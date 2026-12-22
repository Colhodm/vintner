export type Region = 'napa' | 'nz';
export type Varietal = 'Cabernet Sauvignon' | 'Cabernet Franc' | 'Merlot' | 'Pinot Noir' | 'Syrah' | 'Sauvignon Blanc' | 'Chardonnay';
export type BlockStatus = 'dormant' | 'growing' | 'ripening' | 'picked' | 'replanting';

export interface Block {
  id: string;
  region?: Region;
  name: string;
  short: string;
  varietal: Varietal;
  acres: number;
  tonsPerAcre: number;
  terroir: number;
  veraisonDoy: number;
  startBrix: number;
  ripenRate: number;
  status: BlockStatus;
  brix: number;
  acid: number;
  seeds: number;
  rot: number;
  shrivel: number;
  brixTrend: number;
  acidTrend: number;
  yieldMult: number;
  qualityMod: number;
  smoke: number;
  pickDay: number | null;
  night: boolean;
  lastPick: { tons: number; score: number } | null;
  replantReadyYear?: number | null;
}

export type OakProgram = 'steel' | 'neutral' | 'estate' | 'reserve';
export type LotStage = 'fermenting' | 'pressable' | 'aging' | 'bottled' | 'released';

export interface Lot {
  id: string;
  region?: Region;
  vintage: number;
  name: string;
  blockName: string;
  varietal: Varietal;
  color: 'red' | 'white';
  tons: number;
  barrels: number;
  cases: number;
  stage: LotStage;
  tank: string | null;
  fermentDay: number;
  fermentDays: number;
  pressableDays: number;
  oak: OakProgram | null;
  ageDays: number;
  targetDays: number;
  quality: number;
  score: number | null;
  tastedDay: number | null;
  tasteRange: [number, number] | null;
  tasteNote: string | null;
  futuresCases: number;
  futuresPrice: number;
  releasePrice: number | null;
  releasedDay: number | null;
  libraryCases: number;
  blend: string | null;
}

export interface Futures {
  lotId: string;
  cases: number;
  price: number;
  expiresDay: number;
}

export interface PendingEvent {
  kind: string;
  params: Record<string, string | number>;
}

export interface DayWeather {
  hi: number;
  rain: number;
}

export interface ForecastDay {
  day: number;
  hi: number;
  rainChance: number;
}

export type Tone = 'good' | 'bad' | 'info' | 'warn';
export interface SummaryLine {
  tone: Tone;
  text: string;
}

export interface GameState {
  version: number;
  seed: number;
  day: number;
  cash: number;
  rep: number;
  blocks: Block[];
  lots: Lot[];
  tanks: number;
  barrelCapacity: number;
  weather: Record<number, DayWeather>;
  weatherGenUntil: number;
  heatWaveLeft: number;
  stormLeft: number;
  anomaly: number;
  forecast: ForecastDay[];
  nzUnlocked?: boolean;
  weatherNZ?: Record<number, DayWeather>;
  weatherNZGenUntil?: number;
  nzHeatWaveLeft?: number;
  nzStormLeft?: number;
  nzAnomaly?: number;
  forecastNZ?: ForecastDay[];
  futures: Futures | null;
  events: PendingEvent[];
  eventsSeen: Record<string, number>;
  summary: { title: string; lines: SummaryLine[] } | null;
  yearStartValue: number;
  collectorDemand: number;
  lotCounter: number;
  milestones: string[];
  gameOver: boolean;
  totals: { revenue: number; casesSold: number; bestScore: number };
}
