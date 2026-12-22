import type { ReactNode } from 'react';
import { calYear, dateLabel } from '../engine/calendar';
import { barrelsFor, barrelsUsed, blendTargets, bulkValue, canBottle, drinkingWindow, earlyPenalty, estScore, libraryPrice, OAK, pressCost } from '../engine/cellar';
import { EVENTS } from '../engine/events';
import { fmtMoney } from '../engine/format';
import { NZ_EXPANSION_BARRELS, NZ_EXPANSION_COST, NZ_EXPANSION_TANKS } from '../engine/game';
import type { GameState, Lot, OakProgram, Tone } from '../engine/types';

export function Sheet({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="grab" />
        {children}
      </div>
    </div>
  );
}

const toneColor: Record<Tone, string> = { good: '#9FC08A', bad: '#E9A47A', warn: '#F0C46A', info: '#8A8172' };

export function SummarySheet({ s, onClose }: { s: GameState; onClose: () => void }) {
  const sm = s.summary!;
  return (
    <Sheet onClose={onClose}>
      <span className="lbl">{dateLabel(s.day)}</span>
      <h2>{sm.title}</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {sm.lines.map((l, i) => (
          <div className="sum-line" key={i}>
            <span className="d" style={{ background: toneColor[l.tone] }} />
            <span>{l.text}</span>
          </div>
        ))}
      </div>
      <button className="btn" onClick={onClose}>
        Continue
      </button>
    </Sheet>
  );
}

export function EventSheet({ s, onChoose }: { s: GameState; onChoose: (i: number) => void }) {
  const ev = s.events[0];
  const def = EVENTS[ev.kind];
  return (
    <Sheet>
      <span className="lbl">Decision</span>
      <h2>{def.title}</h2>
      <span style={{ fontSize: 14, lineHeight: 1.45, color: '#d9d0c3' }}>{def.body(s, ev.params)}</span>
      {def.choices(s, ev.params).map((c, i) => (
        <button key={i} className={`choice${i === 0 ? ' primary' : ''}`} onClick={() => onChoose(i)}>
          <b>{c.label}</b>
          <span>{c.detail}</span>
        </button>
      ))}
    </Sheet>
  );
}

export function ResultSheet({ title, body, onClose }: { title: string; body: string; onClose: () => void }) {
  return (
    <Sheet onClose={onClose}>
      <h2>{title}</h2>
      <span style={{ fontSize: 14, lineHeight: 1.45, color: '#d9d0c3', whiteSpace: 'pre-line' }}>{body}</span>
      <button className="btn" onClick={onClose}>
        OK
      </button>
    </Sheet>
  );
}

export type LotAction = { kind: 'press'; oak: OakProgram } | { kind: 'bulk' } | { kind: 'taste' } | { kind: 'bottle' } | { kind: 'blend'; into: string } | { kind: 'market' } | { kind: 'library' } | { kind: 'expand' };

