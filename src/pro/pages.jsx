// Páginas de la parte competitiva: Overview, Teams, Head to Head, Brawlers, Maps, Bans, Compositions y Matches.
import React, { useMemo, useState } from 'react';
import { tr } from '../i18n.js';
import { aggregate, teamKey, teamSeries, wr, top, modeLabel, MODES, MODE_COLOR, duo, adj } from './data.js';
import { Table, Card, Kpi, Team, teamOf, Logo, Br, BrName, Mode, MapThumb, WR, WL, Bar, Tag, Seg, Empty, pct, num, day, dayTime, ago } from './kit.jsx';

const winsOf = s => [s.sa > s.sb, s.sb > s.sa];
// jugadores de un lado sin equipo conocido (scrims): los nombres de su primera partida
const players = (s, side) => ((side ? s.g[0]?.nb : s.g[0]?.na) || []).join(' · ');
const srcTag = s => (s.k === 's' ? <Tag k="s">Scrim</Tag> : s.tier === 'o' ? <Tag k="o">Official</Tag> : <Tag k="x">3rd-party</Tag>);
const icons = (o, n, size = 22) => top(o, n).map(([id]) => <Br key={id} id={+id} size={size} />);

// ================= OVERVIEW =================
export function Overview({ X }) {
  const { db, A, list, nice, go } = X;
  // clasificación: por WR de partidas, solo equipos con una muestra seria (15+ partidas en el filtro)
  const teams = Object.values(A.T).filter(t => t.games >= 15);
  const tours = new Set(list.filter(s => s.k === 't').map(s => s.ev)).size;
  const scr = list.filter(s => s.k === 's').length;
  const brs = Object.values(A.B);
  const mostPicked = [...brs].sort((a, b) => b.p - a.p).slice(0, 10);
  const mostBanned = [...brs].sort((a, b) => b.ban - a.ban).filter(b => b.ban).slice(0, 10);
  const maps = Object.values(A.Mp).sort((a, b) => b.games - a.games).slice(0, 8);
  const active = Object.values(A.T).sort((a, b) => b.games - a.games).slice(0, 8);
  return (
    <>
      <div className="kpis">
        <Kpi label={tr('Series', 'Series')} value={num(A.series)} accent />
        <Kpi label={tr('Partidas', 'Games')} value={num(A.games)} sub={tr(`${num(A.tGames)} de torneo`, `${num(A.tGames)} in tournaments`)} />
        <Kpi label={tr('Torneos', 'Tournaments')} value={num(tours)} />
        <Kpi label={tr('Sets de scrims', 'Scrim sets')} value={num(scr)} />
        <Kpi label={tr('Equipos', 'Teams')} value={num(Object.keys(A.T).length)} />
        <Kpi label={tr('Brawlers jugados', 'Brawlers played')} value={num(brs.filter(b => b.p).length)} />
      </div>
      <div className="cols2w">
        <Card title={tr('Clasificación', 'Standings')} right={<button className="lnk" onClick={() => go('teams')}>{tr('Ver todos', 'View all')} →</button>} pad={false}>
          <Table index rows={teams} sort="wr" limit={12} onRow={t => go('team', { team: t.key })} cols={[
            { k: 'team', label: tr('Equipo', 'Team'), v: t => teamOf(db, t.raw).name, r: t => <Team db={db} raw={t.raw} /> },
            { k: 'ser', label: 'Series', num: 1, v: t => t.sw - t.sl, r: t => <WL w={t.sw} n={t.sw + t.sl} /> },
            { k: 'g', label: tr('Partidas', 'Games'), num: 1, v: t => t.games, r: t => num(t.games) },
            { k: 'wr', label: 'WR', num: 1, v: t => wr([t.games, t.gw]), r: t => <WR w={t.gw} n={t.games} /> },
            { k: 'reg', label: tr('Región', 'Region'), v: t => teamOf(db, t.raw).region, r: t => <span className="muted">{teamOf(db, t.raw).region || '—'}</span> },
          ]} />
        </Card>
        <div className="stack">
          <Card title={tr('Más elegidos', 'Most picked')} right={<button className="lnk" onClick={() => go('brawlers')}>{tr('Ver todos', 'View all')} →</button>}>
            <div className="tiles">{mostPicked.map(b => (
              <button key={b.id} className="tile" onClick={() => go('brawler', { br: b.id })}><Br id={b.id} size={40} /><b>{nice(b.id)}</b><small>{pct(b.p / Math.max(1, A.games))} · <WR w={b.w} n={b.p} /></small></button>))}</div>
          </Card>
          <Card title={tr('Más baneados (torneos)', 'Most banned (tournaments)')} right={<button className="lnk" onClick={() => go('bans')}>{tr('Ver todos', 'View all')} →</button>}>
            <div className="tiles">{mostBanned.map(b => (
              <button key={b.id} className="tile" onClick={() => go('brawler', { br: b.id })}><Br id={b.id} size={40} /><b>{nice(b.id)}</b><small>{pct(b.ban / Math.max(1, A.tGames))}</small></button>))}
              {!mostBanned.length && <Empty>{tr('Sin bans en este filtro (las scrims no tienen bans).', 'No bans for this filter (scrims have no bans).')}</Empty>}</div>
          </Card>
        </div>
      </div>
      <div className="cols2">
        <Card title={tr('Mapas más jugados', 'Top maps')} pad={false}>
          <Table index={false} rows={maps} onRow={m => go('map', { map: m.name })} cols={[
            { k: 'm', label: tr('Mapa', 'Map'), v: m => m.name, r: m => <span className="mapc"><MapThumb db={db} m={m.name} size={22} /><b>{m.name}</b></span> },
            { k: 'mo', label: tr('Modo', 'Mode'), v: m => m.mode, r: m => <Mode m={m.mode} /> },
            { k: 'g', label: tr('Partidas', 'Games'), num: 1, v: m => m.games, r: m => num(m.games) },
            { k: 'tp', label: tr('Top picks', 'Top picks'), r: m => <span className="icons">{Object.entries(m.br).sort((a, b) => b[1].p - a[1].p).slice(0, 4).map(([id]) => <Br key={id} id={+id} size={22} />)}</span> },
          ]} />
        </Card>
        <Card title={tr('Equipos más activos', 'Most active teams')} pad={false}>
          <Table index={false} rows={active} onRow={t => go('team', { team: t.key })} cols={[
            { k: 'team', label: tr('Equipo', 'Team'), v: t => teamOf(db, t.raw).name, r: t => <Team db={db} raw={t.raw} /> },
            { k: 'g', label: tr('Partidas', 'Games'), num: 1, v: t => t.games, r: t => num(t.games) },
            { k: 'ts', label: tr('Torneo / scrim', 'Tourn. / scrim'), num: 1, v: t => t.t, r: t => <span className="muted">{t.t} / {t.s}</span> },
            { k: 'wr', label: 'WR', num: 1, v: t => wr([t.games, t.gw]), r: t => <WR w={t.gw} n={t.games} /> },
            { k: 'last', label: tr('Última', 'Last'), num: 1, v: t => t.last, r: t => <span className="muted">{ago(t.last)}</span> },
          ]} />
        </Card>
      </div>
      <Card title={tr('Últimas series', 'Recent series')} right={<button className="lnk" onClick={() => go('matches')}>{tr('Ver todas', 'View all')} →</button>}>
        <div className="scards">{list.slice(0, 9).map((s, i) => <SeriesCard key={i} s={s} X={X} />)}</div>
      </Card>
    </>
  );
}

