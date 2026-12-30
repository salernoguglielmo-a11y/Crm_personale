#!/usr/bin/env node
/* Strumento dell'agente che tiene aggiornato il CRM. Legge i dati, non li modifica: scrive solo novita.json.
 *
 *   node agente/crm.js <cartella dati> contesto           progetti, attività aperte, proposte in sospeso, fin dove si è letto
 *   node agente/crm.js <cartella dati> cerca "testo" ...   contatti per nome, email o azienda
 *   node agente/crm.js <cartella dati> aggiungi giro.json  controlla e aggiunge le proposte del giro
 *
 * giro.json: { "caselle": { "info": "2026-12-30T07:10:00Z" }, "proposte": [ { kind, data, source: { box, ref, from, date, url } } ] }
 * In "caselle" si indicano solo quelle lette davvero, con l'ora a cui è iniziata la lettura. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createStore } = require('../js/store.js');
const A = require('../js/areas.js');
const U = require('../js/utils.js');
const N = require('../js/novita.js');

const KEEP_DAYS = 45;
const read = (f, fallback) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : fallback);

function open(dir) {
  const store = createStore(null);
  store.replaceAll(read(path.join(dir, 'crm-dati.json')));
  // replaceAll azzera le eliminazioni già note: servono per non riproporre ciò che è stato tolto.
  store.mergeData({ deleted: read(path.join(dir, 'crm-dati.json')).deleted });
  const file = read(path.join(dir, 'novita.json'), { version: 1, caselle: {}, items: [] });
  return { store, file };
}

/** Stessa mail e stessa proposta danno lo stesso identificativo: rileggere una mail non crea doppioni. */
function idOf(x) {
  const d = x.data || {};
  const target = { 'task-new': d.title, diary: '', 'contact-new': d.email || `${d.firstName} ${d.lastName}`, 'deal-new': d.name }[x.kind] ?? (d.taskId || d.projectId);
  const key = [x.kind, x.source && (x.source.ref || x.source.url || `${x.source.from}${x.source.date}`), U.norm(String(target || '')), x.kind === 'diary' ? d.projectId || d.contactId : '', d.due || '', d.stage || ''];
  return crypto.createHash('sha256').update(key.join('|')).digest('hex').slice(0, 16);
}

function add(store, file, run, now = new Date()) {
  const today = U.toISO(now);
  const report = { aggiunte: 0, doppie: 0, scartate: [] };
  const known = new Map(file.items.map((x) => [x.id, x]));
  const seen = new Set(N.pending(store, file).map((x) => JSON.stringify([x.kind, Object.values(N.describe(store, x)).map((v) => (v && v.id) || v)])));
  for (const raw of run.proposte || []) {
    const { ref, ...source } = raw.source || {};
    const item = { id: idOf(raw), at: now.toISOString(), kind: raw.kind, data: raw.data, source };
    const why = N.check(store, item) || (source.date > U.addDays(today, 1) && source.box !== 'calendario' ? 'fonte con data futura' : '');
    if (why) { report.scartate.push({ perche: why, proposta: raw }); continue; }
    const auto = N.KINDS[item.kind].auto;
    const label = auto ? item.id : JSON.stringify([item.kind, Object.values(N.describe(store, item)).map((v) => (v && v.id) || v)]);
    if (known.has(item.id) || seen.has(label) || store.get('decisions', item.id) || N.KINDS[item.kind].done(store, item.data)) { report.doppie++; continue; }
    known.set(item.id, item);
    seen.add(label);
    report.aggiunte++;
  }
  const limit = U.addDays(today, -KEEP_DAYS);
  const caselle = { ...file.caselle };
  for (const [box, at] of Object.entries(run.caselle || {})) {
    if (!N.BOXES[box] || Number.isNaN(Date.parse(at)) || Date.parse(at) > now.getTime() + 60000) throw new Error(`Casella o ora non valida: ${box} ${at}`);
    if (!caselle[box] || at > caselle[box]) caselle[box] = at;
  }
  return { report, file: { version: 1, giro: now.toISOString(), caselle, items: [...known.values()].filter((x) => x.at.slice(0, 10) >= limit) } };
}

function context(store, file) {
  const name = (id) => { const c = id && store.get('contacts', id); return c ? `${store.contactName(c)} <${c.email || 'senza email'}> [${c.id}]` : ''; };
  const out = [`Letto finora: ${Object.keys(N.BOXES).map((b) => `${b}=${file.caselle[b] || 'mai'}`).join(', ')}`, '', '# Progetti e opportunità'];
  for (const p of store.all('projects').filter((x) => ['active', 'paused', 'idea'].includes(x.status))) {
    const place = A.toKey(A.placeOf(p));
    out.push(`[${p.id}] ${p.name} | ${place || 'senza ambito'} | ${A.isDeal(p) ? `OPPORTUNITÀ, fase ${p.stage}, valore ${p.amount || '?'}, prossima azione: ${p.nextAction || '-'}` : p.status}`);
    p.contactIds.map(name).filter(Boolean).forEach((x) => out.push(`    persona: ${x}`));
    store.tasksFor({ projectId: p.id, open: true }).forEach((t) => out.push(`    attività [${t.id}] ${t.status} ${t.due || 'senza data'}: ${t.title}${t.contactId ? ` | ${name(t.contactId)}` : ''}`));
    const last = store.interactionsFor({ projectId: p.id })[0];
    if (last) out.push(`    ultimo diario ${last.date}: ${last.summary}`);
  }
  out.push('', '# Attività senza progetto', ...store.tasksFor({ open: true }).filter((t) => !t.projectId).map((t) => `[${t.id}] ${t.status} ${t.due || 'senza data'}: ${t.title}`));
  out.push('', '# Proposte già in attesa di risposta (non ripeterle)', ...N.pending(store, file).map((x) => { const d = N.describe(store, x); return `- ${d.verb}: ${d.what}${d.project ? ` (${d.project.name})` : ''}`; }));
  const no = file.items.filter((x) => { const d = store.get('decisions', x.id); return d && !d.yes; });
  out.push('', '# Rifiutate di recente (imparare da queste)', ...no.map((x) => `- ${x.kind}: ${JSON.stringify(x.data)}`));
  return out.join('\n');
}

if (require.main === module) {
  const [dir, cmd, ...args] = process.argv.slice(2);
  const { store, file } = open(dir);
  if (cmd === 'contesto') console.log(context(store, file));
  else if (cmd === 'cerca') {
    for (const q of args) console.log(`${q}:\n${store.search(q, 5).contacts.map((c) => `  [${c.id}] ${store.contactName(c)} | ${c.email || '-'} | ${c.company || '-'}`).join('\n') || '  nessuno'}`);
  } else if (cmd === 'aggiungi') {
    const r = add(store, file, read(args[0]));
    fs.writeFileSync(path.join(dir, 'novita.json'), `${JSON.stringify(r.file, null, 1)}\n`);
    console.log(JSON.stringify(r.report, null, 1));
  } else { console.error('Comandi: contesto, cerca, aggiungi'); process.exit(1); }
}

module.exports = { add, idOf, context, open };
