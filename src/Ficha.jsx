// Ficha técnica de cada brawler (datos de Liquipedia, CC BY-SA 3.0): vida, velocidad, ataque, súper, rasgos,
// gadgets, habilidades estelares, hipercarga, buffies y equipamiento. Las descripciones vienen en inglés.
import React, { useEffect, useState } from 'react';
import { tr, fmt } from './i18n.js';
import { CLS } from './roles.js';
import { Portrait } from './ui.jsx';

let cache = null, pending = null;
export function useInfo() {
  const [info, setInfo] = useState(cache);
  useEffect(() => {
    if (cache) return;
    pending = pending || fetch('/api/brawlinfo').then(r => r.json()).then(j => (cache = j)).catch(() => (pending = null));
    pending.then(j => j && setInfo(j));
  }, []);
  return info;
}
const key = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const infoOf = (info, name) => (info && info.b ? info.b[key(name)] || null : null);

const CLASS = { 'damage dealer': 'dd', tank: 'tk', marksman: 'sn', artillery: 'ar', controller: 'ct', support: 'sp', assassin: 'as' };
export const clsName = c => { const k = CLASS[String(c).toLowerCase()]; return k && CLS[k] ? CLS[k][0] : c || '—'; };
const RAR = { 'starter brawler': ['Inicial', 'Starter'], rare: ['Especial', 'Rare'], 'super rare': ['Superespecial', 'Super Rare'], epic: ['Épico', 'Epic'], mythic: ['Mítico', 'Mythic'], legendary: ['Legendario', 'Legendary'], 'ultra legendary': ['Ultralegendario', 'Ultra Legendary'] };
export const rarName = r => { const e = RAR[String(r).toLowerCase()]; return e ? tr(e[0], e[1]) : r || '—'; };

const LBL = {
  damage: ['Daño', 'Damage'], range: ['Alcance', 'Range'], reload: ['Recarga', 'Reload'], charge: ['Carga del súper', 'Super charge'],
  hcharge: ['Carga de hipercarga', 'Hypercharge charge'], cooldown: ['Enfriamiento', 'Cooldown'], duration: ['Duración', 'Duration'],
  projectilespeed: ['Velocidad del proyectil', 'Projectile speed'], damageboost: ['+ Daño', '+ Damage'], shield: ['Escudo', 'Shield'],
  speedboost: ['+ Velocidad', '+ Speed'], multiplier: ['Multiplicador de carga', 'Charge multiplier'], width: ['Anchura', 'Width'],
  healing: ['Curación', 'Healing'], spread: ['Dispersión', 'Spread'], radius: ['Radio', 'Radius'], movespeed: ['Velocidad', 'Move speed'],
  projectiles: ['Proyectiles', 'Projectiles'], hp: ['Vida', 'Health'], health: ['Vida', 'Health'], speedreduction: ['Ralentización', 'Slow'],
  slow: ['Ralentización', 'Slow'], delay: ['Retardo', 'Delay'], overheal: ['Sobrecuración', 'Overheal'], reloadboost: ['+ Recarga', '+ Reload'],
  durationboost: ['+ Duración', '+ Duration'], rangeboost: ['+ Alcance', '+ Range'], knockback: ['Retroceso', 'Knockback'], decay: ['Pérdida', 'Decay'],
  healamount: ['Curación', 'Healing'], healthboost: ['+ Vida', '+ Health'], freeze: ['Congelación', 'Freeze'], pull: ['Atracción', 'Pull'],
  damagereduction: ['Reducción de daño', 'Damage reduction'], healingreduction: ['Reducción de curación', 'Healing reduction'],
  projectilespeedboost: ['+ Velocidad del proyectil', '+ Projectile speed'], stunduration: ['Aturdimiento', 'Stun'],
};
const label = k => { const b = k.toLowerCase().replace(/_/g, '').replace(/\d+$/, ''); return LBL[b] ? tr(LBL[b][0], LBL[b][1]) : k; };

function Card({ c, kind }) {
  if (!c) return null;
  const st = Object.entries(c.stats || {});
  return (
    <div className="fcard">
      <div className="fname">{kind && <span className="fkind">{kind}</span>}{c.name}</div>
      {c.desc && <p className="fdesc">{c.desc}</p>}
      {st.length > 0 && <dl className="fstats">{st.map(([k, v]) => <React.Fragment key={k}><dt>{label(k)}</dt><dd>{v}</dd></React.Fragment>)}</dl>}
    </div>
  );
}
const Group = ({ title, list, kind }) => (list && list.length ? <><h3>{title}</h3><div className="fgrid">{list.map((c, i) => <Card key={i} c={c} kind={kind} />)}</div></> : null);