function SeriesCard({ s, X }) {
  const { db, nice, go } = X;
  const [wa, wb] = winsOf(s);
  return (
    <button className="scard" onClick={() => go('matches', { open: s })}>
      <div className="sch">{srcTag(s)}<span className="ev">{s.k === 's' ? `${s.g.length} ${tr('partidas', 'games')}` : s.ev}</span><span className="muted">{day(s.t)}</span></div>
      <div className="scm">
        <div className="sct"><Team db={db} raw={s.a} known={!!s.kn[0]} size={34} sub={!s.kn[0] ? players(s, 0) : null} /></div>
        <div className="scs"><b className={wa ? 'up' : ''}>{s.sa}</b><i>–</i><b className={wb ? 'up' : ''}>{s.sb}</b></div>
        <div className="sct r"><Team db={db} raw={s.b} known={!!s.kn[1]} size={34} sub={!s.kn[1] ? players(s, 1) : null} /></div>
      </div>
      <div className="scf">
        {s.gb && (s.gb[0].length || s.gb[1].length) ? <span className="gb">{tr('Bans globales', 'Global bans')} {[...s.gb[0], ...s.gb[1]].map(id => <Br key={id} id={id} size={18} dim />)}</span>
          : s.k === 's' ? <Verif s={s} /> : <span className="muted">{tr('Sin bans globales', 'No global bans')}</span>}
      </div>
    </button>
  );
}
function Verif({ s }) {
  if (s.k !== 's') return null;
  const v = s.v || [s.kn[0] ? 2 : 0, s.kn[1] ? 2 : 0];
  const lab = (x, kn) => (kn ? (x >= 3 ? '3/3' : x + '/3') : '—');
  const full = s.kn[0] && s.kn[1] && v[0] >= 2 && v[1] >= 2;
  return <span className={'verif' + (full ? ' ok' : '')} title={tr('Jugadores del directorio en cada lado (tags oficiales)', 'Directory players on each side (official tags)')}>✓ {full ? tr('Verificada', 'Verified') : tr('Un lado verificado', 'One side verified')} · {lab(v[0], s.kn[0])} vs {lab(v[1], s.kn[1])}</span>;
}

// ================= TEAMS =================
export function Teams({ X }) {
  const { db, A, go } = X;
  const [q, setQ] = useState('');
  const [only, setOnly] = useState('all');
  const dirKeys = new Set((db.teams || []).map(t => teamKey(t.team)));
  const rows = Object.values(A.T).filter(t => (only === 'all' || dirKeys.has(t.key)) && (!q || teamOf(db, t.raw).name.toLowerCase().includes(q.toLowerCase())));
  return (
    <Card title={tr('Equipos', 'Teams')} right={<><Seg value={only} set={setOnly} opts={[['all', tr('Todos', 'All')], ['dir', tr('Directorio pro', 'Pro directory')]]} /><input className="search" placeholder={tr('Buscar equipo…', 'Search team…')} value={q} onChange={e => setQ(e.target.value)} /></>} pad={false}>
      <Table rows={rows} sort="g" limit={60} onRow={t => go('team', { team: t.key })} cols={[
        { k: 'team', label: tr('Equipo', 'Team'), v: t => teamOf(db, t.raw).name, r: t => <Team db={db} raw={t.raw} /> },
        { k: 'reg', label: tr('Región', 'Region'), v: t => teamOf(db, t.raw).region, r: t => <span className="muted">{teamOf(db, t.raw).region || '—'}</span> },
        { k: 'ser', label: 'Series', num: 1, v: t => t.series, r: t => <WL w={t.sw} n={t.sw + t.sl} /> },
        { k: 'swr', label: tr('WR series', 'Series WR'), num: 1, v: t => wr([t.sw + t.sl, t.sw]), r: t => <WR w={t.sw} n={t.sw + t.sl} min={3} /> },
        { k: 'g', label: tr('Partidas', 'Games'), num: 1, v: t => t.games, r: t => num(t.games) },
        { k: 'wr', label: 'WR', num: 1, v: t => wr([t.games, t.gw]), r: t => <WR w={t.gw} n={t.games} /> },
        { k: 'ts', label: tr('Torneo / scrim', 'Tourn. / scrim'), num: 1, v: t => t.t, r: t => <span className="muted">{t.t} / {t.s}</span> },
        { k: 'pool', label: tr('Más jugados', 'Most played'), r: t => <span className="icons">{icons(t.br, 5)}</span> },
        { k: 'last', label: tr('Última', 'Last'), num: 1, v: t => t.last, r: t => <span className="muted">{day(t.last)}</span> },
      ]} />
    </Card>
  );
}

export function TeamPage({ X, k }) {
  const { db, list, nice, go } = X;
  const [tab, setTab] = useState('maps');
  const own = useMemo(() => teamSeries(list, k), [list, k]);
  const A = useMemo(() => aggregate(own), [own]);
  const T = A.T[k];
  const info = teamOf(db, T?.raw || k);
  const roster = db.roster?.[k] || [];
  if (!T) return <Card title={info.name}><Empty>{tr('Sin partidas con estos filtros.', 'No games for these filters.')}</Empty></Card>;
  const ourBans = Object.entries(T.bans).map(([id, e]) => ({ id: +id, n: e[0] }));
  const vsBans = Object.entries(T.bannedVs).map(([id, e]) => ({ id: +id, n: e[0] }));
  const gb = Object.entries(T.gbans).map(([id, e]) => ({ id: +id, n: e[0] }));
  return (
    <>
      <section className="phead">
        <Logo t={info} size={72} />
        <div className="pinfo">
          <h1>{info.name}</h1>
          <div className="meta">{[info.region, info.country, info.tier && tr('Tier ' + info.tier + ' (directorio)', 'Tier ' + info.tier + ' (directory)')].filter(Boolean).join(' · ') || '—'}
            {info.page && <> · <a href={'https://liquipedia.net/brawlstars/' + encodeURIComponent(info.page.replace(/ /g, '_'))} target="_blank" rel="noreferrer">Liquipedia ↗</a></>}</div>
          {roster.length > 0 && <div className="roster">{roster.map(p => <span key={p}>{p}</span>)}</div>}
        </div>
        <div className="kpis mini">
          <Kpi label="Series" value={<WL w={T.sw} n={T.sw + T.sl} />} sub={pct(wr([T.sw + T.sl, T.sw]))} />
          <Kpi label={tr('Partidas', 'Games')} value={<WL w={T.gw} n={T.games} />} sub={pct(wr([T.games, T.gw]))} />
          <Kpi label={tr('Torneo / scrim', 'Tourn. / scrim')} value={`${T.t} / ${T.s}`} />
          <Kpi label={tr('Última serie', 'Last series')} value={day(T.last)} />
        </div>
      </section>
      <div className="tabs">{[['maps', tr('Mapas', 'Maps')], ['br', 'Brawlers'], ['bans', 'Bans'], ['comps', tr('Composiciones', 'Compositions')], ['opp', tr('Rivales', 'Opponents')], ['matches', tr('Partidas', 'Matches')]].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'maps' && <Card pad={false}><Table rows={Object.entries(T.maps).map(([m, e]) => ({ key: m, m, mode: A.Mp[m]?.mode, n: e[0], w: e[1], pk: T.mapPick[m] }))} sort="n" onRow={r => go('map', { map: r.m })} cols={[
        { k: 'm', label: tr('Mapa', 'Map'), v: r => r.m, r: r => <span className="mapc"><MapThumb db={db} m={r.m} size={22} /><b>{r.m}</b></span> },
        { k: 'mode', label: tr('Modo', 'Mode'), v: r => r.mode || '', r: r => <Mode m={r.mode} /> },
        { k: 'n', label: tr('Partidas', 'Games'), num: 1, v: r => r.n },
        { k: 'wl', label: 'W-L', num: 1, v: r => r.w, r: r => <WL w={r.w} n={r.n} /> },
        { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={4} /> },
        { k: 'pk', label: tr('Elegido por ellos', 'Their map pick'), num: 1, v: r => r.pk?.[0] || 0, r: r => (r.pk ? <span>{r.pk[0]} · <WR w={r.pk[1]} n={r.pk[0]} min={3} /></span> : <span className="muted">—</span>), title: tr('Veces que este equipo eligió el mapa en el veto (torneos)', 'Times this team picked the map in the veto (tournaments)') },
        { k: 'top', label: tr('Sus picks', 'Their picks'), r: r => <span className="icons">{teamMapPicks(own, k, r.m).map(([id]) => <Br key={id} id={+id} size={22} />)}</span> },
      ]} /></Card>}
      {tab === 'br' && <Card pad={false}><Table rows={Object.entries(T.br).map(([id, e]) => ({ id: +id, n: e[0], w: e[1] }))} sort="n" onRow={r => go('brawler', { br: r.id })} cols={[
        { k: 'b', label: 'Brawler', v: r => nice(r.id), r: r => <BrName id={r.id} nice={nice} /> },
        { k: 'n', label: 'Picks', num: 1, v: r => r.n },
        { k: 'pr', label: 'Pick rate', num: 1, v: r => r.n / Math.max(1, T.dGames), r: r => <span className="pcell"><Bar v={r.n / Math.max(1, T.dGames)} max={0.6} />{pct(r.n / Math.max(1, T.dGames))}</span> },
        { k: 'wl', label: 'W-L', num: 1, v: r => r.w, r: r => <WL w={r.w} n={r.n} /> },
        { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={4} /> },
        { k: 'maps', label: tr('Mapas', 'Maps'), r: r => <span className="muted">{brMaps(own, k, r.id)}</span> },
      ]} /></Card>}
      {tab === 'bans' && <div className="cols3">
        <Card title={tr('Lo que banean', 'What they ban')} pad={false}><BanList rows={ourBans} nice={nice} total={T.t ? A.tGames : 0} go={go} /></Card>
        <Card title={tr('Lo que les banean', 'Banned against them')} pad={false}><BanList rows={vsBans} nice={nice} total={A.tGames} go={go} /></Card>
        <Card title={tr('Bans globales', 'Global bans')} pad={false}><BanList rows={gb} nice={nice} total={T.t} unit={tr('series', 'series')} go={go} /></Card>
      </div>}
      {tab === 'comps' && <Card pad={false}><Table rows={Object.entries(T.comps).map(([c, e]) => ({ key: c, ids: c.split('-').map(Number), n: e[0], w: e[1] }))} sort="n" cols={[
        { k: 'c', label: tr('Composición', 'Composition'), r: r => <span className="icons">{r.ids.map(id => <Br key={id} id={id} size={26} title={nice(id)} />)}<span className="cn">{r.ids.map(nice).join(' · ')}</span></span> },
        { k: 'n', label: tr('Partidas', 'Games'), num: 1, v: r => r.n },
        { k: 'wl', label: 'W-L', num: 1, v: r => r.w, r: r => <WL w={r.w} n={r.n} /> },
        { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={3} /> },
      ]} /></Card>}
      {tab === 'opp' && <Card pad={false}><Table rows={Object.entries(T.opp).map(([o, e]) => ({ key: o, o, n: e[0], w: e[1] }))} sort="n" onRow={r => go('h2h', { a: k, b: r.o })} cols={[
        { k: 'o', label: tr('Rival', 'Opponent'), v: r => teamOf(db, r.o).name, r: r => <Team db={db} raw={r.o} /> },
        { k: 'n', label: 'Series', num: 1, v: r => r.n },
        { k: 'wl', label: 'W-L', num: 1, v: r => r.w, r: r => <WL w={r.w} n={r.n} /> },
        { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={3} /> },
      ]} /></Card>}
      {tab === 'matches' && <SeriesList X={X} rows={own} />}
    </>
  );
}
function teamMapPicks(series, k, m) {
  const c = {};
  for (const s of series) for (const g of s.g) if (g.m === m) for (const id of g.a || []) c[id] = [(c[id]?.[0] || 0) + 1, 0];
  return top(c, 5);
}
function brMaps(series, k, id) {
  const c = {};
  for (const s of series) for (const g of s.g) if ((g.a || []).includes(id)) c[g.m] = [(c[g.m]?.[0] || 0) + 1, 0];
  return top(c, 3).map(([m, e]) => `${m} (${e[0]})`).join(' · ');
}
function BanList({ rows, nice, total, unit, go }) {
  return <Table rows={rows} sort="n" onRow={r => go('brawler', { br: r.id })} empty={tr('Sin bans en este filtro.', 'No bans for this filter.')} cols={[
    { k: 'b', label: 'Brawler', v: r => nice(r.id), r: r => <BrName id={r.id} nice={nice} size={22} /> },
    { k: 'n', label: unit ? `Bans (${unit})` : 'Bans', num: 1, v: r => r.n },
    ...(total ? [{ k: 'r', label: '%', num: 1, v: r => r.n / total, r: r => <span className="pcell"><Bar v={r.n / total} max={0.5} />{pct(r.n / total)}</span> }] : []),
  ]} />;
}

