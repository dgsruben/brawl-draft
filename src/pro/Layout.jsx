// Marco de la app: barra lateral con las secciones y barra superior con los filtros globales (periodo y fuente).
import React from 'react';
import { tr } from '../i18n.js';
import { PERIODS, SOURCES } from './data.js';
import { Seg, ago } from './kit.jsx';

export const NAV = () => [
  [tr('General', 'Overview'), [['overview', 'Dashboard', '▦']]],
  ['Scouting', [['teams', tr('Equipos', 'Teams'), '◈'], ['h2h', 'Head to Head', '⇄']]],
  [tr('Draft y bans', 'Draft & bans'), [['brawlers', 'Brawlers', '◉'], ['maps', tr('Mapas', 'Maps'), '▣'], ['bans', tr('Bans', 'Ban intel'), '⊘'], ['comps', tr('Composiciones', 'Compositions'), '⋔']]],
  [tr('Historial', 'History'), [['matches', tr('Partidas', 'Matches'), '≡']]],
  [tr('Herramientas', 'Tools'), [['draft', tr('Asistente de draft', 'Draft assistant'), '✦']]],
];
const PARENT = { team: 'teams', brawler: 'brawlers', map: 'maps', mode: 'maps' };

export function Layout({ page, go, lang, setLang, f, setF, db, status, title, crumbs, children }) {
  const cur = PARENT[page] || page;
  const comp = page !== 'draft';
  const fresh = db?.generated ? (Date.now() - db.generated < 90 * 60e3) : false;
  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><img src="/logo.png" alt="" /><div><b>OutDrafted</b><small>Competitive intelligence</small></div></div>
        <nav>{NAV().map(([g, items]) => (
          <div key={g} className="ng"><span className="ngt">{g}</span>
            {items.map(([k, l, ic]) => <button key={k} className={'ni' + (cur === k ? ' on' : '')} onClick={() => go(k)}><i>{ic}</i>{l}</button>)}
          </div>))}
        </nav>
        <div className="sfoot">
          <div className="sync"><i className={fresh ? 'ok' : ''} />{db?.generated ? tr('Datos: ', 'Data: ') + ago(db.generated) : tr('Cargando…', 'Loading…')}</div>
          <small>Liquipedia (CC BY-SA 3.0) · Brawl Stars API</small>
          <Seg value={lang} set={setLang} opts={[['es', 'ES'], ['en', 'EN']]} />
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="tt">
            {crumbs && <div className="crumbs">{crumbs.map(([l, k], i) => <React.Fragment key={i}>{k ? <button className="lnk" onClick={() => go(k)}>{l}</button> : <span>{l}</span>}<i>/</i></React.Fragment>)}</div>}
            <h2>{title}</h2>
          </div>
          {comp && <div className="filters">
            <Seg value={f.days} set={d => setF({ ...f, days: d })} opts={PERIODS} />
            <Seg value={f.src} set={s => setF({ ...f, src: s })} opts={SOURCES.map(([k, l]) => [k, k === 'all' ? tr('Todo', 'All') : k === 'o' ? tr('Oficial', 'Official') : k === 'x' ? tr('Terceros', 'Third-party') : 'Scrims'])} />
          </div>}
        </header>
        <div className={'content' + (comp ? '' : ' draftc')}>{children}</div>
      </main>
    </div>
  );
}
