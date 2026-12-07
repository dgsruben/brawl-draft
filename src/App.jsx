import React, { useEffect, useMemo, useState } from 'react';
import { makeModel } from './model.js';
import { CLS, role, modeName, TIPS, img, mapImg, setClasses } from './roles.js';
import { tr, setLang, loc, fmt, mapName } from './i18n.js';

// Las recomendaciones simulan el draft entero: se guardan por estado para no recalcular en cada tecla.
const cacheStore = new WeakMap();
const cached = (st, k, f) => { let m = cacheStore.get(st); if (!m) cacheStore.set(st, (m = new Map())); if (!m.has(k)) m.set(k, f()); return m.get(k); };

const KEY = 'draftRanked.v2';
// src: 'comp' (competitivo: torneos + scrims) o 'ranked' (competitivo + Ranked Masters III+). lang: 'es' / 'en'.
const initial = { step: 'map', map: null, bans: [], first: true, picks: [], names: ['Yo', 'Amigo 1', 'Amigo 2'], src: 'comp', lang: 'es' };
const loadState = () => { try { return { ...initial, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return initial; } };
const ORDER = first => (first ? ['A', 'B', 'B', 'A', 'A', 'B'] : ['B', 'A', 'A', 'B', 'B', 'A']);
const wrCls = w => (w >= 0.53 ? 'hi' : w >= 0.48 ? 'mid' : 'lo');
const pct = x => (x * 100).toFixed(1) + '%';
const sgn = x => (x >= 0 ? '+' : '') + x.toFixed(1);
const ago = t => { if (!t) return tr('nunca', 'never'); const m = Math.round((Date.now() - t) / 60000); return m < 1 ? tr('ahora', 'just now') : m < 60 ? tr(`hace ${m} min`, `${m} min ago`) : tr(`hace ${Math.round(m / 60)} h`, `${Math.round(m / 60)} h ago`); };

function Portrait({ id, name, size = 48, dim }) {
  const [bad, setBad] = useState(false);
  const col = CLS[role(name).c][1];
  return (
    <span className="por" style={{ width: size, height: size, '--c': col, opacity: dim ? 0.35 : 1 }}>
      {!bad ? <img src={img(id)} alt="" loading="lazy" onError={() => setBad(true)} /> : <b>{(name || '?').slice(0, 2)}</b>}
    </span>
  );
}

export default function App() {
  const [S, setS] = useState(loadState);
  const [status, setStatus] = useState(null);
  const [brawlers, setBrawlers] = useState([]);
  const [maps, setMaps] = useState([]);
  const [st, setSt] = useState(null);
  const [q, setQ] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [scrims, setScrims] = useState([]);
  setLang(S.lang);
  const set = patch => setS(s => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) }));
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* sin almacenamiento */ } }, [S]);

  useEffect(() => {
    const tick = () => {
      fetch('/api/status').then(r => r.json()).then(setStatus).catch(() => setStatus({ offline: true }));
      fetch('/api/maps?src=' + S.src).then(r => r.json()).then(setMaps).catch(() => {});
      fetch('/api/brawlers').then(r => r.json()).then(setBrawlers).catch(() => {});
      fetch('/api/scrims').then(r => r.json()).then(setScrims).catch(() => {});
    };
    tick(); const t = setInterval(tick, 20000); return () => clearInterval(t);
  }, [S.src]);
  useEffect(() => {
    if (!S.map) { setSt(null); return; }
    fetch(`/api/stats?src=${S.src}&map=` + encodeURIComponent(S.map)).then(r => (r.ok ? r.json() : null)).then(setSt).catch(() => setSt(null));
  }, [S.map, S.src, status?.lastRun]);

  const names = useMemo(() => Object.fromEntries(brawlers.map(b => [b.id, b.name])), [brawlers]);
  const nice = id => { const n = names[id] || '?'; return n.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase()); };
  const M = useMemo(() => { if (!st || !brawlers.length) return null; setClasses(st.classes); return makeModel(st, names, nice); }, [st, names]);
  const mapLabel = n => mapName(n);
  const allIds = brawlers.map(b => b.id);

  if (status?.offline) return <Shell><div className="panel"><h2>{tr('No hay servidor', 'No server')}</h2><p>{tr('Arranca la app con', 'Start the app with')} <code>npm start</code> {tr('y abre', 'and open')} <code>http://localhost:5178</code>.</p></div></Shell>;
  if (status && !status.hasToken) return <Shell><Setup /></Shell>;
  const keyProblem = !!(status && !status.remote && status.lastError && status.lastError.startsWith('403'));

  const order = ORDER(S.first);
  const idx = S.picks.length;
  const cur = S.step === 'draft' && idx < 6 ? order[idx] : null;
  const A = S.picks.filter(p => p.t === 'A').map(p => p.id);
  const B = S.picks.filter(p => p.t === 'B').map(p => p.id);
  const taken = new Set([...S.bans, ...S.picks.map(p => p.id)]);
  const pool = brawlers.map(b => b.id).filter(id => !taken.has(id));
  const mapInfo = maps.find(m => m.name === S.map);

  const choose = id => {
    if (S.step === 'bans') set(s => ({ bans: s.bans.includes(id) ? s.bans.filter(x => x !== id) : s.bans.length < 6 ? [...s.bans, id] : s.bans }));
    else if (S.step === 'draft' && idx < 6 && !taken.has(id)) set(s => ({ picks: [...s.picks, { t: order[s.picks.length], id }] }));
    setQ('');
  };

  const header = (
    <header className="top">
      <div>
        <h1 className="brand"><img src="/logo.png" alt="" width="56" height="56" />OutDrafted</h1>
        <DataLine status={status} st={st} src={S.src} />
      </div>
      <div className="topright">
        <div className="seg modesw" role="group" aria-label={tr('Modo', 'Mode')}>
          <button aria-pressed={S.src === 'comp'} onClick={() => set({ src: 'comp' })} title={tr('Torneos y scrims de los equipos pro; el Ranked solo respalda', 'Pro tournaments and scrims; Ranked only as backup')}>{tr('Competitivo', 'Competitive')}</button>
          <button aria-pressed={S.src === 'ranked'} onClick={() => set({ src: 'ranked' })} title={tr('Competitivo + Ranked Masters III o más', 'Competitive + Ranked Masters III and up')}>Ranked</button>
        </div>
        <div className="seg lang" role="group" aria-label={tr('Idioma', 'Language')}>
          <button aria-pressed={S.lang === 'es'} onClick={() => set({ lang: 'es' })}>ESP</button>
          <button aria-pressed={S.lang === 'en'} onClick={() => set({ lang: 'en' })}>ENG</button>
        </div>
        <nav className="steps">
          {[['map', tr('1 · Mapa', '1 · Map')], ['bans', '2 · Bans'], ['draft', '3 · Draft']].map(([k, l]) => (
            <button key={k} aria-pressed={S.step === k} disabled={k !== 'map' && !S.map} onClick={() => set({ step: k })}>{l}</button>
          ))}
          {!status?.remote && <button aria-pressed={showKey} onClick={() => setShowKey(v => !v)}>{tr('Clave API', 'API key')}</button>}
        </nav>
      </div>
      {(showKey || keyProblem) && <div style={{ flexBasis: '100%' }}><Setup again problem={keyProblem} status={status} /></div>}
    </header>
  );

  // ---------- Paso 1: mapa ----------
  if (S.step === 'map') {
    const recent = maps;
    const list = (recent.length ? recent : maps).filter(m => !q || m.name.toLowerCase().includes(q.toLowerCase()) || mapLabel(m.name).toLowerCase().includes(q.toLowerCase()));
    const byMode = {};
    for (const m of list) (byMode[m.mode] ||= []).push(m);
    return (
      <Shell>{header}
        <section className="panel">
          <div className="row"><h2>{tr('Elige el mapa', 'Pick the map')}</h2><input type="search" placeholder={tr('Buscar mapa…', 'Search map…')} value={q} onChange={e => setQ(e.target.value)} aria-label={tr('Buscar mapa', 'Search map')} /></div>
          <p className="sub">{!recent.length ? tr('Cargando mapas…', 'Loading maps…') : S.src === 'comp'
            ? tr('Mapas que han jugado los equipos pro en las últimas 3 semanas (scrims y torneos).', 'Maps the pro teams played in the last 3 weeks (scrims and tournaments).')
            : tr('Mapas que están ahora mismo en Ranked (con partidas Masters en las últimas 24 horas).', 'Maps currently in Ranked (with Masters games in the last 24 hours).')}</p>
          {Object.entries(byMode).map(([mode, ms]) => (
            <div key={mode}><h3>{modeName(mode)}</h3>
              <div className="maps">{ms.sort((a, b) => (b.n + b.sets * 50) - (a.n + a.sets * 50)).map(m => (
                <button key={m.name} className={'map' + (S.map === m.name ? ' sel' : '')} onClick={() => { set({ map: m.name, step: 'bans', bans: [], picks: [] }); setQ(''); }}>
                  {m.id ? <span className="mimg"><img src={mapImg(m.id)} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} /></span> : <span className="mimg none">{modeName(m.mode)}<br />{tr('solo torneos', 'tournaments only')}</span>}
                  <span className="mname">{mapLabel(m.name)}</span><span className="mn">{m.comp ? tr(`${fmt(m.comp)} partidas pro`, `${fmt(m.comp)} pro games`) : tr(`${fmt(m.n)} partidas`, `${fmt(m.n)} games`)}{m.sets ? tr(` · ${fmt(m.sets)} mapas de torneo`, ` · ${fmt(m.sets)} tournament maps`) : ''}</span>
                </button>))}
              </div>
            </div>
          ))}
        </section>
        <Scrims sets={scrims} nice={nice} names={names} />
      </Shell>
    );
  }

  const grid = (
    <section className="panel picker">
      <div className="row"><h2>{S.step === 'bans' ? `Bans ${S.bans.length}/6` : cur === 'A' ? tr('Nuestro pick', 'Our pick') : cur === 'B' ? tr('Pick del rival', 'Their pick') : tr('Draft completo', 'Draft complete')}</h2>
        <input type="search" placeholder={tr('Buscar brawler…', 'Search brawler…')} value={q} onChange={e => setQ(e.target.value)} aria-label={tr('Buscar brawler', 'Search brawler')}
          onKeyDown={e => { if (e.key === 'Enter') { const f = brawlers.find(b => b.name.toLowerCase().includes(q.toLowerCase()) && (S.step === 'bans' || !taken.has(b.id))); if (f) choose(f.id); } }} /></div>
      <div className="chips">
        {[...brawlers].sort((a, b) => a.name.localeCompare(b.name)).filter(b => !q || b.name.toLowerCase().includes(q.toLowerCase())).map(b => {
          const banned = S.bans.includes(b.id), picked = S.picks.some(p => p.id === b.id);
          const off = S.step === 'bans' ? picked : taken.has(b.id) || idx >= 6;
          return (
            <button key={b.id} className={'chip' + (banned ? ' banned' : '')} disabled={off} onClick={() => choose(b.id)} title={nice(b.id)}>
              <Portrait id={b.id} name={b.name} size={44} /><span>{nice(b.id)}</span>
              {M && M.n(b.id) >= 10 && <small className={'wr ' + wrCls(M.wrC(b.id))} title={fmt(M.n(b.id)) + tr(' partidas', ' games')}>{pct(M.wrRaw(b.id))}</small>}
            </button>
          );
        })}
      </div>
    </section>
  );

  // ---------- Paso 2: bans ----------
  if (S.step === 'bans') {
    const sug = M ? M.banList(brawlers.map(b => b.id).filter(id => !S.bans.includes(id)), S.first).slice(0, 8) : [];
    return (
      <Shell>{header}
        <MapBanner info={mapInfo} name={S.map} st={st} />
        {M && <MapComps M={M} nice={nice} names={names} />}
        {st?.fmEval && <p className="sub center">{tr(
          `Modelo de draft entrenado con partidas pro y Ranked, examinado con ${fmt(st.fmEval.test)} partidas nuevas ${st.src === 'comp' ? 'pro ' : ''}que no había visto: acierta el ${(st.fmEval.acc * 100).toFixed(1)} % (solo con la fuerza de cada brawler, ${(st.fmEval.baseAcc * 100).toFixed(1)} %).`,
          `Draft model trained on pro and Ranked games, tested on ${fmt(st.fmEval.test)} new ${st.src === 'comp' ? 'pro ' : ''}games it had never seen: ${(st.fmEval.acc * 100).toFixed(1)}% correct (brawler strength alone: ${(st.fmEval.baseAcc * 100).toFixed(1)}%).`)}</p>}
        <div className="two">
          <section className="panel">
            <div className="seg top"><span className="lbl">{tr('¿Quién tiene first pick?', 'Who has first pick?')}</span>
              <button aria-pressed={S.first} onClick={() => set({ first: true })}>{tr('Nosotros', 'Us')}</button>
              <button aria-pressed={!S.first} onClick={() => set({ first: false })}>{tr('Rival', 'Them')}</button></div>
            <h2>{S.first ? tr('Bans: el rival tiene last pick', 'Bans: they have last pick') : tr('Bans: el rival tiene first pick', 'Bans: they have first pick')}</h2>
            <p className="sub">{S.first
              ? tr('Ellos eligen al final y pueden counterear lo vuestro: banea lo que más gana contra los brawlers fuertes del mapa. El % es su WR estimado como last pick.', 'They pick last and can counter you: ban what beats the strong brawlers of the map. The % is its estimated WR as last pick.')
              : tr('Ellos eligen primero: banea lo que más gana cogido a ciegas, difícil de counterear. El % es su WR estimado como first pick.', 'They pick first: ban what wins blind and is hard to counter. The % is its estimated WR as first pick.')}
              {' '}{tr('Datos:', 'Data:')} {M ? M.srcName() : ''}. {tr('Marca los bans de los dos equipos (hasta 6).', 'Mark both teams\' bans (up to 6).')}</p>
            {sug.map(e => (
              <BanSug key={e.id} name={nice(e.id)} wr={M.wrRaw(e.id)} n={M.n(e.id)} wrc={M.wrC(e.id)} est={e.est} first={!S.first} portrait={<Portrait id={e.id} name={names[e.id]} />} onBan={() => choose(e.id)} info={<>{S.first
                ? <>{tr('De last pick', 'As last pick')} ≈ <b>{e.est.toFixed(1)}%</b> ({tr('WR real', 'real WR')} {pct(M.wrRaw(e.id) || 0)} {tr('en', 'in')} {fmt(M.n(e.id))} {tr('partidas', 'games')}{e.why.ex.length ? <> + {tr('castiga a', 'punishes')} {e.why.ex.map(h => { const r = M.vsRaw(e.id, h.id); return nice(h.id) + (r && r.n >= 20 ? tr(` (le gana ${pct(r.wr)} en ${fmt(r.n)})`, ` (beats it ${pct(r.wr)} in ${fmt(r.n)})`) : ''); }).join(tr(' y ', ' and '))}</> : null})</>
                : <>{tr('De first pick', 'As first pick')} ≈ <b>{e.est.toFixed(1)}%</b> ({tr('WR real', 'real WR')} {pct(M.wrRaw(e.id) || 0)} {tr('en', 'in')} {fmt(M.n(e.id))} {tr('partidas', 'games')}{e.why.ex.length ? <> − {tr('le pueden counterear con', 'can be countered by')} {e.why.ex.map(h => { const r = M.vsRaw(h.id, e.id); return nice(h.id) + (r && r.n >= 20 ? ` (${pct(r.wr)} ${tr('en', 'in')} ${fmt(r.n)})` : ''); }).join(tr(' o ', ' or '))}</> : tr(' · casi nadie le countera', ' · hardly countered')})</>}<br />{M.srcName()}: WR {pct(M.wr(e.id))} · {tr('aparece en', 'in')} {pct(M.pickRate(e.id))} {tr('de partidas', 'of games')} ({fmt(M.n(e.id))}){M.T && M.T.sets ? <> · {tr('Torneos', 'Tournaments')} ({M.tLevel === 'mapa' ? tr('mapa', 'map') : tr('modo', 'mode')}): {tr('elegido', 'picked')} {pct(M.tour(e.id).pick)}, {tr('baneado', 'banned')} {pct(M.tour(e.id).ban)} {tr('de', 'of')} {fmt(M.T.sets)} {tr('mapas', 'maps')}</> : null}</>} />
            ))}
            <div className="banrow">{S.bans.map(id => <button key={id} className="ban" onClick={() => choose(id)} title={tr('Quitar ban', 'Remove ban')}><Portrait id={id} name={names[id]} size={40} dim /><span>{nice(id)}</span></button>)}</div>
            <div className="row end">
              <button className="go" onClick={() => set({ step: 'draft', picks: [] })}>{tr('Empezar draft', 'Start draft')}</button>
            </div>
          </section>
          {grid}
        </div>
      </Shell>
    );
  }

  // ---------- Paso 3: draft ----------
  const la = M && M.lanes(A), lb = M && M.lanes(B);
  let recTitle = '', recSub = '', recs = null;
  if (!M) { recTitle = tr('Sin datos', 'No data'); recSub = tr('Aún no hay partidas de este mapa.', 'No games on this map yet.'); }
  else if (cur === 'A') {
    const left = order.slice(idx + 1).filter(t => t === 'B').length;
    const double = order[idx + 1] === 'A';
    recTitle = tr('Qué coger ahora · ', 'What to pick now · ') + M.posName(idx);
    recSub = (idx === 0 ? 'First pick. ' : left ? '' : tr('Last pick: ya no os pueden counterear. ', 'Last pick: they cannot counter you anymore. '))
      + tr('Cada opción se juzga por la compo final (fuerza en el mapa, enfrentamientos, sinergias, tipo de compo) en drafts simulados con Monte Carlo', 'Each option is judged by the final comp (map strength, matchups, synergies, comp type) over Monte Carlo simulated drafts')
      + (left ? tr(`: el rival responde con sus ${left} pick${left > 1 ? 's' : ''} según lo que más se juega y lo que mejor le viene.`, `: the rival answers with their ${left} pick${left > 1 ? 's' : ''} by what is played most and what suits them best.`) : '.');
    const { singles, pairs } = cached(st, 'A' + S.first + JSON.stringify(S.picks), () => {
      const singles = M.best(A, B, order, idx, pool);
      // Doble selección: parejas evaluadas juntas como compo (Monte Carlo más corto)
      let pairs = null;
      if (double) {
        const top = singles.slice(0, 6).map(e => e.id), out = [];
        for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) out.push(M.evalPick(top[i], A, B, order, idx, pool, [top[j]], 12));
        pairs = out.sort((a, b) => b.s - a.s).slice(0, 3);
      }
      return { singles, pairs };
    });
    const pickPair = ids => set(s => ({ picks: [...s.picks, { t: 'A', id: ids[0] }, { t: 'A', id: ids[1] }] }));
    recs = <>
      {pairs && <div className="pairs"><h3>{tr('Doble selección: mejores parejas', 'Double pick: best pairs')}</h3>{pairs.map((p, i) => <div key={i} className="pair">
        <Portrait id={p.id} name={names[p.id]} size={40} /><Portrait id={p.also[0]} name={names[p.also[0]]} size={40} />
        <div className="nm">{nice(p.id)} + {nice(p.also[0])} <small>{tr('compo', 'comp')} {p.F.map(nice).join(' + ')}</small></div>
        <div className="sc">≈{p.est.toFixed(1)}%</div><button onClick={() => pickPair([p.id, p.also[0]])}>{tr('Elegir los dos', 'Pick both')}</button>
        <div className="pairbaro"><Baro e={p} nice={nice} /></div></div>)}</div>}
      {singles.slice(0, 7).map((e, i) => <Rec key={e.id} e={e} M={M} nice={nice} names={names} onPick={choose} btn={tr('Elegir', 'Pick')} why={M.explain(e, mapLabel(S.map), allIds)} open={i === 0} />)}
    </>;
  } else if (cur === 'B') {
    recTitle = tr('Lo que puede coger el rival · ', 'What they may pick · ') + M.posName(idx);
    recSub = tr('Sus mejores opciones pensando en su compo, y vuestra respuesta en la simulación. Registra lo que cojan de verdad.', 'Their best options for their comp, and your answer in the simulation. Enter what they actually pick.');
    const flip = order.map(t => (t === 'A' ? 'B' : 'A'));
    const opts = cached(st, 'B' + S.first + JSON.stringify(S.picks), () => M.best(B, A, flip, idx, pool).slice(0, 6));
    recs = opts.map(e => {
      const resp = e.theirs[0];
      return <Rec key={e.id} e={e} M={M} nice={nice} names={names} onPick={choose} btn={tr('Lo coge', 'They pick it')} enemy extra={resp && <>{tr('vuestra respuesta', 'your answer')}: <b>{nice(resp.id)}</b></>} why={M.explain(e, mapLabel(S.map), allIds)} />;
    });
  } else if (idx >= 6) {
    const p = M.parts(A, B), tot = M.teamV(A, B);
    recTitle = tr('Resumen del draft', 'Draft summary'); recSub = tr('Victoria estimada de vuestra compo contra la suya en este mapa.', 'Estimated win chance of your comp against theirs on this map.') + ' ' + tr('Datos:', 'Data:') + ' ' + M.srcName() + '.';
    recs = <><p className="big" style={{ color: tot >= 0 ? 'var(--grn)' : 'var(--red)' }}>≈{(50 + tot).toFixed(1)}%</p>
      <p className="why">{tr('Fuerza en el mapa', 'Map strength')} {sgn(p.ind)} · {tr('enfrentamientos', 'matchups')} {sgn(p.vs)} · {tr('sinergias', 'synergies')} {sgn(p.syn)} · {tr('tipo de compo', 'comp type')} {sgn(p.arch)}{M.hasFM ? ' · ' + tr('modelo entrenado', 'trained model') + ' ' + sgn(p.fm) : ''}</p>
      {st?.fmEval && <p className="sub">{tr(`Ojo: el draft decide una parte de la partida, no toda. Probado con ${fmt(st.fmEval.test)} partidas nuevas, el modelo acierta el ${(st.fmEval.acc * 100).toFixed(1)} % (solo con la fuerza de cada brawler, ${(st.fmEval.baseAcc * 100).toFixed(1)} %).`, `Note: the draft decides part of the game, not all of it. Tested on ${fmt(st.fmEval.test)} new games, the model is right ${(st.fmEval.acc * 100).toFixed(1)}% of the time (brawler strength alone: ${(st.fmEval.baseAcc * 100).toFixed(1)}%).`)}</p>}</>;
  }

  const slots = (t, list, lanes) => {
    let k = 0;
    return order.map((tt, i) => {
      if (tt !== t) return null;
      const j = k++; const p = S.picks[i]; const now = cur && i === idx;
      return (
        <div key={i} className={'slot' + (now ? ' now' : '')}>
          {p ? <Portrait id={p.id} name={names[p.id]} size={56} /> : <span className="por empty" style={{ width: 56, height: 56 }}>?</span>}
          <div><div className="who">{t === 'A' ? S.names[j] : tr('Rival ', 'Enemy ') + (j + 1)} · pick {i + 1}</div>
            <div className="bn">{p ? nice(p.id) : now ? tr('Eligiendo…', 'Picking…') : '—'}</div>
            {p && lanes && <div className="lane">{lanes[j]}</div>}</div>
        </div>
      );
    });
  };

  return (
    <Shell>{header}
      <section className="board">
        <div className="team b"><h2>{tr('Nosotros', 'Us')}</h2>{slots('A', A, la)}</div>
        <div className="mid">
          <div className="turn"><div className="sub">{mapInfo ? `${mapLabel(S.map)} · ${modeName(mapInfo.mode)}` : mapLabel(S.map)}</div>
            <div className="disp" style={{ color: cur === 'A' ? '#8ec2ff' : cur === 'B' ? '#ff9aab' : 'var(--yel)' }}>{cur === 'A' ? tr('Os toca elegir', 'Your pick') : cur === 'B' ? tr('Elige el rival', 'Their pick') : tr('¡A jugar!', 'Go play!')}</div></div>
          <div className="order">{order.map((t, i) => <i key={i} className={(i < idx ? 'done' : '') + (i === idx ? ' cur' : '')} style={{ background: t === 'A' ? 'var(--blue)' : 'var(--red)' }}>{i + 1}</i>)}</div>
          <div className="banrow small">{S.bans.map(id => <Portrait key={id} id={id} name={names[id]} size={34} dim />)}</div>
          <div className="row center"><button onClick={() => set(s => ({ picks: s.picks.slice(0, -1) }))} disabled={!idx}>{tr('Deshacer', 'Undo')}</button>
            <button onClick={() => set({ step: 'map', map: null, bans: [], picks: [] })}>{tr('Nueva partida', 'New game')}</button></div>
        </div>
        <div className="team r"><h2>{tr('Rival', 'Enemy')}</h2>{slots('B', B, lb)}</div>
      </section>
      <div className="two">
        <section className="panel"><h2>{recTitle}</h2><p className="sub">{recSub}</p>{recs}</section>
        {grid}
      </div>
      {M && A.length > 0 && <Plan A={A} B={B} M={M} S={S} nice={nice} names={names} mode={mapInfo?.mode} />}
      <details className="panel names"><summary>{tr('Nombres del equipo', 'Team names')}</summary>
        <div className="row">{[0, 1, 2].map(i => <label key={i}>Pick {i + 1}<input value={S.names[i]} onChange={e => set(s => { const n = [...s.names]; n[i] = e.target.value.slice(0, 20); return { names: n }; })} /></label>)}</div>
      </details>
    </Shell>
  );
}