// ================= HEAD TO HEAD =================
export function H2H({ X, a: a0, b: b0 }) {
  const { db, list, A, nice, go } = X;
  const teams = Object.values(A.T).sort((x, y) => y.games - x.games);
  const [a, setA] = useState(a0 || teams[0]?.key || '');
  const [b, setB] = useState(b0 || teams[1]?.key || '');
  const meet = useMemo(() => teamSeries(list, a).filter(s => s.kn[1] && teamKey(s.b) === b), [list, a, b]);
  const H = useMemo(() => aggregate(meet), [meet]);
  const sel = (v, set) => <select value={v} onChange={e => set(e.target.value)}>{teams.map(t => <option key={t.key} value={t.key}>{teamOf(db, t.raw).name} ({t.games})</option>)}</select>;
  const TA = H.T[a], TB = H.T[b];
  const side = (T, key) => (
    <Card title={<Team db={db} raw={key} />} pad={false}>
      {T ? <Table index={false} rows={Object.entries(T.br).map(([id, e]) => ({ id: +id, n: e[0], w: e[1] }))} sort="n" limit={10} cols={[
        { k: 'b', label: 'Brawler', v: r => nice(r.id), r: r => <BrName id={r.id} nice={nice} size={22} /> },
        { k: 'n', label: 'Picks', num: 1, v: r => r.n },
        { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={3} /> },
      ]} /> : <Empty>—</Empty>}
    </Card>
  );
  return (
    <>
      <Card title="Head to Head" right={<div className="h2hsel">{sel(a, setA)}<span className="muted">vs</span>{sel(b, setB)}</div>}>
        {!meet.length ? <Empty>{tr('No se han enfrentado con estos filtros. Prueba con el periodo "ALL".', 'They have not met with these filters. Try the "ALL" period.')}</Empty> : (
          <div className="h2h">
            <div className="h2t"><Team db={db} raw={a} size={56} /></div>
            <div className="h2s">
              <div><b className="big">{TA?.sw || 0}</b><i>–</i><b className="big">{TA?.sl || 0}</b><small>series</small></div>
              <div><b>{TA?.gw || 0}</b><i>–</i><b>{(TA?.games || 0) - (TA?.gw || 0)}</b><small>{tr('partidas', 'games')}</small></div>
            </div>
            <div className="h2t r"><Team db={db} raw={b} size={56} /></div>
          </div>)}
      </Card>
      {meet.length > 0 && <>
        <div className="cols2">{side(TA, a)}{side(TB, b)}</div>
        <Card title={tr('Mapas jugados entre ellos', 'Maps played head to head')} pad={false}>
          <Table rows={Object.entries(TA?.maps || {}).map(([m, e]) => ({ key: m, m, n: e[0], w: e[1] }))} sort="n" cols={[
            { k: 'm', label: tr('Mapa', 'Map'), v: r => r.m, r: r => <span className="mapc"><MapThumb db={db} m={r.m} size={22} /><b>{r.m}</b></span> },
            { k: 'n', label: tr('Partidas', 'Games'), num: 1, v: r => r.n },
            { k: 'w', label: teamOf(db, a).name, num: 1, v: r => r.w },
            { k: 'l', label: teamOf(db, b).name, num: 1, v: r => r.n - r.w },
          ]} />
        </Card>
        <SeriesList X={X} rows={meet} />
      </>}
    </>
  );
}

