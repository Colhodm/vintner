import { calYear, doyOf } from './calendar';
import { fmtMoney } from './format';
import { nextRand } from './rng';
import type { GameState, PendingEvent } from './types';
import { estScore } from './cellar';
import { expectedTons } from './vineyard';

interface Choice {
  label: string;
  detail: string;
}
interface EventDef {
  title: string;
  body: (s: GameState, p: PendingEvent['params']) => string;
  choices: (s: GameState, p: PendingEvent['params']) => Choice[];
  resolve: (s: GameState, p: PendingEvent['params'], choice: number) => string;
}

const blockById = (s: GameState, id: unknown) => s.blocks.find((b) => b.id === id)!;
const lotById = (s: GameState, id: unknown) => s.lots.find((l) => l.id === id);

export const EVENTS: Record<string, EventDef> = {
  frost: {
    title: 'Frost warning',
    body: () => 'Clear skies and 29°F forecast tonight, right on top of fresh budbreak. The low blocks by the creek are exposed.',
    choices: () => [
      { label: 'Run the wind machines', detail: '$18k in fuel and crew, shoots protected' },
      { label: 'Risk it', detail: 'Maybe nothing happens. Maybe you lose a quarter of the crop' },
    ],
    resolve: (s, _p, c) => {
      if (c === 0) {
        s.cash -= 18000;
        return 'The fans roared all night. Not a single burnt shoot.';
      }
      if (nextRand(s) < 0.45) {
        const hit = s.blocks.filter((b) => (b.id === 'creekside' || b.id === 'river' || b.id === 'benchland') && b.status === 'growing');
        if (!hit.length) return 'The frost brushed the valley floor, but the low blocks had no exposed shoots.';
        hit.forEach((b) => (b.yieldMult *= 0.75));
        return `Frost burned the low blocks. ${hit.map((b) => b.short).join(', ')} lost a quarter of their crop.`;
      }
      return 'The frost stayed in the forecast. Lucky night.';
    },
  },
  greenHarvest: {
    title: 'Green harvest?',
    body: (s, p) => `Rosa walked ${blockById(s, p.block).name} this morning. The vines are carrying a heavy crop. Dropping some clusters now would concentrate what's left.`,
    choices: () => [
      { label: 'Drop 20% of the fruit', detail: 'Lower yield, better wine (+1.5 pts)' },
      { label: 'Keep the full crop', detail: 'More tons, a little less depth' },
    ],
    resolve: (s, p, c) => {
      const b = blockById(s, p.block);
      if (c === 0) {
        b.yieldMult *= 0.8;
        b.qualityMod += 1.5;
        s.cash -= 6000;
        return `${b.name} thinned. The remaining clusters should be something special.`;
      }
      b.yieldMult *= 1.05;
      b.qualityMod -= 0.5;
      return `${b.name} keeps its full crop.`;
    },
  },
  bulkOffer: {
    title: 'A négociant calls',
    body: (s, p) => {
      const b = blockById(s, p.block);
      return `A Healdsburg négociant wants all of ${b.name}'s ${b.short === b.name ? '' : ''}fruit on the vine: about ${Math.round(expectedTons(b))} tons at ${fmtMoney(Number(p.perTon))}/ton, paid today.`;
    },
    choices: (s, p) => {
      const b = blockById(s, p.block);
      return [
        { label: `Sell for ${fmtMoney(Number(p.perTon) * expectedTons(b))}`, detail: 'Cash now, one less block to pick' },
        { label: 'Keep the fruit', detail: 'Make the wine yourself' },
      ];
    },
    resolve: (s, p, c) => {
      const b = blockById(s, p.block);
      if (c === 0) {
        const v = Number(p.perTon) * expectedTons(b);
        s.cash += v;
        b.status = 'picked';
        b.pickDay = null;
        b.lastPick = null;
        return `Sold ${b.name} for ${fmtMoney(v)}. Their crew picks it tomorrow.`;
      }
      return `${b.name} stays in the family.`;
    },
  },
  smoke: {
    title: 'Wildfire smoke',
    body: () => 'A fire is burning in the hills east of Lake Berryessa. Smoke is drifting into the valley. Grapes still on the vine can pick up smoke taint.',
    choices: () => [
      { label: 'Spray kaolin and rinse fruit', detail: '$24k, cuts the risk in half' },
      { label: 'Wait it out', detail: 'Pray the wind shifts' },
    ],
    resolve: (s, _p, c) => {
      const exposed = s.blocks.filter((b) => b.status === 'ripening');
      if (c === 0) s.cash -= 24000;
      const chance = c === 0 ? 0.25 : 0.55;
      if (nextRand(s) < chance) {
        exposed.forEach((b) => (b.smoke += c === 0 ? 0.4 : 0.8));
        return `Ash on the leaves. ${exposed.map((b) => b.short).join(', ')} picked up some smoke character.`;
      }
      return 'The wind turned west overnight. The fruit is clean.';
    },
  },
  va: {
    title: 'Volatile acidity',
    body: (s, p) => `A few barrels of the ${lotById(s, p.lot)?.name} are showing a whiff of nail polish. Rosa wants to rack and top up the lot.`,
    choices: () => [
      { label: 'Rack and top up', detail: '$9k in labor and lost wine' },
      { label: 'Leave it', detail: 'It might settle. It might spread' },
    ],
    resolve: (s, p, c) => {
      const lot = lotById(s, p.lot);
      if (!lot) return 'The lot is gone.';
      if (c === 0) {
        s.cash -= 9000;
        return 'Racked, topped and sulfured. The lot is clean.';
      }
      if (nextRand(s) < 0.45) {
        lot.quality -= 2;
        return `The VA spread. The ${lot.name} lost some polish.`;
      }
      return 'It settled. Rosa still frowns at those barrels.';
    },
  },
  criticVisit: {
    title: 'A critic drops by',
    body: () => 'A writer from The Valley Ledger is in the tasting room asking about your older vintages.',
    choices: (s, p) => [
      { label: `Open the ${lotById(s, p.lot)?.vintage} library`, detail: 'Pour 10 cases worth of tastings, +3 reputation' },
      { label: 'Polite tour only', detail: 'Keep the bottles' },
    ],
    resolve: (s, p, c) => {
      const lot = lotById(s, p.lot);
      if (c === 0 && lot) {
        lot.libraryCases = Math.max(0, lot.libraryCases - 10);
        s.rep = Math.min(100, s.rep + 3);
        return 'She left with stained teeth and a notebook full of superlatives. Reputation +3.';
      }
      return 'A nice visit. Nothing written.';
    },
  },
  cooling: {
    title: 'Tank cooling failure',
    body: (s, p) => `The glycol chiller on ${lotById(s, p.lot)?.tank} quit overnight. The ${lotById(s, p.lot)?.name} ferment is running hot.`,
    choices: () => [
      { label: 'Rent a chiller', detail: '$14k, ferment stays clean' },
      { label: 'Ride it out', detail: 'Hot ferments can cook the fruit' },
    ],
    resolve: (s, p, c) => {
      const lot = lotById(s, p.lot);
      if (!lot) return '';
      if (c === 0) {
        s.cash -= 14000;
        return 'The rental chiller arrived by noon. Fermentation back to 82°F.';
      }
      if (nextRand(s) < 0.6) {
        lot.quality -= 1.5;
        return 'It peaked at 96°F. A little jammy now.';
      }
      return 'It peaked at 89°F and settled down. Close call.';
    },
  },
  club: {
    title: 'Wine club drive',
    body: () => 'Your marketing lead wants to run a spring tasting tour in San Francisco, LA and New York to grow the mailing list.',
    choices: () => [
      { label: 'Fund the tour', detail: '$60k, +4 reputation' },
      { label: 'Not this year', detail: 'Save the cash' },
    ],
    resolve: (s, _p, c) => {
      if (c === 0) {
        s.cash -= 60000;
        s.rep = Math.min(100, s.rep + 4);
        return 'Packed rooms in three cities. The mailing list waitlist grew. Reputation +4.';
      }
      return 'Maybe next year.';
    },
  },
  nzFrost: {
    title: 'Central Otago frost',
    body: () => 'A clear southerly front is dropping temperatures to 27°F over Bannockburn tonight. Your New Zealand spring shoots are exposed.',
    choices: () => [
      { label: 'Fly frost helicopters', detail: '$22k for choppers & frost pots, shoots protected' },
      { label: 'Risk it', detail: 'Could lose a quarter of the NZ crop' },
    ],
    resolve: (s, _p, c) => {
      if (c === 0) {
        s.cash -= 22000;
        return 'Helicopters hovered over the valley till dawn. Not a shoot touched.';
      }
      if (nextRand(s) < 0.45) {
        const hit = s.blocks.filter((b) => b.region === 'nz' && b.status === 'growing');
        if (!hit.length) return 'The frost settled on dormant ground. No damage done.';
        hit.forEach((b) => (b.yieldMult *= 0.75));
        return `Southerly frost nipped ${hit.map((b) => b.short).join(', ')} for a quarter of the crop.`;
      }
      return 'Cloud cover rolled off the Remarkables in time. Lucky night.';
    },
  },
  nzExport: {
    title: 'London & Tokyo showcase',
    body: () => 'New Zealand Winegrowers invited Calloway South to pour Marlborough and Central Otago allocations for sommeliers in London and Tokyo.',
    choices: () => [
      { label: 'Join the showcase', detail: '$55k, +4 reputation' },
      { label: 'Skip it', detail: 'Save the cash' },
    ],
    resolve: (s, _p, c) => {
      if (c === 0) {
        s.cash -= 55000;
        s.rep = Math.min(100, s.rep + 4);
        return 'Sommeliers lined up for the Bannockburn and Wairau pours. Reputation +4.';
      }
      return 'Maybe next vintage.';
    },
  },
};

