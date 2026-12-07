import { doyOf } from './calendar';
import { clamp, gauss, nextRand } from './rng';
import type { DayWeather, ForecastDay, GameState } from './types';

const RAIN_PROB = [0.3, 0.28, 0.22, 0.13, 0.05, 0.015, 0.005, 0.008, 0.025, 0.07, 0.17, 0.28];

export const climateHi = (doy: number) => 73 - 16 * Math.cos((2 * Math.PI * (doy - 30)) / 365);

function monthOfDoy(doy: number) {
  return Math.min(11, Math.floor(doy / 30.42));
}

export function genWeatherDay(s: GameState, day: number): DayWeather {
  const doy = doyOf(day);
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
  let hi = climateHi(doy) + s.anomaly + heat;
  if (rain > 0) hi -= 8 + nextRand(s) * 6;
  return { hi: Math.round(hi), rain: Math.round(rain * 100) / 100 };
}

export function ensureWeather(s: GameState, untilDay: number) {
  for (let d = s.weatherGenUntil + 1; d <= untilDay; d++) {
    if (!s.weather[d]) s.weather[d] = genWeatherDay(s, d);
    s.weatherGenUntil = d;
  }
  for (const k of Object.keys(s.weather)) {
    if (Number(k) < s.day - 2) delete s.weather[Number(k)];
  }
}

export function makeForecast(s: GameState): ForecastDay[] {
  ensureWeather(s, s.day + 12);
  const out: ForecastDay[] = [];
  for (let i = 0; i < 10; i++) {
    const day = s.day + i;
    const w = s.weather[day];
    const hi = Math.round(w.hi + gauss(s) * (0.4 + 0.6 * i));
    let rainChance: number;
    if (w.rain > 0) rainChance = clamp(Math.round(88 - i * 5 + gauss(s) * 8), 30, 95);
    else rainChance = clamp(Math.round(RAIN_PROB[monthOfDoy(doyOf(day))] * 100 + i * 2.5 + gauss(s) * 6), 0, 45);
    out.push({ day, hi, rainChance: Math.round(rainChance / 5) * 5 });
  }
  return out;
}