// WR real en el mapa y cuántas partidas lo respaldan; el color sale del WR seguro (con pocas partidas no sale verde)
function WrBadge({ wr, n, wrc }) {
  if (!n) return <small className="wr lo">{tr('sin partidas', 'no games')}</small>;
  return <small className={'wr ' + wrCls(wrc)} title={tr('Winrate real en este mapa (partidas ponderadas)', 'Real win rate on this map (weighted games)')}>WR {(wr * 100).toFixed(1)}% · {fmt(n)} {tr('partidas', 'games')}</small>;
}

// Sugerencia de ban: por defecto solo nombre y WR; el ojo muestra los datos.
function BanSug({ name, wr, n, wrc, est, first, portrait, onBan, info }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rec">
      {portrait}
      <div><div className="nm">{name} <WrBadge wr={wr} n={n} wrc={wrc} /> <small className={'wr ' + wrCls(est / 100)} title={first ? tr('WR estimado si el rival lo coge de first pick', 'Estimated WR if they take it first pick') : tr('WR estimado si el rival lo coge de last pick', 'Estimated WR if they take it last pick')}>≈{est.toFixed(1)}% {tr('de', 'as')} {first ? 'first' : 'last'} pick</small></div>
        {open && <div className="why">{info}</div>}</div>
      <div className="row">
        <button className={'eye' + (open ? ' on' : '')} onClick={() => setOpen(o => !o)} title={open ? tr('Ocultar datos', 'Hide data') : tr('Ver datos', 'Show data')} aria-label={open ? tr('Ocultar datos', 'Hide data') : tr('Ver datos', 'Show data')} aria-pressed={open}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" />{open && <path d="M3 3l18 18" />}</svg>
        </button>
        <button onClick={onBan}>{tr('Banear', 'Ban')}</button>
      </div>
    </div>
  );
}

