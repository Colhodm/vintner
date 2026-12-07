import { useRef, useState } from 'react';
import { calYear } from '../engine/calendar';
import { criticFor, defaultAllocation, drinkingWindow, estScore, libraryPrice, releaseQuote, type Allocation } from '../engine/cellar';
import { fmtMoney } from '../engine/format';
import { round25 } from '../engine/rng';
import type { GameState } from '../engine/types';

const COLORS = ['#C24A5E', '#D9A441', '#8A9B6E', '#4A4038'];
const KEYS: (keyof Allocation)[] = ['mailing', 'restaurants', 'distributors', 'hold'];

export function Market({ s, onRelease, onFutures, onLibrary, onCellar }: { s: GameState; onRelease: (lotId: string, a: Allocation) => void; onFutures: (accept: 'accept' | 'counter' | 'decline') => void; onLibrary: (lotId: string) => void; onCellar: () => void }) {
  const bottled = s.lots.filter((l) => l.stage === 'bottled');
  const [lotId, setLotId] = useState<string | null>(bottled[0]?.id ?? null);
  const lot = bottled.find((l) => l.id === lotId) ?? bottled[0] ?? null;
  const [edit, setEdit] = useState<{ id: string; a: Allocation } | null>(null);
  const alloc = lot ? (edit?.id === lot.id ? edit.a : defaultAllocation(s, lot)) : null;
  const setAlloc = (a: Allocation) => lot && setEdit({ id: lot.id, a });
  const barRef = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const avail = lot ? lot.cases - lot.futuresCases : 0;

  const setBoundary = (idx: number, clientX: number) => {
    if (!alloc || !barRef.current) return;
    const r = barRef.current.getBoundingClientRect();
    const v = round25(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * avail);
    const cum = [alloc.mailing, alloc.mailing + alloc.restaurants, alloc.mailing + alloc.restaurants + alloc.distributors];
    const lo = idx === 0 ? 0 : cum[idx - 1];
    const hi = idx === 2 ? avail : cum[idx + 1];
    cum[idx] = Math.max(lo, Math.min(hi, v));
    setAlloc({ mailing: cum[0], restaurants: cum[1] - cum[0], distributors: cum[2] - cum[1], hold: avail - cum[2] });
  };
  const onDown = (e: React.PointerEvent) => {
    if (!alloc || !barRef.current || !avail) return;
    const r = barRef.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const cum = [alloc.mailing, alloc.mailing + alloc.restaurants, alloc.mailing + alloc.restaurants + alloc.distributors].map((c) => c / avail);
    let best = 0;
    cum.forEach((c, i) => {
      if (Math.abs(c - x) < Math.abs(cum[best] - x) || (Math.abs(c - x) === Math.abs(cum[best] - x) && x > c)) best = i;
    });
    drag.current = best;
    (e.target as Element).setPointerCapture(e.pointerId);
    setBoundary(best, e.clientX);
  };
  const step = (k: keyof Allocation, d: number) => {
    if (!alloc) return;
    const n = { ...alloc };
    const delta = d > 0 ? Math.min(d, n.hold) : Math.max(d, -n[k]);
    n[k] += delta;
    n.hold -= delta;
    setAlloc(n);
  };

  const q = lot && alloc ? releaseQuote(s, lot, alloc) : null;
  const crit = lot ? criticFor(lot) : null;
  const fut = s.futures ? s.lots.find((l) => l.id === s.futures!.lotId) : null;
  const library = s.lots.filter((l) => l.stage === 'released' && l.libraryCases > 0);
  const nextUp = s.lots.filter((l) => l.stage === 'aging').sort((a, b) => a.targetDays - a.ageDays - (b.targetDays - b.ageDays))[0];
  const holdPeak = lot && q ? Math.round((q.mp * (1 + 0.14 * Math.max(1, drinkingWindow(lot).peakStart - calYear(s.day)))) / 5) * 5 : 0;

  return (
    <div className="screen">
      <div className="screen-pad">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="lbl">Release planner</span>
          <h1 className="title">{lot ? lot.name : 'Market'}</h1>
          {lot && <span className="sub">{avail.toLocaleString()} cases to allocate{lot.futuresCases ? ` · ${lot.futuresCases} sold as futures` : ''}</span>}
        </div>
        {bottled.length > 1 && (
          <div className="chips">
            {bottled.map((l) => (
              <button key={l.id} className={`chip${l.id === lot?.id ? ' on' : ''}`} onClick={() => setLotId(l.id)}>
                {l.name}
              </button>
            ))}
          </div>
        )}
        {lot && alloc && q && crit ? (
          <>
            <div className="card" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <div style={{ width: 62, height: 62, borderRadius: '50%', background: 'var(--wine)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <span className="serif" style={{ fontSize: 26, fontWeight: 700, color: 'var(--cream)' }}>{lot.score}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 14, fontStyle: 'italic', lineHeight: 1.35 }}>“{crit.quote}”</span>
                <span style={{ fontSize: 11, color: 'var(--faint)' }}>{crit.critic}</span>
              </div>
            </div>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 14 }}>
              <div className="row">
                <span className="lbl">Allocation</span>
                <span style={{ fontSize: 11, color: 'var(--faint)' }}>drag or tap ±</span>
              </div>
              <div className="alloc-bar" ref={barRef}>
                {KEYS.map((k, i) => (
                  <div key={k} style={{ flex: Math.max(alloc[k], 0.0001), background: COLORS[i], borderRadius: i === 0 ? '6px 0 0 6px' : i === 3 ? '0 6px 6px 0' : 0 }} />
                ))}
                {[alloc.mailing, alloc.mailing + alloc.restaurants, alloc.mailing + alloc.restaurants + alloc.distributors].map((c, i) => (
                  <span key={i} className="handle" style={{ left: `${avail ? (c / avail) * 100 : 0}%` }} />
                ))}
                <div
                  className="alloc-hit"
                  onPointerDown={onDown}
                  onPointerMove={(e) => drag.current != null && setBoundary(drag.current, e.clientX)}
                  onPointerUp={() => (drag.current = null)}
                  onPointerCancel={() => (drag.current = null)}
                />
              </div>
              {(
                [
                  ['Mailing list', 'mailing', q.mp, q.d.mailing],
                  ['Restaurants', 'restaurants', q.rp, q.d.restaurants],
                  ['Distributors', 'distributors', q.dp, null],
                ] as const
              ).map(([label, k, price, dem], i) => (
                <div className="alloc-row" key={k}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span className="sw" style={{ background: COLORS[i] }} />
                    <span style={{ display: 'flex', flexDirection: 'column' }}>
                      <span>
                        {label} · {alloc[k].toLocaleString()}
                      </span>
                      <span style={{ fontSize: 11, color: dem != null && alloc[k] > dem ? 'var(--heat)' : 'var(--faint)' }}>
                        ${price}/btl{dem != null ? ` · demand ~${Math.round(dem).toLocaleString()}` : ' · takes any volume'}
                      </span>
                    </span>
                  </span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button className="step" aria-label={`Less ${label}`} onClick={() => step(k, -50)}>
                      −
                    </button>
                    <button className="step" aria-label={`More ${label}`} onClick={() => step(k, 50)}>
                      +
                    </button>
                  </span>
                </div>
              ))}
              <div className="alloc-row">
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="sw" style={{ background: COLORS[3] }} />
                  <span style={{ display: 'flex', flexDirection: 'column' }}>
                    <span>Hold · {alloc.hold.toLocaleString()}</span>
                    <span style={{ fontSize: 11, color: 'var(--faint)' }}>library, sell later to collectors</span>
                  </span>
                </span>
                <span style={{ color: 'var(--green)', fontSize: 13 }}>
                  ${q.mp} → ${holdPeak}
                </span>
              </div>
            </div>
            <div className="row" style={{ padding: '0 2px' }}>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span className="lbl">Projected revenue</span>
                <span style={{ fontSize: 22, fontWeight: 600 }}>{fmtMoney(q.revenue)}</span>
                {q.unsold > 0 && <span style={{ fontSize: 11, color: 'var(--heat)' }}>{q.unsold} cases won’t sell, they go to library</span>}
              </span>
              <span className="pill" style={q.repDelta < 0 ? { background: 'var(--heat)' } : undefined}>
                {q.repDelta >= 0 ? '+' : ''}
                {q.repDelta} rep
              </span>
            </div>
            <button className="btn" onClick={() => onRelease(lot.id, alloc)}>
              Release the {lot.vintage}
            </button>
          </>
        ) : (
          <div className="card empty">
            Nothing in bottle to release yet.
            {nextUp && (
              <>
                <br />
                Next up: <b style={{ color: 'var(--text)' }}>{nextUp.name}</b>, ready to bottle in ~{Math.max(0, Math.ceil((nextUp.targetDays - nextUp.ageDays) / 30.4))} mo.
              </>
            )}
            <div style={{ marginTop: 12 }}>
              <button className="btn ghost small" onClick={onCellar}>
                Go to the cellar
              </button>
            </div>
          </div>
        )}
        {s.futures && fut && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 14, border: '1px solid var(--line-2)' }}>
            <div className="row">
              <span className="lbl">Futures offer</span>
              <span style={{ fontSize: 11, color: 'var(--faint)' }}>expires in {Math.max(0, s.futures.expiresDay - s.day)} days</span>
            </div>
            <span style={{ fontSize: 14, lineHeight: 1.4 }}>
              A merchant offers <b>${s.futures.price}/btl</b> for {s.futures.cases} cases of {fut.name}, still {fut.stage === 'aging' ? 'in barrel' : 'fermenting'}. That’s <b>{fmtMoney(s.futures.cases * 12 * s.futures.price)}</b> today.
            </span>
            <span className="sub">Current estimate ≈{Math.round(estScore(fut))} pts. Release price at that score would be higher, but you’d wait.</span>
            <div className="grid2">
              <button className="btn small" onClick={() => onFutures('accept')}>
                Accept
              </button>
              <button className="btn ghost small" onClick={() => onFutures('counter')}>
                Counter +$25
              </button>
            </div>
            <button className="btn ghost small" style={{ border: 'none', color: 'var(--muted)' }} onClick={() => onFutures('decline')}>
              Decline
            </button>
          </div>
        )}
        {library.length > 0 && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 14 }}>
            <div className="row">
              <span className="lbl">Library</span>
              <span style={{ fontSize: 11, color: 'var(--faint)' }}>collectors want ~{Math.round(s.collectorDemand)} cs</span>
            </div>
            {library.map((l) => (
              <div className="row" key={l.id}>
                <span style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{l.name}</span>
                  <span className="sub">
                    {l.libraryCases} cs · {l.score} pts · ${libraryPrice(s, l)}/btl
                  </span>
                </span>
                <button className="btn ghost small" style={{ width: 'auto', padding: '0 12px' }} disabled={s.collectorDemand < 1} onClick={() => onLibrary(l.id)}>
                  Sell 25 cs
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
