// Modelo de draft con datos reales:
//  - Ranked Masters y Pro (API oficial): winrate por mapa, enfrentamientos y sinergias.
//  - Torneos (Liquipedia: World Finals, Monthly Finals, LCQ, Brawl Cup): pick, ban y winrate pro por mapa.
// Puntos = puntos de winrate (+3 ≈ 53 %). Con pocos datos, cada media se acerca a la del nivel de arriba
// (mapa → modo → global) para que un brawler con 5 partidas no salga primero por suerte.
import { role, CLS } from './roles.js';
import { tr, loc } from './i18n.js';
import { fmLogit } from '../server/fm.mjs';

const K_MAP = 150, K_MODE = 40, K_GLOBAL = 20, K_PAIR = 80, K_MAPPAIR = 40, K_ARCH = 300, K_T = 12, CAP = 6;
const clamp = v => Math.max(-CAP, Math.min(CAP, v));
const P = x => (x * 100).toFixed(1) + '%';
const N = n => Math.round(n).toLocaleString(loc());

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
    // Enfrentamientos y sinergias: primero los de ESTE mapa; con pocas partidas en el mapa se completan con los de todos los mapas.
    vsRawG(a, b) { const e = st.vs[key(a, b)]; if (!e) return null; let [w, n] = e; if (a > b) w = n - w; return { w, n, wr: w / n, map: false }; },
    vsRawM(a, b) { const e = (st.vsM || {})[key(a, b)]; if (!e) return null; let [w, n] = e; if (a > b) w = n - w; return { w, n, wr: w / n, map: true }; },
    vsRaw(a, b) { const m = M.vsRawM(a, b); return m && m.n >= 20 ? m : M.vsRawG(a, b); },
    synRawG(a, b) { const e = st.syn[key(a, b)]; return e ? { w: e[0], n: e[1], wr: e[0] / e[1], map: false } : null; },
    synRawM(a, b) { const e = (st.synM || {})[key(a, b)]; return e ? { w: e[0], n: e[1], wr: e[0] / e[1], map: true } : null; },
    synRaw(a, b) { const m = M.synRawM(a, b); return m && m.n >= 20 ? m : M.synRawG(a, b); },
    counter(a, b) {
      const k = a + '>' + b;
      if (cache.has(k)) return cache.get(k);
      const exp = Math.min(0.9, Math.max(0.1, 0.5 + (gwr(a) - gwr(b))));
      const g = M.vsRawG(a, b), m = M.vsRawM(a, b);
      const gr = g ? (g.w + K_PAIR * exp) / (g.n + K_PAIR) : exp;
      const r = m ? (m.w + K_MAPPAIR * gr) / (m.n + K_MAPPAIR) : gr;
      const v = g || m ? clamp((r - exp) * 100) : 0;
      cache.set(k, v); return v;
    },
    synergy(a, b) {
      const k = a + '+' + b;
      if (cache.has(k)) return cache.get(k);
      const exp = Math.min(0.9, Math.max(0.1, gwr(a) + gwr(b) - 0.5));
      const g = M.synRawG(a, b), m = M.synRawM(a, b);
      const gr = g ? (g.w + K_PAIR * exp) / (g.n + K_PAIR) : exp;
      const r = m ? (m.w + K_MAPPAIR * gr) / (m.n + K_MAPPAIR) : gr;
      const v = g || m ? clamp((r - exp) * 100) : 0;
      cache.set(k, v); return v;
    },
  };

  // ---------- Tipos de compo ----------
  // Clase de cada brawler (oficial). Un tipo de compo son las 3 clases ordenadas, p. ej. "as-sn-sp".
  const cls = id => role(names[id]).c;
  const archKey = ids => ids.map(cls).sort().join('-');
  // Cuánto gana un tipo de compo en este mapa POR ENCIMA de lo que darían sus brawlers sueltos (puntos de WR).
  // Con pocas partidas en el mapa se apoya en el mismo tipo en todo el modo.
  const archOf = k => {
    const m = (st.arch || {})[k] || [0, 0, 0], md = (st.archMode || {})[k] || [0, 0, 0];
    const prior = md[0] / (md[1] + K_ARCH);
    return { v: Math.max(-6, Math.min(6, (m[0] + K_ARCH * prior) / (m[1] + K_ARCH) * 100)), n: m[1], wins: m[2], nMode: md[1] };
  };
  // Con 1 o 2 brawlers: media de los tipos de compo que los contienen, según lo que se juega en el mapa.
  const archMemo = new Map();
  const archPartial = ids => {
    if (ids.length >= 3) return archOf(archKey(ids)).v;
    if (!ids.length) return 0;
    const mk = archKey(ids); if (archMemo.has(mk)) return archMemo.get(mk);
    const need = ids.map(cls); let s = 0, n = 0;
    for (const [k, e] of Object.entries(st.arch || {})) {
      const have = k.split('-');
      if (!need.every(c => { const i = have.indexOf(c); if (i < 0) return false; have.splice(i, 1); return true; })) continue;
      s += archOf(k).v * e[1]; n += e[1];
    }
    const out = n ? (s / n) * Math.min(1, n / 200) * 0.5 : 0;
    archMemo.set(mk, out); return out;
  };
  M.archOf = archOf; M.archKey = archKey;
  M.archList = () => Object.entries(st.arch || {}).filter(([, e]) => e[1] >= 60)
    .map(([k, e]) => ({ k, ...archOf(k), wr: e[2] / e[1] })).sort((a, b) => b.v - a.v);

  // Posición en el draft 1-2-2-1: 0 = 1.ª selección, 1 = de la 2.ª a la 5.ª, 2 = última (6.ª).
  const G = i => (i === 0 ? 0 : i === 5 ? 2 : 1);
  M.posName = i => (i === 0 ? 'first pick' : i === 5 ? 'last pick' : tr(`selección ${i + 1}.ª (doble)`, `pick ${i + 1} (double)`));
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

  // ---------- Valor de una compo entera (como los modelos de draft de LoL: equipos completos, no picks sueltos) ----------
  // Todo en puntos de WR del equipo F contra E (50 + V ≈ % de victoria estimado):
  //   fuerza de cada brawler en el mapa (media) + enfrentamientos de todos contra todos + sinergias dentro del equipo
  //   + tipo de compo en este mapa + reparto de líneas. Funciona también con equipos a medias.
  const I = id => M.ranked(id) + M.tour(id).pts;
  const mean = (a, f) => (a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : 0);
  const synSum = F => { let s = 0; for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) s += M.synergy(F[i], F[j]); return s / 3; };
  // Pesos APRENDIDOS de partidas reales (no puestos a mano): estadísticas con el 70 % más antiguo de partidas
  // Masters/Pro, pesos ajustados con el 15 % siguiente y examen con el 15 % más nuevo (21.193 partidas nunca vistas).
  // Resultado del examen: solo fuerza 55,5 % de aciertos; esta combinación 56,0 % y mejor calibrada.
  // Las líneas por clase no mejoraban nada (peso 0): se usan solo para repartir líneas, no para puntuar.
  const FMM = st.fm && st.fm.ids ? st.fm : null;
  const W = FMM ? { ind: 0.38, vs: 0.14, syn: 0.03, arch: 0.25, fm: 0.40 } : { ind: 0.85, vs: 0.42, syn: 0.23, arch: 0.37, fm: 0 };
  // El modelo trae su escala calibrada en el examen (cal); los pesos se aprendieron con un modelo de escala ~0,75.
  if (FMM && FMM.cal) W.fm = 0.4 * Math.min(1.5, FMM.cal / 0.75);
  M.W = W; M.hasFM = !!FMM;
  const fmIx = FMM ? new Map(FMM.ids.map((x, i) => [x, i])) : null;
  // Enfrentamiento a contra b según el modelo entrenado (puntos de WR de equipo); funciona aunque haya pocas partidas de esa pareja
  M.fmPair = (a, b) => {
    if (!FMM) return 0;
    const i = fmIx.get(a), j = fmIx.get(b); if (i == null || j == null) return 0;
    let v = 0; for (let f = 0; f < FMM.k; f++) v += FMM.P[i][f] * FMM.Q[j][f] - FMM.P[j][f] * FMM.Q[i][f];
    return v * 25;
  };
  M.fmSyn = (a, b) => {
    if (!FMM) return 0;
    const i = fmIx.get(a), j = fmIx.get(b); if (i == null || j == null) return 0;
    let v = 0; for (let f = 0; f < FMM.k; f++) v += FMM.S[i][f] * FMM.S[j][f];
    return v * 25;
  };
  // Lo que un brawler a le hace a b en el % de victoria del equipo, con los pesos aprendidos
  M.duel = (a, b) => W.vs * M.counter(a, b) / 3 + W.fm * M.fmPair(a, b);
  M.parts = (F, E) => {
    let vs = 0; for (const x of F) for (const y of E) vs += M.counter(x, y);
    return {
      ind: W.ind * (mean(F, I) - mean(E, I)), vs: W.vs * vs / 3, syn: W.syn * (synSum(F) - synSum(E)),
      arch: W.arch * (archPartial(F) - archPartial(E)), fm: FMM ? W.fm * 25 * fmLogit(FMM, F, E, st.map, st.mode) : 0,
      lane: lanePen(F) - lanePen(E), // solo informativo
    };
  };
  M.teamV = (F, E) => { const p = M.parts(F, E); return p.ind + p.vs + p.syn + p.arch + p.fm; };

  // Simula el resto del draft en su orden (1-2-2-1): en cada turno ese equipo coge lo que más sube SU compo
  // contra la del otro. Así una elección se juzga por la compo final y por la respuesta del rival, no sola.
  const SHORT = 18;
  const rollout = (order, from, A0, B0, pool0) => {
    const A = [...A0], B = [...B0], picked = new Set([...A, ...B]);
    const pool = pool0.filter(z => !picked.has(z));
    const short = [...pool].sort((a, b) => I(b) - I(a)).slice(0, SHORT);
    const steps = [];
    for (let i = from; i < order.length; i++) {
      const mine = order[i] === 'A', F = mine ? A : B, E = mine ? B : A;
      if (F.length >= 3) continue;
      let best = null;
      // candidatos: los más fuertes del mapa + los que mejor castigan al otro equipo ahora mismo
      const cands = new Set(short);
      for (const z of [...pool].sort((a, b) => E.reduce((s, y) => s + M.duel(b, y), 0) - E.reduce((s, y) => s + M.duel(a, y), 0)).slice(0, 8)) cands.add(z);
      for (const z of cands) {
        if (picked.has(z)) continue;
        const v = M.teamV([...F, z], E);
        if (!best || v > best.v) best = { z, v };
      }
      if (!best) break;
      F.push(best.z); picked.add(best.z); steps.push({ side: order[i], id: best.z });
    }
    return { A, B, steps };
  };
  M.rollout = rollout;

  // ---------- Monte Carlo del resto del draft (respuesta del rival como distribución, no un solo pick) ----------
  // En cada turno del rival se sortea su elección entre los candidatos con probabilidad ∝ prior × verosimilitud:
  //   prior        = cuánto se elige ese brawler en este mapa (pick rate: lo que la gente realmente coge)
  //   verosimilitud = exp(lo que sube SU compo contra la nuestra / TAU): cuanto mejor le viene, más probable
  // Es un posterior bayesiano sobre sus picks. Nuestros turnos siguientes se juegan con la mejor respuesta.
  // Se repite S veces y se promedia la compo final: así un pick se juzga por lo que deja al rival, no solo por lo que hace.
  const TAU = 1.2, BETA = 0.6;
  const rng = seed => { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  const pickPrior = z => Math.log(Math.max(0.002, M.pickRate(z)));
  const candsFor = (pool, picked, E) => {
    const free = pool.filter(z => !picked.has(z));
    const c = new Set([...free].sort((a, b) => I(b) - I(a)).slice(0, SHORT));
    for (const z of [...free].sort((a, b) => E.reduce((s, y) => s + M.duel(b, y), 0) - E.reduce((s, y) => s + M.duel(a, y), 0)).slice(0, 8)) c.add(z);
    return [...c];
  };
  const mc = (order, from, A0, B0, pool, S, seed) => {
    const R = rng(seed);
    const out = { v: 0, vals: [], their: new Map(), lastHit: 0, lastIds: new Map(), lastN: 0 };
    // turno en el que el rival hace su último pick (si queda alguno)
    let lastB = -1; for (let i = from; i < order.length; i++) if (order[i] === 'B') lastB = i;
    for (let s = 0; s < S; s++) {
      const A = [...A0], B = [...B0], picked = new Set([...A, ...B]);
      for (let i = from; i < order.length; i++) {
        const mine = order[i] === 'A', F = mine ? A : B, E = mine ? B : A;
        if (F.length >= 3) continue;
        const cs = candsFor(pool, picked, E);
        if (!cs.length) break;
        let z;
        if (mine) { let bv = -1e9; for (const c of cs) { const v = M.teamV([...F, c], E); if (v > bv) { bv = v; z = c; } } }
        else {
          const u = cs.map(c => M.teamV([...F, c], E) / TAU + BETA * pickPrior(c)), mx = Math.max(...u);
          const p = u.map(x => Math.exp(x - mx)), tot = p.reduce((a, b) => a + b, 0);
          let r = R() * tot, k = 0; while (k < p.length - 1 && (r -= p[k]) > 0) k++;
          z = cs[k];
          out.their.set(z, (out.their.get(z) || 0) + 1);
          if (i === lastB) { // valor de su last pick contra nuestra compo (lo que nos castiga)
            const hit = A.reduce((a, x) => a + M.duel(z, x), 0);
            out.lastHit += hit; out.lastN++; out.lastIds.set(z, (out.lastIds.get(z) || 0) + 1);
          }
        }
        F.push(z); picked.add(z);
      }
      const v = M.teamV(A, B); out.v += v; out.vals.push(v);
      if (s === 0) { out.A = A; out.B = B; }
    }
    out.v /= S;
    const sd = Math.sqrt(out.vals.reduce((a, x) => a + (x - out.v) ** 2, 0) / S);
    return { v: out.v, sd, A: out.A, B: out.B,
      their: [...out.their.entries()].map(([id, c]) => ({ id, p: c / S })).sort((a, b) => b.p - a.p),
      last: out.lastN ? { hit: out.lastHit / out.lastN, ids: [...out.lastIds.entries()].map(([id, c]) => ({ id, p: c / out.lastN })).sort((a, b) => b.p - a.p) } : null };
  };
  M.mc = mc;

  // Barómetros de un pick (o pareja) para nuestra compo X contra Y:
  //   cover  → a cada brawler que YA tiene el rival, cuánto lo castiga nuestra compo (suma de duelos)
  //   last   → lo que su último pick puede hacernos (media en el Monte Carlo) y quién suele ser
  //   open   → el mejor castigo que queda libre contra nuestra compo ahora mismo (el "last pick regalado")
  M.barometers = (mine, X, Y, pool, sim) => {
    const F = [...X, ...mine], picked = new Set([...F, ...Y]);
    const cover = Y.map(y => ({ id: y, v: F.reduce((a, x) => a + M.duel(x, y), 0) }));
    const free = pool.filter(z => !picked.has(z));
    let open = null;
    for (const z of free) { const v = F.reduce((a, x) => a + M.duel(z, x), 0); if (!open || v > open.v) open = { id: z, v }; }
    return { cover, open, last: sim?.last || null };
  };
  // Preselección rápida (compo actual + el candidato) y simulación completa de los 24 mejores
  // y Monte Carlo (S simulaciones) a los 8 mejores de la simulación rápida
  M.best = (X, Y, order, at, pool, k = 24, S = 24) => {
    const quick = pool.map(c => ({ c, q: M.teamV([...X, c], Y) })).sort((a, b) => b.q - a.q).slice(0, k)
      .map(o => M.evalPick(o.c, X, Y, order, at, pool)).sort((a, b) => b.s - a.s);
    const deep = quick.slice(0, 8).map(e => M.evalPick(e.id, X, Y, order, at, pool, [], S)).sort((a, b) => b.s - a.s);
    return [...deep, ...quick.slice(8)];
  };

  // Valor de elegir c (o la pareja cs) para el equipo X contra Y en la posición at del draft.
  // order: orden del draft desde el punto de vista de X ('A' = X).
  M.evalPick = (c, X, Y, order, at, pool, also = [], S = 0) => {
    const mine = [c, ...also];
    const sim = rollout(order, at + mine.length, [...X, ...mine], Y, pool);
    // con S > 0, el valor es la media de S drafts simulados (Monte Carlo); la compo que se enseña es la más probable
    const car = S ? mc(order, at + mine.length, [...X, ...mine], Y, pool, S, c * 7919 + (also[0] || 0)) : null;
    const F = sim.A, E = sim.B, p = M.parts(F, E);
    const pos = M.pos(c, at);
    const v = (car ? car.v : p.ind + p.vs + p.syn + p.arch + p.fm) + pos;
    const bar = M.barometers(mine, X, Y, pool, car);
    // Confianza: para ORDENAR, un brawler poco jugado en este mapa resta hasta 3 puntos (0 desde ~400 partidas).
    // El % que se enseña no lleva este descuento.
    const conf = mine.reduce((a, x) => a + 3 * (1 - Math.min(1, Math.sqrt(M.n(x) / 400))), 0);
    const s = v - conf;
    // lo que aporta c ahora mismo contra lo que ya hay (para la explicación)
    const reasons = [];
    for (const y of Y) { const v = M.duel(c, y); if (Math.abs(v) >= 0.4) reasons.push({ k: v > 0 ? 'gana' : 'pierde', v, id: y }); }
    for (const x of X) { const v = M.synergy(c, x); if (v >= 1) reasons.push({ k: 'syn', v, id: x }); }
    // respuesta del rival en la simulación: qué brawler suyo hace más daño a nuestra compo
    const theirs = sim.steps.filter(t => t.side === 'B').map(t => ({ id: t.id, hits: F.map(x => ({ id: x, v: M.duel(t.id, x) })).filter(h => h.v >= 0.4).sort((a, b) => b.v - a.v) }));
    const threats = theirs.filter(t => t.hits.length).sort((a, b) => b.hits.reduce((s, h) => s + h.v, 0) - a.hits.reduce((s, h) => s + h.v, 0));
    const n = M.n(c);
    return {
      id: c, also, s, v, conf, est: Math.max(20, Math.min(80, 50 + v)), ...p, pos, at, n, mc: car ? { S, sd: car.sd, their: car.their.slice(0, 4), last: car.last } : null, bar,
      ranked: M.ranked(c), tour: M.tour(c).pts, unc: n < 150 ? 1 : 0,
      F, E, ours: sim.steps.filter(t => t.side === 'A').map(t => t.id), theirs, threats, reasons, X, Y, pool,
    };
  };

  // Compos que han jugado los pros en este mapa/modo con al menos 2 de estos brawlers
  const proComp = F => {
    if (!T || !T.comps) return null;
    let best = null;
    for (const [k, c] of Object.entries(T.comps)) {
      const ids = k.split('-').map(Number), same = ids.filter(x => F.includes(x)).length;
      if (same < 2) continue;
      const sc = same * 100 + c[2];
      if (!best || sc > best.sc) best = { sc, ids, c, same };
    }
    if (!best) return null;
    const where = tLevel === 'mapa' ? tr('este mapa', 'this map') : tr('este modo', 'this mode');
    return tr(`${best.same === 3 ? 'esta misma compo' : best.ids.map(nice).join(' + ')} se ha jugado ${best.c[2]} ${best.c[2] === 1 ? 'vez' : 'veces'} en torneos (${where}): ${best.c[3]} sets ganados, ${best.c[0]}-${best.c[1]} en partidas`,
      `${best.same === 3 ? 'this exact comp' : best.ids.map(nice).join(' + ')} was played ${best.c[2]} ${best.c[2] === 1 ? 'time' : 'times'} in tournaments (${where}): ${best.c[3]} sets won, ${best.c[0]}-${best.c[1]} in games`);
  };
  M.proComp = proComp;

  // Nombre de la fuente de datos según el modo (competitivo o ranked)
  const SRC = () => (st.src === 'ranked' ? tr('Competitivo + Ranked Masters III+', 'Competitive + Ranked Masters III+') : tr('Competitivo (torneos + scrims, Ranked de respaldo)', 'Competitive (tournaments + scrims, Ranked as backup)'));
  M.srcName = SRC;
  const clsName = k => k.split('-').map(c => (CLS[c] ? CLS[c][0] : '?')).join(' + ');

  // Justificación en frases, con los números que la respaldan.
  M.explain = (e, mapName, allIds) => {
    const id = e.id, L = [];
    const rankPos = [...allIds].sort((a, b) => M.ranked(b) - M.ranked(a)).indexOf(id) + 1;
    const n = M.n(id), [wp, np] = get(st.bPro, id);
    L.push({ t: SRC(), s: n
      ? tr(`${P(get(st.b, id)[0] / n)} de victorias en ${N(n)} partidas (ponderadas) en ${mapName}`, `${P(get(st.b, id)[0] / n)} wins in ${N(n)} (weighted) games on ${mapName}`)
        + (np >= 30 ? tr(` (solo lo más alto: ${P(wp / np)} en ${N(np)})`, ` (top level only: ${P(wp / np)} in ${N(np)})`) : '')
        + tr(` · aparece en ${P(M.pickRate(id))} de las partidas · nº ${rankPos} del mapa contando cuánto se juega (WR seguro ${P(wrC(id))})`, ` · in ${P(M.pickRate(id))} of games · #${rankPos} on the map counting how much it is played (safe WR ${P(wrC(id))})`)
      : tr('sin partidas en este mapa todavía; cuenta como 50 %', 'no games on this map yet; counts as 50%'), v: e.ranked });
    const t = M.tour(id);
    if (T && T.sets) {
      const where = tLevel === 'mapa' ? tr('este mapa', 'this map') : tr('este modo', 'this mode');
      L.push({ t: tr('Torneos', 'Tournaments'), s: t.sets || t.ban
        ? tr(`elegido en ${P(t.pick)} y baneado en ${P(t.ban)} de ${N(T.sets)} mapas de ${where}`, `picked in ${P(t.pick)} and banned in ${P(t.ban)} of ${N(T.sets)} maps of ${where}`) + (t.n ? tr(` · ${P(t.w / t.n)} de victorias en ${N(t.n)} partidas pro`, ` · ${P(t.w / t.n)} wins in ${N(t.n)} pro games`) : '')
        : tr(`no se ha jugado en ${where} en torneos recientes`, `not played on ${where} in recent tournaments`), v: e.tour });
      const ex = T.ex && T.ex[id] && T.ex[id][0];
      if (ex) L.push({ t: tr('Ejemplo pro', 'Pro example'), s: tr(`${ex.team} lo jugó con ${ex.mates.map(nice).join(' y ')} contra ${ex.rival} en ${ex.map} (${ex.tour}, ${new Date(ex.date).toLocaleDateString(loc())}): ${ex.score}`, `${ex.team} played it with ${ex.mates.map(nice).join(' and ')} against ${ex.rival} on ${ex.map} (${ex.tour}, ${new Date(ex.date).toLocaleDateString(loc())}): ${ex.score}`) });
    }
    for (const y of e.Y) {
      // dato directo de la pareja (si hay partidas) + lo que dice el modelo entrenado, que también ve counters con pocas partidas
      const r = M.vsRaw(id, y), v = M.duel(id, y), fmv = M.fmPair(id, y);
      if (Math.abs(v) >= 0.3) L.push({ t: v > 0 ? tr('Le gana', 'Beats') : tr('Le cuesta', 'Struggles vs'), s: tr(`contra ${nice(y)}: `, `vs ${nice(y)}: `)
        + (r && r.n >= 20 ? tr(`${P(r.wr)} en ${N(r.n)} partidas${r.map ? ' en este mapa' : ''}`, `${P(r.wr)} in ${N(r.n)} games${r.map ? ' on this map' : ''}`) : tr('pocas partidas directas', 'few direct games'))
        + (M.hasFM ? tr(` · el modelo entrenado le da ${fmv >= 0 ? '+' : ''}${fmv.toFixed(1)} puntos`, ` · trained model gives ${fmv >= 0 ? '+' : ''}${fmv.toFixed(1)} points`) : '')
        + tr(` (aporta ${v >= 0 ? '+' : ''}${v.toFixed(1)} al % del equipo)`, ` (adds ${v >= 0 ? '+' : ''}${v.toFixed(1)} to team win %)`), v });
    }
    for (const x of e.X) {
      const r = M.synRaw(id, x); const v = M.synergy(id, x);
      if (r && r.n >= 20 && Math.abs(v) >= 0.8) L.push({ t: v > 0 ? tr('Combina', 'Synergy') : tr('Combina mal', 'Anti-synergy'), s: tr(`con ${nice(x)}: ${P(r.wr)} juntos en ${N(r.n)} partidas (${v > 0 ? '+' : ''}${v.toFixed(1)})`, `with ${nice(x)}: ${P(r.wr)} together in ${N(r.n)} games (${v > 0 ? '+' : ''}${v.toFixed(1)})`), v });
    }
    // La compo entera: lo que se busca con este pick y cómo respondería el rival
    {
      const F = e.F, k = archKey(F), ar = archOf(k);
      L.unshift({ t: tr('Compo objetivo', 'Target comp'), s: F.map(nice).join(' + ') + (e.E.length ? tr(` contra ${e.E.map(nice).join(' + ')} (lo más probable que cojan)`, ` vs ${e.E.map(nice).join(' + ')} (their most likely picks)`) : '') + tr(` · ≈${e.est.toFixed(1)} % de victoria estimado`, ` · ≈${e.est.toFixed(1)}% estimated win`), v: e.s });
      L.push({ t: tr('Tipo de compo', 'Comp type'), s: ar.n >= 15
        ? tr(`${clsName(k)}: en este mapa gana ${P(ar.wins / ar.n)} en ${N(ar.n)} partidas, ${ar.v >= 0 ? '+' : ''}${ar.v.toFixed(1)} sobre lo que darían sus brawlers sueltos`, `${clsName(k)}: wins ${P(ar.wins / ar.n)} in ${N(ar.n)} games on this map, ${ar.v >= 0 ? '+' : ''}${ar.v.toFixed(1)} over its brawlers on their own`)
        : tr(`${clsName(k)}: casi no se juega en este mapa (${N(ar.n)} partidas)`, `${clsName(k)}: barely played on this map (${N(ar.n)} games)`) + (ar.nMode ? tr(`; en el modo, ${N(ar.nMode)} partidas`, `; in the mode, ${N(ar.nMode)} games`) : ''), v: ar.v });
      if (e.E.length === 3) { const ke = archKey(e.E), ae = archOf(ke); L.push({ t: tr('Su tipo de compo', 'Their comp type'), s: clsName(ke) + (ae.n >= 15 ? tr(`: ${P(ae.wins / ae.n)} en ${N(ae.n)} partidas en este mapa`, `: ${P(ae.wins / ae.n)} in ${N(ae.n)} games on this map`) : tr(': casi no se juega aquí', ': barely played here')), v: -ae.v }); }
      const pro = proComp(F);
      if (pro) L.push({ t: tr('Compo pro', 'Pro comp'), s: pro });
    }
    for (const th of e.threats.slice(0, 2)) {
      L.push({ t: tr('Respuesta del rival', 'Their answer'), s: tr(`si cogen ${nice(th.id)}: `, `if they pick ${nice(th.id)}: `) + th.hits.map(h => { const r = M.vsRaw(th.id, h.id); return tr(`gana a ${nice(h.id)}`, `beats ${nice(h.id)}`) + (r && r.n >= 20 ? ` (${P(r.wr)} ${tr('en', 'in')} ${N(r.n)}${r.map ? tr(' en este mapa', ' on this map') : ''})` : ''); }).join(', ') + tr('. Ya está descontado en la nota.', '. Already included in the score.') });
    }
    if (!e.threats.length && e.theirs.length) L.push({ t: tr('Respuesta del rival', 'Their answer'), s: tr('ninguno de los que pueden coger castiga claramente a esta compo.', 'none of their options clearly punishes this comp.') });
    // Barómetros: a quién cubrimos, qué hueco dejamos y qué hace su último pick en el Monte Carlo
    if (e.bar) {
      const cov = e.bar.cover.filter(c => Math.abs(c.v) >= 0.3);
      if (cov.length) L.push({ t: tr('Cubre', 'Covers'), s: cov.map(c => `${c.v > 0 ? tr('castiga a', 'punishes') : tr('sufre contra', 'suffers vs')} ${nice(c.id)} (${c.v > 0 ? '+' : ''}${c.v.toFixed(1)})`).join(' · '), v: cov.reduce((a, c) => a + c.v, 0) });
      if (e.bar.open && e.bar.open.v >= 1) L.push({ t: tr('Hueco que dejáis', 'Gap you leave'), s: tr(`el castigo más fuerte que queda libre contra vuestra compo es ${nice(e.bar.open.id)} (−${e.bar.open.v.toFixed(1)}): si podéis, banéalo o cogedlo vosotros`, `the strongest punish still open against your comp is ${nice(e.bar.open.id)} (−${e.bar.open.v.toFixed(1)}): ban it or take it yourselves`), v: -e.bar.open.v });
    }
    if (e.mc) L.push({ t: 'Monte Carlo', s: tr(`${e.mc.S} drafts simulados (el rival elige según lo que más se juega aquí y lo que mejor le viene): ≈${e.est.toFixed(1)} % ± ${e.mc.sd.toFixed(1)}. Lo que suele coger: `, `${e.mc.S} simulated drafts (the rival picks by what is played here and what suits them best): ≈${e.est.toFixed(1)}% ± ${e.mc.sd.toFixed(1)}. Their usual picks: `)
      + e.mc.their.map(o => `${nice(o.id)} ${Math.round(o.p * 100)} %`).join(', ')
      + (e.mc.last ? tr(`. Su último pick: `, `. Their last pick: `) + e.mc.last.ids.slice(0, 3).map(o => `${nice(o.id)} ${Math.round(o.p * 100)} %`).join(', ') + tr(`; os quita ≈${Math.max(0, e.mc.last.hit).toFixed(1)}`, `; costs you ≈${Math.max(0, e.mc.last.hit).toFixed(1)}`) : tr('. Después de este no le queda pick: nadie os puede responder', '. No picks left for them after this: nobody can answer you')) });
    // Posición en el draft
    {
      const fl = M.firstLast(id, e.pool || allIds), worst = fl.ex[0];
      const vsW = worst && M.vsRaw(worst.id, id);
      L.push({ t: tr('Posición', 'Position'), s: tr(`ahora es ${M.posName(e.at)}. Estimado: de first pick ≈ ${fl.first.toFixed(1)}% · de last pick ≈ ${fl.last.toFixed(1)}%`, `now it is ${M.posName(e.at)}. Estimate: as first pick ≈ ${fl.first.toFixed(1)}% · as last pick ≈ ${fl.last.toFixed(1)}%`)
        + (worst && worst.v >= 1 ? tr(` · su peor counter disponible es ${nice(worst.id)}`, ` · its worst available counter is ${nice(worst.id)}`) + (vsW && vsW.n >= 20 ? tr(` (le gana ${P(vsW.wr)} en ${N(vsW.n)} partidas)`, ` (beats it ${P(vsW.wr)} in ${N(vsW.n)} games)`) : '') : tr(' · casi nadie le countera: buen blind pick', ' · hardly anything counters it: good blind pick')) });
      const d = M.slot(id);
      if (d && d.all[1] >= 6) {
        const nm = [tr('1.ª selección', '1st pick'), tr('2.ª-5.ª', '2nd-5th'), tr('última', 'last')];
        L.push({ t: tr('Posición en torneos', 'Tournament position'), s: d.g.map((x, k) => x.n ? tr(`${nm[k]}: ${P(x.wr)} en ${N(x.n)} partidas (${x.times} veces)`, `${nm[k]}: ${P(x.wr)} in ${N(x.n)} games (${x.times} times)`) : tr(`${nm[k]}: nunca`, `${nm[k]}: never`)).join(' · ') + (st.slotMaps ? tr(` · de ${N(st.slotMaps)} mapas con first pick conocido`, ` · from ${N(st.slotMaps)} maps with known first pick`) : ''), v: Math.abs(e.pos) >= 0.05 ? e.pos : undefined });
      }
    }
    if (e.conf > 0.1) L.push({ t: tr('Pocos datos', 'Little data'), s: tr(`solo ${N(e.n)} partidas en este mapa: para ordenar se le resta ${e.conf.toFixed(1)} por la poca confianza (el % no lo lleva). Con la recogida 24/7 se corrige sola.`, `only ${N(e.n)} games on this map: ${e.conf.toFixed(1)} is subtracted for ranking because of low confidence (not in the %). The 24/7 collection fixes it over time.`), v: -e.conf });
    { const ln = M.lanes(e.F); if (ln) L.push({ t: tr('Líneas', 'Lanes'), s: e.F.map((x, i) => `${nice(x)} ${ln[i].toLowerCase()}`).join(' · ') + (e.lane < 0 ? tr(` (reparto forzado: ${e.lane.toFixed(1)})`, ` (forced split: ${e.lane.toFixed(1)})`) : ''), v: e.lane < 0 ? e.lane : undefined }); }
    const r = role(names[id]);
    L.push({ t: tr('Rol', 'Role'), s: `${CLS[r.c][0]} · ${r.lane === 'm' ? tr('línea media', 'mid lane') : r.lane === 's' ? tr('lateral', 'side lane') : tr('medio o lateral', 'mid or side')}` });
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
    const L = [tr('Lateral izq.', 'Left lane'), tr('Medio', 'Mid'), tr('Lateral der.', 'Right lane')];
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    let best = null;
    for (const p of perms) {
      let f = 0;
      p.forEach((ln, i) => { const l = role(names[list[i]]).lane; f += ln === 1 ? { m: 2, f: 1, s: -1 }[l] : { s: 2, f: 1, m: -1 }[l]; });
      if (!best || f > best.f) best = { f, p };
    }
    return best.p.map(i => L[i]);
  };
  // Igual, pero con el número de línea (0 izq., 1 medio, 2 der.) para emparejar líneas sin depender del idioma
  M.laneIdx = list => { const n = M.lanes(list); if (!n) return null; const L = M.lanes.names(); return n.map(x => L.indexOf(x)); };
  M.lanes.names = () => [tr('Lateral izq.', 'Left lane'), tr('Medio', 'Mid'), tr('Lateral der.', 'Right lane')];
  return M;
}