// ================= BRAWLERS =================
export function Brawlers({ X }) {
  const { A, nice, go } = X;
  const [mode, setMode] = useState('');
  const [q, setQ] = useState('');
  const AA = useMemo(() => (mode ? aggregate(X.list, { mode }) : A), [X.list, A, mode]);
  const rows = Object.values(AA.B).filter(b => b.p || b.ban).filter(b => !q || nice(b.id).toLowerCase().includes(q.toLowerCase()));
  const G = Math.max(1, AA.games), TG = Math.max(1, AA.tGames);
  return (
    <Card title="Brawlers" right={<><ModeSel v={mode} set={setMode} /><input className="search" placeholder={tr('Buscar brawler…', 'Search brawler…')} value={q} onChange={e => setQ(e.target.value)} /></>} pad={false}>
      <p className="note">{tr('Partida = un draft (en torneo, cada mapa). Pick rate sobre todas las partidas; ban rate solo sobre las de torneo. WR en gris = menos de 8 partidas.', 'Game = one draft (in tournaments, each map). Pick rate over all games; ban rate over tournament games only. Grey WR = fewer than 8 games.')}</p>
      <Table rows={rows} sort="p" onRow={b => go('brawler', { br: b.id })} cols={[
        { k: 'b', label: 'Brawler', v: b => nice(b.id), r: b => <BrName id={b.id} nice={nice} /> },
        { k: 'p', label: 'Picks', num: 1, v: b => b.p, r: b => num(b.p) },
        { k: 'pr', label: 'Pick rate', num: 1, v: b => b.p / G, r: b => <span className="pcell"><Bar v={b.p / G} max={0.4} />{pct(b.p / G)}</span> },
        { k: 'wr', label: 'WR', num: 1, v: b => (b.p >= 8 ? b.w / b.p : -1), r: b => <WR w={b.w} n={b.p} /> },
        { k: 'ban', label: 'Bans', num: 1, v: b => b.ban, r: b => num(b.ban) },
        { k: 'br', label: 'Ban rate', num: 1, v: b => b.ban / TG, r: b => <span className="pcell"><Bar v={b.ban / TG} max={0.4} color="var(--down)" />{pct(b.ban / TG)}</span> },
        { k: 'gb', label: tr('Bans globales', 'Global bans'), num: 1, v: b => b.gban, r: b => (b.gban ? num(b.gban) : <span className="muted">—</span>) },
        { k: 'best', label: tr('Más jugado en', 'Most played on'), r: b => <span className="muted">{top(b.maps, 2).map(([m, e]) => `${m} (${e[0]})`).join(' · ')}</span> },
        { k: 'tm', label: tr('Equipos', 'Teams'), num: 1, v: b => Object.keys(b.teams).length },
      ]} />
    </Card>
  );
}
function ModeSel({ v, set }) {
  return <select value={v} onChange={e => set(e.target.value)}><option value="">{tr('Todos los modos', 'All modes')}</option>{Object.entries(MODES).slice(0, 6).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
}

export function BrawlerPage({ X, id }) {
  const { db, A, list, nice, go } = X;
  const b = A.B[id];
  const [open, setOpen] = useState(null);
  const [scope, setScope] = useState('');
  const AS = useMemo(() => (!scope ? A : aggregate(list, scope.startsWith('mode:') ? { mode: scope.slice(5) } : { map: scope.slice(4) })), [A, list, scope]);
  const sb = AS.B[id] || { teams: {}, mates: {}, vs: {}, p: 0, w: 0 };
  if (!b) return <Card title={nice(id)}><Empty>{tr('Sin partidas con estos filtros.', 'No games for these filters.')}</Empty></Card>;
  const modes = Object.entries(b.modes).sort((x, y) => y[1][0] - x[1][0]);
  const recent = list.filter(s => s.g.some(g => (g.a || []).includes(id) || (g.b || []).includes(id))).slice(0, 15);
  return (
    <>
      <section className="phead">
        <Br id={id} size={72} />
        <div className="pinfo"><h1>{nice(id)}</h1><div className="meta">{tr('Última partida', 'Last game')} {day(b.last)}</div></div>
        <div className="kpis mini">
          <Kpi label="Picks" value={num(b.p)} sub={pct(b.p / Math.max(1, A.games)) + ' pick rate'} />
          <Kpi label="WR" value={<WR w={b.w} n={b.p} />} sub={<WL w={b.w} n={b.p} />} />
          <Kpi label="Bans" value={num(b.ban)} sub={pct(b.ban / Math.max(1, A.tGames)) + ' ban rate'} />
          <Kpi label={tr('Bans globales', 'Global bans')} value={num(b.gban)} />
        </div>
      </section>
      <div className="scopebar">
        <span>{tr('Ámbito del análisis', 'Analysis scope')}</span>
        <select value={scope} onChange={e => setScope(e.target.value)}>
          <option value="">{tr('Todos los mapas', 'All maps')} ({b.p})</option>
          {modes.map(([mo, e]) => <optgroup key={mo} label={modeLabel(mo)}>
            <option value={'mode:' + mo}>{tr('Todo ', 'All ') + modeLabel(mo)} ({e[0]})</option>
            {Object.entries(b.maps).filter(([m]) => A.Mp[m]?.mode === mo).sort((x, y) => y[1][0] - x[1][0]).map(([m, me]) => <option key={m} value={'map:' + m}>{m} ({me[0]})</option>)}
          </optgroup>)}
        </select>
        {scope && <span className="muted">{tr('Equipos, compañeros y enfrentamientos solo en este ámbito', 'Teams, teammates and matchups in this scope only')} · <WL w={sb.w} n={sb.p} /> · <WR w={sb.w} n={sb.p} min={5} /></span>}
      </div>
      <div className="cols2">
        <Card title={tr('Por modo y mapa', 'By mode and map')} pad={false}>
          <table className="grid"><thead><tr><th>{tr('Modo / mapa', 'Mode / map')}</th><th className="n">{tr('Partidas', 'Games')}</th><th className="n">W-L</th><th className="n">WR</th></tr></thead>
            <tbody>{modes.map(([mo, e]) => (
              <React.Fragment key={mo}>
                <tr className="click grp" onClick={() => setOpen(open === mo ? null : mo)}><td>{open === mo ? '▾' : '▸'} <Mode m={mo} /></td><td className="n">{e[0]}</td><td className="n"><WL w={e[1]} n={e[0]} /></td><td className="n"><WR w={e[1]} n={e[0]} /></td></tr>
                {open === mo && Object.entries(b.maps).filter(([m]) => A.Mp[m]?.mode === mo).sort((x, y) => y[1][0] - x[1][0]).map(([m, me]) => (
                  <tr key={m} className="click sub" onClick={() => go('map', { map: m })}><td><span className="mapc"><MapThumb db={db} m={m} size={18} />{m}</span></td><td className="n">{me[0]}</td><td className="n"><WL w={me[1]} n={me[0]} /></td><td className="n"><WR w={me[1]} n={me[0]} min={4} /></td></tr>))}
              </React.Fragment>))}</tbody></table>
        </Card>
        <div className="stack">
          <Card title={tr('Equipos que lo juegan', 'Teams playing it')} pad={false}>
            <Table key={'t' + scope} index={false} rows={Object.entries(sb.teams).map(([k, e]) => ({ key: k, k, n: e[0], w: e[1] }))} sort="n" limit={8} onRow={r => go('team', { team: r.k })} cols={[
              { k: 't', label: tr('Equipo', 'Team'), v: r => teamOf(db, r.k).name, r: r => <Team db={db} raw={r.k} /> },
              { k: 'n', label: 'Picks', num: 1, v: r => r.n },
              { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={4} /> },
            ]} />
          </Card>
          <Card title={tr('Compañeros', 'Teammates')} pad={false}>
            <Table key={'m' + scope} index={false} rows={Object.entries(sb.mates).map(([o, e]) => ({ id: +o, n: e[0], w: e[1] }))} sort="n" limit={8} cols={[
              { k: 'b', label: 'Brawler', v: r => nice(r.id), r: r => <BrName id={r.id} nice={nice} size={22} onClick={x => go('brawler', { br: x })} /> },
              { k: 'n', label: tr('Juntos', 'Together'), num: 1, v: r => r.n },
              { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={4} /> },
            ]} />
          </Card>
          <Card title={tr('Enfrentamientos', 'Matchups') + (scope ? tr(' (mín. 3)', ' (min. 3)') : tr(' (mín. 5)', ' (min. 5)'))} pad={false}>
            <Table key={'v' + scope} index={false} rows={Object.entries(sb.vs).filter(([, e]) => e[0] >= (scope ? 3 : 5)).map(([o, e]) => ({ id: +o, n: e[0], w: e[1] }))} sort="wr" limit={8} cols={[
              { k: 'b', label: tr('Contra', 'Against'), v: r => nice(r.id), r: r => <BrName id={r.id} nice={nice} size={22} onClick={x => go('brawler', { br: x })} /> },
              { k: 'n', label: tr('Partidas', 'Games'), num: 1, v: r => r.n },
              { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={5} /> },
            ]} />
          </Card>
        </div>
      </div>
      <SeriesList X={X} rows={recent} title={tr('Últimas series con ' + nice(id), 'Latest series with ' + nice(id))} hl={id} />
    </>
  );
}

// ================= MAPS & MODES =================
// Cada mapa y cada modo se analiza por separado: un counter o una pareja que funciona en Heist no tiene por qué
// funcionar en Gem Grab. Todo lo de estas páginas sale solo de las partidas de ese mapa/modo.
export function Maps({ X }) {
  const { db, A, go } = X;
  const [mode, setMode] = useState('');
  const rows = Object.values(A.Mp).filter(m => !mode || m.mode === mode);
  const modes = Object.keys(MODES).slice(0, 6).map(k => {
    const ms = Object.values(A.Mp).filter(m => m.mode === k);
    const br = {}; for (const m of ms) for (const [id, e] of Object.entries(m.br)) br[id] = (br[id] || 0) + e.p + e.b;
    return { k, maps: ms.length, games: ms.reduce((x, m) => x + m.rGames, 0), top: Object.entries(br).sort((x, y) => y[1] - x[1]).slice(0, 4).map(e => +e[0]) };
  }).filter(m => m.games);
  return (
    <>
      <div className="modecards">{modes.map(m => (
        <button key={m.k} className="modecard" style={{ '--mc': MODE_COLOR[m.k] }} onClick={() => go('mode', { mode: m.k })}>
          <span className="mct">{modeLabel(m.k)}</span>
          <span className="mcn"><b>{num(m.games)}</b> {tr('partidas', 'games')} · {m.maps} {tr('mapas', 'maps')}</span>
          <span className="icons">{m.top.map(id => <Br key={id} id={id} size={22} />)}</span>
        </button>))}</div>
      <Card title={tr('Mapas', 'Maps')} right={<ModeSel v={mode} set={setMode} />} pad={false}>
        <Table rows={rows} sort="g" onRow={m => go('map', { map: m.name })} cols={[
          { k: 'm', label: tr('Mapa', 'Map'), v: m => m.name, r: m => <span className="mapc"><MapThumb db={db} m={m.name} size={26} /><b>{m.name}</b></span> },
          { k: 'mo', label: tr('Modo', 'Mode'), v: m => m.mode || '', r: m => <Mode m={m.mode} /> },
          { k: 'g', label: tr('Partidas', 'Games'), num: 1, v: m => m.rGames, r: m => num(m.rGames), title: tr('Con resultado (con o sin draft)', 'With a result (with or without draft)') },
          { k: 'd', label: 'Drafts', num: 1, v: m => m.games },
          { k: 's', label: 'Series', num: 1, v: m => m.series.size },
          { k: 'tp', label: 'Top picks', r: m => <span className="icons">{Object.entries(m.br).sort((a, b) => b[1].p - a[1].p).slice(0, 5).map(([id]) => <Br key={id} id={+id} size={22} />)}</span> },
          { k: 'tb', label: 'Top bans', r: m => <span className="icons">{Object.entries(m.br).filter(e => e[1].b).sort((a, b) => b[1].b - a[1].b).slice(0, 4).map(([id]) => <Br key={id} id={+id} size={22} dim />)}</span> },
          { k: 'fp', label: tr('WR del first pick', 'First pick WR'), num: 1, v: m => (m.fp[1] >= 5 ? m.fp[0] / m.fp[1] : -1), r: m => <WR w={m.fp[0]} n={m.fp[1]} min={5} />, title: tr('Solo partidas de torneo con el first pick anotado', 'Tournament games with first pick recorded') },
          { k: 'last', label: tr('Última', 'Last'), num: 1, v: m => m.last, r: m => <span className="muted">{day(m.last)}</span> },
        ]} />
      </Card>
    </>
  );
}

// Diferencia frente al global (en puntos): verde si en este ámbito se elige/gana más que en general
const Delta = ({ v, pts = true }) => (v == null || !isFinite(v) ? <span className="muted">—</span>
  : <span className={'dlt ' + (v > 0.005 ? 'up' : v < -0.005 ? 'down' : 'flat')}>{v > 0 ? '+' : ''}{(v * 100).toFixed(1)}{pts ? '' : '%'}</span>);

// Análisis completo de un ámbito (un mapa o un modo)
function ScopeView({ X, A, scope, ser, kind }) {
  const { db, nice, go } = X;
  const G = Math.max(1, A.games), TG = Math.max(1, A.tGames), GG = Math.max(1, X.A.games);
  const [tab, setTab] = useState('pri');
  const [focus, setFocus] = useState(0);
  const [minN, setMinN] = useState(3);
  const D = useMemo(() => duo(A.B, 1), [A]);
  const brs = Object.values(A.B).filter(b => b.p || b.ban);
  const pri = brs.map(b => {
    const g = X.A.B[b.id];
    return { id: b.id, p: b.p, w: b.w, ban: b.ban, pres: (b.p + b.ban) / G, pr: b.p / G, br: b.ban / TG,
      dPr: g ? b.p / G - g.p / GG : null, dWr: g && b.p >= 5 && g.p >= 10 ? b.w / b.p - g.w / g.p : null, teams: Object.keys(b.teams).length };
  });
  const vs = D.vs.filter(r => r.n >= minN && (!focus || r.a === focus || r.b === focus)).map(r => (focus && r.b === focus ? { ...r, a: r.b, b: r.a, w: r.n - r.w, key: r.b + '>' + r.a } : r))
    .filter(r => focus || 2 * r.w > r.n || (2 * r.w === r.n && r.a < r.b)).map(r => ({ ...r, s: adj(r.w, r.n) }));
  const pairs = D.pairs.filter(r => r.n >= minN && (!focus || r.a === focus || r.b === focus)).map(r => ({ ...r, s: adj(r.w, r.n) }));
  const teams = Object.values(A.T).filter(t => t.games);
  const comps = Object.values(A.C).filter(c => c.p >= 2);
  const focusSel = <select value={focus} onChange={e => setFocus(+e.target.value)}><option value={0}>{tr('Todos los brawlers', 'All brawlers')}</option>{[...brs].sort((x, y) => y.p - x.p).filter(b => b.p).map(b => <option key={b.id} value={b.id}>{nice(b.id)} ({b.p})</option>)}</select>;
  const minSel = <Seg value={minN} set={setMinN} opts={[[2, 'Min 2'], [3, 'Min 3'], [5, 'Min 5'], [10, 'Min 10']]} />;
  const TABS = [['pri', tr('Prioridad', 'Priority')], ['vs', tr('Counters', 'Counters')], ['syn', tr('Sinergias', 'Synergies')], ['teams', tr('Equipos', 'Teams')], ['comps', tr('Composiciones', 'Compositions')], ['ser', 'Series']];
  return (
    <>
      <div className="tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'pri' && <Card title={tr('Prioridad de brawlers en ', 'Brawler priority on ') + scope} pad={false}>
        <p className="note">{tr('Δ = diferencia en puntos frente a todos los mapas con los mismos filtros. Muestra lo que es propio de este ' + (kind === 'mode' ? 'modo' : 'mapa') + '.', 'Δ = difference in points versus all maps with the same filters. It shows what is specific to this ' + (kind === 'mode' ? 'mode' : 'map') + '.')}</p>
        <Table rows={pri} sort="pres" onRow={r => go('brawler', { br: r.id })} cols={[
          { k: 'b', label: 'Brawler', v: r => nice(r.id), r: r => <BrName id={r.id} nice={nice} /> },
          { k: 'pres', label: tr('Presencia', 'Presence'), num: 1, v: r => r.pres, r: r => <span className="pcell"><Bar v={r.pres} max={0.8} />{pct(r.pres)}</span> },
          { k: 'p', label: 'Picks', num: 1, v: r => r.p },
          { k: 'pr', label: 'Pick rate', num: 1, v: r => r.pr, r: r => pct(r.pr) },
          { k: 'dpr', label: 'Δ pick', num: 1, v: r => r.dPr ?? -9, r: r => <Delta v={r.dPr} />, title: tr('Pick rate aquí menos pick rate global', 'Pick rate here minus overall pick rate') },
          { k: 'wr', label: 'WR', num: 1, v: r => (r.p >= 5 ? r.w / r.p : -1), r: r => <WR w={r.w} n={r.p} min={5} /> },
          { k: 'dwr', label: 'Δ WR', num: 1, v: r => r.dWr ?? -9, r: r => <Delta v={r.dWr} />, title: tr('WR aquí menos WR global (mín. 5 partidas aquí)', 'WR here minus overall WR (min. 5 games here)') },
          { k: 'bn', label: 'Bans', num: 1, v: r => r.ban },
          { k: 'brt', label: 'Ban rate', num: 1, v: r => r.br, r: r => <span className="pcell"><Bar v={r.br} max={0.5} color="var(--down)" />{pct(r.br)}</span> },
          { k: 'tm', label: tr('Equipos', 'Teams'), num: 1, v: r => r.teams },
        ]} />
      </Card>}
      {tab === 'vs' && <Card title={tr('Counters en ', 'Counters on ') + scope} right={<>{focusSel}{minSel}</>} pad={false}>
        <p className="note">{tr('Partidas de un brawler contra otro, solo en este ámbito. Sin brawler elegido se muestra cada cruce una vez, desde el lado que gana. "Ajustado" tira hacia el 50 % cuando hay pocas partidas para ordenar con justicia.', 'Games of one brawler against another, only in this scope. With no brawler selected each matchup is shown once, from the winning side. "Adjusted" pulls towards 50% with few games so the ranking is fair.')}</p>
        <Table rows={vs} sort="s" limit={60} cols={[
          { k: 'a', label: 'Brawler', v: r => nice(r.a), r: r => <BrName id={r.a} nice={nice} size={22} onClick={x => setFocus(x)} /> },
          { k: 'b', label: tr('Contra', 'Against'), v: r => nice(r.b), r: r => <BrName id={r.b} nice={nice} size={22} onClick={x => setFocus(x)} /> },
          { k: 'n', label: tr('Partidas', 'Games'), num: 1, v: r => r.n },
          { k: 'wl', label: 'W-L', num: 1, v: r => r.w, r: r => <WL w={r.w} n={r.n} /> },
          { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={5} /> },
          { k: 's', label: tr('Ajustado', 'Adjusted'), num: 1, v: r => r.s, r: r => <span className="pcell"><Bar v={r.s - 0.3} max={0.4} color={r.s >= 0.5 ? 'var(--up)' : 'var(--down)'} />{pct(r.s)}</span> },
        ]} />
      </Card>}
      {tab === 'syn' && <Card title={tr('Sinergias en ', 'Synergies on ') + scope} right={<>{focusSel}{minSel}</>} pad={false}>
        <Table rows={pairs} sort="s" limit={60} cols={[
          { k: 'p', label: tr('Pareja', 'Pair'), v: r => nice(r.a) + nice(r.b), r: r => <span className="duo"><BrName id={r.a} nice={nice} size={22} onClick={x => setFocus(x)} /><i>+</i><BrName id={r.b} nice={nice} size={22} onClick={x => setFocus(x)} /></span> },
          { k: 'n', label: tr('Juntos', 'Together'), num: 1, v: r => r.n },
          { k: 'pr', label: tr('% partidas', '% games'), num: 1, v: r => r.n / (2 * G), r: r => pct(r.n / (2 * G)), title: tr('Lados (2 por partida) que llevan la pareja', 'Sides (2 per game) that run the pair') },
          { k: 'wl', label: 'W-L', num: 1, v: r => r.w, r: r => <WL w={r.w} n={r.n} /> },
          { k: 'wr', label: 'WR', num: 1, v: r => r.w / r.n, r: r => <WR w={r.w} n={r.n} min={5} /> },
          { k: 's', label: tr('Ajustado', 'Adjusted'), num: 1, v: r => r.s, r: r => <span className="pcell"><Bar v={r.s - 0.3} max={0.4} color={r.s >= 0.5 ? 'var(--up)' : 'var(--down)'} />{pct(r.s)}</span> },
        ]} />
      </Card>}
      {tab === 'teams' && <Card title={tr('Equipos en ', 'Teams on ') + scope} pad={false}>
        <Table rows={teams} sort="g" onRow={t => go('team', { team: t.key })} cols={[
          { k: 't', label: tr('Equipo', 'Team'), v: t => teamOf(db, t.raw).name, r: t => <Team db={db} raw={t.raw} /> },
          { k: 'g', label: tr('Partidas', 'Games'), num: 1, v: t => t.games },
          { k: 'wl', label: 'W-L', num: 1, v: t => t.gw, r: t => <WL w={t.gw} n={t.games} /> },
          { k: 'wr', label: 'WR', num: 1, v: t => (t.games >= 3 ? t.gw / t.games : -1), r: t => <WR w={t.gw} n={t.games} min={5} /> },
          { k: 'pk', label: tr('Lo eligen', 'Picked it'), num: 1, v: t => Object.values(t.mapPick).reduce((x, e) => x + e[0], 0), title: tr('Veces que eligieron este mapa en el veto', 'Times they picked this map in the veto') },
          { k: 'br', label: tr('Sus picks aquí', 'Their picks here'), r: t => <span className="icons">{top(t.br, 5).map(([id, e]) => <Br key={id} id={+id} size={22} title={`${nice(+id)} ${e[0]}`} />)}</span> },
          { k: 'bn', label: tr('Banean aquí', 'Ban here'), r: t => <span className="icons">{top(t.bans, 3).map(([id]) => <Br key={id} id={+id} size={22} dim title={nice(+id)} />)}</span> },
          { k: 'last', label: tr('Última', 'Last'), num: 1, v: t => t.last, r: t => <span className="muted">{day(t.last)}</span> },
        ]} />
      </Card>}
      {tab === 'comps' && <Card title={tr('Composiciones en ', 'Compositions on ') + scope + tr(' (mín. 2)', ' (min. 2)')} pad={false}>
        <Table rows={comps} sort="n" limit={60} cols={[
          { k: 'c', label: tr('Composición', 'Composition'), v: c => c.ids.map(nice).join(' '), r: c => <span className="icons">{c.ids.map(id => <Br key={id} id={id} size={24} title={nice(id)} />)}<span className="cn">{c.ids.map(nice).join(' · ')}</span></span> },
          { k: 'n', label: tr('Partidas', 'Games'), num: 1, v: c => c.p },
          { k: 'wl', label: 'W-L', num: 1, v: c => c.w, r: c => <WL w={c.w} n={c.p} /> },
          { k: 'wr', label: 'WR', num: 1, v: c => c.w / c.p, r: c => <WR w={c.w} n={c.p} min={3} /> },
          { k: 'teams', label: tr('Equipos', 'Teams'), r: c => <span className="tlist">{top(c.teams, 4).map(([k]) => <Logo key={k} t={teamOf(db, k)} size={18} />)}</span> },
        ]} />
      </Card>}
      {tab === 'ser' && ser}
    </>
  );
}