// Barómetros de un pick: a quién cubre la compo, el hueco que deja y qué suele hacer su último pick (Monte Carlo).
// Las barras van de −3 a +3 puntos de % de victoria.
function Baro({ e, nice }) {
  if (!e.bar) return null;
  const meter = (v, label, title) => {
    const w = Math.min(50, Math.abs(v) / 3 * 50);
    return <span className="meter" title={title}><i className={v >= 0 ? 'pos' : 'neg'} style={{ width: w + '%', left: v >= 0 ? '50%' : 50 - w + '%' }} /><b>{label}</b></span>;
  };
  const cover = e.bar.cover;
  const last = e.mc?.last;
  return (
    <div className="baro">
      {cover.map(c => <React.Fragment key={c.id}>{meter(c.v, `${tr('cubre', 'covers')} ${nice(c.id)} ${sgn(c.v)}`, tr('Cuánto castiga vuestra compo a este brawler suyo', 'How much your comp punishes this brawler of theirs'))}</React.Fragment>)}
      {e.bar.open && meter(-e.bar.open.v, `${tr('hueco', 'gap')}: ${nice(e.bar.open.id)} −${e.bar.open.v.toFixed(1)}`, tr('El mejor castigo que queda libre contra vuestra compo', 'The best punish still open against your comp'))}
      {last && meter(-Math.max(0, last.hit), `${tr('su last', 'their last')}: ${last.ids.slice(0, 2).map(o => `${nice(o.id)} ${Math.round(o.p * 100)}%`).join(' / ')}`, tr('Su último pick en los drafts simulados y lo que os quita', 'Their last pick in the simulated drafts and what it costs you'))}
      {e.mc && <span className="mcsd" title={tr('Dispersión entre los drafts simulados', 'Spread across simulated drafts')}>MC ±{e.mc.sd.toFixed(1)}</span>}
    </div>
  );
}

