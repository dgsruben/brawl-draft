// Base de datos competitiva (torneos + scrims) para el Hub y la pestaña Partidas.
// Cada serie trae sus partidas; aquí se agregan por brawler, mapa y equipo según los filtros.
import { tr } from './i18n.js';

const small = new Set(['of', 'the', 'and', 'de', 'la', 'el']);
// Liquipedia escribe los equipos en minúscula ("natus vincere"); el directorio, bien escrito: se unifican
export const teamKey = n => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim();
export const teamName = (n, known) => {
  const k = teamKey(n);
  if (known && known[k]) return known[k];
  return k.split(' ').map((w, i) => (i && small.has(w) ? w : w.length <= 3 && /^[a-z]+$/.test(w) && !/[aeiou]/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
};
// Un lado de scrim que no es un equipo del directorio: nombres de los jugadores ("RED|Jubileubr · LOUD|KaioDog · …")
export const sideLabel = (s, side) => (s.kn[side] ? null : tr('Mixto', 'Mixed'));

export const periods = () => [[7, '7d'], [30, '30d'], [90, '90d'], [0, tr('Todo', 'All')]];

export function filterSeries(series, { days = 0, src = 'all' } = {}) {
  const from = days ? Date.now() - days * 864e5 : 0;
  return series.filter(s => s.t >= from && (src === 'all' || s.k === src));
}

// Agregados. Una partida de torneo es un mapa con su marcador (2-1 → 2 victorias y 1 derrota para ese draft);
// una scrim es una partida suelta. Los bans solo existen en torneos.
export function aggregate(series) {
  const B = {}, Mp = {}, T = {};
  const bro = id => B[id] || (B[id] = { id, g: 0, w: 0, maps: {}, modes: {}, teams: {}, mates: {}, ban: 0, tMaps: 0, last: 0, seen: [] });
  const map = (m, mo) => Mp[m] || (Mp[m] = { name: m, mode: mo, g: 0, entries: 0, tEntries: 0, series: new Set(), br: {}, comps: {}, last: 0 });
  const team = n => { const k = teamKey(n); return T[k] || (T[k] = { key: k, raw: n, g: 0, w: 0, series: 0, sw: 0, br: {}, maps: {}, last: 0 }); };
  const inc = (o, k, g, w) => { const e = o[k] || (o[k] = [0, 0]); e[0] += g; e[1] += w; };
  for (const s of series) {
    const teams = [s.kn[0] ? team(s.a) : null, s.kn[1] ? team(s.b) : null];
    teams.forEach((t, i) => { if (!t) return; t.series++; if ((i ? s.sb > s.sa : s.sa > s.sb)) t.sw++; if (s.t > t.last) t.last = s.t; });
    for (const g of s.g) {
      const M = map(g.m, g.mo); M.series.add(s); M.entries++; if (s.t > M.last) M.last = s.t;
      const n = g.sa + g.sb; M.g += n;
      if (s.k === 't') {
        M.tEntries++;
        for (const id of [...(g.ba || []), ...(g.bb || [])]) { const b = bro(id); b.ban++; const e = M.br[id] || (M.br[id] = [0, 0, 0]); e[2]++; }
      }
      [[g.a, g.sa, g.sb, 0], [g.b, g.sb, g.sa, 1]].forEach(([ids, w, l, side]) => {
        if (!ids || ids.length !== 3 || ids.some(x => !x)) return;
        const ck = [...ids].sort((x, y) => x - y).join('-');
        inc(M.comps, ck, w + l, w);
        const t = teams[side];
        if (t) { t.g += w + l; t.w += w; inc(t.maps, g.m, w + l, w); }
        for (const id of ids) {
          const b = bro(id);
          b.g += w + l; b.w += w; if (s.t > b.last) b.last = s.t;
          inc(b.maps, g.m, w + l, w); inc(b.modes, g.mo || '?', w + l, w);
          const e = M.br[id] || (M.br[id] = [0, 0, 0]); e[0] += w + l; e[1] += w;
          if (t) inc(b.teams, t.key, w + l, w);
          if (t) inc(t.br, id, w + l, w);
          for (const o of ids) if (o !== id) inc(b.mates, o, w + l, w);
          if (b.seen.length < 40) b.seen.push({ s, g, side });
        }
      });
    }
  }
  // bans: % de mapas de torneo en los que se baneó (de todos los mapas de torneo filtrados)
  const tMaps = Object.values(Mp).reduce((a, m) => a + m.tEntries, 0);
  for (const b of Object.values(B)) b.tMaps = tMaps;
  const games = Object.values(Mp).reduce((a, m) => a + m.g, 0);
  return { B, Mp, T, games, tMaps, series: series.length };
}

export const top = (o, n, min = 0) => Object.entries(o).filter(([, e]) => e[0] >= min).sort((a, b) => b[1][0] - a[1][0]).slice(0, n);
export const wr = e => (e && e[0] ? e[1] / e[0] : 0);