export function MapPage({ X, m }) {
  const { db, list } = X;
  const A = useMemo(() => aggregate(list, { map: m }), [list, m]);
  const M = A.Mp[m];
  if (!M) return <Card title={m}><Empty>{tr('Sin partidas en este mapa con estos filtros.', 'No games on this map for these filters.')}</Empty></Card>;
  const ser = list.filter(s => s.g.some(g => g.m === m)).slice(0, 25);
  const side = M.side[0] + M.side[1];
  return (
    <>
      <section className="phead modeband" style={{ '--mc': MODE_COLOR[M.mode] }}>
        <MapThumb db={db} m={m} size={64} />
        <div className="pinfo"><h1>{m}</h1><div className="meta"><button className="lnk" onClick={() => X.go('mode', { mode: M.mode })}><Mode m={M.mode} /></button><span className="muted">{tr('Última partida', 'Last game')} {day(M.last)}</span></div></div>
        <div className="kpis mini">
          <Kpi label={tr('Partidas', 'Games')} value={num(M.rGames)} sub={`${num(M.games)} ${tr('con draft', 'drafted')} · ${num(M.tGames)} ${tr('torneo', 'tourn.')}`} />
          <Kpi label={tr('Equipos', 'Teams')} value={num(Object.keys(M.teams).length)} sub={`${num(M.series.size)} series`} />
          <Kpi label={tr('WR del first pick', 'First pick WR')} value={M.fp[1] ? pct(M.fp[0] / M.fp[1]) : '—'} sub={`${M.fp[1]} ${tr('partidas', 'games')}`} />
          <Kpi label={tr('Veto', 'Veto')} value={`${M.pickBy[1] + M.pickBy[2]} / ${M.pickBy[0]}`} sub={tr('elegido / decisivo', 'picked / decider')} />
          {!!side && <Kpi label={tr('Lado izquierdo', 'Left side')} value={pct(M.side[0] / side)} sub={tr('WR del equipo 1', 'Team 1 WR')} />}
        </div>
      </section>
      <ScopeView X={X} A={A} scope={m} kind="map" ser={<SeriesList X={X} rows={ser} title={tr('Últimas series en ' + m, 'Latest series on ' + m)} onlyMap={m} />} />
    </>
  );
}

