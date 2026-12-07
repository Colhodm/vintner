import { useState } from 'react';
import { calYear } from '../engine/calendar';
import { barrelsUsed, canBottle, cellarValue, drinkingWindow, estScore, EXPAND_BARRELS, EXPAND_COST, EXPAND_TANK_COST, libraryPrice, OAK } from '../engine/cellar';
import { fmtMoney } from '../engine/format';
import type { GameState, Lot } from '../engine/types';

function lotAction(s: GameState, l: Lot): { text: string; go: boolean } {
  if (l.stage === 'fermenting') return { text: `Press in ${l.fermentDays - l.fermentDay}d`, go: false };
  if (l.stage === 'pressable') return { text: 'Press now ›', go: true };
  if (l.stage === 'aging') {
    if (l.ageDays >= l.targetDays) return { text: 'Bottle now ›', go: true };
    if (l.tastedDay == null || s.day - l.tastedDay > 120) return { text: 'Taste now ›', go: false };
    const mo = Math.ceil((l.targetDays - l.ageDays) / 30.4);
    return { text: `${mo} mo left`, go: false };
  }
  if (l.stage === 'bottled') return { text: 'Release ›', go: true };
  return { text: `${l.libraryCases} cs`, go: false };
}

function lotSub(l: Lot): string {
  if (l.stage === 'fermenting') return `Fermenting · steel tank ${l.tank} · day ${l.fermentDay} of ${l.fermentDays}`;
  if (l.stage === 'pressable') return `Dry in ${l.tank} · ${l.tons.toFixed(0)} t · choose a barrel program`;
  if (l.stage === 'aging') {
    const mo = Math.floor(l.ageDays / 30.4);
    const tot = Math.round(l.targetDays / 30.4);
    if (l.oak === 'steel') return `${l.cases.toLocaleString()} cases · stainless steel · ${mo} of ${tot} mo`;
    const oak = l.oak === 'reserve' ? '80% new French oak' : l.oak === 'estate' ? '40% new oak' : 'neutral oak';
    return `${l.barrels} barrels · ${oak} · ${mo} of ${tot} mo${l.blend ? ` · w/ ${l.blend}` : ''}`;
  }
  if (l.stage === 'bottled') return `${(l.cases - l.futuresCases).toLocaleString()} cases · ${l.score} points · ready to release`;
  return `${l.libraryCases.toLocaleString()} cases in library · ${l.score} pts`;
}

const progress = (l: Lot) => (l.stage === 'fermenting' ? l.fermentDay / l.fermentDays : l.stage === 'pressable' ? 1 : l.targetDays ? Math.min(1, l.ageDays / l.targetDays) : 1);