function Rec({ e, M, nice, names, onPick, btn, extra, why, open, enemy }) {
  const w = Math.max(6, Math.min(100, (e.est - 35) * 3.3));
  const who = enemy ? tr('Su compo', 'Their comp') : tr('Compo', 'Comp');
  return (
    <div className="rec">
      <Portrait id={e.id} name={names[e.id]} size={52} />
      <div>
        <div className="nm">{nice(e.id)} <WrBadge wr={M.wrRaw(e.id)} n={M.n(e.id)} wrc={M.wrC(e.id)} />{M.n(e.id) < 150 && <small className="wr lo">{tr('pocos datos', 'little data')}</small>}</div>
        <div className="bar"><span style={{ width: w + '%' }} /></div>
        <div className="compo">{who}: {e.F.map((x, i) => <span key={x} className={x === e.id ? 'me' : ''}>{i ? ' + ' : ''}{nice(x)}</span>)}
          {e.E.length > 0 && <> <span className="vs">vs</span> {e.E.map(nice).join(' + ')}</>}</div>
        {!enemy && <Baro e={e} nice={nice} />}
        <div className="why">
          {e.reasons.map((r, i) => <span key={i}>{i ? ' · ' : ''}{r.k === 'gana' ? <b>{tr('gana a', 'beats')} {nice(r.id)}</b> : r.k === 'pierde' ? <em>{tr('pierde con', 'loses to')} {nice(r.id)}</em> : <>{tr('combina con', 'synergy with')} {nice(r.id)}</>}</span>)}
          {e.threats.length > 0 && <span>{e.reasons.length ? ' · ' : ''}<em>{tr('ojo con', 'watch out for')} {e.threats.slice(0, 2).map(t => nice(t.id)).join(', ')}</em></span>}
          {extra && <span> · {extra}</span>}
        </div>
        {why && <details className="whybox" open={open}><summary>{tr('Por qué', 'Why')} {nice(e.id)}</summary>
          <ul>{why.map((l, i) => <li key={i}><span className="wt">{l.t}</span> {l.s}{l.v != null && Math.abs(l.v) >= 0.05 && <span className={l.v >= 0 ? 'pos' : 'neg'}> {sgn(l.v)}</span>}</li>)}</ul>
          <div className="sub">≈{e.est.toFixed(1)}% = 50 + ({tr('vuestra compo − la suya, con pesos aprendidos de partidas reales', 'your comp − theirs, with weights learned from real games')}: {tr('fuerza en el mapa', 'map strength')} {sgn(e.ind)}, {tr('enfrentamientos', 'matchups')} {sgn(e.vs)}, {tr('sinergias', 'synergies')} {sgn(e.syn)}, {tr('tipo de compo', 'comp type')} {sgn(e.arch)}{M.hasFM ? <>, {tr('modelo entrenado (counters y sinergias)', 'trained model (counters and synergies)')} {sgn(e.fm)}</> : null}){Math.abs(e.pos) >= 0.05 ? ' + ' + tr('posición', 'position') + ' ' + sgn(e.pos) : ''}{e.mc ? tr(`; media de ${e.mc.S} drafts simulados`, `; average of ${e.mc.S} simulated drafts`) : tr(' (con la compo final simulada)', ' (with the simulated final comp)')}</div>
        </details>}
      </div>
      <div className="act"><div className="sc">≈{e.est.toFixed(1)}%</div><button onClick={() => onPick(e.id)}>{btn}</button></div>
    </div>
  );
}

