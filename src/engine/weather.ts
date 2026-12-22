import { doyOf } from './calendar';
import { clamp, gauss, nextRand } from './rng';
import type { DayWeather, ForecastDay, GameState, Region } from './types';

const RAIN_PROB = [0.3, 0.28, 0.22, 0.13, 0.05, 0.015, 0.005, 0.008, 0.025, 0.07, 0.17, 0.28];
const NZ_RAIN_PROB = [0.06, 0.05, 0.08, 0.14, 0.22, 0.28, 0.3, 0.26, 0.2, 0.16, 0.12, 0.09];

export const climateHi = (doy: number, region: Region = 'napa') =>
  region === 'nz'
    ? 64 + 13 * Math.cos((2 * Math.PI * (doy - 25)) / 365)
    : 73 - 16 * Math.cos((2 * Math.PI * (doy - 30)) / 365);

function monthOfDoy(doy: number) {
  return Math.min(11, Math.floor(doy / 30.42));
}

export function genWeatherDay(s: GameState, day: number, region: Region = 'napa'): DayWeather {
  const doy = doyOf(day);
  if (region === 'nz') {
    s.nzAnomaly = 0.7 * (s.nzAnomaly ?? 0) + gauss(s) * 2.8;
    let heat = 0;
    if ((s.nzHeatWaveLeft ?? 0) > 0) {
      s.nzHeatWaveLeft = (s.nzHeatWaveLeft ?? 1) - 1;
      heat = 8 + nextRand(s) * 4;
    } else if ((doy <= 85 || doy >= 355) && nextRand(s) < 0.025) {
      s.nzHeatWaveLeft = 2 + Math.floor(nextRand(s) * 3);
      heat = 7;
    }
    let rain = 0;
    if ((s.nzStormLeft ?? 0) > 0) {
      s.nzStormLeft = (s.nzStormLeft ?? 1) - 1;
      rain = 0.15 + nextRand(s) * 0.75;
    } else if (nextRand(s) < NZ_RAIN_PROB[monthOfDoy(doy)]) {
      s.nzStormLeft = Math.floor(nextRand(s) * 3);
      rain = 0.15 + nextRand(s) * 0.75;
    }
    let hi = climateHi(doy, 'nz') + (s.nzAnomaly ?? 0) + heat;
    if (rain > 0) hi -= 6 + nextRand(s) * 5;
    return { hi: Math.round(hi), rain: Math.round(rain * 100) / 100 };
  }
  s.anomaly = 0.7 * s.anomaly + gauss(s) * 3;
  let heat = 0;
  if (s.heatWaveLeft > 0) {
    s.heatWaveLeft--;
    heat = 10 + nextRand(s) * 4;
  } else if (doy >= 185 && doy <= 285 && nextRand(s) < 0.03) {
    s.heatWaveLeft = 2 + Math.floor(nextRand(s) * 3);
    heat = 8;
  }
  let rain = 0;
  if (s.stormLeft > 0) {
    s.stormLeft--;
    rain = 0.15 + nextRand(s) * 0.8;
  } else if (nextRand(s) < RAIN_PROB[monthOfDoy(doy)]) {
    s.stormLeft = Math.floor(nextRand(s) * 3);
    rain = 0.15 + nextRand(s) * 0.8;
  }
  let hi = climateHi(doy, 'napa') + s.anomaly + heat;
  if (rain > 0) hi -= 8 + nextRand(s) * 6;
  return { hi: Math.round(hi), rain: Math.round(rain * 100) / 100 };
}

export function ensureWeather(s: GameState, untilDay: number) {
  for (let d = s.weatherGenUntil + 1; d <= untilDay; d++) {
    if (!s.weather[d]) s.weather[d] = genWeatherDay(s, d, 'napa');
    s.weatherGenUntil = d;
  }
  for (const k of Object.keys(s.weather)) {
    if (Number(k) < s.day - 2) delete s.weather[Number(k)];
  }
  if (s.nzUnlocked) {
    if (!s.weatherNZ) s.weatherNZ = {};
    const start = Math.max(s.day - 1, (s.weatherNZGenUntil ?? s.day - 1) + 1);
    for (let d = start; d <= untilDay; d++) {
      if (!s.weatherNZ[d]) s.weatherNZ[d] = genWeatherDay(s, d, 'nz');
      s.weatherNZGenUntil = d;
    }
    for (const k of Object.keys(s.weatherNZ)) {
      if (Number(k) < s.day - 2) delete s.weatherNZ[Number(k)];
    }
  }
}

export function makeForecast(s: GameState, region: Region = 'napa'): ForecastDay[] {
  ensureWeather(s, s.day + 12);
  const src = region === 'nz' ? (s.weatherNZ ?? {}) : s.weather;
  const probs = region === 'nz' ? NZ_RAIN_PROB : RAIN_PROB;
  const out: ForecastDay[] = [];
  for (let i = 0; i < 10; i++) {
    const day = s.day + i;
    const w = src[day] ?? { hi: Math.round(climateHi(doyOf(day), region)), rain: 0 };
    const hi = Math.round(w.hi + gauss(s) * (0.4 + 0.6 * i));
    let rainChance: number;
    if (w.rain > 0) rainChance = clamp(Math.round(88 - i * 5 + gauss(s) * 8), 30, 95);
    else rainChance = clamp(Math.round(probs[monthOfDoy(doyOf(day))] * 100 + i * 2.5 + gauss(s) * 6), 0, 45);
    out.push({ day, hi, rainChance: Math.round(rainChance / 5) * 5 });
  }
  return out;
}

export const forecastFor = (s: GameState, region: Region = 'napa'): ForecastDay[] =>
  region === 'nz' ? (s.forecastNZ ?? s.forecast) : s.forecast;
