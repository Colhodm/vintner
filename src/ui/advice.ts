import { dow, doyOf, seasonName } from '../engine/calendar';
import { barrelsUsed, canBottle, barrelsFor } from '../engine/cellar';
import { freeTanks } from '../engine/game';
import type { Block, GameState, Lot, Region } from '../engine/types';
import { daysToReady, isAtRisk, isReady, shortVarietal } from '../engine/vineyard';
import { forecastFor } from '../engine/weather';

export function heatDay(s: GameState, region: Region = 'napa') {
  return forecastFor(s, region).find((f) => f.hi >= (region === 'nz' ? 86 : 95)) ?? null;
}
export function rainDay(s: GameState, region: Region = 'napa') {
  return forecastFor(s, region).find((f) => f.rainChance >= 50) ?? null;
}

export function blockCondition(s: GameState, b: Block): string {
  const region: Region = b.region ?? 'napa';
  const heat = heatDay(s, region);
  const rain = rainDay(s, region);
  if (b.status === 'replanting') return b.replantReadyYear ? `replanted · Cab Sauv first crop ${b.replantReadyYear}` : 'replanted · establishing';
  if (b.status === 'picked') return b.lastPick ? `picked · ${b.lastPick.tons.toFixed(0)} t graded ${b.lastPick.score}` : 'harvested';
  if (b.status === 'dormant') return 'dormant for winter';
  if (b.status === 'growing') return 'canopy growing, fruit still green';
  if (isAtRisk(b)) return b.rot > 0.04 ? 'rot spreading after the rain' : 'overripe and shriveling';
  if (isReady(b)) {
    if (heat) return 'ripe and heavy, heat coming';
    if (rain) return `ripe, rain in ${rain.day - s.day} days`;
    return 'ripe, flavors still building';
  }
  const d = daysToReady(s, b);
  return d != null ? `still building sugar, ~${d} days out` : 'still building sugar';
}

export function priorityBlock(s: GameState, region?: Region): Block | null {
  const rip = s.blocks.filter((b) => b.status === 'ripening' && (!region || (b.region ?? 'napa') === region));
  if (!rip.length) return null;
  const score = (b: Block) => (isReady(b) && b.pickDay == null ? 3 : 0) + (isAtRisk(b) ? 2 : 0) + (b.pickDay != null ? 1 : 0) + (isReady(b) ? 1 : 0) - (daysToReady(s, b) ?? 30) / 100;
  return [...rip].sort((a, b) => score(b) - score(a))[0];
}

export interface Feature {
  title: string;
  badge: string;
  sub: string;
  cta: string;
  go: { tab: 'harvest' | 'cellar' | 'market'; block?: string; lot?: string };
  blockId?: string;
}

export function featureCard(s: GameState, region: Region = 'napa'): Feature {
  const b = priorityBlock(s, region);
  if (b) {
    const d = daysToReady(s, b);
    const badge = b.pickDay != null ? `PICK ${dow(b.pickDay).toUpperCase()}` : isAtRisk(b) ? 'AT RISK' : isReady(b) ? 'READY' : d != null ? `${d} DAYS` : 'RIPENING';
    return { title: b.name, badge, sub: `${shortVarietal(b.varietal)} · ${blockCondition(s, b)}`, cta: b.pickDay != null ? 'Review the pick →' : 'Plan the harvest →', go: { tab: 'harvest', block: b.id }, blockId: b.id };
  }
  const press = s.lots.find((l) => l.stage === 'pressable');
  if (press) return { title: press.name, badge: 'PRESS', sub: `Fermentation done in ${press.tank} · choose a barrel program`, cta: 'Go to the cellar →', go: { tab: 'cellar', lot: press.id } };
  const bottle = s.lots.find((l) => canBottle(l) && l.ageDays >= l.targetDays);
  if (bottle) return { title: bottle.name, badge: 'BOTTLE', sub: 'Finished aging · ready for bottle', cta: 'Go to the cellar →', go: { tab: 'cellar', lot: bottle.id } };
  const rel = s.lots.find((l) => l.stage === 'bottled');
  if (rel) return { title: rel.name, badge: `${rel.score} PTS`, sub: `${rel.cases.toLocaleString()} cases in bottle · ready to release`, cta: `Release the ${rel.vintage} →`, go: { tab: 'market', lot: rel.id } };
  const doy = doyOf(s.day);
  const growing = s.blocks.filter((x) => x.status === 'growing' && (x.region ?? 'napa') === region);
  let sub = region === 'nz' ? 'Southern winter. Pruning crews are in the blocks.' : 'The vines are asleep. Pruning crews are out.';
  if (growing.length) {
    const daysOut = Math.min(...growing.map((x) => (x.veraisonDoy - doy + 365) % 365));
    const wk = Math.max(1, Math.round(daysOut / 7));
    sub = `Veraison expected in ~${wk} week${wk === 1 ? '' : 's'}`;
  } else if (region === 'napa' ? doy >= 322 : doy >= 136 && doy < 160) sub = 'Harvest is in. The cellar is busy.';
  return { title: seasonName(s.day, region), badge: region === 'nz' ? 'NEW ZEALAND' : 'ESTATE', sub, cta: 'Visit the cellar →', go: { tab: 'cellar' } };
}