function Plan({ A, B, M, S, nice, names, mode }) {
  const ia = M.laneIdx(A), ib = M.laneIdx(B), ln = M.lanes.names();
  const focus = B.length ? B.map(e => ({ e, v: A.reduce((s, a) => s + M.counter(e, a) + M.base(e) / 3, 0) })).sort((a, b) => b.v - a.v)[0] : null;
  return (
    <section className="panel"><h2>{tr('Plan de partida', 'Game plan')}</h2>
      <p className="sub">{ia ? tr('Líneas según el rol de cada brawler y el mejor reparto contra sus líneas.', 'Lanes from each brawler\'s role and the best split against theirs.') : tr('Las líneas salen cuando tengáis los 3 picks.', 'Lanes show once you have all 3 picks.')}</p>
      <div className="plan">
        {A.map((id, i) => {
          const lane = ia ? ia[i] : null; const e = lane != null && ib ? B[ib.indexOf(2 - lane)] : null; const v = e ? M.counter(id, e) : 0;
          const bad = B.filter(x => M.counter(x, id) > 1);
          return (
            <div className="lane-card" key={id}><Portrait id={id} name={names[id]} size={56} />
              <div><div className="who">{S.names[i]}</div><div className="disp">{nice(id)}{lane != null ? ' · ' + ln[lane] : ''}</div>
                <div className="why">{e && <>{tr('Enfrente', 'Facing')}: <b>{nice(e)}</b> ({sgn(v)}){v < -1 ? tr(' · juega con apoyo, no lo busques solo', ' · play with support, do not take it alone') : v > 1 ? tr(' · línea favorable, presiona', ' · favourable lane, push') : ''}</>}
                  {bad.length > 0 && <><br />{tr('Cuidado con', 'Careful with')}: <em>{bad.map(nice).join(', ')}</em></>}</div></div></div>
          );
        })}
        {focus && <div className="lane-card"><Portrait id={focus.e} name={names[focus.e]} size={56} /><div><div className="who">{tr('Foco', 'Focus')}</div><div className="disp">{tr('Matad primero a', 'Kill first:')} {nice(focus.e)}</div><div className="why">{tr('Es el que más daño hace a vuestro equipo según los datos.', 'The data says it hurts your team the most.')}</div></div></div>}
      </div>
      {mode && TIPS[mode] && <ul className="tips">{TIPS[mode].map(t => <li key={t}>{t}</li>)}</ul>}
    </section>
  );
}