export function Cellar({ s, onLot, onExpand, onTank }: { s: GameState; onLot: (id: string) => void; onExpand: () => void; onTank: () => void }) {
  const [tab, setTab] = useState<'barrel' | 'bottled'>('barrel');
  const value = cellarValue(s);
  const delta = s.yearStartValue ? (value / s.yearStartValue - 1) * 100 : 0;
  const used = barrelsUsed(s);
  const inBarrel = s.lots.filter((l) => ['fermenting', 'pressable', 'aging'].includes(l.stage)).sort((a, b) => b.vintage - a.vintage);
  const bottled = s.lots.filter((l) => l.stage === 'bottled' || (l.stage === 'released' && l.libraryCases > 0)).sort((a, b) => b.vintage - a.vintage);
  const list = tab === 'barrel' ? inBarrel : bottled;
  const yr = calYear(s.day);
  const axis0 = yr - 1;
  const span = 20;
  const windows = s.lots
    .filter((l) => l.color === 'red' && (l.stage !== 'released' || l.libraryCases > 0))
    .sort((a, b) => a.vintage - b.vintage)
    .slice(-4)
    .map((l) => ({ l, w: drinkingWindow(l) }));
  const pct = (y: number) => Math.max(0, Math.min(100, ((y - axis0) / span) * 100));
  return (
    <div className="screen">
      <div className="screen-pad">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="lbl">Barrel room</span>
            <h1 className="title" style={{ fontSize: 32 }}>Cellar</h1>
          </div>
          <span className="sub">
            {s.tanks - s.lots.filter((l) => l.tank).length} of {s.tanks} tanks free
          </span>
        </div>
        <div className="grid2">
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="lbl">Cellar value</div>
            <div style={{ fontSize: 18, fontWeight: 600, marginTop: 2 }}>
              {fmtMoney(value)}{' '}
              <span style={{ fontSize: 12, color: delta >= 0 ? 'var(--green)' : 'var(--heat)', fontWeight: 500 }}>
                {delta >= 0 ? '+' : ''}
                {delta.toFixed(0)}%
              </span>
            </div>
          </div>
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="lbl">Barrels</div>
            <div style={{ fontSize: 18, fontWeight: 600, marginTop: 2 }}>
              {used} <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>/ {s.barrelCapacity}</span>
            </div>
          </div>
        </div>
        <div className="seg" role="group" aria-label="Show lots">
          <button className={tab === 'barrel' ? 'on' : ''} onClick={() => setTab('barrel')}>
            In barrel
          </button>
          <button className={tab === 'bottled' ? 'on' : ''} onClick={() => setTab('bottled')}>
            Bottled
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {list.length === 0 && <div className="empty">{tab === 'barrel' ? 'Nothing fermenting or in barrel.' : 'No bottled wine on hand.'}</div>}
          {list.map((l) => {
            const a = lotAction(s, l);
            const hl = a.go || (l.stage === 'aging' && canBottle(l) && l.ageDays >= l.targetDays);
            return (
              <button key={l.id} className={`lot${hl ? ' hl' : ''}`} onClick={() => onLot(l.id)}>
                <span className="row">
                  <span className="nm">{l.name}</span>
                  <span className={`act${a.go || a.text.startsWith('Taste') ? ' go' : ''}`} style={a.text.startsWith('Press in') ? { color: 'var(--gold-2)', fontWeight: 400 } : undefined}>
                    {a.text}
                  </span>
                </span>
                <span className="sub">{lotSub(l)}</span>
                {tab === 'barrel' && (
                  <span className="bar">
                    <span style={{ width: `${Math.round(progress(l) * 100)}%` }} />
                  </span>
                )}
                {l.stage === 'released' && <span className="sub">Library price ${libraryPrice(s, l)}/btl</span>}
              </button>
            );
          })}
        </div>
        {windows.length > 0 && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14 }}>
            <span className="row" style={{ alignItems: 'baseline' }}>
              <span className="lbl">Drinking windows</span>
              <span style={{ fontSize: 11, color: 'var(--gold-2)', fontWeight: 600 }}>│ now</span>
            </span>
            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ position: 'absolute', left: `${pct(yr + 0.7)}%`, top: -2, bottom: -2, width: 2, background: 'var(--gold-2)', zIndex: 1 }} />
              {windows.map(({ l, w }) => (
                <div key={l.id} style={{ position: 'relative', height: 10 }} title={`${l.name}: ${w.start}–${w.end}`}>
                  <div style={{ position: 'absolute', left: `${pct(w.start)}%`, width: `${pct(w.end) - pct(w.start)}%`, height: 10, borderRadius: 5, background: '#5A2A33' }} />
                  <div style={{ position: 'absolute', left: `${pct(w.peakStart)}%`, width: `${pct(w.peakEnd) - pct(w.peakStart)}%`, height: 10, borderRadius: 5, background: '#C24A5E' }} />
                </div>
              ))}
            </div>
            <span className="row" style={{ fontSize: 10, color: 'var(--faint)' }}>
              <span>{axis0}</span>
              <span>{axis0 + span / 2}</span>
              <span>{axis0 + span}</span>
            </span>
            <span className="sub" style={{ fontSize: 11 }}>{windows.map(({ l }) => `${l.vintage} ${l.name.replace(/^\d+ /, '')} ≈${Math.round(estScore(l))}`).join(' · ')}</span>
          </div>
        )}
        <div className="grid2">
          <button className="btn ghost small" onClick={onExpand} disabled={s.cash < EXPAND_COST}>
            +{EXPAND_BARRELS} barrels · {fmtMoney(EXPAND_COST)}
          </button>
          <button className="btn ghost small" onClick={onTank} disabled={s.cash < EXPAND_TANK_COST}>
            +1 tank · {fmtMoney(EXPAND_TANK_COST)}
          </button>
        </div>
        <span className="sub" style={{ textAlign: 'center' }}>Programs: {Object.values(OAK).map((o) => `${o.label.split(' ·')[0]} ${o.months} mo`).join(' · ')}</span>
      </div>
    </div>
  );
}
