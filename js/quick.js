/* CRM Personale — scrittura rapida: da "Chiama Rossi domani #sito !" a un'attività con data, priorità e collegamenti.
 * Nessuna rete e nessuna intelligenza artificiale: solo regole, uguali online e offline. */
(function (root) {
  'use strict';

  const U = (typeof module === 'object' && module.exports) ? require('./utils.js') : root.CRMUtils;

  const NUMBERS = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10 };
  const DAYS = ['domenica', 'lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato'];
  const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  const MONTH_RE = 'gen(?:naio)?|feb(?:braio)?|mar(?:zo)?|apr(?:ile)?|mag(?:gio)?|giu(?:gno)?|lug(?:lio)?|ago(?:sto)?|set(?:tembre)?|ott(?:obre)?|nov(?:embre)?|dic(?:embre)?';

  /** Senza accenti e minuscolo, ma lungo quanto l'originale: le posizioni restano valide. */
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /** Prossimo giorno della settimana (0 = domenica) dopo ref, mai ref stesso. */
  function nextWeekday(day, ref = U.today()) {
    const delta = (day - U.parseISO(ref).getDay() + 7) % 7 || 7;
    return U.addDays(ref, delta);
  }

  function addMonths(iso, n) {
    const d = U.parseISO(iso);
    const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
    return U.toISO(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)));
  }

  /** Giorno e mese scritti; senza anno vale la prossima ricorrenza. null se la data non esiste. */
  function calendarDate(day, month, year, ref) {
    const make = (y) => {
      const d = new Date(y, month - 1, day);
      return d.getMonth() === month - 1 && d.getDate() === day ? U.toISO(d) : null;
    };
    if (year) return make(year < 100 ? 2000 + year : year);
    const y = U.parseISO(ref).getFullYear();
    const iso = make(y);
    return iso && iso < ref ? make(y + 1) : iso || make(y + 1);
  }

  const LEAD = '(?:(?:entro|per)\\s+)?(?:(?:il|la|le)\\s+)?';
  const rule = (body, fn) => [new RegExp(`(?<![\\p{L}\\d/])${LEAD}(?:${body})(?![\\p{L}\\d/])`, 'u'), fn];
  const RULES = [
    rule('oggi|stasera|stamattina', (m, ref) => ref),
    rule('dopodomani', (m, ref) => U.addDays(ref, 2)),
    rule('domani', (m, ref) => U.addDays(ref, 1)),
    rule('(?:tra|fra)\\s+(\\d{1,3}|[a-z]+)\\s+(giorn[oi]|settiman[ae]|mes[ei])', (m, ref) => {
      const n = Number(m[1]) || NUMBERS[m[1]];
      if (!n) return null;
      return m[2].startsWith('g') ? U.addDays(ref, n) : m[2].startsWith('s') ? U.addDays(ref, n * 7) : addMonths(ref, n);
    }),
    rule('settimana prossima|prossima settimana', (m, ref) => nextWeekday(1, ref)),
    rule('fine mese', (m, ref) => { const d = U.parseISO(ref); return U.toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }),
    rule(`(\\d{1,2})\\s+(${MONTH_RE})(?:\\s+(\\d{4}))?`, (m, ref) => calendarDate(Number(m[1]), MONTHS.indexOf(m[2].slice(0, 3)) + 1, Number(m[3]) || 0, ref)),
    rule('(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?', (m, ref) => calendarDate(Number(m[1]), Number(m[2]), Number(m[3]) || 0, ref)),
    rule(`(${DAYS.join('|')})(?:\\s+(?:prossimo|prossima))?`, (m, ref) => nextWeekday(DAYS.indexOf(m[1]), ref)),
  ];

  /** Voce il cui nome contiene parole che iniziano con quelle cercate; a parità vince la prima dell'elenco. */
  function byWords(list, query) {
    const words = fold(query).split(/[\s'’-]+/).filter(Boolean);
    if (!words.length) return null;
    let best = null;
    for (const item of list) {
      const parts = fold(item.name.normalize('NFC')).split(/[^\p{L}\d]+/u);
      if (!words.every((w) => parts.some((p) => p.startsWith(w)))) continue;
      const score = words.filter((w) => parts.includes(w)).length;
      if (!best || score > best.score) best = { item, score };
    }
    return best && best.item;
  }

  /** Testo libero -> { title, due, priority, status, projectId, contactId }.
   *  projects e contacts sono elenchi { id, name } già in ordine di preferenza. */
  function parse(text, { ref = U.today(), projects = [], contacts = [] } = {}) {
    let s = String(text || '').normalize('NFC').replace(/\s+/g, ' ').trim();
    const out = { title: '', due: '', priority: 'medium', status: 'todo', projectId: '', contactId: '' };
    const cut = (i, len, put = '') => { s = `${s.slice(0, i)}${put}${s.slice(i + len)}`; };

    s = s.replace(/(^|\s)#([\p{L}\d][\p{L}\d'’-]*)/u, (all, pre, word) => {
      const p = byWords(projects, word);
      if (!p) return all;
      out.projectId = p.id;
      return pre;
    });
    const at = s.match(/(^|\s)@([\p{L}][\p{L}'’-]*)(?:\s+([\p{L}][\p{L}'’-]*))?/u);
    if (at) {
      const two = at[3] && byWords(contacts, `${at[2]} ${at[3]}`);
      const c = two || byWords(contacts, at[2]);
      if (c) {
        out.contactId = c.id;
        const len = two ? at[0].length : at[1].length + 1 + at[2].length;
        cut(at.index, len, at[1] + c.name);
      }
    }
    for (const [re, fn] of RULES) {
      const m = fold(s).match(re);
      const due = m && fn(m, ref);
      if (due) { out.due = due; cut(m.index, m[0].length); break; }
    }
    s = s.replace(/(^|\s)(?:!+|urgente|priorità alta)(?=\s|$)|!!+$/iu, (all, pre) => { out.priority = 'high'; return pre || ''; });
    if (/^(?:aspetto|attendo|in attesa)\b/i.test(s)) out.status = 'waiting';
    if (!out.contactId) {
      const hay = ` ${fold(s).replace(/[^\p{L}\d]+/gu, ' ')} `;
      const c = contacts.find((x) => /\S\s+\S/.test(x.name) && hay.includes(` ${fold(x.name.normalize('NFC')).replace(/[^\p{L}\d]+/gu, ' ').trim()} `));
      if (c) out.contactId = c.id;
    }
    s = s.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/^[\s,;:-]+|[\s,;:-]+$/g, '');
    out.title = s.charAt(0).toUpperCase() + s.slice(1);
    return out;
  }

  /** Date proposte per rimandare un'attività, senza doppioni. */
  function dayOptions(ref = U.today()) {
    const monday = nextWeekday(1, ref);
    const friday = nextWeekday(5, ref);
    const list = [['Oggi', ref], ['Domani', U.addDays(ref, 1)]];
    if (friday < monday) list.push(['Venerdì', friday]);
    list.push(['Lunedì', monday], ['Tra due settimane', U.addDays(monday, 7)], ['Tra un mese', addMonths(ref, 1)]);
    const seen = new Set();
    return list.filter(([, iso]) => !seen.has(iso) && seen.add(iso)).map(([label, iso]) => ({ label, iso }));
  }

  const API = { parse, dayOptions, nextWeekday };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.CRMQuick = API;
})(typeof window !== 'undefined' ? window : globalThis);