// Cómo se juega el mapa: tipos de compo que ganan y pierden, y compos de los pros.
function MapComps({ M, nice, names }) {
  const list = M.archList();
  const name = k => k.split('-').map(c => (CLS[c] ? CLS[c][0] : '?')).join(' + ');
  const good = list.slice(0, 4), bad = list.slice(-3).reverse().filter(x => x.v < 0 && !good.includes(x));
  const pro = M.T && M.T.comps ? Object.entries(M.T.comps).sort((a, b) => b[1][2] - a[1][2]).slice(0, 4) : [];
  if (!list.length && !pro.length) return null;
  const row = (x, cls) => <li key={x.k}><span className={'wr ' + cls}>{(x.wr * 100).toFixed(1)}%</span> <b>{name(x.k)}</b> <small>{fmt(x.n)} {tr('partidas', 'games')} · {x.v >= 0 ? '+' : ''}{x.v.toFixed(1)} {tr('sobre sus brawlers sueltos', 'over its brawlers alone')}</small></li>;
  return (
    <section className="panel mapcomps"><h2>{tr('Cómo se juega este mapa', 'How this map is played')}</h2>
      <p className="sub">{tr('Tipos de compo (clases de los 3) en este mapa', 'Comp types (classes of the 3) on this map')} · {M.srcName()}. {tr('El + o − es lo que ganan por encima de lo que darían sus brawlers sueltos: lo que aporta la compo en sí.', 'The + or − is what they win above their brawlers alone: what the comp itself adds.')}</p>
      <div className="two">
        <div><h3>{tr('Funcionan', 'Work')}</h3><ul>{good.map(x => row(x, 'hi'))}</ul>{bad.length > 0 && <><h3>{tr('Evitar', 'Avoid')}</h3><ul>{bad.map(x => row(x, 'lo'))}</ul></>}</div>
        {pro.length > 0 && <div><h3>{tr('Compos de torneo', 'Tournament comps')} ({M.tLevel === 'mapa' ? tr('este mapa', 'this map') : tr('este modo', 'this mode')})</h3><ul>{pro.map(([k, c]) => <li key={k} className="procomp">
          {k.split('-').map(Number).map(id => <Portrait key={id} id={id} name={names[id]} size={30} />)} <span>{k.split('-').map(Number).map(nice).join(' + ')} <small>{c[2]} {c[2] === 1 ? tr('vez', 'time') : tr('veces', 'times')} · {c[3]} {tr('sets ganados', 'sets won')} · {c[0]}-{c[1]}</small></span></li>)}</ul></div>}
      </div>
    </section>
  );
}

