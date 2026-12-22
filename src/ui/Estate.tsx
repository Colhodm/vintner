import { useLayoutEffect, useRef, useState } from 'react';
import { dow, periodLabel, yearIndex } from '../engine/calendar';
import { fmtMoney } from '../engine/format';
import { turnWord } from '../engine/game';
import type { Block, GameState, Region } from '../engine/types';
import { daysToReady, isAtRisk, isReady, isRed } from '../engine/vineyard';
import { forecastFor } from '../engine/weather';
import { featureCard, heatDay, rainDay, rosaLine, type Feature } from './advice';
import { IconCellar, IconEstate, IconHarvest, IconMarket, IconPlay } from './icons';

interface Shape {
  d: string;
  w: number;
  h: number;
  rot: number;
  tag: [number, number];
}
const NAPA_SHAPES: Record<string, Shape> = {
  hillside: { d: 'M8 252 C70 242 140 242 186 248 L192 322 C130 318 70 322 0 330 Z', w: 8, h: 8, rot: -6, tag: [20, 262] },
  volcanic: { d: 'M206 248 C262 238 330 238 384 246 L390 318 C324 314 262 316 200 322 Z', w: 8, h: 8, rot: 5, tag: [206, 262] },
  benchland: { d: 'M0 364 C130 346 270 346 390 356 L390 566 C260 552 130 556 0 574 Z', w: 16, h: 18, rot: -10, tag: [150, 376] },
  creekside: { d: 'M0 652 C60 642 120 640 170 646 L160 844 L0 844 Z', w: 20, h: 20, rot: 14, tag: [14, 634] },
  river: { d: 'M230 646 C290 640 350 640 390 644 L390 844 L240 844 Z', w: 20, h: 20, rot: -14, tag: [256, 634] },
};

const NZ_SHAPES: Record<string, Shape> = {
  bannockburn: { d: 'M6 254 C74 240 142 242 188 250 L190 330 C128 324 68 328 0 336 Z', w: 8, h: 8, rot: -8, tag: [16, 262] },
  gimblett: { d: 'M206 250 C266 240 332 242 386 250 L390 328 C324 320 264 322 202 330 Z', w: 8, h: 8, rot: 6, tag: [216, 262] },
  wairau: { d: 'M0 368 C130 350 260 352 390 362 L390 562 C260 548 130 552 0 570 Z', w: 16, h: 18, rot: -8, tag: [134, 372] },
};

function BlockPattern({ b, shape }: { b: Block; shape: Shape }) {
  const { w, h, rot } = shape;
  const red = isRed(b.varietal);
  const id = `p-${b.id}`;
  const stripe = w * 0.55;
  let soil = '#BC915E';
  let leaf = '#6A8742';
  let fruit: string[] = [];
  let r = 0;
  if (b.status === 'replanting') {
    soil = '#9E7448';
    leaf = '#7E9A54';
  } else if (b.status === 'dormant') {
    soil = '#A98456';
    leaf = '#7A5A3A';
  } else if (b.status === 'picked') {
    soil = red ? '#B88B58' : '#BE9461';
    leaf = red ? '#C99A3A' : '#D2B248';
    if (red) fruit = ['#B4552E'];
    r = w * 0.14;
  } else if (b.status === 'ripening') {
    const ready = isReady(b);
    soil = ready ? '#A27850' : '#BC915E';
    leaf = ready ? '#4C6C2F' : '#5F7D3C';
    fruit = red ? (ready ? ['#4B1F3A', '#5E2748'] : ['#5A2546']) : ready ? ['#D8C860', '#CDBB50'] : ['#B8B860'];
    r = w * (ready ? 0.165 : 0.14);
  }
  const lw = b.status === 'dormant' ? w * 0.2 : b.status === 'replanting' ? w * 0.24 : stripe;
  return (
    <pattern id={id} width={w} height={h} patternUnits="userSpaceOnUse" patternTransform={`rotate(${rot})`}>
      <rect width={w} height={h} fill={soil} />
      <rect width={lw} height={h} fill={leaf} />
      {fruit.length === 1 && <circle cx={lw / 2} cy={h / 2} r={r} fill={fruit[0]} />}
      {fruit.length === 2 && (
        <>
          <circle cx={lw / 2} cy={h * 0.28} r={r} fill={fruit[0]} />
          <circle cx={lw / 2} cy={h * 0.72} r={r} fill={fruit[1]} />
        </>
      )}
    </pattern>
  );
}

