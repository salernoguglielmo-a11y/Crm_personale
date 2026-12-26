/* CRM Personale — funzioni di utilità (date, testo, CSV, vCard).
 * Funziona sia nel browser (window.CRMUtils) sia in Node (module.exports) per i test. */
(function (root) {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');
  const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  const MONTHS_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio',
    'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const WEEKDAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  /* ---------- Date (sempre stringhe ISO "YYYY-MM-DD", ora locale) ---------- */

  function toISO(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function today() {
    return toISO(new Date());
  }

  function isISODate(s) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  }

  function parseISO(iso) {
    const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function addDays(iso, n) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }

  function daysBetween(fromIso, toIso) {
    return Math.round((parseISO(toIso) - parseISO(fromIso)) / 86400000);
  }

  function fmtDate(iso, withYear = true) {
    if (!iso) return '';
    const d = parseISO(iso);
    return `${d.getDate()} ${MONTHS[d.getMonth()]}${withYear ? ' ' + d.getFullYear() : ''}`;
  }

  function fmtLongDate(iso) {
    const d = parseISO(iso);
    return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
  }

  function monthLabel(iso) {
    const d = parseISO(iso);
    const s = `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /** Data relativa in italiano: "oggi", "domani", "3 giorni fa", ... */
  function relDate(iso, ref = today()) {
    if (!iso) return '';
    const diff = daysBetween(ref, iso);
    if (diff === 0) return 'oggi';
    if (diff === 1) return 'domani';
    if (diff === -1) return 'ieri';
    if (diff > 1 && diff < 7) return `tra ${diff} giorni`;
    if (diff < -1 && diff > -31) return `${-diff} giorni fa`;
    return fmtDate(iso, parseISO(iso).getFullYear() !== parseISO(ref).getFullYear());
  }

  /** Prossima ricorrenza (giorno/mese) di una data, a partire da ref. */
  function nextAnniversary(iso, ref = today()) {
    if (!isISODate(iso)) return null;
    const r = parseISO(ref);
    const d = parseISO(iso);
    let next = new Date(r.getFullYear(), d.getMonth(), d.getDate());
    if (next < r) next = new Date(r.getFullYear() + 1, d.getMonth(), d.getDate());
    return toISO(next);
  }

  /* ---------- Testo ---------- */

  function norm(s) {
    return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  /** true se tutte le parole della query compaiono nei campi indicati. */
  function matches(query, ...fields) {
    const q = norm(query);
    if (!q) return true;
    const hay = norm(fields.flat().filter((x) => x != null).join(' '));
    return q.split(/\s+/).every((t) => hay.includes(t));
  }

  function parseTags(value) {
    const list = Array.isArray(value) ? value : String(value || '').split(',');
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const t = String(raw).trim();
      if (t && !seen.has(t.toLowerCase())) {
        seen.add(t.toLowerCase());
        out.push(t);
      }
    }
    return out;
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  /** Colore stabile derivato da una stringa (per gli avatar). */
  function hue(str) {
    let h = 0;
    for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return h;
  }

  function safeUrl(url) {
    const s = String(url || '').trim();
    if (!s) return '';
    if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
    if (/^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(s)) return 'https://' + s;
    return '';
  }

  /* ---------- CSV ---------- */

  function toCSV(rows) {
    return rows.map((r) => r.map((cell) => {
      const s = String(cell ?? '');
      return /[",;\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')).join('\r\n');
  }

  function parseCSV(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const delim = firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false;
        } else cell += c;
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === delim) {
        row.push(cell); cell = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }

  /* ---------- vCard (.vcf) ---------- */

  function vUnescape(s) {
    return String(s || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
  }

  function normalizeBirthday(v) {
    const s = String(v || '').trim();
    let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/); // 12/03/1985 (formato italiano)
    if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    return '';
  }

  function parseVCards(text) {
    const unfolded = String(text || '').replace(/\r?\n[ \t]/g, '');
    const cards = [];
    let cur = null;
    for (const line of unfolded.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const left = line.slice(0, idx);
      const value = line.slice(idx + 1);
      const name = left.split(';')[0].replace(/^item\d+\./i, '').toUpperCase();
      if (name === 'BEGIN' && /vcard/i.test(value)) { cur = {}; continue; }
      if (name === 'END' && cur) { cards.push(cur); cur = null; continue; }
      if (!cur) continue;
      switch (name) {
        case 'FN': cur.fn = vUnescape(value); break;
        case 'N': {
          const p = value.split(';');
          cur.lastName = vUnescape(p[0]);
          cur.firstName = vUnescape([p[1], p[2]].filter(Boolean).join(' '));
          break;
        }
        case 'ORG': cur.company = vUnescape(value.split(';')[0]); break;
        case 'TITLE': cur.role = vUnescape(value); break;
        case 'EMAIL': if (!cur.email) cur.email = vUnescape(value); break;
        case 'TEL': if (!cur.phone) cur.phone = vUnescape(value); break;
        case 'URL': if (!cur.website) cur.website = vUnescape(value); break;
        case 'BDAY': cur.birthday = normalizeBirthday(value); break;
        case 'NOTE': cur.notes = vUnescape(value); break;
        case 'ADR': cur.city = vUnescape(value.split(';')[3] || ''); break;
        case 'CATEGORIES': cur.tags = parseTags(vUnescape(value)); break;
        default: break;
      }
    }
    return cards.map((c) => {
      if (!c.firstName && !c.lastName && c.fn) {
        const parts = c.fn.split(/\s+/);
        c.firstName = parts.shift();
        c.lastName = parts.join(' ');
      }
      delete c.fn;
      return c;
    }).filter((c) => c.firstName || c.lastName || c.company || c.email || c.phone);
  }

  /** Importo scritto all'italiana: "10.000", "1.234,50", "8950 €". '' se vuoto, null se non è un importo valido. */
  function parseAmount(text) {
    let s = String(text ?? '').replace(/€|euro|\s/gi, '');
    if (!s) return '';
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(',', '.');
    return /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) / 100 : null;
  }

  /** 17900 -> "17.900"; '' se non c'è un valore. */
  function fmtAmount(n) {
    if (n === '' || n == null || Number.isNaN(Number(n))) return '';
    const [int, dec] = String(Math.round(Number(n) * 100) / 100).split('.');
    return int.replace(/\B(?=(\d{3})+$)/g, '.') + (dec ? `,${dec.padEnd(2, '0')}` : '');
  }

  const U = {
    uid, esc, toISO, today, isISODate, parseISO, addDays, daysBetween, fmtDate, fmtLongDate,
    monthLabel, relDate, nextAnniversary, norm, matches, parseTags, initials, hue, safeUrl,
    toCSV, parseCSV, parseVCards, normalizeBirthday, parseAmount, fmtAmount,
  };

  if (typeof module === 'object' && module.exports) module.exports = U;
  else root.CRMUtils = U;
})(typeof window !== 'undefined' ? window : globalThis);