function MapBanner({ info, name, st }) {
  const p = st?.parts;
  return (
    <section className="banner">
      {info?.id ? <img src={mapImg(info.id)} alt="" onError={e => { e.currentTarget.style.display = 'none'; }} /> : null}
      <div><div className="sub">{info ? modeName(info.mode) : ''}</div><h2>{mapName(name)}</h2>
        <div className="sub">{!st ? tr('Cargando estadísticas…', 'Loading stats…') : p
          ? tr(`${fmt(p.compRaw)} partidas pro en este mapa (scrims y torneos) · ${fmt(p.ranked)} de Ranked Masters III+ ${p.lam < 1 ? `(cuentan al ${Math.round(p.lam * 100)} %, de respaldo)` : '(cuentan enteras)'} · Torneos: ${fmt(st.t?.sets || 0)} mapas jugados`,
            `${fmt(p.compRaw)} pro games on this map (scrims and tournaments) · ${fmt(p.ranked)} Ranked Masters III+ ${p.lam < 1 ? `(count at ${Math.round(p.lam * 100)}%, as backup)` : '(count in full)'} · Tournaments: ${fmt(st.t?.sets || 0)} maps played`)
          : fmt(st.games) + tr(' partidas', ' games')}</div></div>
    </section>
  );
}

// Scrims recientes de los equipos del directorio (de sus registros de partidas en la API oficial)
function Scrims({ sets, nice, names }) {
  const [all, setAll] = useState(false);
  if (!sets || !sets.length) return (
    <section className="panel scrims"><h2>{tr('Scrims recientes', 'Recent scrims')}</h2>
      <p className="sub">{tr('Todavía no hay scrims recogidas. El bot mira cada 30 minutos los registros de los jugadores de los equipos pro y guarda sus partidas amistosas (2 o 3 jugadores del mismo equipo en un lado).', 'No scrims collected yet. Every 30 minutes the bot checks the pro players\' battle logs and keeps their friendly games (2 or 3 players of the same team on one side).')}</p></section>
  );
  const list = all ? sets : sets.slice(0, 6);
  return (
    <section className="panel scrims"><h2>{tr('Scrims recientes', 'Recent scrims')}</h2>
      <p className="sub">{tr('Partidas amistosas entre equipos pro, agrupadas en sets. Cuentan en el modo Competitivo.', 'Friendly games between pro teams, grouped into sets. They count in Competitive mode.')}</p>
      <div className="scrimgrid">{list.map((s, i) => (
        <div key={i} className="scrim">
          <div className="sh"><span>{s.games.length} {tr('partidas', 'games')}</span><span>{new Date(s.t).toLocaleDateString(loc(), { day: 'numeric', month: 'short' })}</span></div>
          <div className="sv"><b className={s.known[0] ? '' : 'unk'}>{s.ka || tr('Desconocido', 'Unknown')}</b><span className="score"><i className={s.sa >= s.sb ? 'w' : ''}>{s.sa}</i> - <i className={s.sb > s.sa ? 'w' : ''}>{s.sb}</i></span><b className={s.known[1] ? '' : 'unk'}>{s.kb || tr('Desconocido', 'Unknown')}</b></div>
          {(!s.known[0] || !s.known[1]) && <div className="sub">{!s.known[0] ? s.a : s.b}</div>}
          <div className="sg">{s.games.slice(-3).map((g, j) => <div key={j} className={'sgl' + (g.aWon ? ' aw' : ' bw')}>
            <span className="pp">{g.a.map(id => <Portrait key={id} id={id} name={names[id]} size={22} />)}</span>
            <small>{mapName(g.map)}</small>
            <span className="pp">{g.b.map(id => <Portrait key={id} id={id} name={names[id]} size={22} />)}</span></div>)}</div>
        </div>))}</div>
      {sets.length > 6 && <div className="row center"><button onClick={() => setAll(v => !v)}>{all ? tr('Ver menos', 'Show less') : tr(`Ver las ${sets.length}`, `Show all ${sets.length}`)}</button></div>}
    </section>
  );
}