export function ModePage({ X, mode }) {
  const { db, list, go } = X;
  const A = useMemo(() => aggregate(list, { mode }), [list, mode]);
  const maps = Object.values(A.Mp);
  if (!maps.length) return <Card title={modeLabel(mode)}><Empty>{tr('Sin partidas en este modo con estos filtros.', 'No games in this mode for these filters.')}</Empty></Card>;
  const rG = maps.reduce((x, m) => x + m.rGames, 0);
  const fp = maps.reduce((x, m) => [x[0] + m.fp[0], x[1] + m.fp[1]], [0, 0]);
  const ser = list.filter(s => s.g.some(g => g.mo === mode)).slice(0, 25);
  return (
    <>
      <section className="phead modeband" style={{ '--mc': MODE_COLOR[mode] }}>
        <span className="modeicon" style={{ background: MODE_COLOR[mode] }}>{modeLabel(mode).split(' ').map(w => w[0]).join('')}</span>
        <div className="pinfo"><h1>{modeLabel(mode)}</h1><div className="meta">{maps.length} {tr('mapas', 'maps')}</div></div>
        <div className="kpis mini">
          <Kpi label={tr('Partidas', 'Games')} value={num(rG)} sub={`${num(A.games)} ${tr('con draft', 'drafted')}`} />
          <Kpi label={tr('Equipos', 'Teams')} value={num(Object.keys(A.T).length)} sub={`${num(A.series)} series`} />
          <Kpi label={tr('WR del first pick', 'First pick WR')} value={fp[1] ? pct(fp[0] / fp[1]) : '—'} sub={`${fp[1]} ${tr('partidas', 'games')}`} />
        </div>
      </section>
      <Card title={tr('Mapas del modo', 'Maps in this mode')} pad={false}>
        <Table rows={maps} sort="g" onRow={m => go('map', { map: m.name })} cols={[
          { k: 'm', label: tr('Mapa', 'Map'), v: m => m.name, r: m => <span className="mapc"><MapThumb db={db} m={m.name} size={24} /><b>{m.name}</b></span> },
          { k: 'g', label: tr('Partidas', 'Games'), num: 1, v: m => m.rGames },
          { k: 'tp', label: 'Top picks', r: m => <span className="icons">{Object.entries(m.br).sort((a, b) => b[1].p - a[1].p).slice(0, 6).map(([id]) => <Br key={id} id={+id} size={22} />)}</span> },
          { k: 'tb', label: 'Top bans', r: m => <span className="icons">{Object.entries(m.br).filter(e => e[1].b).sort((a, b) => b[1].b - a[1].b).slice(0, 4).map(([id]) => <Br key={id} id={+id} size={22} dim />)}</span> },
          { k: 'fp', label: tr('WR del first pick', 'First pick WR'), num: 1, v: m => (m.fp[1] >= 5 ? m.fp[0] / m.fp[1] : -1), r: m => <WR w={m.fp[0]} n={m.fp[1]} min={5} /> },
        ]} />
      </Card>
      <ScopeView X={X} A={A} scope={modeLabel(mode)} kind="mode" ser={<SeriesList X={X} rows={ser} title={tr('Últimas series de ' + modeLabel(mode), 'Latest ' + modeLabel(mode) + ' series')} />} />
    </>
  );
}

