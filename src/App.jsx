import React, { useEffect, useMemo, useState } from 'react';
import { makeModel } from './model.js';
import { CLS, role, modeName, TIPS, img, mapImg, setClasses } from './roles.js';

// Las recomendaciones simulan el draft entero: se guardan por estado para no recalcular en cada tecla.
const cacheStore = new WeakMap();
const cached = (st, k, f) => { let m = cacheStore.get(st); if (!m) cacheStore.set(st, (m = new Map())); if (!m.has(k)) m.set(k, f()); return m.get(k); };

const KEY = 'draftRanked.v2';
const initial = { step: 'map', map: null, bans: [], first: true, picks: [], names: ['Yo', 'Amigo 1', 'Amigo 2'] };
const loadState = () => { try { return { ...initial, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return initial; } };
const ORDER = first => (first ? ['A', 'B', 'B', 'A', 'A', 'B'] : ['B', 'A', 'A', 'B', 'B', 'A']);
const wrCls = w => (w >= 0.53 ? 'hi' : w >= 0.48 ? 'mid' : 'lo');
const pct = x => (x * 100).toFixed(1) + '%';
const sgn = x => (x >= 0 ? '+' : '') + x.toFixed(1);
const ago = t => { if (!t) return 'nunca'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : `hace ${Math.round(m / 60)} h`; };
const fmt = n => n.toLocaleString('es-ES');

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
  const set = patch => setS(s => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) }));
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* sin almacenamiento */ } }, [S]);

  useEffect(() => {
    const tick = () => {
      fetch('/api/status').then(r => r.json()).then(setStatus).catch(() => setStatus({ offline: true }));
      fetch('/api/maps').then(r => r.json()).then(setMaps).catch(() => {});
      fetch('/api/brawlers').then(r => r.json()).then(setBrawlers).catch(() => {});
    };
    tick(); const t = setInterval(tick, 20000); return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!S.map) { setSt(null); return; }
    fetch('/api/stats?map=' + encodeURIComponent(S.map)).then(r => (r.ok ? r.json() : null)).then(setSt).catch(() => setSt(null));
  }, [S.map, status?.lastRun]);

  const names = useMemo(() => Object.fromEntries(brawlers.map(b => [b.id, b.name])), [brawlers]);
  const nice = id => { const n = names[id] || '?'; return n.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase()); };
  const M = useMemo(() => { if (!st || !brawlers.length) return null; setClasses(st.classes); return makeModel(st, names, nice); }, [st, names]);
  const allIds = brawlers.map(b => b.id);

  if (status?.offline) return <Shell><div className="panel"><h2>No hay servidor</h2><p>Arranca la app con <code>npm start</code> y abre <code>http://localhost:5178</code>.</p></div></Shell>;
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
        <h1>Draft Ranked</h1>
        <DataLine status={status} st={st} />
      </div>
      <nav className="steps">
        {[['map', '1 · Mapa'], ['bans', '2 · Bans'], ['draft', '3 · Draft']].map(([k, l]) => (
          <button key={k} aria-pressed={S.step === k} disabled={k !== 'map' && !S.map} onClick={() => set({ step: k })}>{l}</button>
        ))}
        {!status?.remote && <button aria-pressed={showKey} onClick={() => setShowKey(v => !v)}>Clave API</button>}
      </nav>
      {(showKey || keyProblem) && <div style={{ flexBasis: '100%' }}><Setup again problem={keyProblem} status={status} /></div>}
    </header>
  );

  // ---------- Paso 1: mapa ----------
  if (S.step === 'map') {
    const recent = maps;
    const list = (recent.length ? recent : maps).filter(m => !q || m.name.toLowerCase().includes(q.toLowerCase()));
    const byMode = {};
    for (const m of list) (byMode[m.mode] ||= []).push(m);
    return (
      <Shell>{header}
        <section className="panel">
          <div className="row"><h2>Elige el mapa</h2><input type="search" placeholder="Buscar mapa…" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar mapa" /></div>
          <p className="sub">{recent.length ? 'Mapas que están ahora mismo en Ranked (con partidas Masters/Pro en las últimas 24 horas).' : 'Cargando los mapas de Ranked…'}</p>
          {Object.entries(byMode).map(([mode, ms]) => (
            <div key={mode}><h3>{modeName(mode)}</h3>
              <div className="maps">{ms.sort((a, b) => (b.n + b.sets * 50) - (a.n + a.sets * 50)).map(m => (
                <button key={m.name} className={'map' + (S.map === m.name ? ' sel' : '')} onClick={() => { set({ map: m.name, step: 'bans', bans: [], picks: [] }); setQ(''); }}>
                  {m.id ? <span className="mimg"><img src={mapImg(m.id)} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} /></span> : <span className="mimg none">{modeName(m.mode)}<br />solo torneos</span>}
                  <span className="mname">{m.name}</span><span className="mn">{fmt(m.n)} partidas Masters/Pro{m.sets ? ' · ' + fmt(m.sets) + ' en torneos' : ''}</span>
                </button>))}
              </div>
            </div>
          ))}
        </section>
      </Shell>
    );
  }

  const grid = (
    <section className="panel picker">
      <div className="row"><h2>{S.step === 'bans' ? `Bans ${S.bans.length}/6` : cur === 'A' ? 'Nuestro pick' : cur === 'B' ? 'Pick del rival' : 'Draft completo'}</h2>
        <input type="search" placeholder="Buscar brawler…" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar brawler"
          onKeyDown={e => { if (e.key === 'Enter') { const f = brawlers.find(b => b.name.toLowerCase().includes(q.toLowerCase()) && (S.step === 'bans' || !taken.has(b.id))); if (f) choose(f.id); } }} /></div>
      <div className="chips">
        {[...brawlers].sort((a, b) => a.name.localeCompare(b.name)).filter(b => !q || b.name.toLowerCase().includes(q.toLowerCase())).map(b => {
          const banned = S.bans.includes(b.id), picked = S.picks.some(p => p.id === b.id);
          const off = S.step === 'bans' ? picked : taken.has(b.id) || idx >= 6;
          return (
            <button key={b.id} className={'chip' + (banned ? ' banned' : '')} disabled={off} onClick={() => choose(b.id)} title={nice(b.id)}>
              <Portrait id={b.id} name={b.name} size={44} /><span>{nice(b.id)}</span>
              {M && M.n(b.id) > 0 && <small className={'wr ' + wrCls(M.wrC(b.id))} title={fmt(M.n(b.id)) + ' partidas'}>{pct(M.wrRaw(b.id))}</small>}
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
        {st?.fmEval && <p className="sub center">Modelo de draft entrenado con partidas Masters/Pro y examinado con {st.fmEval.test.toLocaleString('es-ES')} partidas nuevas que no había visto: acierta el {(st.fmEval.acc * 100).toFixed(1)} % (solo con la fuerza de cada brawler, {(st.fmEval.baseAcc * 100).toFixed(1)} %).</p>}
        <div className="two">
          <section className="panel">
            <div className="seg top"><span className="lbl">¿Quién tiene first pick?</span>
              <button aria-pressed={S.first} onClick={() => set({ first: true })}>Nosotros</button>
              <button aria-pressed={!S.first} onClick={() => set({ first: false })}>Rival</button></div>
            <h2>{S.first ? 'Bans: el rival tiene last pick' : 'Bans: el rival tiene first pick'}</h2>
            <p className="sub">{S.first
              ? 'Ellos eligen al final y pueden counterear lo vuestro: banea lo que más gana contra los brawlers fuertes del mapa. El % es su WR estimado como last pick.'
              : 'Ellos eligen primero: banea lo que más gana cogido a ciegas, difícil de counterear. El % es su WR estimado como first pick.'}
              {' '}Datos de Ranked Masters/Pro de los últimos {status?.days ?? 14} días y torneos. Marca los bans de los dos equipos (hasta 6).</p>
            {sug.map(e => (
              <BanSug key={e.id} name={nice(e.id)} wr={M.wrRaw(e.id)} n={M.n(e.id)} wrc={M.wrC(e.id)} est={e.est} first={!S.first} portrait={<Portrait id={e.id} name={names[e.id]} />} onBan={() => choose(e.id)} info={<>{S.first
                ? <>De last pick ≈ <b>{e.est.toFixed(1)}%</b> (WR real {pct(M.wrRaw(e.id) || 0)} en {fmt(M.n(e.id))} partidas{e.why.ex.length ? <> + castiga a {e.why.ex.map(h => { const r = M.vsRaw(e.id, h.id); return nice(h.id) + (r && r.n >= 20 ? ` (le gana ${pct(r.wr)} en ${fmt(r.n)})` : ''); }).join(' y ')}</> : null})</>
                : <>De first pick ≈ <b>{e.est.toFixed(1)}%</b> (WR real {pct(M.wrRaw(e.id) || 0)} en {fmt(M.n(e.id))} partidas{e.why.ex.length ? <> − le pueden counterear con {e.why.ex.map(h => { const r = M.vsRaw(h.id, e.id); return nice(h.id) + (r && r.n >= 20 ? ` (${pct(r.wr)} en ${fmt(r.n)})` : ''); }).join(' o ')}</> : ' · casi nadie le countera'})</>}<br />Ranked Masters/Pro: WR {pct(M.wr(e.id))} · aparece en {pct(M.pickRate(e.id))} de partidas ({fmt(M.n(e.id))}){M.T && M.T.sets ? <> · Torneos ({M.tLevel}): elegido {pct(M.tour(e.id).pick)}, baneado {pct(M.tour(e.id).ban)} de {fmt(M.T.sets)} mapas</> : null}</>} />
            ))}
            <div className="banrow">{S.bans.map(id => <button key={id} className="ban" onClick={() => choose(id)} title="Quitar ban"><Portrait id={id} name={names[id]} size={40} dim /><span>{nice(id)}</span></button>)}</div>
            <div className="row end">
              <button className="go" onClick={() => set({ step: 'draft', picks: [] })}>Empezar draft</button>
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
  if (!M) { recTitle = 'Sin datos'; recSub = 'Aún no hay partidas de este mapa.'; }
  else if (cur === 'A') {
    const left = order.slice(idx + 1).filter(t => t === 'B').length;
    const double = order[idx + 1] === 'A';
    recTitle = 'Qué coger ahora · ' + M.posName(idx);
    recSub = (idx === 0 ? 'First pick. ' : left ? '' : 'Last pick: ya no os pueden counterear. ')
      + 'Cada opción se juzga por la compo final que permite (fuerza en el mapa, enfrentamientos, sinergias, tipo de compo y líneas)'
      + (left ? ` y por la mejor respuesta del rival con sus ${left} pick${left > 1 ? 's' : ''}.` : '.');
    const { singles, pairs } = cached(st, 'A' + S.first + JSON.stringify(S.picks), () => {
      const singles = M.best(A, B, order, idx, pool);
      // Doble selección: parejas evaluadas juntas como compo
      let pairs = null;
      if (double) {
        const top = singles.slice(0, 8).map(e => e.id), out = [];
        for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) out.push(M.evalPick(top[i], A, B, order, idx, pool, [top[j]]));
        pairs = out.sort((a, b) => b.s - a.s).slice(0, 3);
      }
      return { singles, pairs };
    });
    const pickPair = ids => set(s => ({ picks: [...s.picks, { t: 'A', id: ids[0] }, { t: 'A', id: ids[1] }] }));
    recs = <>
      {pairs && <div className="pairs"><h3>Doble selección: mejores parejas</h3>{pairs.map((p, i) => <div key={i} className="pair">
        <Portrait id={p.id} name={names[p.id]} size={40} /><Portrait id={p.also[0]} name={names[p.also[0]]} size={40} />
        <div className="nm">{nice(p.id)} + {nice(p.also[0])} <small>compo {p.F.map(nice).join(' + ')}{p.threats[0] ? ' · ojo con ' + nice(p.threats[0].id) : ''}</small></div>
        <div className="sc">≈{p.est.toFixed(1)}%</div><button onClick={() => pickPair([p.id, p.also[0]])}>Elegir los dos</button></div>)}</div>}
      {singles.slice(0, 7).map((e, i) => <Rec key={e.id} e={e} M={M} nice={nice} names={names} onPick={choose} btn="Elegir" why={M.explain(e, S.map, allIds)} open={i === 0} />)}
    </>;
  } else if (cur === 'B') {
    recTitle = 'Lo que puede coger el rival · ' + M.posName(idx);
    recSub = 'Sus mejores opciones pensando en su compo, y vuestra respuesta en la simulación. Registra lo que cojan de verdad.';
    const flip = order.map(t => (t === 'A' ? 'B' : 'A'));
    const opts = cached(st, 'B' + S.first + JSON.stringify(S.picks), () => M.best(B, A, flip, idx, pool).slice(0, 6));
    recs = opts.map(e => {
      const resp = e.theirs[0];
      return <Rec key={e.id} e={e} M={M} nice={nice} names={names} onPick={choose} btn="Lo coge" enemy extra={resp && <>vuestra respuesta: <b>{nice(resp.id)}</b></>} why={M.explain(e, S.map, allIds)} />;
    });
  } else if (idx >= 6) {
    const p = M.parts(A, B), tot = M.teamV(A, B);
    recTitle = 'Resumen del draft'; recSub = 'Victoria estimada de vuestra compo contra la suya, con datos de Ranked Masters/Pro de este mapa.';
    recs = <><p className="big" style={{ color: tot >= 0 ? 'var(--grn)' : 'var(--red)' }}>≈{(50 + tot).toFixed(1)}%</p>
      <p className="why">Fuerza en el mapa {sgn(p.ind)} · enfrentamientos {sgn(p.vs)} · sinergias {sgn(p.syn)} · tipo de compo {sgn(p.arch)}{M.hasFM ? ' · modelo entrenado ' + sgn(p.fm) : ''}</p>{st?.fmEval && <p className="sub">Ojo: en Ranked el draft decide una parte pequeña de la partida. Probado con {st.fmEval.test.toLocaleString('es-ES')} partidas nuevas, el modelo acierta el {(st.fmEval.acc * 100).toFixed(1)} % (solo con la fuerza de cada brawler, {(st.fmEval.baseAcc * 100).toFixed(1)} %).</p>}</>;
  }

  const slots = (t, list, lanes) => {
    let k = 0;
    return order.map((tt, i) => {
      if (tt !== t) return null;
      const j = k++; const p = S.picks[i]; const now = cur && i === idx;
      return (
        <div key={i} className={'slot' + (now ? ' now' : '')}>
          {p ? <Portrait id={p.id} name={names[p.id]} size={56} /> : <span className="por empty" style={{ width: 56, height: 56 }}>?</span>}
          <div><div className="who">{t === 'A' ? S.names[j] : 'Rival ' + (j + 1)} · pick {i + 1}</div>
            <div className="bn">{p ? nice(p.id) : now ? 'Eligiendo…' : '—'}</div>
            {p && lanes && <div className="lane">{lanes[j]}</div>}</div>
        </div>
      );
    });
  };

  return (
    <Shell>{header}
      <section className="board">
        <div className="team b"><h2>Nosotros</h2>{slots('A', A, la)}</div>
        <div className="mid">
          <div className="turn"><div className="sub">{mapInfo ? `${S.map} · ${modeName(mapInfo.mode)}` : S.map}</div>
            <div className="disp" style={{ color: cur === 'A' ? '#8ec2ff' : cur === 'B' ? '#ff9aab' : 'var(--yel)' }}>{cur === 'A' ? 'Os toca elegir' : cur === 'B' ? 'Elige el rival' : '¡A jugar!'}</div></div>
          <div className="order">{order.map((t, i) => <i key={i} className={(i < idx ? 'done' : '') + (i === idx ? ' cur' : '')} style={{ background: t === 'A' ? 'var(--blue)' : 'var(--red)' }}>{i + 1}</i>)}</div>
          <div className="banrow small">{S.bans.map(id => <Portrait key={id} id={id} name={names[id]} size={34} dim />)}</div>
          <div className="row center"><button onClick={() => set(s => ({ picks: s.picks.slice(0, -1) }))} disabled={!idx}>Deshacer</button>
            <button onClick={() => set({ step: 'map', map: null, bans: [], picks: [] })}>Nueva partida</button></div>
        </div>
        <div className="team r"><h2>Rival</h2>{slots('B', B, lb)}</div>
      </section>
      <div className="two">
        <section className="panel"><h2>{recTitle}</h2><p className="sub">{recSub}</p>{recs}</section>
        {grid}
      </div>
      {M && A.length > 0 && <Plan A={A} B={B} la={la} lb={lb} M={M} S={S} nice={nice} names={names} mode={mapInfo?.mode} />}
      <details className="panel names"><summary>Nombres del equipo</summary>
        <div className="row">{[0, 1, 2].map(i => <label key={i}>Pick {i + 1}<input value={S.names[i]} onChange={e => set(s => { const n = [...s.names]; n[i] = e.target.value.slice(0, 20); return { names: n }; })} /></label>)}</div>
      </details>
    </Shell>
  );
}

// WR real en el mapa y cuántas partidas lo respaldan; el color sale del WR seguro (con pocas partidas no sale verde)
function WrBadge({ wr, n, wrc }) {
  if (!n) return <small className="wr lo">sin partidas</small>;
  return <small className={'wr ' + wrCls(wrc)} title="Winrate real en Ranked Masters/Pro en este mapa">WR {(wr * 100).toFixed(1)}% · {n.toLocaleString('es-ES')} partidas</small>;
}

// Sugerencia de ban: por defecto solo nombre y WR; el ojo muestra los datos.
function BanSug({ name, wr, n, wrc, est, first, portrait, onBan, info }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rec">
      {portrait}
      <div><div className="nm">{name} <WrBadge wr={wr} n={n} wrc={wrc} /> <small className={'wr ' + wrCls(est / 100)} title={first ? 'WR estimado si el rival lo coge de first pick' : 'WR estimado si el rival lo coge de last pick'}>≈{est.toFixed(1)}% de {first ? 'first' : 'last'} pick</small></div>
        {open && <div className="why">{info}</div>}</div>
      <div className="row">
        <button className={'eye' + (open ? ' on' : '')} onClick={() => setOpen(o => !o)} title={open ? 'Ocultar datos' : 'Ver datos'} aria-label={open ? 'Ocultar datos' : 'Ver datos'} aria-pressed={open}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" />{open && <path d="M3 3l18 18" />}</svg>
        </button>
        <button onClick={onBan}>Banear</button>
      </div>
    </div>
  );
}

function Rec({ e, M, nice, names, onPick, btn, extra, why, open, enemy }) {
  const w = Math.max(6, Math.min(100, (e.est - 35) * 3.3));
  const who = enemy ? 'Su compo' : 'Compo';
  return (
    <div className="rec">
      <Portrait id={e.id} name={names[e.id]} size={52} />
      <div>
        <div className="nm">{nice(e.id)} <WrBadge wr={M.wrRaw(e.id)} n={M.n(e.id)} wrc={M.wrC(e.id)} />{M.n(e.id) < 150 && <small className="wr lo">pocos datos</small>}</div>
        <div className="bar"><span style={{ width: w + '%' }} /></div>
        <div className="compo">{who}: {e.F.map((x, i) => <span key={x} className={x === e.id ? 'me' : ''}>{i ? ' + ' : ''}{nice(x)}</span>)}
          {e.E.length > 0 && <> <span className="vs">vs</span> {e.E.map(nice).join(' + ')}</>}</div>
        <div className="why">
          {e.reasons.map((r, i) => <span key={i}>{i ? ' · ' : ''}{r.k === 'gana' ? <b>gana a {nice(r.id)}</b> : r.k === 'pierde' ? <em>pierde con {nice(r.id)}</em> : <>combina con {nice(r.id)}</>}</span>)}
          {e.threats.length > 0 && <span>{e.reasons.length ? ' · ' : ''}<em>ojo con {e.threats.slice(0, 2).map(t => nice(t.id)).join(', ')}</em></span>}
          {extra && <span> · {extra}</span>}
        </div>
        {why && <details className="whybox" open={open}><summary>Por qué {nice(e.id)}</summary>
          <ul>{why.map((l, i) => <li key={i}><span className="wt">{l.t}</span> {l.s}{l.v != null && Math.abs(l.v) >= 0.05 && <span className={l.v >= 0 ? 'pos' : 'neg'}> {sgn(l.v)}</span>}</li>)}</ul>
          <div className="sub">≈{e.est.toFixed(1)}% = 50 + (vuestra compo − la suya, con pesos aprendidos de partidas reales: fuerza en el mapa {sgn(e.ind)}, enfrentamientos {sgn(e.vs)}, sinergias {sgn(e.syn)}, tipo de compo {sgn(e.arch)}{M.hasFM ? <>, modelo entrenado (counters y sinergias) {sgn(e.fm)}</> : null}){Math.abs(e.pos) >= 0.05 ? ' + posición ' + sgn(e.pos) : ''} (con la compo final simulada)</div>
        </details>}
      </div>
      <div className="act"><div className="sc">≈{e.est.toFixed(1)}%</div><button onClick={() => onPick(e.id)}>{btn}</button></div>
    </div>
  );
}

function Plan({ A, B, la, lb, M, S, nice, names, mode }) {
  const mirror = { 'Lateral izq.': 'Lateral der.', 'Lateral der.': 'Lateral izq.', 'Medio': 'Medio' };
  const focus = B.length ? B.map(e => ({ e, v: A.reduce((s, a) => s + M.counter(e, a) + M.base(e) / 3, 0) })).sort((a, b) => b.v - a.v)[0] : null;
  return (
    <section className="panel"><h2>Plan de partida</h2>
      <p className="sub">{la ? 'Líneas según el rol de cada brawler y el mejor reparto contra sus líneas.' : 'Las líneas salen cuando tengáis los 3 picks.'}</p>
      <div className="plan">
        {A.map((id, i) => {
          const lane = la ? la[i] : null; const e = lane && lb ? B[lb.indexOf(mirror[lane])] : null; const v = e ? M.counter(id, e) : 0;
          const bad = B.filter(x => M.counter(x, id) > 1);
          return (
            <div className="lane-card" key={id}><Portrait id={id} name={names[id]} size={56} />
              <div><div className="who">{S.names[i]}</div><div className="disp">{nice(id)}{lane ? ' · ' + lane : ''}</div>
                <div className="why">{e && <>Enfrente: <b>{nice(e)}</b> ({sgn(v)}){v < -1 ? ' · juega con apoyo, no lo busques solo' : v > 1 ? ' · línea favorable, presiona' : ''}</>}
                  {bad.length > 0 && <><br />Cuidado con: <em>{bad.map(nice).join(', ')}</em></>}</div></div></div>
          );
        })}
        {focus && <div className="lane-card"><Portrait id={focus.e} name={names[focus.e]} size={56} /><div><div className="who">Foco</div><div className="disp">Matad primero a {nice(focus.e)}</div><div className="why">Es el que más daño hace a vuestro equipo según los datos.</div></div></div>}
      </div>
      {mode && TIPS[mode] && <ul className="tips">{TIPS[mode].map(t => <li key={t}>{t}</li>)}</ul>}
    </section>
  );
}

// Cómo se juega el mapa: tipos de compo que ganan y pierden en Ranked Masters/Pro, y compos de los pros.
function MapComps({ M, nice, names }) {
  const list = M.archList();
  const name = k => k.split('-').map(c => (CLS[c] ? CLS[c][0] : '?')).join(' + ');
  const good = list.slice(0, 4), bad = list.slice(-3).reverse().filter(x => x.v < 0 && !good.includes(x));
  const pro = M.T && M.T.comps ? Object.entries(M.T.comps).sort((a, b) => b[1][2] - a[1][2]).slice(0, 4) : [];
  if (!list.length && !pro.length) return null;
  const row = (x, cls) => <li key={x.k}><span className={'wr ' + cls}>{(x.wr * 100).toFixed(1)}%</span> <b>{name(x.k)}</b> <small>{x.n.toLocaleString('es-ES')} partidas · {x.v >= 0 ? '+' : ''}{x.v.toFixed(1)} sobre sus brawlers sueltos</small></li>;
  return (
    <section className="panel mapcomps"><h2>Cómo se juega este mapa</h2>
      <p className="sub">Tipos de compo (clases de los 3) en Ranked Masters/Pro de este mapa. El + o − es lo que ganan por encima de lo que darían sus brawlers sueltos: lo que aporta la compo en sí.</p>
      <div className="two">
        <div><h3>Funcionan</h3><ul>{good.map(x => row(x, 'hi'))}</ul>{bad.length > 0 && <><h3>Evitar</h3><ul>{bad.map(x => row(x, 'lo'))}</ul></>}</div>
        {pro.length > 0 && <div><h3>Compos pro ({M.tLevel === 'mapa' ? 'este mapa' : 'este modo'})</h3><ul>{pro.map(([k, c]) => <li key={k} className="procomp">
          {k.split('-').map(Number).map(id => <Portrait key={id} id={id} name={names[id]} size={30} />)} <span>{k.split('-').map(Number).map(nice).join(' + ')} <small>{c[2]} {c[2] === 1 ? 'vez' : 'veces'} · {c[3]} sets ganados · {c[0]}-{c[1]}</small></span></li>)}</ul></div>}
      </div>
    </section>
  );
}

function MapBanner({ info, name, st }) {
  return (
    <section className="banner">
      {info?.id ? <img src={mapImg(info.id)} alt="" onError={e => { e.currentTarget.style.display = 'none'; }} /> : null}
      <div><div className="sub">{info ? modeName(info.mode) : ''}</div><h2>{name}</h2><div className="sub">{st ? 'Ranked Masters/Pro: ' + fmt(st.games) + ' partidas (' + fmt(st.gamesPro || 0) + ' Pro) · Torneos: ' + fmt(st.t?.sets || 0) + ' mapas jugados por equipos pro' : 'Cargando estadísticas…'}</div></div>
    </section>
  );
}

function DataLine({ status, st }) {
  if (!status) return <div className="sub">Conectando…</div>;
  const warn = status.games < 3000;
  const t = status.tourney || {};
  return (
    <div className="sub">
      <span className={warn ? 'warnTxt' : 'okTxt'}>{fmt(status.games)} partidas Ranked Masters/Pro</span> ({fmt(status.gamesPro || 0)} Pro) · últimos {status.days} días · actualizado {ago(status.lastRun)}{status.remote ? ' (se recogen 24/7 en GitHub)' : ''}
      {status.running && ` · recogiendo ${status.progress}%`}
      <br /><span className={t.sets ? 'okTxt' : 'warnTxt'}>{fmt(t.sets || 0)} mapas de torneo</span> del último año, lo reciente pesa más (World Finals, Monthly Finals, Brawl Cup e invitacionales, sin clasificatorios ni Matcherino; {fmt(t.total || 0)} en el histórico) · {status.tourneyRunning ? 'descargando…' : 'actualizado ' + ago(t.fetched)}
      {status.lastError && <><br /><span className="warnTxt">Ranked: {status.lastError}</span></>}
      {status.tourneyError && <><br /><span className="warnTxt">Torneos: {status.tourneyError}</span></>}
      {status.tiers && !status.tiers.ok && status.games > 0 && <><br /><span className="warnTxt">Rango aún sin verificar: hasta detectar partidas Pro se usan todas las partidas Ranked recogidas.</span></>}
      {warn && !status.running && <> · con menos de 3.000 partidas, las cifras de Ranked son orientativas</>}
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
    .then(r => r.json()).then(d => setMsg(d.ok ? 'Guardada. Empezando a recoger partidas…' : d.error || 'Error')).catch(() => setMsg('No se pudo guardar'));
  return (
    <section className="panel setup"><h1>{problem ? 'La clave no funciona desde tu IP' : again ? 'Clave de la API' : 'Falta tu clave de la API'}</h1>
      <p>Los datos de Ranked Masters/Pro salen de la API oficial de Supercell. La clave es gratis y se hace una vez:</p>
      <ol>
        <li>Entra en <a href="https://developer.brawlstars.com" target="_blank" rel="noreferrer">developer.brawlstars.com</a> y crea una cuenta.</li>
        <li>En <b>My Account → Create New Key</b>, en “Allowed IP addresses” pon <b>las dos</b>: tu IP {ip?.ip ? <code>{ip.ip}</code> : '(busca “cuál es mi ip”)'} y <code>{proxyIp}</code>.</li>
        <li>Con la segunda IP, si tu IP de casa cambia, la app pasa sola por el proxy de RoyaleAPI y no vuelve a fallar.</li>
        <li>Pégala aquí:</li>
      </ol>
      <div className="row"><input style={{ flex: 1 }} value={tok} onChange={e => setTok(e.target.value)} placeholder="eyJ0eXAiOiJKV1Qi…" aria-label="Clave de la API" /><button className="go" onClick={save}>Guardar</button></div>
      {msg && <p className="okTxt">{msg}</p>}
      <p className="sub">Conexión actual: {status?.apiMode === 'proxy' ? 'por el proxy de RoyaleAPI' : 'directa a Supercell'}. Los datos de torneos se descargan aunque no haya clave.</p>
    </section>
  );
}

function Shell({ children }) { return <div className="wrap">{children}</div>; }