function DataLine({ status, st, src }) {
  if (!status) return <div className="sub">{tr('Conectando…', 'Connecting…')}</div>;
  const t = status.tourney || {}, c = status.comp || {};
  return (
    <div className="sub">
      <span className="modetag">{src === 'ranked' ? tr('Modo Ranked', 'Ranked mode') : tr('Modo Competitivo', 'Competitive mode')}</span>{' '}
      <span className={c.scrims ? 'okTxt' : 'warnTxt'}>{fmt(c.scrims)} scrims</span> {tr(`de ${fmt(c.proPlayers)} jugadores pro`, `from ${fmt(c.proPlayers)} pro players`)} · <span className={t.sets ? 'okTxt' : 'warnTxt'}>{fmt(t.sets || 0)} {tr('mapas de torneo', 'tournament maps')}</span> ({tr('sin clasificatorios ni Matcherino salvo semis y finales', 'no qualifiers or Matcherino except semis and finals')})
      {' · '}<span className={status.games >= 3000 ? 'okTxt' : 'warnTxt'}>{fmt(status.games)} {tr('partidas Ranked Masters III+', 'Ranked Masters III+ games')}</span> ({fmt(status.gamesPro || 0)} Pro)
      {' · '}{tr('actualizado', 'updated')} {ago(status.lastRun)}{status.remote ? tr(' (se recogen 24/7 en GitHub)', ' (collected 24/7 on GitHub)') : ''}
      {status.running && ` · ${tr('recogiendo', 'collecting')} ${status.progress}%`}
      {status.lastError && <><br /><span className="warnTxt">API: {status.lastError}</span></>}
      {status.tourneyError && <><br /><span className="warnTxt">{tr('Torneos', 'Tournaments')}: {status.tourneyError}</span></>}
    </div>
  );
}

function Setup({ again, problem, status }) {
  const [tok, setTok] = useState('');
  const [msg, setMsg] = useState('');
  const [ip, setIp] = useState(null);
  useEffect(() => { fetch('/api/myip').then(r => r.json()).then(setIp).catch(() => {}); }, []);
  const proxyIp = ip?.proxyIp || status?.proxyIp || '45.79.218.79';
  const save = () => fetch('/api/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: tok.trim() }) })
    .then(r => r.json()).then(d => setMsg(d.ok ? tr('Guardada. Empezando a recoger partidas…', 'Saved. Starting to collect games…') : d.error || 'Error')).catch(() => setMsg(tr('No se pudo guardar', 'Could not save')));
  return (
    <section className="panel setup"><h1>{problem ? tr('La clave no funciona desde tu IP', 'The key does not work from your IP') : again ? tr('Clave de la API', 'API key') : tr('Falta tu clave de la API', 'Your API key is missing')}</h1>
      <p>{tr('Los datos salen de la API oficial de Supercell. La clave es gratis y se hace una vez:', 'The data comes from the official Supercell API. The key is free and only needed once:')}</p>
      <ol>
        <li>{tr('Entra en', 'Go to')} <a href="https://developer.brawlstars.com" target="_blank" rel="noreferrer">developer.brawlstars.com</a> {tr('y crea una cuenta.', 'and create an account.')}</li>
        <li>{tr('En', 'In')} <b>My Account → Create New Key</b>, {tr('en “Allowed IP addresses” pon', 'under “Allowed IP addresses” add')} <b>{tr('las dos', 'both')}</b>: {tr('tu IP', 'your IP')} {ip?.ip ? <code>{ip.ip}</code> : tr('(busca “cuál es mi ip”)', '(search “what is my ip”)')} {tr('y', 'and')} <code>{proxyIp}</code>.</li>
        <li>{tr('Con la segunda IP, si tu IP de casa cambia, la app pasa sola por el proxy de RoyaleAPI y no vuelve a fallar.', 'With the second IP, if your home IP changes, the app goes through the RoyaleAPI proxy by itself.')}</li>
        <li>{tr('Pégala aquí:', 'Paste it here:')}</li>
      </ol>
      <div className="row"><input style={{ flex: 1 }} value={tok} onChange={e => setTok(e.target.value)} placeholder="eyJ0eXAiOiJKV1Qi…" aria-label={tr('Clave de la API', 'API key')} /><button className="go" onClick={save}>{tr('Guardar', 'Save')}</button></div>
      {msg && <p className="okTxt">{msg}</p>}
      <p className="sub">{tr('Conexión actual', 'Current connection')}: {status?.apiMode === 'proxy' ? tr('por el proxy de RoyaleAPI', 'through the RoyaleAPI proxy') : tr('directa a Supercell', 'direct to Supercell')}.</p>
    </section>
  );
}

function Shell({ children }) { return <div className="wrap">{children}</div>; }