export function LotSheet({ s, lot, onAction, onClose }: { s: GameState; lot: Lot; onAction: (a: LotAction) => void; onClose: () => void }) {
  const free = s.barrelCapacity - barrelsUsed(s);
  const need = barrelsFor(lot);
  const win = drinkingWindow(lot);
  const programs: OakProgram[] = lot.color === 'red' ? ['reserve', 'estate', 'neutral'] : ['steel', 'neutral', 'estate'];
  const ageMo = Math.floor(lot.ageDays / 30.4);
  const tgtMo = Math.round(lot.targetDays / 30.4);
  return (
    <Sheet onClose={onClose}>
      <span className="lbl">{lot.stage === 'fermenting' ? 'Fermenting' : lot.stage === 'pressable' ? 'Ready to press' : lot.stage === 'aging' ? 'In barrel' : lot.stage === 'bottled' ? 'In bottle' : 'Library'}</span>
      <h2>{lot.name}</h2>
      <div>
        <div className="kv">
          <span>Fruit</span>
          <span>
            {lot.blockName} {lot.varietal} · {lot.tons.toFixed(1)} t
          </span>
        </div>
        {lot.stage === 'fermenting' && (
          <div className="kv">
            <span>Tank</span>
            <span>
              {lot.tank} · day {lot.fermentDay} of {lot.fermentDays}
            </span>
          </div>
        )}
        {lot.stage === 'aging' && (
          <div className="kv">
            <span>Program</span>
            <span>
              {OAK[lot.oak!].label} · {ageMo} of {tgtMo} mo
            </span>
          </div>
        )}
        {lot.cases > 0 && (
          <div className="kv">
            <span>Volume</span>
            <span>
              {lot.barrels ? `${lot.barrels} barrels · ` : ''}
              {lot.cases.toLocaleString()} cases
            </span>
          </div>
        )}
        {lot.blend && (
          <div className="kv">
            <span>Blended with</span>
            <span>{lot.blend}</span>
          </div>
        )}
        <div className="kv">
          <span>{lot.score != null ? 'Critic score' : 'Your read'}</span>
          <span>{lot.score != null ? `${lot.score} pts` : lot.tasteRange ? `${lot.tasteRange[0]}–${lot.tasteRange[1]} pts (tasted ${Math.round((s.day - lot.tastedDay!) / 7)} wk ago)` : 'Taste to find out'}</span>
        </div>
        {lot.futuresCases > 0 && (
          <div className="kv">
            <span>Futures sold</span>
            <span>
              {lot.futuresCases} cs @ ${lot.futuresPrice}
            </span>
          </div>
        )}
        {lot.color === 'red' && lot.stage !== 'fermenting' && (
          <div className="kv">
            <span>Drinking window</span>
            <span>
              {win.start}–{win.end} · peak {win.peakStart}–{win.peakEnd}
            </span>
          </div>
        )}
      </div>
      {lot.tasteNote && lot.stage === 'aging' && <span style={{ fontSize: 14, fontStyle: 'italic', color: '#d9d0c3' }}>“{lot.tasteNote}”</span>}

      {lot.stage === 'fermenting' && <span className="sub">Fermentation finishes in {lot.fermentDays - lot.fermentDay} days. Then press it and choose an oak program.</span>}

      {lot.stage === 'pressable' && (
        <>
          <span className="lbl">Choose a program · {free} barrels free</span>
          {programs.map((p) => {
            const b = p === 'steel' ? 0 : need;
            const cost = pressCost(lot, p);
            const ok = b <= free && s.cash >= cost;
            return (
              <button key={p} className={`choice${p === programs[0] ? ' primary' : ''}`} disabled={!ok} onClick={() => onAction({ kind: 'press', oak: p })}>
                <b>
                  {OAK[p].label} · {OAK[p].months} mo
                </b>
                <span>
                  {OAK[p].desc} · {b ? `${b} barrels` : 'no barrels'} · {cost ? `${fmtMoney(cost)} new oak` : 'no new oak'}
                  {b > free ? ' · not enough room' : ''}
                </span>
              </button>
            );
          })}
          {need > free && (
            <button className="choice" disabled={s.cash < 90000} onClick={() => onAction({ kind: 'expand' })}>
              <b>Expand barrel room +60 · $90k</b>
              <span>Room for this lot and more next harvest</span>
            </button>
          )}
          <button className="choice" onClick={() => onAction({ kind: 'bulk' })}>
            <b>Sell as bulk wine · {fmtMoney(bulkValue(lot))}</b>
            <span>Cash now, frees the tank, no label</span>
          </button>
          {lot.pressableDays > 0 && <span className="sub" style={{ color: 'var(--heat)' }}>Sitting on skins {lot.pressableDays} days. It loses a little quality each week.</span>}
        </>
      )}

      {lot.stage === 'aging' && (
        <>
          <button className="choice" onClick={() => onAction({ kind: 'taste' })}>
            <b>Taste from barrel</b>
            <span>Narrows your read of the final score</span>
          </button>
          {canBottle(lot) && (
            <button className="choice primary" onClick={() => onAction({ kind: 'bottle' })}>
              <b>Bottle now · {fmtMoney(lot.cases * 36)}</b>
              <span>{earlyPenalty(lot) > 0.5 ? `Early: about −${earlyPenalty(lot).toFixed(0)} pts` : 'Fully aged. Score is set at bottling'}</span>
            </button>
          )}
          {!canBottle(lot) && <span className="sub">Can bottle after {Math.round(tgtMo * 0.7)} months (full {tgtMo}).</span>}
          {blendTargets(s, lot).map((t) => (
            <button key={t.id} className="choice" onClick={() => onAction({ kind: 'blend', into: t.id })}>
              <b>Blend into {t.name}</b>
              <span>
                {lot.barrels} barrels → {t.barrels + lot.barrels}. {lot.varietal !== t.varietal && lot.barrels / (lot.barrels + t.barrels) <= 0.35 ? 'A splash of a different grape can lift it.' : 'Averages the quality.'}
              </span>
            </button>
          ))}
        </>
      )}

      {lot.stage === 'bottled' && (
        <button className="btn" onClick={() => onAction({ kind: 'market' })}>
          Plan the release
        </button>
      )}
      {lot.stage === 'released' && lot.libraryCases > 0 && (
        <button className="btn" disabled={s.collectorDemand < 1} onClick={() => onAction({ kind: 'library' })}>
          Sell 25 cases · ${libraryPrice(s, lot)}/btl
        </button>
      )}
      {lot.stage !== 'released' && lot.score == null && <span className="sub" style={{ textAlign: 'center' }}>Estimate today ≈{Math.round(estScore(lot))} pts · vintage {lot.vintage} · now {calYear(s.day)}</span>}
    </Sheet>
  );
}