// ================= BANS =================
export function Bans({ X }) {
  const { A, list, nice, go } = X;
  const [mode, setMode] = useState('');
  const AA = useMemo(() => (mode ? aggregate(list, { mode }) : A), [list, A, mode]);
  const tSeries = list.filter(s => s.k === 't' && s.gb && (s.gb[0].length || s.gb[1].length)).length;
  const rows = Object.values(AA.B).filter(b => b.ban || b.gban);
  const TG = Math.max(1, AA.tGames);
  return (
    <Card title={tr('Bans', 'Ban intel')} right={<ModeSel v={mode} set={setMode} />} pad={false}>
      <p className="note">{tr(`Solo torneos (las scrims no registran bans). Ban rate sobre ${num(AA.tGames)} partidas de torneo; bans globales sobre ${num(tSeries)} series con bans globales.`, `Tournaments only (scrims record no bans). Ban rate over ${num(AA.tGames)} tournament games; global bans over ${num(tSeries)} series with global bans.`)}</p>
      <Table rows={rows} sort="br" onRow={b => go('brawler', { br: b.id })} cols={[
        { k: 'b', label: 'Brawler', v: b => nice(b.id), r: b => <BrName id={b.id} nice={nice} /> },
        { k: 'ban', label: tr('Bans de mapa', 'Map bans'), num: 1, v: b => b.ban },
        { k: 'br', label: 'Ban rate', num: 1, v: b => b.ban / TG, r: b => <span className="pcell"><Bar v={b.ban / TG} max={0.4} color="var(--down)" />{pct(b.ban / TG)}</span> },
        { k: 'gb', label: tr('Bans globales', 'Global bans'), num: 1, v: b => b.gban },
        { k: 'gbr', label: tr('% series', '% series'), num: 1, v: b => b.gban / Math.max(1, tSeries), r: b => (tSeries ? pct(b.gban / tSeries) : '—') },
        { k: 'pr', label: 'Pick rate', num: 1, v: b => b.p / Math.max(1, AA.games), r: b => <span className="muted">{pct(b.p / Math.max(1, AA.games))}</span> },
        { k: 'maps', label: tr('Más baneado en', 'Most banned on'), r: b => <span className="muted">{Object.values(AA.Mp).map(M => [M.name, M.br[b.id]?.b || 0]).filter(e => e[1]).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([m, n]) => `${m} (${n})`).join(' · ')}</span> },
      ]} />
    </Card>
  );
}

// ================= COMPOSITIONS =================
export function Comps({ X }) {
  const { db, A, list, nice } = X;
  const [map, setMap] = useState('');
  const [min, setMin] = useState(3);
  const AA = useMemo(() => (map ? aggregate(list, { map }) : A), [list, A, map]);
  const rows = Object.values(AA.C).filter(c => c.p >= min);
  const maps = Object.values(A.Mp).sort((a, b) => b.games - a.games);
  return (
    <Card title={tr('Composiciones', 'Compositions')} right={<>
      <select value={map} onChange={e => setMap(e.target.value)}><option value="">{tr('Todos los mapas', 'All maps')}</option>{maps.map(m => <option key={m.name} value={m.name}>{m.name} ({m.games})</option>)}</select>
      <Seg value={min} set={setMin} opts={[[1, 'Min 1'], [3, 'Min 3'], [5, 'Min 5'], [10, 'Min 10']]} /></>} pad={false}>
      <Table rows={rows} sort="n" limit={80} cols={[
        { k: 'c', label: tr('Composición', 'Composition'), v: c => c.ids.map(nice).join(' '), r: c => <span className="icons">{c.ids.map(id => <Br key={id} id={id} size={26} title={nice(id)} />)}<span className="cn">{c.ids.map(nice).join(' · ')}</span></span> },
        { k: 'n', label: tr('Partidas', 'Games'), num: 1, v: c => c.p },
        { k: 'wl', label: 'W-L', num: 1, v: c => c.w, r: c => <WL w={c.w} n={c.p} /> },
        { k: 'wr', label: 'WR', num: 1, v: c => c.w / c.p, r: c => <WR w={c.w} n={c.p} min={5} /> },
        { k: 'maps', label: tr('Mapas', 'Maps'), r: c => <span className="muted">{top(c.maps, 2).map(([m, e]) => `${m} (${e[0]})`).join(' · ')}</span> },
        { k: 'teams', label: tr('Equipos', 'Teams'), r: c => <span className="tlist">{top(c.teams, 3).map(([k]) => <Logo key={k} t={teamOf(db, k)} size={18} />)}</span> },
      ]} />
    </Card>
  );
}