export function rollEvent(s: GameState): PendingEvent | null {
  const doy = doyOf(s.day);
  const yr = calYear(s.day);
  const seen = (k: string) => s.eventsSeen[k] === yr;
  const ripening = s.blocks.filter((b) => b.status === 'ripening');
  const growing = s.blocks.filter((b) => b.status === 'growing');
  const aging = s.lots.filter((l) => l.stage === 'aging' && l.oak !== 'steel');
  const fermenting = s.lots.filter((l) => l.stage === 'fermenting');
  const library = s.lots.filter((l) => l.stage === 'released' && l.libraryCases >= 20);
  const opts: [string, number, PendingEvent['params']][] = [];
  if (doy >= 70 && doy < 125 && !seen('frost')) opts.push(['frost', 0.45, {}]);
  if (s.nzUnlocked && doy >= 250 && doy < 305 && !seen('nzFrost')) opts.push(['nzFrost', 0.45, {}]);
  if (doy >= 120 && doy < 170 && !seen('club')) opts.push(['club', 0.35, {}]);
  if (s.nzUnlocked && doy >= 300 && doy < 350 && !seen('nzExport')) opts.push(['nzExport', 0.35, {}]);
  if (doy >= 150 && doy < 200 && growing.length && !seen('greenHarvest'))
    opts.push(['greenHarvest', 0.6, { block: growing[Math.floor(nextRand(s) * growing.length)].id }]);
  if (doy >= 215 && doy < 265 && ripening.length && !seen('bulkOffer')) {
    const b = ripening[Math.floor(nextRand(s) * ripening.length)];
    opts.push(['bulkOffer', 0.18, { block: b.id, perTon: Math.round((b.varietal.startsWith('Cab') ? 7800 : 3600) * (0.9 + nextRand(s) * 0.3)) }]);
  }
  if (doy >= 225 && doy < 290 && ripening.length && !seen('smoke')) opts.push(['smoke', 0.08, {}]);
  if (aging.length && !seen('va')) opts.push(['va', 0.06, { lot: aging[Math.floor(nextRand(s) * aging.length)].id }]);
  if (fermenting.length && !seen('cooling')) opts.push(['cooling', 0.12, { lot: fermenting[0].id }]);
  if (library.length && !seen('criticVisit')) opts.push(['criticVisit', 0.07, { lot: library[0].id }]);
  for (const [kind, p, params] of opts) {
    if (nextRand(s) < p) {
      s.eventsSeen[kind] = yr;
      return { kind, params };
    }
  }
  return null;
}

export function resolveEvent(s: GameState, choice: number): string {
  const ev = s.events.shift();
  if (!ev) return '';
  return EVENTS[ev.kind].resolve(s, ev.params, choice);
}

export { estScore };
