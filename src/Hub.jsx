import React, { useMemo, useState } from 'react';
import { tr, fmt, mapName, loc } from './i18n.js';
import { modeName, mapImg } from './roles.js';
import { Portrait } from './ui.jsx';
import { useInfo, infoOf, Ficha, FichaTable } from './Ficha.jsx';
import { aggregate, filterSeries, periods, top, wr, teamKey, teamName } from './db.js';

const pct = x => (x * 100).toFixed(1) + '%';
const day = t => new Date(t).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: '2-digit' });
const wrCls = (w, n) => (n < 10 ? 'mid' : w >= 0.55 ? 'hi' : w >= 0.47 ? 'mid' : 'lo');
const WR = ({ e }) => <span className={'wr ' + wrCls(wr(e), e[0])}>{pct(wr(e))}</span>;
const WL = ({ e }) => <small className="wl">{fmt(e[1])}-{fmt(e[0] - e[1])}</small>;

// Filtros comunes: periodo y fuente (torneos, scrims o todo)
function Filters({ f, setF }) {
  return (
    <div className="filters">
      <div className="seg">{periods().map(([d, l]) => <button key={d} aria-pressed={f.days === d} onClick={() => setF({ ...f, days: d })}>{l}</button>)}</div>
      <div className="seg">{[['all', tr('Todo', 'All')], ['t', tr('Torneos', 'Tournaments')], ['s', 'Scrims']].map(([k, l]) => <button key={k} aria-pressed={f.src === k} onClick={() => setF({ ...f, src: k })}>{l}</button>)}</div>
    </div>
  );
}

function useDB(db, f) {
  const known = useMemo(() => Object.fromEntries((db?.teams || []).map(t => [teamKey(t.team), t.team])), [db]);
  const list = useMemo(() => (db ? filterSeries(db.series, f) : []), [db, f.days, f.src]);
  const A = useMemo(() => aggregate(list), [list]);
  return { known, list, A };
}

// ---------------- HUB ----------------
export function Hub({ db, names, nice, openSeries }) {
  const [view, setView] = useState('brawlers');
  const [f, setF] = useState({ days: 30, src: 'all' });
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState('');
  const { known, A } = useDB(db, f);
  const info = useInfo();
  if (!db) return <section className="panel"><p className="sub">{tr('Cargando la base de datos…', 'Loading the database…')}</p></section>;
  const go = v => { setView(v); setSel(null); setQ(''); };
  return (
    <>
      <section className="panel hubhead">
        <div className="row">
          <div className="seg tabs2">
            {[['brawlers', 'Brawlers'], ['fichas', tr('Fichas', 'Stats')], ['maps', tr('Mapas', 'Maps')], ['teams', tr('Equipos', 'Teams')]].map(([k, l]) => <button key={k} aria-pressed={view === k} onClick={() => go(k)}>{l}</button>)}
          </div>
          <Filters f={f} setF={setF} />
        </div>
        <div className="kpis">
          <div><b>{fmt(A.series)}</b><span>{tr('series', 'series')}</span></div>
          <div><b>{fmt(A.games)}</b><span>{tr('partidas', 'games')}</span></div>
          <div><b>{fmt(Object.keys(A.Mp).length)}</b><span>{tr('mapas', 'maps')}</span></div>
          <div><b>{fmt(Object.values(A.T).filter(t => t.series).length)}</b><span>{tr('equipos', 'teams')}</span></div>
        </div>
      </section>
      {view === 'brawlers' && (sel != null
        ? <BrawlerDetail id={sel} b={A.B[sel]} inf={infoOf(info, names[sel])} A={A} names={names} nice={nice} known={known} back={() => setSel(null)} openSeries={openSeries} />
        : <BrawlerTable A={A} names={names} nice={nice} q={q} setQ={setQ} onSel={setSel} />)}
      {view === 'fichas' && (sel != null
        ? <BrawlerDetail id={sel} b={A.B[sel]} inf={infoOf(info, names[sel])} A={A} names={names} nice={nice} known={known} back={() => setSel(null)} backLabel={tr('Fichas', 'Stats')} start="ficha" openSeries={openSeries} />
        : <FichaTable info={info} ids={Object.keys(names).map(Number)} names={names} nice={nice} q={q} setQ={setQ} onSel={setSel} />)}
      {view === 'maps' && (sel != null
        ? <MapDetail m={A.Mp[sel]} A={A} db={db} names={names} nice={nice} known={known} back={() => setSel(null)} openSeries={openSeries} />
        : <MapGrid A={A} db={db} q={q} setQ={setQ} onSel={setSel} />)}
      {view === 'teams' && (sel != null
        ? <TeamDetail t={A.T[sel]} names={names} nice={nice} known={known} list={db.series} f={f} back={() => setSel(null)} openSeries={openSeries} />
        : <TeamList A={A} names={names} nice={nice} known={known} onSel={setSel} />)}
    </>
  );
}

