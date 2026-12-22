import { useEffect, useState } from 'react';
import './styles.css';
import { bottleLot, blendInto, counterFutures, pressLot, releaseLot, sellBulk, sellLibrary, tasteLot, type Allocation } from './engine/cellar';
import { EVENTS, resolveEvent } from './engine/events';
import { fmtMoney } from './engine/format';
import { addTank, cancelPick, endTurn, expandBarrels, expandToNZ, load, newGame, replantCab, save, schedulePick } from './engine/game';
import { acceptFutures } from './engine/cellar';
import { nextRand } from './engine/rng';
import type { GameState, Region } from './engine/types';
import { dow } from './engine/calendar';
import type { Feature } from './ui/advice';
import { Cellar } from './ui/Cellar';
import { Estate } from './ui/Estate';
import { Harvest } from './ui/Harvest';
import { IconCellar, IconEstate, IconHarvest, IconMarket } from './ui/icons';
import { Market } from './ui/Market';
import { EventSheet, ExpandNZSheet, HelpSheet, LotSheet, MenuSheet, ResultSheet, SummarySheet, type LotAction } from './ui/Sheets';

type Tab = 'estate' | 'harvest' | 'cellar' | 'market';
const WELCOME_KEY = 'vintner-welcomed';

export default function App() {
  const [s, setS] = useState<GameState>(() => load() ?? newGame());
  const [tab, setTab] = useState<Tab>('estate');
  const [region, setRegion] = useState<Region>('napa');
  const [block, setBlock] = useState<string | null>(null);
  const [lotId, setLotId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [expandNZ, setExpandNZ] = useState(false);
  const [help, setHelp] = useState<boolean | 'first'>(() => (localStorage.getItem(WELCOME_KEY) ? false : 'first'));
  const [result, setResult] = useState<{ title: string; body: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => save(s), [s]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const act = (fn: (d: GameState) => void) => {
    const d = structuredClone(s);
    fn(d);
    setS(d);
    return d;
  };

  const nav = (t: Tab, b?: string) => {
    if (b) {
      setBlock(b);
      const blk = s.blocks.find((x) => x.id === b);
      if (blk) setRegion(blk.region ?? 'napa');
    }
    setTab(t);
  };
  const onFeature = (f: Feature) => {
    if (f.go.block) {
      setBlock(f.go.block);
      const blk = s.blocks.find((x) => x.id === f.go.block);
      if (blk) setRegion(blk.region ?? 'napa');
    }
    setTab(f.go.tab);
    if (f.go.lot && f.go.tab === 'cellar') setLotId(f.go.lot);
  };

  const lot = lotId ? s.lots.find((l) => l.id === lotId) : null;
  const onLotAction = (a: LotAction) => {
    if (!lot) return;
    if (a.kind === 'market') {
      setLotId(null);
      setTab('market');
      return;
    }
    let msg = '';
    act((d) => {
      const l = d.lots.find((x) => x.id === lot.id)!;
      if (a.kind === 'press') {
        const err = pressLot(d, l, a.oak);
        msg = err ?? `${l.name} is in ${a.oak === 'steel' ? 'tank' : 'barrel'}.`;
      } else if (a.kind === 'bulk') {
        msg = `Sold to a bulk broker for ${fmtMoney(sellBulk(d, l))}.`;
      } else if (a.kind === 'taste') {
        tasteLot(d, l);
        msg = `Tasting: ${l.tasteRange![0]}–${l.tasteRange![1]} pts.`;
      } else if (a.kind === 'bottle') {
        bottleLot(d, l);
        msg = `${l.name} bottled. Critics score it ${l.score}.`;
      } else if (a.kind === 'blend') {
        const dst = d.lots.find((x) => x.id === a.into)!;
        const delta = blendInto(d, l, dst);
        msg = `Blended into ${dst.name} (${delta >= 0 ? '+' : ''}${delta.toFixed(1)} quality).`;
      } else if (a.kind === 'library') {
        msg = `Sold library wine for ${fmtMoney(sellLibrary(d, l, 25))}.`;
      } else if (a.kind === 'expand') {
        expandBarrels(d);
        msg = 'Barrel room expanded by 60.';
      }
    });
    if (a.kind === 'bulk' || a.kind === 'blend' || a.kind === 'bottle' || (a.kind === 'press' && !msg.startsWith('Not'))) setLotId(null);
    setToast(msg);
  };

  const onRelease = (id: string, al: Allocation) => {
    let body = '';
    act((d) => {
      const l = d.lots.find((x) => x.id === id)!;
      const q = releaseLot(d, l, al);
      body = `Sold ${(q.soldM + q.soldR + q.soldD).toLocaleString()} cases for ${fmtMoney(q.revenue)}.\n`;
      body += q.soldM >= al.mailing && al.mailing > 0 ? 'The mailing list sold through in hours.\n' : al.mailing ? `Mailing list took ${q.soldM} of ${al.mailing} cases.\n` : '';
      if (q.unsold) body += `${q.unsold} unsold cases moved to the library.\n`;
      if (l.libraryCases) body += `${l.libraryCases} cases held for collectors.\n`;
      body += `Reputation ${q.repDelta >= 0 ? '+' : ''}${q.repDelta}.`;
    });
    setResult({ title: 'Released', body });
  };

  const onFutures = (c: 'accept' | 'counter' | 'decline') => {
    let msg = '';
    act((d) => {
      const f = d.futures!;
      if (c === 'accept') {
        acceptFutures(d);
        msg = `Sold ${f.cases} cases of futures for ${fmtMoney(f.cases * 12 * f.price)}.`;
      } else if (c === 'counter') {
        msg = counterFutures(d, nextRand(d)) ? `They took it. ${fmtMoney(f.cases * 12 * (f.price + 25))} in the bank.` : 'They walked. Offer withdrawn.';
      } else {
        d.futures = null;
        msg = 'Futures offer declined.';
      }
    });
    setToast(msg);
  };

  const onEnd = () => {
    act((d) => endTurn(d));
  };

  const onChoose = (i: number) => {
    const title = EVENTS[s.events[0].kind].title;
    let out = '';
    act((d) => {
      out = resolveEvent(d, i);
    });
    setResult({ title, body: out });
  };

  const sheet = s.gameOver ? (
    <ResultSheet
      title="The bank called the loan"
      body={`Calloway Ridge ran out of cash in ${s.summary ? '' : ''}year ${Math.floor(s.day / 365) + 1}. You sold ${s.totals.casesSold.toLocaleString()} cases for ${fmtMoney(s.totals.revenue)}. Best score: ${s.totals.bestScore || '–'}.`}
      onClose={() => setS(newGame())}
    />
  ) : s.summary ? (
    <SummarySheet s={s} onClose={() => act((d) => (d.summary = null))} />
  ) : s.events.length ? (
    result ? null : <EventSheet s={s} onChoose={onChoose} />
  ) : null;

  const tabs = (
    <nav className="tabs" aria-label="Tabs">
      {(
        [
          ['estate', 'Estate', <IconEstate key="e" />],
          ['harvest', 'Harvest', <IconHarvest key="h" />],
          ['cellar', 'Cellar', <IconCellar key="c" />],
          ['market', 'Market', <IconMarket key="m" />],
        ] as const
      ).map(([t, label, icon]) => (
        <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
          {icon}
          {label}
        </button>
      ))}
    </nav>
  );

  return (
    <div className="app">
      {tab === 'estate' && (
        <Estate
          s={s}
          region={region}
          onRegion={setRegion}
          onExpandNZ={() => setExpandNZ(true)}
          onNav={nav}
          onEnd={onEnd}
          onMenu={() => setMenu(true)}
          onFeature={onFeature}
        />
      )}
      {tab === 'harvest' && (
        <Harvest
          key={`${region}-${block ?? 'auto'}`}
          s={s}
          region={region}
          blockId={block}
          onRegion={setRegion}
          onBack={() => setTab('estate')}
          onSelect={setBlock}
          onSchedule={(id, off, night) => {
            act((d) => schedulePick(d, id, off, night));
            setToast(`Crew booked for ${off === 0 ? 'today' : dow(s.day + off)}${night ? ' night' : ''}. End the week to pick.`);
          }}
          onCancel={(id) => {
            act((d) => cancelPick(d, id));
            setToast('Pick cancelled.');
          }}
          onReplant={(id) => {
            let msg = '';
            act((d) => {
              const err = replantCab(d, id);
              const blk = d.blocks.find((x) => x.id === id);
              msg = err ?? `Replanted ${blk?.name} with Cabernet Sauvignon. First crop ${blk?.replantReadyYear}.`;
            });
            setToast(msg);
          }}
        />
      )}
      {tab === 'cellar' && (
        <>
          <Cellar
            s={s}
            onLot={setLotId}
            onExpand={() => {
              act(expandBarrels);
              setToast('Barrel room expanded by 60.');
            }}
            onTank={() => {
              act(addTank);
              setToast('New fermentation tank installed.');
            }}
          />
          {tabs}
        </>
      )}
      {tab === 'market' && (
        <>
          <Market s={s} onRelease={onRelease} onFutures={onFutures} onLibrary={(id) => act((d) => setToast(`Sold library wine for ${fmtMoney(sellLibrary(d, d.lots.find((l) => l.id === id)!, 25))}.`))} onCellar={() => setTab('cellar')} />
          {tabs}
        </>
      )}
      {lot && !sheet && <LotSheet s={s} lot={lot} onAction={onLotAction} onClose={() => setLotId(null)} />}
      {menu && !sheet && (
        <MenuSheet
          s={s}
          onClose={() => setMenu(false)}
          onHelp={() => {
            setMenu(false);
            setHelp(true);
          }}
          onExpandNZ={() => {
            setMenu(false);
            setExpandNZ(true);
          }}
          onNew={() => {
            setS(newGame());
            setRegion('napa');
            setMenu(false);
            setTab('estate');
          }}
        />
      )}
      {expandNZ && !sheet && (
        <ExpandNZSheet
          s={s}
          onClose={() => setExpandNZ(false)}
          onConfirm={() => {
            let err: string | null = null;
            act((d) => {
              err = expandToNZ(d);
            });
            setExpandNZ(false);
            if (!err) {
              setRegion('nz');
              setTab('estate');
              setToast('Welcome to Calloway South, New Zealand.');
            } else {
              setToast(err);
            }
          }}
        />
      )}
      {help && !sheet && (
        <HelpSheet
          first={help === 'first'}
          onClose={() => {
            localStorage.setItem(WELCOME_KEY, '1');
            setHelp(false);
          }}
        />
      )}
      {sheet}
      {result && <ResultSheet title={result.title} body={result.body} onClose={() => setResult(null)} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