// ================= MATCHES =================
export function Matches({ X, open }) {
  const { db, list, nice } = X;
  const [q, setQ] = useState('');
  const ql = q.toLowerCase();
  const rows = !ql ? list : list.filter(s => [teamOf(db, s.a).name, teamOf(db, s.b).name, s.a, s.b, s.ev].some(x => String(x).toLowerCase().includes(ql))
    || s.g.some(g => g.m.toLowerCase().includes(ql) || [...(g.a || []), ...(g.b || [])].some(id => nice(id).toLowerCase().includes(ql)) || [...(g.na || []), ...(g.nb || [])].some(n => String(n).toLowerCase().includes(ql))));
  return <SeriesList X={X} rows={rows} open0={open} title={tr('Partidas', 'Matches')} search={<input className="search" placeholder={tr('Equipo, jugador, torneo, mapa o brawler…', 'Team, player, event, map or brawler…')} value={q} onChange={e => setQ(e.target.value)} />} />;
}

export function SeriesList({ X, rows, title, search, open0, hl, onlyMap }) {
  const [open, setOpen] = useState(open0 || null);
  const [n, setN] = useState(40);
  const { db } = X;
  return (
    <Card title={title || tr('Series', 'Series')} right={<>{search}<span className="muted">{num(rows.length)} series</span></>} pad={false}>
      {!rows.length ? <Empty>{tr('Sin series con estos filtros.', 'No series for these filters.')}</Empty> : (
        <div className="slist">
          <div className="srow hd"><span>{tr('Fecha', 'Date')}</span><span>{tr('Tipo', 'Type')}</span><span>{tr('Evento', 'Event')}</span><span className="r">{tr('Equipo', 'Team')}</span><span className="c">{tr('Res.', 'Score')}</span><span>{tr('Equipo', 'Team')}</span><span className="r">{tr('Partidas', 'Games')}</span></div>
          {rows.slice(0, n).map((s, i) => {
            const isOpen = open === s || (open && open.t === s.t && open.a === s.a && open.b === s.b && open.ev === s.ev);
            const [wa, wb] = winsOf(s);
            return (
              <div key={i} className={'sitem' + (isOpen ? ' open' : '')}>
                <button className="srow" onClick={() => setOpen(isOpen ? null : s)}>
                  <span className="muted">{day(s.t)}</span><span>{srcTag(s)}</span><span className="ev">{s.k === 's' ? <Verif s={s} /> : s.ev}</span>
                  <span className={'r' + (wa ? ' win' : '')}><Team db={db} raw={s.a} known={!!s.kn[0]} size={20} sub={!s.kn[0] ? players(s, 0) : null} /></span>
                  <span className="c score"><b className={wa ? 'up' : ''}>{s.sa}</b>–<b className={wb ? 'up' : ''}>{s.sb}</b></span>
                  <span className={wb ? 'win' : ''}><Team db={db} raw={s.b} known={!!s.kn[1]} size={20} sub={!s.kn[1] ? players(s, 1) : null} /></span>
                  <span className="r muted">{s.g.length}</span>
                </button>
                {isOpen && <SeriesDetail s={s} X={X} hl={hl} onlyMap={onlyMap} />}
              </div>
            );
          })}
          {rows.length > n && <button className="more" onClick={() => setN(n + 40)}>{tr('Ver 40 más', 'Show 40 more')} · {num(rows.length - n)}</button>}
        </div>)}
    </Card>
  );
}

function SeriesDetail({ s, X, hl, onlyMap }) {
  const { db, nice, go } = X;
  const ta = teamOf(db, s.a), tb = teamOf(db, s.b);
  const nameA = s.kn[0] ? ta.name : 'Unknown', nameB = s.kn[1] ? tb.name : 'Unknown';
  return (
    <div className="sdet">
      <div className="sdh">
        {s.k === 't' && <span>{s.ev}{s.bo ? ` · Bo${s.bo}` : ''}{s.late ? ' · Playoffs' : ''}</span>}
        {s.k === 's' && <span>Scrim · {dayTime(s.t)} · <Verif s={s} /></span>}
        {s.gb && (s.gb[0].length > 0 || s.gb[1].length > 0) && <span className="gb">{tr('Bans globales', 'Global bans')}: <b>{nameA}</b> {s.gb[0].map(id => <Br key={id} id={id} size={20} dim title={nice(id)} />)} · <b>{nameB}</b> {s.gb[1].map(id => <Br key={id} id={id} size={20} dim title={nice(id)} />)}</span>}
        {s.mvp && <span>MVP <b>{s.mvp}</b></span>}
        {s.vod && /^https?:/.test(s.vod) && <a href={s.vod} target="_blank" rel="noreferrer">VOD ↗</a>}
        {s.page && <a href={'https://liquipedia.net/brawlstars/' + encodeURIComponent(s.page.replace(/ /g, '_'))} target="_blank" rel="noreferrer">Liquipedia ↗</a>}
        <span className="links">{!!s.kn[0] && <button className="lnk" onClick={() => go('team', { team: ta.key })}>{nameA} →</button>}{!!s.kn[1] && <button className="lnk" onClick={() => go('team', { team: tb.key })}>{nameB} →</button>}{!!s.kn[0] && !!s.kn[1] && <button className="lnk" onClick={() => go('h2h', { a: ta.key, b: tb.key })}>H2H →</button>}</span>
      </div>
      <table className="grid games">
        <thead><tr><th className="ix">#</th><th>{tr('Mapa', 'Map')}</th>{s.k === 't' && <th>{tr('Veto / FP', 'Veto / FP')}</th>}<th className="r">{nameA}</th><th className="c">{tr('Res.', 'Score')}</th><th>{nameB}</th>{s.k === 't' && <th>Bans</th>}</tr></thead>
        <tbody>{s.g.map((g, i) => (
          <tr key={i} className={onlyMap && g.m !== onlyMap ? 'faded' : ''}>
            <td className="ix">{i + 1}</td>
            <td><span className="mapc click" onClick={() => go('map', { map: g.m })}><MapThumb db={db} m={g.m} size={22} /><span><b>{g.m}</b><small><Mode m={g.mo} />{s.k === 's' && g.t ? ' · ' + dayTime(g.t).split(', ')[1] : ''}</small></span></span></td>
            {s.k === 't' && <td className="muted small">{g.pk === 1 ? nameA : g.pk === 2 ? nameB : g.pk === 0 ? 'Decider' : '—'}{g.fp ? ` · FP ${g.fp === 1 ? nameA : nameB}` : ''}</td>}
            <td className="r"><Picks ids={g.a} names={g.na} nice={nice} hl={hl} win={g.sa > g.sb} go={go} /></td>
            <td className="c score"><b className={g.sa > g.sb ? 'up' : ''}>{g.sa}</b>–<b className={g.sb > g.sa ? 'up' : ''}>{g.sb}</b></td>
            <td><Picks ids={g.b} names={g.nb} nice={nice} hl={hl} win={g.sb > g.sa} go={go} /></td>
            {s.k === 't' && <td><span className="icons">{(g.ba || []).map(id => <Br key={id} id={id} size={18} dim title={nice(id)} />)}<span className="muted">|</span>{(g.bb || []).map(id => <Br key={id} id={id} size={18} dim title={nice(id)} />)}</span></td>}
          </tr>))}</tbody>
      </table>
    </div>
  );
}
function Picks({ ids, names, nice, hl, win, go }) {
  return (
    <span className={'picks' + (win ? ' win' : '')}>
      {(ids || []).map((id, i) => (
        <span key={i} className="pk" onClick={() => go('brawler', { br: id })} title={nice(id)}>
          <Br id={id} size={30} hl={hl === id} />{names && <small>{String(names[i] || '').slice(0, 14)}</small>}
        </span>))}
    </span>
  );
}
