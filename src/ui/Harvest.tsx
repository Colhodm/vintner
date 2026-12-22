import { useMemo, useState } from 'react';
import { dow, dowLong } from '../engine/calendar';
import { fmtMoney } from '../engine/format';
import { canReplantCab, CREW, freeTanks, NIGHT_PICK_COST, replantCost, replantReadyYear } from '../engine/game';
import type { GameState, Region } from '../engine/types';
import { daysToReady, expectedTons, isAtRisk, isReady, ph, projectPick, shortVarietal } from '../engine/vineyard';
import { forecastFor } from '../engine/weather';
import { blockCondition, priorityBlock } from './advice';
import { IconBack } from './icons';

const riskColor = { 'LOW RISK': '#9FC08A', 'MEDIUM RISK': '#F0C46A', 'HIGH RISK': '#E9A47A' };

export function Harvest({
  s,
  region,
  blockId,
  onRegion,
  onBack,
  onSelect,
  onSchedule,
  onCancel,
  onReplant,
}: {
  s: GameState;
  region: Region;
  blockId: string | null;
  onRegion: (r: Region) => void;
  onBack: () => void;
  onSelect: (id: string) => void;
  onSchedule: (id: string, offset: number, night: boolean) => void;
  onCancel: (id: string) => void;
  onReplant: (id: string) => void;
}) {
  const activeRegion: Region = s.nzUnlocked ? region : 'napa';
  const regionBlocks = s.blocks.filter((x) => (x.region ?? 'napa') === activeRegion);
  const b = regionBlocks.find((x) => x.id === blockId) ?? priorityBlock(s, activeRegion) ?? regionBlocks[0] ?? s.blocks[0];
  const blockRegion: Region = b.region ?? 'napa';
  const fc = forecastFor(s, blockRegion);
  const ripening = b.status === 'ripening';
  const [night, setNight] = useState(b.night);
  const [confirmReplant, setConfirmReplant] = useState(false);
  const baseOffsets = [0, 4, 8];
  const best = useMemo(() => {
    if (!ripening) return 0;
    const opts = baseOffsets.map((o) => projectPick(s, b, o, true));
    return opts.reduce((a, o) => (o.mid > a.mid ? o : a)).offset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, b.id]);
  const [sel, setSel] = useState<number>(b.pickDay != null ? b.pickDay - s.day : best);
  const offsets = baseOffsets.includes(sel) ? baseOffsets : [...baseOffsets, sel].sort((a, c) => a - c);
  const opts = ripening ? offsets.map((o) => projectPick(s, b, o, night)) : [];
  const scheduled = b.pickDay != null ? b.pickDay - s.day : null;
  const crewBusy = s.blocks.filter((x) => x.id !== b.id && (x.region ?? 'napa') === blockRegion && x.pickDay != null).map((x) => `${x.short} ${dow(x.pickDay!)}`);
  const d = daysToReady(s, b);
  const tanks = freeTanks(s);
  const pickLabel = sel === 0 ? `today (${dow(s.day)})` : dow(s.day + sel);
  const canReplant = canReplantCab(b);
  const rCost = replantCost(b);
  const rYear = replantReadyYear(s.day, blockRegion);
  return (
    <div className="screen">
      <div className="screen-pad no-tabs">
        <div className="row" style={{ height: 44 }}>
          <button className="link" onClick={onBack}>
            <IconBack />
            Estate
          </button>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>
            Crew of {CREW} · {tanks} tank{tanks === 1 ? '' : 's'} free
          </span>
        </div>
        {s.nzUnlocked && (
          <div className="seg" role="group" aria-label="Region">
            <button
              className={activeRegion === 'napa' ? 'on' : ''}
              onClick={() => {
                onRegion('napa');
                const first = priorityBlock(s, 'napa') ?? s.blocks.find((x) => (x.region ?? 'napa') === 'napa');
                if (first) onSelect(first.id);
                setConfirmReplant(false);
              }}
            >
              Napa Valley
            </button>
            <button
              className={activeRegion === 'nz' ? 'on' : ''}
              onClick={() => {
                onRegion('nz');
                const first = priorityBlock(s, 'nz') ?? s.blocks.find((x) => x.region === 'nz');
                if (first) onSelect(first.id);
                setConfirmReplant(false);
              }}
            >
              New Zealand
            </button>
          </div>
        )}
        <div className="chips">
          {regionBlocks.map((x) => (
            <button key={x.id} className={`chip${x.id === b.id ? ' on' : ''}`} onClick={() => { onSelect(x.id); setSel(x.pickDay != null ? x.pickDay - s.day : 4); setNight(x.night); setConfirmReplant(false); }}>
              <span className="dot" style={{ background: x.status === 'replanting' ? '#8FA862' : x.status === 'picked' ? '#4E7A2E' : x.pickDay != null ? '#C24A5E' : isAtRisk(x) ? '#E07A3F' : isReady(x) ? '#D9A441' : x.status === 'ripening' ? '#8A8172' : '#3A3128' }} />
              {x.short}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <h1 className="title" style={{ fontSize: 28 }}>{b.name}</h1>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>
            {b.varietal} · {b.acres} ac{b.status === 'replanting' ? ` · first crop ${b.replantReadyYear}` : ` · ~${Math.round(expectedTons(b))} tons`}
          </span>
        </div>
        {ripening ? (
          <>
            <div className="grid2">
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="lbl">Sugar</span>
                <span style={{ fontSize: 22, fontWeight: 600 }}>
                  {b.brix.toFixed(1)} <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>Brix {b.brixTrend >= 0 ? '↑' : '↓'}</span>
                </span>
              </div>
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="lbl">Acidity</span>
                <span style={{ fontSize: 22, fontWeight: 600 }}>
                  {b.acid.toFixed(1)} <span style={{ fontSize: 12, color: b.acid < 5.6 ? 'var(--heat)' : 'var(--muted)', fontWeight: 400 }}>g/L {b.acidTrend <= 0 ? '↓' : '↑'}</span>
                </span>
              </div>
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="lbl">pH</span>
                <span style={{ fontSize: 22, fontWeight: 600, color: ph(b) > 3.8 ? 'var(--heat)' : undefined }}>{ph(b).toFixed(2)}</span>
              </div>
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="lbl">{b.rot > 0.02 ? 'Rot' : 'Seeds & skins'}</span>
                {b.rot > 0.02 ? (
                  <span style={{ fontSize: 22, fontWeight: 600, color: 'var(--heat)' }}>{Math.round(b.rot * 100)}%</span>
                ) : (
                  <span style={{ fontSize: 22, fontWeight: 600, color: b.seeds >= 80 ? 'var(--green)' : 'var(--gold-2)' }}>{Math.round(b.seeds)}%</span>
                )}
              </div>
            </div>
            <span className="lbl">{blockRegion === 'nz' ? 'New Zealand forecast' : 'Forecast'} · tap a day to pick it</span>
            <div className="forecast">
              {fc.map((f, i) => {
                const hot = f.hi >= (blockRegion === 'nz' ? 86 : 95);
                const wet = f.rainChance >= 50;
                return (
                  <button key={f.day} className={`fday${i === sel ? ' sel' : ''}`} style={{ background: hot ? '#2E1C12' : wet ? '#14212A' : undefined }} onClick={() => setSel(i)}>
                    <span className="d" style={{ color: hot ? 'var(--heat)' : wet ? '#8FB4C7' : undefined }}>{i === 0 ? 'Today' : dow(f.day)}</span>
                    <span className="o" style={{ background: hot ? '#E07A3F' : wet ? '#6E93A6' : f.hi < 85 || f.rainChance >= 20 ? '#8A8172' : '#D9A441' }} />
                    <span className="t">{f.hi}°</span>
                    <span className="r">{f.rainChance >= 20 ? `${f.rainChance}%` : ''}</span>
                  </button>
                );
              })}
            </div>
            <span className="lbl" style={{ marginTop: 4 }}>When do you pick?</span>
            {opts.map((o) => (
              <button key={o.offset} className={`option${o.offset === sel ? ' sel' : ''}`} onClick={() => setSel(o.offset)}>
                <span className="row">
                  <span className="n">{baseOffsets.includes(o.offset) ? o.label : `Pick ${dowLong(s.day + o.offset)}`}</span>
                  <span className="risk" style={{ color: riskColor[o.risk] }}>{o.risk}</span>
                </span>
                <span className="facts">
                  <span>
                    Score <b>{o.scoreLo}–{o.scoreHi}</b>
                  </span>
                  <span>
                    Yield <b>{o.yieldLo === o.yieldHi ? o.yieldLo : `${o.yieldLo}–${o.yieldHi}`} t</b>
                  </span>
                  <span>{o.style}</span>
                </span>
              </button>
            ))}
            <label className="toggle">
              <span>Night pick · +${NIGHT_PICK_COST.toLocaleString()} · cooler fruit</span>
              <input type="checkbox" checked={night} onChange={(e) => setNight(e.target.checked)} />
            </label>
            {crewBusy.length > 0 && <span className="sub">Crew also booked: {crewBusy.join(', ')}. One block per day.</span>}
            {tanks === 0 && <span className="sub" style={{ color: 'var(--heat)' }}>No free tanks. Press a finished ferment or add a tank in the Cellar first.</span>}
            <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="btn" onClick={() => onSchedule(b.id, sel, night)} disabled={scheduled === sel && b.night === night}>
                {scheduled === sel && b.night === night ? `Scheduled · ${pickLabel}${night ? ' night' : ''}` : `${scheduled != null ? 'Reschedule' : 'Schedule pick'} · ${pickLabel}${night ? ' night' : ''}`}
              </button>
              {scheduled != null && (
                <button className="btn ghost small" onClick={() => onCancel(b.id)}>
                  Cancel the pick
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="lbl">Status</span>
            <span style={{ fontSize: 16, fontWeight: 600 }}>{blockCondition(s, b).replace(/^./, (c) => c.toUpperCase())}</span>
            <span className="sub">
              {b.status === 'replanting'
                ? `Young Cabernet Sauvignon vines are establishing in ${b.name}. First harvest expected in ${b.replantReadyYear}.`
                : b.status === 'picked'
                  ? `The ${shortVarietal(b.varietal)} is in the winery. Follow it in the Cellar.`
                  : b.status === 'growing'
                    ? `Veraison starts in ${blockRegion === 'nz' ? 'mid-summer (late Jan)' : 'late summer'}. After that you can watch sugar, acid and seeds ripen here and choose your pick day.`
                    : `The vines rest until budbreak in ${blockRegion === 'nz' ? 'early September' : 'early March'}.`}
            </span>
            {d != null && <span className="sub">About {d} days to ripe.</span>}
          </div>
        )}
        {canReplant && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="lbl">Vineyard</span>
            <span style={{ fontSize: 15, fontWeight: 600 }}>Replant with Cabernet Sauvignon</span>
            <span className="sub">
              Pull out {b.varietal} across {b.acres} ac and plant Cabernet Sauvignon ({fmtMoney(rCost)}). Young vines establish through next year; first Cab harvest in {rYear}.
              {b.status === 'ripening' ? ' Replanting now forfeits this season’s crop.' : ''}
            </span>
            {confirmReplant ? (
              <div className="grid2">
                <button
                  className="btn wine small"
                  disabled={s.cash < rCost}
                  onClick={() => {
                    setConfirmReplant(false);
                    onReplant(b.id);
                  }}
                >
                  Confirm · {fmtMoney(rCost)}
                </button>
                <button className="btn ghost small" onClick={() => setConfirmReplant(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button className="btn ghost small" disabled={s.cash < rCost} onClick={() => setConfirmReplant(true)}>
                Replant to Cab Sauvignon · {fmtMoney(rCost)}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
