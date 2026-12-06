// Modelo de draft con datos reales:
//  - Ranked Masters y Pro (API oficial): winrate por mapa, enfrentamientos y sinergias.
//  - Torneos (Liquipedia: World Finals, Monthly Finals, LCQ, Brawl Cup): pick, ban y winrate pro por mapa.
// Puntos = puntos de winrate (+3 ≈ 53 %). Con pocos datos, cada media se acerca a la del nivel de arriba
// (mapa → modo → global) para que un brawler con 5 partidas no salga primero por suerte.
import { role, CLS } from './roles.js';

const K_MAP = 150, K_MODE = 40, K_GLOBAL = 20, K_PAIR = 80, K_T = 12, CAP = 6;
const clamp = v => Math.max(-CAP, Math.min(CAP, v));
const P = x => (x * 100).toFixed(1) + '%';
const N = n => n.toLocaleString('es-ES');

export function makeModel(st, names, nice) {
  const get = (o, id) => (o && o[id]) || [0, 0];
  const gwr = id => { const [w, n] = get(st.globalB, id); return (w + K_GLOBAL * 0.5) / (n + K_GLOBAL); };
  const mwr = id => { const [w, n] = get(st.modeB, id); return (w + K_MODE * gwr(id)) / (n + K_MODE); };
  // Sin datos en el mapa se parte de un 50 % neutro (no de su media del modo): las partidas tienen que ganárselo.
  const wr = id => { const [w, n] = get(st.b, id); return (w + K_MAP * 0.5) / (n + K_MAP); };
  // Primero lo jugado, luego el winrate: se usa el WR "seguro" (WR suavizado menos su margen de error)
  // y se suma la popularidad en el mapa. 1 partida al 100 % nunca supera a 7.000 al 55 %.
  const maxN = Math.max(1, ...Object.values(st.b || {}).map(x => x[1]));
  const wrC = id => { const p = wr(id), n = get(st.b, id)[1]; return p - Math.sqrt(p * (1 - p) / (n + K_MAP)); };
  const pop = id => 4 * Math.sqrt(get(st.b, id)[1] / maxN) - 2;
  const key = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
  const cache = new Map();
  // torneos: mapa si hay suficientes sets, si no el modo
  const T = st.t && st.t.sets >= 6 ? st.t : st.tm;
  const tLevel = T === st.t ? 'mapa' : 'modo';

  const M = {
    games: st.games, gamesPro: st.gamesPro, wr, wrC, pop, T, tLevel,
    wrRaw: id => { const [w, n] = get(st.b, id); return n ? w / n : null; },
    n: id => get(st.b, id)[1],
    pickRate: id => (st.games ? get(st.b, id)[1] / st.games : 0),
    ranked: id => (wrC(id) - 0.5) * 100 + pop(id),
    tour(id) {
      if (!T || !T.sets) return { pts: 0, pick: 0, ban: 0, n: 0, w: 0, sets: 0 };
      const p = T.pick[id] || [0, 0, 0, 0, 0, 0, 0], ban = T.ban[id] || 0;
      // puntos con datos ponderados por antigüedad (lo reciente pesa más); lo que se muestra son los conteos reales
      const presence = (p[6] + (T.wban[id] || 0)) / T.wsets;
      const twr = (p[4] + K_T * 0.5) / (p[5] + K_T);
      return { pts: 5 * presence + (twr - 0.5) * 30 * Math.min(1, p[5] / 15), pick: p[2] / T.sets, ban: ban / T.sets, n: p[1], w: p[0], sets: p[2], setsWon: p[3] };
    },
    base(id) { return M.ranked(id) + M.tour(id).pts; },
    vsRaw(a, b) { const e = st.vs[key(a, b)]; if (!e) return null; let [w, n] = e; if (a > b) w = n - w; return { w, n, wr: w / n }; },
    synRaw(a, b) { const e = st.syn[key(a, b)]; return e ? { w: e[0], n: e[1], wr: e[0] / e[1] } : null; },
    counter(a, b) {
      const k = a + '>' + b;
      if (cache.has(k)) return cache.get(k);
      let v = 0; const r = M.vsRaw(a, b);
      if (r) { const exp = Math.min(0.9, Math.max(0.1, 0.5 + (gwr(a) - gwr(b)))); v = clamp(((r.w + K_PAIR * exp) / (r.n + K_PAIR) - exp) * 100); }
      cache.set(k, v); return v;
    },
    synergy(a, b) {
      const r = M.synRaw(a, b); if (!r) return 0;
      const exp = Math.min(0.9, Math.max(0.1, gwr(a) + gwr(b) - 0.5));
      return clamp(((r.w + K_PAIR * exp) / (r.n + K_PAIR) - exp) * 100);
    },
  };

  // Posición en el draft 1-2-2-1: 0 = 1.ª selección, 1 = de la 2.ª a la 5.ª, 2 = última (6.ª).
  const G = i => (i === 0 ? 0 : i === 5 ? 2 : 1);
  M.posName = i => (i === 0 ? 'first pick' : i === 5 ? 'last pick' : `selección ${i + 1}.ª (doble)`);
  // Datos reales de torneo según la posición en la que lo eligieron.
  M.slot = id => {
    const e = (st.slot || {})[id]; if (!e) return null;
    const all = e.reduce((a, x) => [a[0] + x[0], a[1] + x[1], a[2] + x[2]], [0, 0, 0]);
    return { g: e.map(x => ({ w: x[0], n: x[1], times: x[2], wr: x[1] ? x[0] / x[1] : null })), all, wrAll: all[1] ? all[0] / all[1] : 0.5 };
  };
  // Diferencia de winrate en torneos en esa posición respecto a su media, muy suavizada (máx. ±2)
  M.pos = (id, i) => {
    const d = M.slot(id); if (!d) return 0;
    const x = d.g[G(i)], K = 30;
    return Math.max(-2, Math.min(2, ((x.w + K * d.wrAll) / (x.n + K) - d.wrAll) * 50));
  };
  // Lo que le pueden hacer: sus 3 peores enfrentamientos entre los brawlers que quedan
  M.expo = (c, pool) => pool.filter(z => z !== c).map(z => ({ id: z, v: M.counter(z, c) })).sort((a, b) => b.v - a.v).slice(0, 3);
  // Winrate estimado si se coge de first pick (el rival puede responder) o de last pick (nadie le responde)
  M.firstLast = (c, pool) => {
    const ex = M.expo(c, pool), base = wrC(c) * 100 + pop(c);
    const hit = ex.slice(0, 2).reduce((a, t) => a + Math.max(0, t.v), 0) / 3;
    return { first: base - hit + M.pos(c, 0), last: base + M.pos(c, 5), ex };
  };

  const lanePen = list => {
    const ls = list.map(id => role(names[id]).lane);
    const m = ls.filter(l => l === 'm').length, s = ls.filter(l => l === 's').length;
    return -Math.max(0, m - 1) * 1.5 - Math.max(0, s - 2) * 1.5;
  };

  // Valor de elegir c para el equipo X contra Y; oppLeft = picks rivales que quedan después.
  M.evalPick = (c, X, Y, oppLeft, pool, at = 2) => {
    const reasons = [];
    const ranked = M.ranked(c), tour = M.tour(c).pts;
    let vs = 0; for (const y of Y) { const v = M.counter(c, y); vs += v; if (Math.abs(v) >= 1) reasons.push({ k: v > 0 ? 'gana' : 'pierde', v, id: y }); }
    let sy = 0; for (const x of X) { const v = M.synergy(c, x); sy += v; if (v >= 1) reasons.push({ k: 'syn', v, id: x }); }
    const comp = lanePen([...X, c]) - lanePen(X);
    let risk = 0, threats = [];
    if (oppLeft > 0) {
      threats = pool.filter(z => z !== c).map(z => ({ id: z, v: M.counter(z, c) + Math.max(0, M.base(z)) * 0.3 }))
        .filter(t => t.v > 0.5).sort((a, b) => b.v - a.v).slice(0, Math.min(oppLeft, 2));
      risk = threats.reduce((a, t) => a + t.v, 0) * 0.55;
    }
    let deny = 0;
    if (oppLeft > 0) { let dv = ranked + tour; for (const x of X) dv += M.counter(c, x); deny = 0.25 * Math.max(0, dv); }
    // Con pocas partidas en el mapa la cifra es poco fiable: se resta hasta 3 puntos (0 a partir de 150 partidas)
    const n = M.n(c), unc = 2 * (1 - Math.min(1, n / 150));
    const pos = M.pos(c, at);
    // WR estimado en esta posición: su WR en el mapa + enfrentamientos y sinergias ya conocidos − lo que le pueden counterear
    const est = Math.max(20, Math.min(80, wrC(c) * 100 + pop(c) + (vs - risk / 0.55 * 0.67) / 3 + sy / 2 + pos));
    return { id: c, s: ranked + tour + vs + sy + comp - risk + deny - unc + pos, ranked, tour, vs, sy, comp, risk, deny, unc, pos, at, est, n, reasons, threats, X, Y, pool };
  };

  // Justificación en frases, con los números que la respaldan.
  M.explain = (e, mapName, allIds) => {
    const id = e.id, L = [];
    const rankPos = [...allIds].sort((a, b) => M.ranked(b) - M.ranked(a)).indexOf(id) + 1;
    const n = M.n(id), [wp, np] = get(st.bPro, id);
    L.push({ t: 'Ranked Masters/Pro', s: n
      ? `${P(get(st.b, id)[0] / n)} de victorias en ${N(n)} partidas en ${mapName}` + (np >= 30 ? ` (solo Pro: ${P(wp / np)} en ${N(np)})` : '') + ` · aparece en ${P(M.pickRate(id))} de las partidas · nº ${rankPos} del mapa contando cuánto se juega (WR seguro ${P(wrC(id))})`
      : `sin partidas en este mapa todavía; cuenta como 50 %`, v: e.ranked });
    const t = M.tour(id);
    if (T && T.sets) {
      L.push({ t: 'Torneos', s: t.sets || t.ban
        ? `elegido en ${P(t.pick)} y baneado en ${P(t.ban)} de ${N(T.sets)} mapas de ${tLevel === 'mapa' ? 'este mapa' : 'este modo'}` + (t.n ? ` · ${P(t.w / t.n)} de victorias en ${N(t.n)} partidas pro` : '')
        : `no se ha jugado en ${tLevel === 'mapa' ? 'este mapa' : 'este modo'} en torneos recientes`, v: e.tour });
      const ex = T.ex && T.ex[id] && T.ex[id][0];
      if (ex) L.push({ t: 'Ejemplo pro', s: `${ex.team} lo jugó con ${ex.mates.map(nice).join(' y ')} contra ${ex.rival} en ${ex.map} (${ex.tour}, ${new Date(ex.date).toLocaleDateString('es-ES')}): ${ex.score}` });
    }
    for (const y of e.Y) {
      const r = M.vsRaw(id, y); const v = M.counter(id, y);
      if (r && r.n >= 20 && Math.abs(v) >= 0.8) L.push({ t: v > 0 ? 'Le gana' : 'Le cuesta', s: `contra ${nice(y)}: ${P(r.wr)} en ${N(r.n)} partidas (${v > 0 ? '+' : ''}${v.toFixed(1)} sobre lo esperado)`, v });
    }
    for (const x of e.X) {
      const r = M.synRaw(id, x); const v = M.synergy(id, x);
      if (r && r.n >= 20 && Math.abs(v) >= 0.8) L.push({ t: v > 0 ? 'Combina' : 'Combina mal', s: `con ${nice(x)}: ${P(r.wr)} juntos en ${N(r.n)} partidas (${v > 0 ? '+' : ''}${v.toFixed(1)})`, v });
    }
    for (const th of e.threats) {
      const r = M.vsRaw(th.id, id);
      L.push({ t: 'Riesgo', s: `aún pueden cogerle ${nice(th.id)}` + (r && r.n >= 20 ? `, que le gana ${P(r.wr)} en ${N(r.n)} partidas` : '') + ' (por eso resta puntos)', v: -th.v * 0.55 });
    }
    // Posición en el draft
    {
      const fl = M.firstLast(id, e.pool || allIds), worst = fl.ex[0];
      const vsW = worst && M.vsRaw(worst.id, id);
      L.push({ t: 'Posición', s: `ahora es ${M.posName(e.at)}. Estimado: de first pick ≈ ${fl.first.toFixed(1)}% · de last pick ≈ ${fl.last.toFixed(1)}%` + (worst && worst.v >= 1 ? ` · su peor counter disponible es ${nice(worst.id)}` + (vsW && vsW.n >= 20 ? ` (le gana ${P(vsW.wr)} en ${N(vsW.n)} partidas)` : '') : ' · casi nadie le countera: buen blind pick') });
      const d = M.slot(id);
      if (d && d.all[1] >= 6) {
        const nm = ['1.ª selección', '2.ª-5.ª', 'última'];
        L.push({ t: 'Posición en torneos', s: d.g.map((x, k) => x.n ? `${nm[k]}: ${P(x.wr)} en ${N(x.n)} partidas (${x.times} veces)` : `${nm[k]}: nunca`).join(' · ') + (st.slotMaps ? ` · de ${N(st.slotMaps)} mapas con first pick conocido` : ''), v: Math.abs(e.pos) >= 0.05 ? e.pos : undefined });
      }
    }
    if (e.unc > 0.5) L.push({ t: 'Pocos datos', s: `solo ${N(e.n)} partidas Masters/Pro en este mapa: la cifra aún puede cambiar (−${e.unc.toFixed(1)}). Con la recogida 24/7 se corrige sola.`, v: -e.unc });
    if (e.deny > 0.5) L.push({ t: 'Negar', s: `también sería muy bueno para el rival: cogerlo se lo quita (+${e.deny.toFixed(1)})`, v: e.deny });
    if (e.comp < 0) L.push({ t: 'Líneas', s: `ya tenéis ${role(names[id]).lane === 'm' ? 'otro brawler de medio' : 'dos de lateral'}; encaja peor (${e.comp.toFixed(1)})`, v: e.comp });
    const r = role(names[id]);
    L.push({ t: 'Rol', s: `${CLS[r.c][0]} · ${r.lane === 'm' ? 'línea media' : r.lane === 's' ? 'lateral' : 'medio o lateral'}` });
    return L;
  };

  // Bans según quién tiene first pick. Todo en % de victorias estimado para el rival:
  //  - El rival tiene first pick: se banea lo que más gana cogido a ciegas (WR en el mapa − lo que se le puede counterear).
  //  - Nosotros tenemos first pick (el rival tiene last pick): se banea lo que más castiga a lo que vamos a coger
  //    (WR en el mapa + sus mejores enfrentamientos contra los brawlers más fuertes del mapa).
  M.banList = (pool, weFirst) => {
    const likely = [...pool].sort((a, b) => M.ranked(b) - M.ranked(a)).slice(0, 12);
    return pool.map(id => {
      const t = M.tour(id), base = wrC(id) * 100 + pop(id);
      let est, why;
      if (!weFirst) {
        const fl = M.firstLast(id, pool);
        est = fl.first; why = { kind: 'first', ex: fl.ex.filter(x => x.v >= 1).slice(0, 2) };
      } else {
        const hits = likely.filter(z => z !== id).map(z => ({ id: z, v: M.counter(id, z) })).sort((a, b) => b.v - a.v).slice(0, 2);
        est = base + hits.reduce((a, h) => a + Math.max(0, h.v), 0) / 3 + M.pos(id, 5);
        why = { kind: 'last', ex: hits.filter(h => h.v >= 1) };
      }
      // los pros también lo banean: pequeño extra (máx. +3 si lo banean en todos los mapas)
      return { id, est, base, why, s: est + t.ban * 3 };
    }).sort((a, b) => b.s - a.s);
  };

  M.lanes = list => {
    if (list.length < 3) return null;
    const L = ['Lateral izq.', 'Medio', 'Lateral der.'];
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    let best = null;
    for (const p of perms) {
      let f = 0;
      p.forEach((ln, i) => { const l = role(names[list[i]]).lane; f += ln === 1 ? { m: 2, f: 1, s: -1 }[l] : { s: 2, f: 1, m: -1 }[l]; });
      if (!best || f > best.f) best = { f, p };
    }
    return best.p.map(i => L[i]);
  };
  return M;
}