export function Ficha({ inf }) {
  if (!inf) return <p className="sub">{tr('Este brawler aún no tiene ficha en Liquipedia.', 'This brawler has no Liquipedia page yet.')}</p>;
  return (
    <div className="ficha">
      <div className="kpis">
        <div><b>{inf.hp ? fmt(inf.hp) : '—'}</b><span>{tr('vida', 'health')}</span></div>
        <div><b>{inf.speed ? fmt(inf.speed) : '—'}</b><span>{tr('velocidad', 'move speed')}</span></div>
        <div><b>{clsName(inf.cls)}</b><span>{tr('clase', 'class')}</span></div>
        <div><b>{rarName(inf.rarity)}</b><span>{tr('rareza', 'rarity')}{inf.release ? ' · ' + inf.release.slice(0, 4) : ''}</span></div>
      </div>
      {inf.speedTxt && inf.speedTxt.includes('·') && <p className="sub">{tr('Velocidad', 'Speed')}: {inf.speedTxt}</p>}
      {inf.hpTxt && inf.hpTxt.includes('·') && <p className="sub">{tr('Vida', 'Health')}: {inf.hpTxt}</p>}
      <div className="fgrid">
        <Card c={inf.attack} kind={tr('Ataque', 'Attack')} />
        <Card c={inf.super} kind={tr('Súper', 'Super')} />
        {inf.hyper && <Card c={inf.hyper} kind={tr('Hipercarga', 'Hypercharge')} />}
      </div>
      <Group title={tr('Rasgos', 'Traits')} list={inf.traits} />
      <Group title="Gadgets" list={inf.gadgets} />
      <Group title={tr('Habilidades estelares', 'Star Powers')} list={inf.stars} />
      <Group title="Buffies" list={inf.buffies} />
      <Group title={tr('Equipamiento propio', 'Own gears')} list={inf.gears} />
      <p className="sub">{tr('Datos de', 'Data from')} <a href={'https://liquipedia.net/brawlstars/' + encodeURIComponent(inf.page.replace(/ /g, '_'))} target="_blank" rel="noreferrer">Liquipedia</a> (CC BY-SA 3.0). {tr('Las descripciones están en inglés.', '')}</p>
    </div>
  );
}

// Tabla con todos los brawlers del juego: vida, velocidad, daño del ataque, clase y rareza
export function FichaTable({ info, ids, names, nice, q, setQ, onSel }) {
  const [sort, setSort] = useState('hp');
  if (!info) return <section className="panel"><p className="sub">{tr('Cargando fichas…', 'Loading stats…')}</p></section>;
  const rows = ids.map(id => ({ id, inf: infoOf(info, names[id]) })).filter(r => !q || nice(r.id).toLowerCase().includes(q.toLowerCase()));
  const dmg = r => { const m = String(r.inf?.attack?.stats?.damage || '').replace(/,/g, '').match(/(\d+)\s*x\s*(\d+)|(\d+)/); return m ? (m[1] ? +m[1] * +m[2] : +m[3]) : 0; };
  const K = { hp: r => r.inf?.hp || 0, speed: r => r.inf?.speed || 0, dmg };
  rows.sort((a, b) => (sort === 'name' ? nice(a.id).localeCompare(nice(b.id)) : K[sort](b) - K[sort](a)));
  const H = ({ k, children }) => <th><button className={'th' + (sort === k ? ' on' : '')} onClick={() => setSort(k)}>{children}</button></th>;
  return (
    <section className="panel">
      <div className="row"><h2>{tr('Fichas de los brawlers', 'Brawler stats')}</h2><input type="search" placeholder={tr('Buscar brawler…', 'Search brawler…')} value={q} onChange={e => setQ(e.target.value)} /></div>
      <p className="sub">{tr('Todos los brawlers del juego. Daño del ataque = daño total si aciertan todos los proyectiles. Pulsa uno para ver gadgets, estelares, hipercarga y buffies.', 'Every brawler in the game. Attack damage = total if every projectile hits. Click one for gadgets, star powers, hypercharge and buffies.')}</p>
      <table className="tbl">
        <thead><tr><H k="name">Brawler</H><th>{tr('Clase', 'Class')}</th><th>{tr('Rareza', 'Rarity')}</th><H k="hp">{tr('Vida', 'Health')}</H><H k="speed">{tr('Velocidad', 'Speed')}</H><H k="dmg">{tr('Daño del ataque', 'Attack damage')}</H><th>Buffies</th></tr></thead>
        <tbody>{rows.map(({ id, inf }) => (
          <tr key={id} className="click" onClick={() => onSel(id)}>
            <td><span className="who"><Portrait id={id} name={names[id]} size={34} /> {nice(id)}</span></td>
            <td>{inf ? clsName(inf.cls) : '—'}</td><td className="mini">{inf ? rarName(inf.rarity) : '—'}</td>
            <td>{inf?.hp ? fmt(inf.hp) : '—'}</td><td>{inf?.speed ? fmt(inf.speed) : '—'}</td>
            <td>{String(inf?.attack?.stats?.damage || '—').split(' · ')[0]}</td><td>{inf?.buffies?.length ? '✓' : ''}</td>
          </tr>))}</tbody>
      </table>
    </section>
  );
}