export function MenuSheet({ s, onNew, onHelp, onExpandNZ, onClose }: { s: GameState; onNew: () => void; onHelp: () => void; onExpandNZ: () => void; onClose: () => void }) {
  return (
    <Sheet onClose={onClose}>
      <span className="lbl">{s.nzUnlocked ? 'Calloway Estates · Napa & New Zealand' : 'Calloway Ridge · Oakville, Napa'}</span>
      <h2>Your estate</h2>
      <div>
        <div className="kv">
          <span>Today</span>
          <span>{dateLabel(s.day)}</span>
        </div>
        <div className="kv">
          <span>Regions</span>
          <span>{s.nzUnlocked ? 'Napa Valley · New Zealand' : 'Oakville, Napa Valley'}</span>
        </div>
        <div className="kv">
          <span>Cash</span>
          <span>{fmtMoney(s.cash)}</span>
        </div>
        <div className="kv">
          <span>Reputation</span>
          <span>★ {Math.round(s.rep)}</span>
        </div>
        <div className="kv">
          <span>Revenue since start</span>
          <span>{fmtMoney(s.totals.revenue)}</span>
        </div>
        <div className="kv">
          <span>Cases sold</span>
          <span>{s.totals.casesSold.toLocaleString()}</span>
        </div>
        <div className="kv">
          <span>Best score</span>
          <span>{s.totals.bestScore || '–'}</span>
        </div>
      </div>
      {!s.nzUnlocked && (
        <button className="btn wine small" onClick={onExpandNZ}>
          Expand to New Zealand · {fmtMoney(NZ_EXPANSION_COST)}
        </button>
      )}
      <button className="btn ghost small" onClick={onHelp}>
        How to play
      </button>
      <button
        className="btn ghost small"
        style={{ color: 'var(--heat)' }}
        onClick={() => {
          if (confirm('Start a new estate? Your current game will be lost.')) onNew();
        }}
      >
        New game
      </button>
      <button className="btn" onClick={onClose}>
        Back to the vineyard
      </button>
      <span className="footer-link">Progress saves automatically on this device.</span>
    </Sheet>
  );
}

export function ExpandNZSheet({ s, onConfirm, onClose }: { s: GameState; onConfirm: () => void; onClose: () => void }) {
  const canAfford = s.cash >= NZ_EXPANSION_COST;
  return (
    <Sheet onClose={onClose}>
      <span className="lbl">International expansion</span>
      <h2>New Zealand</h2>
      <span style={{ fontSize: 14, lineHeight: 1.45, color: '#d9d0c3' }}>
        Acquire Calloway South across Marlborough, Central Otago, and Hawke’s Bay. Southern Hemisphere seasons run opposite Napa, giving you a second harvest every Feb–May.
      </span>
      <div>
        <div className="kv">
          <span>Wairau Valley · Marlborough</span>
          <span>Sauvignon Blanc · 9 ac</span>
        </div>
        <div className="kv">
          <span>Bannockburn · Central Otago</span>
          <span>Pinot Noir · 7 ac</span>
        </div>
        <div className="kv">
          <span>Gimblett Gravels · Hawke’s Bay</span>
          <span>Syrah · 6.5 ac</span>
        </div>
        <div className="kv">
          <span>Cellar capacity included</span>
          <span>+{NZ_EXPANSION_TANKS} tanks · +{NZ_EXPANSION_BARRELS} barrels</span>
        </div>
        <div className="kv">
          <span>Investment</span>
          <span>{fmtMoney(NZ_EXPANSION_COST)}</span>
        </div>
      </div>
      <button className="btn" disabled={!canAfford} onClick={onConfirm}>
        {canAfford ? `Expand to New Zealand · ${fmtMoney(NZ_EXPANSION_COST)}` : `Need ${fmtMoney(NZ_EXPANSION_COST)} cash`}
      </button>
      <button className="btn ghost small" onClick={onClose}>
        Not yet
      </button>
    </Sheet>
  );
}

export function HelpSheet({ onClose, first }: { onClose: () => void; first?: boolean }) {
  const items = [
    ['Harvest', 'Watch sugar, acid and seeds. Pick too early and it’s green, too late and heat or rain cost you. Tap a block, pick a day, then End week.'],
    ['Cellar', 'Fruit ferments in tank for about two weeks. Press it into a program: reserve new oak scores highest but costs barrels and time.'],
    ['Market', 'Bottled wine gets a critic score. Split it between your mailing list, restaurants, distributors, and library cases that gain value.'],
    ['Money', 'The estate burns about $450k a month in payroll and farming. Futures and library sales buy you time. Run out of cash and the bank takes over.'],
  ];
  return (
    <Sheet onClose={onClose}>
      <span className="lbl">{first ? 'Welcome to Calloway Ridge' : 'How to play'}</span>
      <h2>{first ? 'It’s late September in Oakville.' : 'Making great wine'}</h2>
      {first && <span style={{ fontSize: 14, color: '#d9d0c3', lineHeight: 1.45 }}>A heat wave is coming, your Cab is nearly ripe, and two tanks are already fermenting. Rosa, your winemaker, will keep you honest.</span>}
      {items.map(([t, d]) => (
        <div key={t} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <b style={{ fontSize: 15 }}>{t}</b>
          <span className="sub" style={{ fontSize: 13, lineHeight: 1.45 }}>
            {d}
          </span>
        </div>
      ))}
      <button className="btn" onClick={onClose}>
        {first ? 'Start the harvest' : 'Got it'}
      </button>
    </Sheet>
  );
}
