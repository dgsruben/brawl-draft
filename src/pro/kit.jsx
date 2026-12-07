// Piezas de la interfaz competitiva: tablas ordenables tipo hoja de cálculo, equipos con logo, brawlers, tarjetas y cifras.
import React, { useState } from 'react';
import { img, mapImg } from '../roles.js';
import { tr } from '../i18n.js';
import { teamKey, titleCase, modeLabel, MODE_COLOR } from './data.js';

export const pct = (x, d = 1) => (x * 100).toFixed(d) + '%';
export const num = n => Math.round(n).toLocaleString('en-US');
export const day = t => new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
export const dayTime = t => new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const ago = t => { const m = Math.round((Date.now() - t) / 60000), v = m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; return tr('hace ' + v, v + ' ago'); };

// Datos de un equipo: Liquipedia (nombre oficial, logo, región) y si no, el directorio o el nombre tal cual
export function teamOf(db, raw) {
  const k = teamKey(raw), li = db?.teamInfo?.[k];
  const dir = (db?.teams || []).find(t => teamKey(t.team) === k);
  return { key: k, name: li?.name || dir?.team || titleCase(k), logo: li?.logo && !/^https?:/.test(li.logo) ? '/logos/' + encodeURIComponent(li.logo) : '', region: li?.region || '', country: li?.country || '', tier: dir?.tier || '', page: li?.page || '' };
}

export function Logo({ t, size = 22 }) {
  const [bad, setBad] = useState(false);
  if (t.logo && !bad) return <img className="logo" src={t.logo} alt="" width={size} height={size} loading="lazy" onError={() => setBad(true)} />;
  const ini = t.name.replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase() || '?';
  return <span className="logo ph" style={{ width: size, height: size, fontSize: size * 0.36 }}>{ini}</span>;
}
export function Team({ db, raw, known = true, size = 22, onClick, sub }) {
  if (!known) return <span className="tmn unk"><span className="logo ph" style={{ width: size, height: size, fontSize: size * 0.36 }}>?</span><span className="tn">Unknown{sub && <small title={sub}>{sub}</small>}</span></span>;
  const t = teamOf(db, raw);
  return (
    <span className={'tmn' + (onClick ? ' link' : '')} onClick={onClick ? e => { e.stopPropagation(); onClick(t.key); } : undefined}>
      <Logo t={t} size={size} /><span className="tn">{t.name}{sub && <small>{sub}</small>}</span>
    </span>
  );
}

export function Br({ id, size = 26, dim, hl, title }) {
  const [bad, setBad] = useState(false);
  return (
    <span className={'br' + (dim ? ' dim' : '') + (hl ? ' hl' : '')} style={{ width: size, height: size }} title={title}>
      {!bad ? <img src={img(id)} alt="" loading="lazy" onError={() => setBad(true)} /> : <b>?</b>}
    </span>
  );
}
export const BrName = ({ id, nice, size = 24, onClick }) => (
  <span className={'brn' + (onClick ? ' link' : '')} onClick={onClick ? e => { e.stopPropagation(); onClick(id); } : undefined}><Br id={id} size={size} /><span>{nice(id)}</span></span>
);

export const Mode = ({ m }) => <span className="mode"><i style={{ background: MODE_COLOR[m] || '#64748b' }} />{modeLabel(m)}</span>;
export function MapThumb({ db, m, size = 34 }) {
  const id = db?.mapIds?.[m];
  const [bad, setBad] = useState(false);
  return id && !bad ? <img className="mthumb" src={mapImg(id)} alt="" style={{ width: size, height: size * 1.25 }} loading="lazy" onError={() => setBad(true)} /> : <span className="mthumb ph" style={{ width: size, height: size * 1.25 }} />;
}

// Winrate con color y su muestra: con menos de 8 partidas va en gris (no es fiable)
export function WR({ w, n, min = 8 }) {
  if (!n) return <span className="muted">—</span>;
  const v = w / n, c = n < min ? 'low' : v >= 0.55 ? 'up' : v < 0.45 ? 'down' : 'flat';
  return <span className={'wrv ' + c}>{pct(v)}</span>;
}
export const WL = ({ w, n }) => <span className="wl"><b className="up">{w}</b>-<b className="down">{n - w}</b></span>;
export const Bar = ({ v, max = 1, color }) => <span className="mbar"><i style={{ width: Math.max(0, Math.min(100, (v / max) * 100)) + '%', background: color }} /></span>;
export const Tag = ({ k, children }) => <span className={'tag ' + k}>{children}</span>;

export function Card({ title, right, children, pad = true, className = '' }) {
  return (
    <section className={'card ' + className}>
      {(title || right) && <header className="ch"><h3>{title}</h3><div className="cr">{right}</div></header>}
      <div className={pad ? 'cb' : 'cb np'}>{children}</div>
    </section>
  );
}
export const Kpi = ({ label, value, sub, accent }) => <div className={'kpi' + (accent ? ' acc' : '')}><span>{label}</span><b>{value}</b>{sub && <small>{sub}</small>}</div>;
export const Empty = ({ children }) => <div className="empty">{children}</div>;

// Tabla tipo hoja de cálculo: cabecera fija, columnas ordenables, números alineados a la derecha
// cols: [{ k, label, v: fila → valor para ordenar, r: fila → contenido, num: número a la derecha, w: ancho, title }]
export function Table({ cols, rows, sort, onRow, limit = 0, index = true, empty = 'No data for these filters.', more = 50 }) {
  const [s, setS] = useState(sort || cols.find(c => c.v)?.k);
  const [dir, setDir] = useState(-1);
  const [n, setN] = useState(limit || 1e9);
  const col = cols.find(c => c.k === s);
  const data = col?.v ? [...rows].sort((a, b) => { const x = col.v(a), y = col.v(b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir; }) : rows;
  const click = c => { if (!c.v) return; if (c.k === s) setDir(-dir); else { setS(c.k); setDir(typeof c.v(rows[0] || {}) === 'string' ? 1 : -1); } };
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="tw">
      <table className="grid">
        <thead><tr>{index && <th className="ix">#</th>}{cols.map(c => (
          <th key={c.k} className={(c.num ? 'n ' : '') + (c.v ? 'sortable ' : '') + (c.k === s ? 'on' : '')} style={c.w ? { width: c.w } : undefined} onClick={() => click(c)} title={c.title}>
            {c.label}{c.k === s && <i>{dir < 0 ? '▾' : '▴'}</i>}
          </th>))}</tr></thead>
        <tbody>{data.slice(0, n).map((r, i) => (
          <tr key={r.key ?? r.id ?? i} className={onRow ? 'click' : ''} onClick={onRow ? () => onRow(r) : undefined}>
            {index && <td className="ix">{i + 1}</td>}
            {cols.map(c => <td key={c.k} className={c.num ? 'n' : ''}>{c.r ? c.r(r) : c.v(r)}</td>)}
          </tr>))}</tbody>
      </table>
      {data.length > n && <button className="more" onClick={() => setN(n + more)}>Show {Math.min(more, data.length - n)} more · {num(data.length - n)} left</button>}
    </div>
  );
}

export function Seg({ value, set, opts }) {
  return <div className="segm">{opts.map(([k, l]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => set(k)}>{l}</button>)}</div>;
}