export function rosaLine(s: GameState, region: Region = 'napa'): string {
  const b = priorityBlock(s, region);
  const otherRegion: Region = region === 'nz' ? 'napa' : 'nz';
  const otherReady = s.nzUnlocked ? s.blocks.find((x) => (x.region ?? 'napa') === otherRegion && isReady(x) && x.pickDay == null) : null;
  const heat = heatDay(s, region);
  const rain = rainDay(s, region);
  const short = (x: Block) => (x.varietal === 'Cabernet Sauvignon' ? 'Cab' : x.varietal === 'Cabernet Franc' ? 'Franc' : shortVarietal(x.varietal));
  const press = s.lots.find((l) => l.stage === 'pressable');
  if (press) return `${press.tank} is dry. Let’s get the ${press.name} into barrel before it sits too long.`;
  const ready = s.blocks.filter((x) => isReady(x) && x.pickDay == null && (x.region ?? 'napa') === region);
  if (ready.length && freeTanks(s) === 0) return 'Every tank is full. Press something or buy a tank, or that fruit hangs.';
  if (b && isReady(b) && b.pickDay == null) {
    if (isAtRisk(b)) return `${b.name} is slipping. Bring it in this week.`;
    if (heat) return `That ${short(b)} won’t wait once the heat lands.`;
    if (rain) return `Rain in ${rain.day - s.day} days. I want ${b.short} in before it.`;
    return `${b.short} tastes great. Another few days could make it sing.`;
  }
  if (otherReady) return `${otherReady.name} is ripe in ${otherRegion === 'nz' ? 'New Zealand' : 'Napa'}. Switch regions to book the crew.`;
  const pendingBarrels = s.blocks.filter((x) => x.status === 'ripening').reduce((a, x) => a + Math.round(x.acres * x.tonsPerAcre * 2.4), 0) +
    s.lots.filter((l) => l.stage === 'fermenting' && l.color === 'red').reduce((a, l: Lot) => a + barrelsFor(l), 0);
  if (pendingBarrels > s.barrelCapacity - barrelsUsed(s)) return `We’re short on barrels for this harvest. We need room for about ${pendingBarrels}.`;
  if (b?.pickDay != null) return `Crew is booked for ${b.short} on ${dow(b.pickDay)}. Hit End week when you’re ready.`;
  if (s.futures) return 'A merchant wants futures. Cash now, but we give up the upside.';
  const bottle = s.lots.find((l) => canBottle(l) && l.ageDays >= l.targetDays);
  if (bottle) return `The ${bottle.name} is ready for bottle.`;
  const rel = s.lots.find((l) => l.stage === 'bottled');
  if (rel) return `The ${rel.vintage} is sitting in bottle. The mailing list is asking.`;
  if (b) return `${b.short} needs more hang time. Patience.`;
  if (s.cash < 300000) return 'Money’s tight. Sell some library wine or take a futures deal.';
  return region === 'nz' ? 'Cool alpine air across the South Island. Vines are right on schedule.' : 'Quiet in the cellar. Good time to taste through the barrels.';
}