function tagInfo(s: GameState, b: Block): { dot: string; text: string; check?: boolean } {
  if (b.status === 'replanting') return { dot: '#8FA862', text: `${b.short} · young Cab` };
  if (b.status === 'picked') return { dot: '', text: b.short, check: true };
  if (b.status === 'dormant') return { dot: '#8A7A66', text: b.short };
  if (b.status === 'growing') return { dot: '#6A8742', text: b.short };
  if (b.pickDay != null) return { dot: '#7A2E3A', text: `${b.short} · pick ${dow(b.pickDay)}` };
  if (isAtRisk(b)) return { dot: '#C0501E', text: `${b.short} · at risk` };
  if (isReady(b)) return { dot: '#7A2E3A', text: `${b.short} · ready` };
  const d = daysToReady(s, b);
  return { dot: '#C07A1E', text: d != null ? `${b.short} · ${d} days` : b.short };
}

export function Estate({
  s,
  region,
  onRegion,
  onExpandNZ,
  onNav,
  onEnd,
  onMenu,
  onFeature,
}: {
  s: GameState;
  region: Region;
  onRegion: (r: Region) => void;
  onExpandNZ: () => void;
  onNav: (t: 'harvest' | 'cellar' | 'market', block?: string) => void;
  onEnd: () => void;
  onMenu: () => void;
  onFeature: (f: Feature) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.max(el.clientWidth / 390, el.clientHeight / 844)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const isNZ = region === 'nz' && !!s.nzUnlocked;
  const shapes = isNZ ? NZ_SHAPES : NAPA_SHAPES;
  const regionBlocks = s.blocks.filter((b) => (b.region ?? 'napa') === (isNZ ? 'nz' : 'napa'));
  const fc = forecastFor(s, isNZ ? 'nz' : 'napa');
  const feat = featureCard(s, isNZ ? 'nz' : 'napa');
  const heat = heatDay(s, isNZ ? 'nz' : 'napa');
  const rain = rainDay(s, isNZ ? 'nz' : 'napa');
  const today = fc[0];
  const tanks = s.lots.filter((l) => l.tank).length;
  const word = turnWord(s);
  const hl = feat.blockId ? shapes[feat.blockId] : null;
  const centerBlockId = isNZ ? 'wairau' : 'benchland';
  return (
    <div className="estate" style={isNZ ? { background: '#8AB0CA' } : undefined}>
      <div className="scene" ref={ref}>
        <div className="scene-inner" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
          {isNZ ? (
            <svg style={{ position: 'absolute', inset: 0 }} width="390" height="844" viewBox="0 0 390 844" role="img" aria-label="Illustrated New Zealand vineyard beneath the Southern Alps">
              <defs>
                <linearGradient id="nzsky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#6D9DC2" />
                  <stop offset=".65" stopColor="#B8D6E4" />
                  <stop offset="1" stopColor="#F3E5C2" />
                </linearGradient>
                <radialGradient id="nzsun">
                  <stop offset="0" stopColor="#FFFDF2" />
                  <stop offset=".35" stopColor="#FFF1C4" stopOpacity=".85" />
                  <stop offset="1" stopColor="#FFE1A0" stopOpacity="0" />
                </radialGradient>
                {regionBlocks.map((b) => shapes[b.id] && <BlockPattern key={b.id} b={b} shape={shapes[b.id]} />)}
              </defs>
              <rect width="390" height="844" fill="url(#nzsky)" />
              <circle cx="96" cy="196" r="130" fill="url(#nzsun)" />
              <circle cx="96" cy="196" r="24" fill="#FFF9E6" />
              <path d="M0 215 L52 152 L106 196 L168 136 L228 190 L294 140 L356 184 L390 164 L390 260 L0 260 Z" fill="#6D8397" />
              <path d="M52 152 L36 172 L52 167 L66 173 Z M168 136 L146 164 L166 157 L186 166 Z M294 140 L274 166 L293 159 L312 167 Z" fill="#F4F8FB" opacity=".92" />
              <path d="M0 228 C80 202 160 216 235 222 C305 228 350 206 390 214 L390 270 L0 270 Z" fill="#7C9669" />
              <path d="M0 246 C120 236 260 248 390 240 L390 844 L0 844 Z" fill="#90A46C" />
              <path d="M0 344 C130 336 260 340 390 336 L390 844 L0 844 Z" fill="#7F935E" />
              {regionBlocks.map((b) => shapes[b.id] && <path key={b.id} d={shapes[b.id].d} fill={`url(#p-${b.id})`} />)}
              {hl && <path d={hl.d} fill="none" stroke="#FFF0B8" strokeWidth="3" />}
              <path d="M-10 660 C90 645 140 690 210 705 C280 720 330 685 405 700 L405 752 C325 742 275 772 200 755 C125 738 80 700 -10 715 Z" fill="#5E9DA7" opacity=".88" />
              <path d="M-10 682 C90 668 140 710 210 724 C280 738 330 706 405 720" fill="none" stroke="#BCE0E6" strokeWidth="3" opacity=".55" />
              <g fill="#4D6839">
                <circle cx="22" cy="340" r="10" />
                <circle cx="196" cy="336" r="8" />
                <circle cx="370" cy="334" r="10" />
                <circle cx="48" cy="586" r="11" />
                <circle cx="352" cy="580" r="11" />
              </g>
              <ellipse cx="200" cy="634" rx="82" ry="8" fill="#2A3820" opacity=".2" />
              <rect x="136" y="592" width="128" height="40" fill="#4B433B" />
              <polygon points="128,594 200,568 272,594" fill="#2D353C" />
              <rect x="184" y="608" width="32" height="24" fill="#D9B675" opacity=".75" />
              <g fill="#D9B675" opacity=".65">
                <rect x="150" y="606" width="18" height="12" />
                <rect x="232" y="606" width="18" height="12" />
              </g>
              <path d="M200 844 C198 790 202 760 200 638" fill="none" stroke="#D8CCA8" strokeWidth="10" strokeLinecap="round" opacity=".85" />
            </svg>
          ) : (
            <svg style={{ position: 'absolute', inset: 0 }} width="390" height="844" viewBox="0 0 390 844" role="img" aria-label="Illustrated Napa vineyard at golden hour">
              <defs>
                <linearGradient id="isky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#DE9A62" />
                  <stop offset=".7" stopColor="#F3C88C" />
                  <stop offset="1" stopColor="#F9E3B6" />
                </linearGradient>
                <radialGradient id="isun">
                  <stop offset="0" stopColor="#FFF6DC" />
                  <stop offset=".3" stopColor="#FFE6AA" stopOpacity=".9" />
                  <stop offset="1" stopColor="#FFD58C" stopOpacity="0" />
                </radialGradient>
                {regionBlocks.map((b) => shapes[b.id] && <BlockPattern key={b.id} b={b} shape={shapes[b.id]} />)}
              </defs>
              <rect width="390" height="844" fill="url(#isky)" />
              <circle cx="290" cy="200" r="150" fill="url(#isun)" />
              <circle cx="290" cy="200" r="28" fill="#FFF2D2" />
              <path d="M0 200 C60 150 120 150 180 185 C240 215 300 160 390 175 L390 260 L0 260 Z" fill="#A47D92" opacity=".55" />
              <path d="M0 226 C80 200 160 214 230 224 C300 234 350 212 390 220 L390 270 L0 270 Z" fill="#B49A68" opacity=".85" />
              <ellipse cx="160" cy="232" rx="170" ry="9" fill="#FFF6E6" opacity=".45" />
              <path d="M0 244 C120 236 260 248 390 240 L390 844 L0 844 Z" fill="#B99A5E" />
              <path d="M0 340 C130 332 260 338 390 334 L390 844 L0 844 Z" fill="#A98C52" />
              {regionBlocks.map((b) => shapes[b.id] && <path key={b.id} d={shapes[b.id].d} fill={`url(#p-${b.id})`} />)}
              {hl && <path d={hl.d} fill="none" stroke="#FFE3A0" strokeWidth="3" />}
              <g fill="#5B6A31">
                <circle cx="16" cy="334" r="10" />
                <circle cx="196" cy="328" r="9" />
                <circle cx="374" cy="326" r="10" />
                <circle cx="120" cy="332" r="7" />
                <circle cx="40" cy="586" r="12" />
                <circle cx="60" cy="590" r="9" />
                <circle cx="360" cy="580" r="12" />
              </g>
              <ellipse cx="200" cy="636" rx="80" ry="8" fill="#5A3A1E" opacity=".18" />
              <rect x="140" y="590" width="120" height="44" fill="#E6D3AB" />
              <polygon points="132,592 200,562 268,592" fill="#9B4A35" />
              <polygon points="132,592 200,562 200,592" fill="#86402E" />
              <path d="M190 634 L190 614 C190 606 210 606 210 614 L210 634 Z" fill="#6B4A2E" />
              <g fill="#7C5A3A">
                <rect x="152" y="606" width="14" height="12" />
                <rect x="234" y="606" width="14" height="12" />
              </g>
              <path d="M200 844 C196 760 204 700 200 640" fill="none" stroke="#DCC69A" strokeWidth="12" strokeLinecap="round" />
              <g fill="#3E5129">
                <ellipse cx="222" cy="700" rx="6" ry="22" />
                <ellipse cx="178" cy="720" rx="6" ry="24" />
              </g>
            </svg>
          )}
          {regionBlocks.map((b) => {
            const sh = shapes[b.id];
            if (!sh || b.id === feat.blockId) return null;
            if (b.id === centerBlockId && feat.blockId == null) return null;
            const t = tagInfo(s, b);
            return (
              <button key={b.id} className="tag" style={{ left: sh.tag[0], top: sh.tag[1] }} onClick={() => onNav('harvest', b.id)}>
                {t.check ? <span style={{ color: '#4E7A2E' }}>✓</span> : <span className="dot" style={{ background: t.dot }} />}
                {t.text}
              </button>
            );
          })}
          <button className="feature glass" onClick={() => onFeature(feat)}>
            <span className="row">
              <h2>{feat.title}</h2>
              <span className="badge">{feat.badge}</span>
            </span>
            <span style={{ fontSize: 12, color: 'var(--muted-warm)' }}>{feat.sub}</span>
            <span className="cta">{feat.cta}</span>
          </button>
          <button className="tag" style={{ left: 140, top: 544 }} onClick={() => onNav('cellar')}>
            {isNZ ? 'NZ Cellar' : 'Winery'}
            {tanks ? ` · ${tanks} tank${tanks === 1 ? '' : 's'}` : ''}
          </button>
        </div>
      </div>
      <div className="estate-top">
        <button className="brand glass" onClick={onMenu}>
          <b>{isNZ ? 'VINTNER · NZ' : 'VINTNER'}</b>
          <span>
            Year {yearIndex(s.day)} · {periodLabel(s.day)} · {today?.hi ?? '--'}°F
          </span>
        </button>
        <div style={{ display: 'flex', gap: 6 }}>
          <div className="glass stat-chip">
            <span>CASH</span>
            <b style={{ color: s.cash < 0 ? '#A3301E' : undefined }}>{fmtMoney(s.cash)}</b>
          </div>
          <div className="glass stat-chip">
            <span>REP</span>
            <b>★ {Math.round(s.rep)}</b>
          </div>
        </div>
      </div>
      <div className="glass wx-pill">
        {heat ? (
          <>
            <span className="dot" style={{ background: '#C0501E' }} />
            <b>Heat {heat.day === s.day ? 'today' : dow(heat.day)}</b>
            <span style={{ color: 'var(--muted-warm)' }}>{rain ? `· rain ${rain.day - s.day}d` : `· ${Math.max(...fc.map((f) => f.hi))}°F`}</span>
          </>
        ) : rain ? (
          <>
            <span className="dot" style={{ background: '#4F7C96' }} />
            <b>Rain {rain.day === s.day ? 'today' : `${rain.day - s.day}d`}</b>
            <span style={{ color: 'var(--muted-warm)' }}>· {rain.rainChance}%</span>
          </>
        ) : (
          <>
            <span className="dot" style={{ background: '#D9A441' }} />
            <b>Clear</b>
            <span style={{ color: 'var(--muted-warm)' }}>· {Math.min(...fc.map((f) => f.hi))}–{Math.max(...fc.map((f) => f.hi))}°F</span>
          </>
        )}
      </div>
      <div className="glass region-pill" role="group" aria-label="Estate region">
        <button className={!isNZ ? 'on' : ''} onClick={() => onRegion('napa')}>
          Napa
        </button>
        <button className={isNZ ? 'on' : ''} onClick={() => (s.nzUnlocked ? onRegion('nz') : onExpandNZ())}>
          {s.nzUnlocked ? 'NZ' : '+ NZ'}
        </button>
      </div>
      <div className="rosa">
        <span className="av">R</span>
        <div className="glass bubble">
          <b>Rosa:</b> “{rosaLine(s, isNZ ? 'nz' : 'napa')}”
        </div>
      </div>
      <nav className="dock glass" aria-label="Tabs">
        <button className="on">
          <IconEstate />
          Estate
        </button>
        <button onClick={() => onNav('harvest')}>
          <IconHarvest />
          Harvest
        </button>
        <button onClick={() => onNav('cellar')}>
          <IconCellar />
          Cellar
        </button>
        <button onClick={() => onNav('market')}>
          <IconMarket />
          Market
        </button>
        <button className="end" onClick={onEnd}>
          <IconPlay />
          End {word}
        </button>
      </nav>
    </div>
  );
}
