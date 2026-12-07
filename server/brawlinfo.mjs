// Ficha técnica de cada brawler desde Liquipedia (CC BY-SA 3.0): vida, velocidad, ataque, súper, rasgo,
// gadgets, habilidades estelares, hipercarga y buffies, con sus números. Se descarga como mucho una vez al día.

const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Wikitexto → texto: enlaces, negritas, <br>, plantillas y referencias fuera
export function clean(s) {
  let t = String(s || '').replace(/<!--[\s\S]*?-->/g, '');
  t = t.replace(/<ref[^>]*\/>/g, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '');
  t = t.replace(/<br\s*\/?>/gi, ' · ');
  t = t.replace(/<[^>]+>/g, '');
  for (let k = 0; k < 3; k++) t = t.replace(/\{\{[^{}]*\}\}/g, '');
  t = t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  t = t.replace(/\[https?:\/\/\S+\s+([^\]]*)\]/g, '$1');
  t = t.replace(/'''?/g, '').replace(/&nbsp;/g, ' ');
  return t.replace(/\s*·\s*(·\s*)+/g, ' · ').replace(/^\s*·\s*|\s*·\s*$/g, '').replace(/\s+/g, ' ').trim();
}

// Contenido de cada {{Nombre ... }} respetando llaves anidadas
function blocks(text, open) {
  const out = []; let i = 0;
  while ((i = text.indexOf('{{' + open, i)) >= 0) {
    let d = 0, j = i;
    for (; j < text.length - 1; j++) {
      if (text[j] === '{' && text[j + 1] === '{') { d++; j++; } else if (text[j] === '}' && text[j + 1] === '}') { d--; j++; if (d === 0) break; }
    }
    out.push(text.slice(i + 2 + open.length, j - 1)); i = j + 1;
  }
  return out;
}

// Campos |clave=valor del primer nivel (sin partir por los | de enlaces o plantillas internas)
function fields(body) {
  const out = {}; let d = 0, cur = '';
  const parts = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i], n = body[i + 1];
    if ((c === '{' && n === '{') || (c === '[' && n === '[')) { d++; cur += c + n; i++; continue; }
    if ((c === '}' && n === '}') || (c === ']' && n === ']')) { d--; cur += c + n; i++; continue; }
    if (c === '|' && d === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur);
  for (const p of parts) {
    const k = p.indexOf('=');
    if (k < 0) continue;
    const key = p.slice(0, k).trim().toLowerCase(), v = clean(p.slice(k + 1));
    if (key && v) out[key] = v;
  }
  return out;
}

const SKIP = new Set(['image', 'name', 'description', 'impacts']);
function card(body) {
  const f = fields(body), stats = {};
  for (const [k, v] of Object.entries(f)) {
    if (SKIP.has(k) || /^(title|value)\d+$/.test(k)) continue;
    stats[k] = v.replace(/ seconds?\b/g, ' s');
  }
  // pares con nombre propio: |title1=Escudo |value1=20 %
  for (let i = 1; f['title' + i] || f['value' + i]; i++) if (f['title' + i] && f['value' + i]) stats[f['title' + i]] = f['value' + i].replace(/ seconds?\b/g, ' s');
  const c = { name: f.name || '', desc: f.description || '', stats };
  if (f.impacts) c.impacts = f.impacts;
  return c;
}

// Trozo de texto de una sección (=== Título ===) hasta la siguiente del mismo nivel o superior
function section(text, title) {
  const re = new RegExp('^(=+)\\s*' + title + '\\s*\\1\\s*$', 'm');
  const m = re.exec(text);
  if (!m) return '';
  const lvl = m[1].length, rest = text.slice(m.index + m[0].length);
  const end = new RegExp('^={2,' + lvl + '}[^=].*?={2,' + lvl + '}\\s*$', 'm').exec(rest);
  return end ? rest.slice(0, end.index) : rest;
}
const cards = s => [...blocks(s, 'SpellCard'), ...blocks(s, 'SuperCard'), ...blocks(s, 'GadgetCard'), ...blocks(s, 'TraitCard')].map(card).filter(c => c.name || c.desc);

const CLASSES = ['Damage Dealer', 'Tank', 'Marksman', 'Artillery', 'Controller', 'Support', 'Assassin'];
const clsOf = c => { const v = String(c || '').toLowerCase().replace(/supporter/, 'support').trim(); return CLASSES.find(x => x.toLowerCase() === v) || ''; };

export function parseBrawler(title, text) {
  const ib = blocks(text, 'Infobox brawler')[0];
  if (!ib) return null;
  const f = fields(ib);
  const num = v => { const m = String(v || '').replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? +m[0] : null; };
  const first = (...names) => { for (const n of names) { const s = section(text, n); if (s) return s; } return ''; };
  const one = s => cards(s)[0] || null;
  return {
    name: f.brawlername || title, page: title,
    rarity: f.rarity || '', cls: clsOf(f.class) || clsOf((text.match(/is an? \[\[([^\]|]+)/) || [])[1]), release: f.releasedate || '',
    hp: num(f.hp), hpTxt: f.hp || '', speed: num(f.movespeed), speedTxt: f.movespeed || '',
    attack: one(first('Main Attack', 'Primary Weapon')),
    super: one(section(text, 'Super Ability')),
    traits: [...cards(section(text, 'Trait')), ...cards(section(text, 'Traits')), ...cards(section(text, 'Ultra Trait'))],
    gadgets: cards(section(text, 'Gadgets')),
    stars: cards(section(text, 'Star Powers')),
    hyper: one(section(text, 'Hypercharge')),
    buffies: cards(section(text, 'Buffies')),
    gears: cards(section(text, 'Gears')),
  };
}

// Descarga todas las páginas que usan la ficha de brawler (unas 110) en 3 peticiones, respetando el ritmo de Liquipedia
export async function fetchBrawlInfo(lq, sleep) {
  const r = await lq({ action: 'query', list: 'embeddedin', eititle: 'Template:Infobox brawler', eilimit: '500', einamespace: '0' });
  const titles = (r?.query?.embeddedin || []).map(x => x.title);
  if (!titles.length) throw new Error('Liquipedia no devolvió brawlers');
  await sleep(2500);
  const b = {};
  for (let i = 0; i < titles.length; i += 50) {
    const q = await lq({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: titles.slice(i, i + 50).join('|') });
    for (const p of Object.values(q?.query?.pages || {})) {
      const text = p.revisions?.[0]?.slots?.main?.['*'];
      const info = text && parseBrawler(p.title, text);
      if (info) b[norm(info.name)] = info;
    }
    await sleep(2500);
  }
  return { fetched: Date.now(), b };
}
export const infoKey = norm;