function BrawlerTable({ A, names, nice, q, setQ, onSel }) {
  const [sort, setSort] = useState('g');
  const rows = Object.values(A.B).filter(b => b.g || b.ban).filter(b => !q || nice(b.id).toLowerCase().includes(q.toLowerCase()));
  const key = { g: b => b.g, wr: b => (b.g >= 10 ? b.w / b.g : -1), ban: b => b.ban };
  rows.sort((a, b) => key[sort](b) - key[sort](a));
  const H = ({ k, children }) => <th><button className={'th' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{children}</button></th>;
  return (
    <section className="panel">
      <div className="row"><h2>Brawlers</h2><input type="search" placeholder={tr('Buscar brawler…', 'Search brawler…')} value={q} onChange={e => setQ(e.target.value)} /></div>
      <p className="sub">{tr('Partidas = veces que se ha jugado en torneos y scrims. Presencia = % de partidas en las que aparece en algún equipo. Bans solo de torneos. Pulsa un brawler para ver todo su detalle.', 'Games = times played in tournaments and scrims. Presence = % of games where either team has it. Bans from tournaments only. Click a brawler for full detail.')}</p>
      <table className="tbl">
        <thead><tr><th>Brawler</th><H k="g">{tr('Partidas', 'Games')}</H><th>{tr('Presencia', 'Presence')}</th><H k="wr">WR</H><H k="ban">Bans</H><th>{tr('Mejores mapas', 'Best maps')}</th></tr></thead>
        <tbody>{rows.map(b => (
          <tr key={b.id} onClick={() => onSel(b.id)} className="click">
            <td><span className="who"><Portrait id={b.id} name={names[b.id]} size={34} /> {nice(b.id)}</span></td>
            <td>{fmt(b.g)}</td>
            <td>{A.games ? pct(b.g / A.games) : '—'}</td>
            <td>{b.g ? <><WR e={[b.g, b.w]} /> <WL e={[b.g, b.w]} /></> : '—'}</td>
            <td>{b.tMaps ? pct(b.ban / b.tMaps) : '—'}</td>
            <td className="mini">{top(b.maps, 2, 3).map(([m, e]) => `${mapName(m)} ${pct(wr(e))}`).join(' · ')}</td>
          </tr>))}</tbody>
      </table>
    </section>
  );
}

function BrawlerDetail({ id, b, inf, A, names, nice, known, back, backLabel = 'Brawlers', start = 'comp', openSeries }) {
  const modes = b ? Object.entries(b.modes).sort((x, y) => y[1][0] - x[1][0]) : [];
  const [open, setOpen] = useState(modes[0]?.[0]);
  const [tab, setTab] = useState(b ? start : 'ficha');
  const head = (
    <>
      <div className="row"><button onClick={back}>← {backLabel}</button>
        <div className="seg tabs2">{[['comp', tr('Competitivo', 'Competitive')], ['ficha', tr('Ficha técnica', 'Stats')]].map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div></div>
    </>
  );
  if (!b || tab === 'ficha') return (
    <section className="panel">
      {head}
      <div className="bhead"><Portrait id={id} name={names[id]} size={72} /><div><h2>{nice(id)}</h2>{!b && <div className="sub">{tr('Sin partidas competitivas en este periodo.', 'No competitive games in this period.')}</div>}</div></div>
      {tab === 'ficha' ? <Ficha inf={inf} /> : <p className="sub">{tr('Mira su ficha técnica o cambia el periodo.', 'See its stats or change the period.')}</p>}
    </section>
  );
  return (
    <section className="panel">
      {head}
      <div className="bhead"><Portrait id={b.id} name={names[b.id]} size={72} />
        <div><h2>{nice(b.id)}</h2><div className="sub">{fmt(b.g)} {tr('partidas', 'games')} · <WR e={[b.g, b.w]} /> <WL e={[b.g, b.w]} /> · {tr('presencia', 'presence')} {A.games ? pct(b.g / A.games) : '—'} · {tr('baneado en', 'banned in')} {b.tMaps ? pct(b.ban / b.tMaps) : '—'} {tr('de los mapas de torneo', 'of tournament maps')}</div></div></div>
      <div className="two">
        <div>
          <h3>{tr('Por modo y mapa', 'By mode and map')}</h3>
          <table className="tbl">
            <thead><tr><th>{tr('Modo / mapa', 'Mode / map')}</th><th>{tr('Partidas', 'Games')}</th><th>W-L</th><th>WR</th></tr></thead>
            <tbody>{modes.map(([mo, e]) => (
              <React.Fragment key={mo}>
                <tr className="click grp" onClick={() => setOpen(open === mo ? null : mo)}><td>{open === mo ? '▾' : '▸'} {modeName(mo)}</td><td>{fmt(e[0])}</td><td><WL e={e} /></td><td><WR e={e} /></td></tr>
                {open === mo && Object.entries(b.maps).filter(([m]) => A.Mp[m]?.mode === mo).sort((x, y) => y[1][0] - x[1][0]).map(([m, me]) => (
                  <tr key={m} className="sub2"><td>{mapName(m)}</td><td>{fmt(me[0])}</td><td><WL e={me} /></td><td><WR e={me} /></td></tr>))}
              </React.Fragment>))}</tbody>
          </table>
        </div>
        <div>
          <h3>{tr('Equipos que más lo juegan', 'Teams that play it most')}</h3>
          <ul className="plain">{top(b.teams, 6).map(([k, e]) => <li key={k}><b>{teamName(k, known)}</b> <small>{fmt(e[0])} {tr('partidas', 'games')}</small> <WR e={e} /></li>)}{!Object.keys(b.teams).length && <li className="sub">—</li>}</ul>
          <h3>{tr('Compañeros más habituales', 'Most common teammates')}</h3>
          <ul className="plain">{top(b.mates, 6).map(([id, e]) => <li key={id}><Portrait id={+id} name={names[id]} size={28} /> <b>{nice(+id)}</b> <small>{fmt(e[0])} {tr('partidas', 'games')}</small> <WR e={e} /></li>)}</ul>
        </div>
      </div>
      <h3>{tr('Últimas partidas', 'Latest games')}</h3>
      <div className="games">{b.seen.slice(0, 12).map(({ s, g, side }, i) => (
        <GameRow key={i} s={s} g={g} names={names} nice={nice} known={known} hi={b.id} onOpen={() => openSeries(s)} />))}</div>
    </section>
  );
}

function MapGrid({ A, db, q, setQ, onSel }) {
  const byMode = {};
  for (const m of Object.values(A.Mp)) if (!q || mapName(m.name).toLowerCase().includes(q.toLowerCase()) || m.name.toLowerCase().includes(q.toLowerCase())) (byMode[m.mode] ||= []).push(m);
  return (
    <section className="panel">
      <div className="row"><h2>{tr('Mapas', 'Maps')}</h2><input type="search" placeholder={tr('Buscar mapa…', 'Search map…')} value={q} onChange={e => setQ(e.target.value)} /></div>
      {Object.entries(byMode).map(([mode, ms]) => (
        <div key={mode}><h3>{modeName(mode)}</h3>
          <div className="maps">{ms.sort((a, b) => b.g - a.g).map(m => {
            const id = db.mapIds?.[m.name];
            const best = Object.entries(m.br).sort((a, b) => b[1][0] - a[1][0]).slice(0, 3);
            return (
              <button key={m.name} className="map" onClick={() => onSel(m.name)}>
                {id ? <span className="mimg"><img src={mapImg(id)} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} /></span> : <span className="mimg none">{modeName(m.mode)}</span>}
                <span className="mname">{mapName(m.name)}</span><span className="mn">{fmt(m.g)} {tr('partidas', 'games')} · {fmt(m.series.size)} series</span>
                <span className="mtop">{best.map(([bid]) => <Portrait key={bid} id={+bid} name="" size={26} />)}</span>
              </button>);
          })}</div>
        </div>))}
    </section>
  );
}

function MapDetail({ m, A, db, names, nice, known, back, openSeries }) {
  if (!m) return <section className="panel"><button onClick={back}>← {tr('Volver', 'Back')}</button></section>;
  const games = m.g, ents = m.tEntries;
  const rows = Object.entries(m.br).map(([id, e]) => ({ id: +id, g: e[0], w: e[1], ban: e[2] }))
    .map(r => ({ ...r, pres: games ? r.g / games : 0, banR: ents ? r.ban / ents : 0 })).sort((a, b) => (b.pres + b.banR) - (a.pres + a.banR));
  const comps = top(m.comps, 6, 2);
  const id = db.mapIds?.[m.name];
  const ser = [...m.series].sort((a, b) => b.t - a.t).slice(0, 10);
  return (
    <section className="panel">
      <div className="row"><button onClick={back}>← {tr('Mapas', 'Maps')}</button></div>
      <div className="bhead">{id && <img className="mthumb" src={mapImg(id)} alt="" />}
        <div><div className="sub">{modeName(m.mode)}</div><h2>{mapName(m.name)}</h2><div className="sub">{fmt(games)} {tr('partidas', 'games')} · {fmt(m.series.size)} series · {fmt(ents)} {tr('mapas de torneo con bans', 'tournament maps with bans')}</div></div></div>
      <div className="two">
        <div>
          <h3>{tr('Prioridad en este mapa', 'Priority on this map')}</h3>
          <p className="sub">{tr('Ordenado por presencia (picks + bans): lo que los pros quieren tener o quitar aquí.', 'Sorted by presence (picks + bans): what pros want to have or remove here.')}</p>
          <table className="tbl">
            <thead><tr><th>Brawler</th><th>Picks</th><th>WR</th><th>Bans</th></tr></thead>
            <tbody>{rows.slice(0, 20).map(r => (
              <tr key={r.id}><td><span className="who"><Portrait id={r.id} name={names[r.id]} size={30} /> {nice(r.id)}</span></td>
                <td>{pct(r.pres)} <small>({fmt(r.g)})</small></td><td>{r.g ? <WR e={[r.g, r.w]} /> : '—'}</td><td>{ents ? pct(r.banR) : '—'}</td></tr>))}</tbody>
          </table>
        </div>
        <div>
          <h3>{tr('Compos más jugadas', 'Most played comps')}</h3>
          <ul className="plain">{comps.map(([k, e]) => <li key={k}>{k.split('-').map(Number).map(x => <Portrait key={x} id={x} name={names[x]} size={30} />)} <small>{fmt(e[0])} {tr('partidas', 'games')} · <WL e={e} /></small> <WR e={e} /></li>)}{!comps.length && <li className="sub">{tr('Aún ninguna compo repetida.', 'No repeated comps yet.')}</li>}</ul>
          <h3>{tr('Series en este mapa', 'Series on this map')}</h3>
          <div className="games">{ser.map((s, i) => <SeriesLine key={i} s={s} known={known} onOpen={() => openSeries(s)} />)}</div>
        </div>
      </div>
    </section>
  );
}

function TeamList({ A, names, nice, known, onSel }) {
  const rows = Object.values(A.T).filter(t => t.series).sort((a, b) => b.g - a.g);
  return (
    <section className="panel">
      <h2>{tr('Equipos', 'Teams')}</h2>
      <p className="sub">{tr('Equipos del directorio (scrims) y de torneos. Pulsa uno para ver su detalle.', 'Teams from the directory (scrims) and tournaments. Click one for detail.')}</p>
      <table className="tbl">
        <thead><tr><th>{tr('Equipo', 'Team')}</th><th>Series</th><th>{tr('Partidas', 'Games')}</th><th>WR</th><th>{tr('Más jugados', 'Most played')}</th><th>{tr('Última', 'Last')}</th></tr></thead>
        <tbody>{rows.map(t => (
          <tr key={t.key} className="click" onClick={() => onSel(t.key)}>
            <td><b>{teamName(t.key, known)}</b></td><td>{fmt(t.series)} <small>({fmt(t.sw)} {tr('ganadas', 'won')})</small></td><td>{fmt(t.g)}</td><td>{t.g ? <><WR e={[t.g, t.w]} /> <WL e={[t.g, t.w]} /></> : '—'}</td>
            <td>{top(t.br, 4).map(([id]) => <Portrait key={id} id={+id} name={names[id]} size={26} />)}</td><td className="mini">{day(t.last)}</td>
          </tr>))}</tbody>
      </table>
    </section>
  );
}

function TeamDetail({ t, names, nice, known, list, f, back, openSeries }) {
  if (!t) return <section className="panel"><button onClick={back}>← {tr('Volver', 'Back')}</button></section>;
  const ser = filterSeries(list, f).filter(s => teamKey(s.a) === t.key || teamKey(s.b) === t.key).slice(0, 15);
  return (
    <section className="panel">
      <div className="row"><button onClick={back}>← {tr('Equipos', 'Teams')}</button></div>
      <h2>{teamName(t.key, known)}</h2>
      <div className="sub">{fmt(t.series)} series ({fmt(t.sw)} {tr('ganadas', 'won')}) · {fmt(t.g)} {tr('partidas', 'games')} · {t.g ? <WR e={[t.g, t.w]} /> : '—'}</div>
      <div className="two">
        <div><h3>{tr('Brawlers que más juega', 'Most played brawlers')}</h3>
          <ul className="plain">{top(t.br, 10).map(([id, e]) => <li key={id}><Portrait id={+id} name={names[id]} size={30} /> <b>{nice(+id)}</b> <small>{fmt(e[0])} {tr('partidas', 'games')}</small> <WR e={e} /></li>)}</ul></div>
        <div><h3>{tr('Mapas', 'Maps')}</h3>
          <ul className="plain">{top(t.maps, 10).map(([m, e]) => <li key={m}><b>{mapName(m)}</b> <small>{fmt(e[0])} {tr('partidas', 'games')} · <WL e={e} /></small> <WR e={e} /></li>)}</ul></div>
      </div>
      <h3>{tr('Últimas series', 'Latest series')}</h3>
      <div className="games">{ser.map((s, i) => <SeriesLine key={i} s={s} known={known} onOpen={() => openSeries(s)} />)}</div>
    </section>
  );
}

// ---------------- PARTIDAS ----------------
const sideName = (s, i, known) => (s.kn[i] ? teamName(i ? s.b : s.a, known) : tr('Mixto', 'Mixed'));

function SeriesLine({ s, known, onOpen }) {
  return (
    <button className="sline" onClick={onOpen}>
      <span className={'tag ' + s.k}>{s.k === 't' ? tr('Torneo', 'Tournament') : 'Scrim'}</span>
      <span className="sn">{sideName(s, 0, known)}</span><b className="ssc"><i className={s.sa > s.sb ? 'w' : ''}>{s.sa}</i>-<i className={s.sb > s.sa ? 'w' : ''}>{s.sb}</i></b><span className="sn">{sideName(s, 1, known)}</span>
      <small>{day(s.t)}</small>
    </button>
  );
}

function GameRow({ s, g, names, nice, known, hi, onOpen }) {
  const aw = g.sa > g.sb;
  const team = (ids, i) => <span className="pp">{ids.map(x => <span key={x} className={x === hi ? 'hl' : ''}><Portrait id={x} name={names[x]} size={30} /></span>)}</span>;
  return (
    <div className={'grow' + (onOpen ? ' click' : '')} onClick={onOpen}>
      <span className="gside"><span className={'gt' + (aw ? ' w' : '')}>{sideName(s, 0, known)}</span>{team(g.a)}</span>
      <span className="gmid"><b>{g.sa}-{g.sb}</b><small>{mapName(g.m)}</small></span>
      <span className="gside r">{team(g.b)}<span className={'gt' + (!aw ? ' w' : '')}>{sideName(s, 1, known)}</span></span>
    </div>
  );
}

export function Partidas({ db, names, nice, focus, setFocus }) {
  const [f, setF] = useState({ days: 30, src: 'all' });
  const [q, setQ] = useState('');
  const [n, setN] = useState(30);
  const { known, list } = useDB(db, f);
  if (!db) return <section className="panel"><p className="sub">{tr('Cargando partidas…', 'Loading games…')}</p></section>;
  const ql = q.toLowerCase();
  const match = s => !ql || [s.a, s.b, s.ev, ...s.g.map(g => g.m), ...s.g.map(g => mapName(g.m)), ...s.g.flatMap(g => [...g.a, ...g.b].map(x => nice(x)))].some(x => String(x).toLowerCase().includes(ql));
  const rows = list.filter(match);
  return (
    <section className="panel">
      <div className="row"><h2>{tr('Partidas', 'Games')}</h2><Filters f={f} setF={setF} /></div>
      <div className="row"><input type="search" style={{ flex: 1 }} placeholder={tr('Buscar equipo, mapa, brawler o torneo…', 'Search team, map, brawler or event…')} value={q} onChange={e => setQ(e.target.value)} /><span className="sub">{fmt(rows.length)} series</span></div>
      <div className="slist">{rows.slice(0, n).map((s, i) => <Series key={s.t + '|' + s.a + '|' + s.b + i} s={s} names={names} nice={nice} known={known} open={focus === s} toggle={() => setFocus(focus === s ? null : s)} />)}</div>
      {rows.length > n && <div className="row center"><button onClick={() => setN(n + 30)}>{tr('Ver más', 'Show more')}</button></div>}
    </section>
  );
}

function Series({ s, names, nice, known, open, toggle }) {
  return (
    <div className={'series' + (open ? ' open' : '')}>
      <button className="shead" onClick={toggle}>
        <span className={'tag ' + s.k}>{s.k === 't' ? tr('Torneo', 'Tournament') : 'Scrim'}</span>
        <span className="sev">{s.k === 't' ? s.ev : day(s.t)}</span>
        <span className="sv"><b>{sideName(s, 0, known)}</b><span className="ssc"><i className={s.sa > s.sb ? 'w' : ''}>{s.sa}</i> - <i className={s.sb > s.sa ? 'w' : ''}>{s.sb}</i></span><b>{sideName(s, 1, known)}</b></span>
        <small>{s.g.length} {s.k === 't' ? tr('mapas', 'maps') : tr('partidas', 'games')} · {day(s.t)}</small>
      </button>
      {open && <div className="sbody">
        {(!s.kn[0] || !s.kn[1]) && <p className="sub">{tr('Mixto', 'Mixed')}: {!s.kn[0] ? s.a : s.b}</p>}
        {s.g.map((g, i) => (
          <div key={i}>
            <GameRow s={s} g={g} names={names} nice={nice} known={known} />
            {(g.ba?.length > 0 || g.bb?.length > 0) && <div className="bans"><span className="sub">Bans</span> {g.ba.map(x => <Portrait key={x} id={x} name={names[x]} size={24} dim />)} <span className="sub">·</span> {g.bb.map(x => <Portrait key={x} id={x} name={names[x]} size={24} dim />)}{g.fp ? <span className="sub"> · first pick: {sideName(s, g.fp - 1, known)}</span> : null}</div>}
          </div>))}
      </div>}
    </div>
  );
}
