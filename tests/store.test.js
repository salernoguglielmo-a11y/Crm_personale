const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/utils.js');
const { createStore, demoData, STORAGE_KEY } = require('../js/store.js');

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    keys: () => [...data.keys()],
  };
}

test('salva e rilegge i dati dallo storage', () => {
  const storage = memoryStorage();
  const s1 = createStore(storage);
  const c = s1.save('contacts', { firstName: 'Anna', lastName: 'Verdi', tags: 'bandi, legale, Bandi' });
  assert.ok(c.id);
  assert.deepEqual(c.tags, ['bandi', 'legale']);
  const s2 = createStore(storage);
  assert.equal(s2.get('contacts', c.id).firstName, 'Anna');
});

test('dati illeggibili non vengono persi', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{rotto' });
  const s = createStore(storage);
  assert.ok(s.isEmpty());
  assert.ok(storage.keys().some((k) => k.startsWith(`${STORAGE_KEY}:illeggibile-`)));
});

test('completare un\'attività imposta completedAt, riaprirla lo azzera', () => {
  const s = createStore(memoryStorage());
  const t = s.save('tasks', { title: 'Prova', status: 'todo' });
  assert.equal(t.completedAt, null);
  assert.ok(s.save('tasks', { id: t.id, status: 'done' }).completedAt);
  assert.equal(s.save('tasks', { id: t.id, status: 'todo' }).completedAt, null);
});

test('eliminare un progetto elimina attività e note collegate solo al progetto', () => {
  const s = createStore(memoryStorage());
  const c = s.save('contacts', { firstName: 'Luca' });
  const p = s.save('projects', { name: 'P', contactIds: [c.id] });
  s.save('tasks', { title: 'T', projectId: p.id });
  s.save('interactions', { type: 'note', date: '2026-01-01', projectId: p.id, summary: 'solo progetto' });
  const shared = s.save('interactions', { type: 'call', date: '2026-01-02', projectId: p.id, contactId: c.id, summary: 'condivisa' });
  assert.deepEqual(s.removalImpact('projects', p.id), { tasks: 1, interactions: 1 });
  s.remove('projects', p.id);
  assert.equal(s.all('tasks').length, 0);
  assert.equal(s.all('interactions').length, 1);
  assert.equal(s.get('interactions', shared.id).projectId, '');
});

test('eliminare un contatto lo scollega da progetti e attività', () => {
  const s = createStore(memoryStorage());
  const c = s.save('contacts', { firstName: 'Sara' });
  const p = s.save('projects', { name: 'P', contactIds: [c.id] });
  const t = s.save('tasks', { title: 'T', contactId: c.id });
  s.remove('contacts', c.id);
  assert.deepEqual(s.get('projects', p.id).contactIds, []);
  assert.equal(s.get('tasks', t.id).contactId, '');
});

test('follow-up: data esplicita e cadenza dall\'ultimo contatto', () => {
  const s = createStore(memoryStorage());
  const today = '2026-12-19';
  const a = s.save('contacts', { firstName: 'A', followUpDate: '2026-12-20' });
  const b = s.save('contacts', { firstName: 'B', cadenceDays: 30 });
  s.save('interactions', { type: 'call', date: '2026-11-10', contactId: b.id, summary: 'x' });
  s.save('contacts', { firstName: 'C', cadenceDays: 30 }); // creato oggi: non ancora da ricontattare
  const due = s.followUps(today, 7).map((x) => x.contact.id);
  assert.deepEqual(due, [b.id, a.id]);
  assert.equal(s.followUpOf(s.get('contacts', b.id)).due, '2026-12-10');
});

test('registrare un\'interazione chiude il follow-up scaduto o ne fissa uno nuovo', () => {
  const s = createStore(memoryStorage());
  const c = s.save('contacts', { firstName: 'D', followUpDate: '2026-12-18' });
  s.logInteraction({ type: 'call', date: '2026-12-19', contactId: c.id, summary: 'sentito' }, '');
  assert.equal(s.get('contacts', c.id).followUpDate, '');
  s.logInteraction({ type: 'email', date: '2026-12-19', contactId: c.id, summary: 'mail' }, '2027-01-15');
  assert.equal(s.get('contacts', c.id).followUpDate, '2027-01-15');
  // un follow-up futuro non viene toccato se non si indica nulla
  s.logInteraction({ type: 'note', date: '2026-12-20', contactId: c.id, summary: 'nota' }, '');
  assert.equal(s.get('contacts', c.id).followUpDate, '2027-01-15');
});

test('statistiche di progetto', () => {
  const s = createStore(memoryStorage());
  const p = s.save('projects', { name: 'P' });
  s.save('tasks', { title: '1', projectId: p.id, status: 'done' });
  s.save('tasks', { title: '2', projectId: p.id, status: 'todo', due: '2026-01-01' });
  s.save('tasks', { title: '3', projectId: p.id, status: 'doing' });
  s.save('tasks', { title: '4', projectId: p.id, status: 'todo' });
  assert.deepEqual(s.projectStats(p.id, '2026-06-01'), { total: 4, done: 1, open: 3, overdue: 1, progress: 25 });
});

test('export e import JSON: sostituzione e unione', () => {
  const s1 = createStore(memoryStorage());
  s1.replaceAll(demoData('2026-12-19'));
  const json = s1.exportJSON();

  const s2 = createStore(memoryStorage());
  s2.save('contacts', { firstName: 'Locale' });
  const merged = s2.importJSON(json, 'merge');
  assert.equal(s2.all('contacts').length, 6);
  assert.ok(merged.added > 0);
  assert.equal(s2.importJSON(json, 'merge').added, 0); // nessun duplicato al secondo import

  s2.importJSON(json, 'replace');
  assert.equal(s2.all('contacts').length, 5);
  assert.throws(() => s2.importJSON('{"foo":1}'), /backup/);
});

test('import CSV (intestazioni Google) con deduplica', () => {
  const s = createStore(memoryStorage());
  const csv = [
    'Given Name,Family Name,E-mail 1 - Value,Phone 1 - Value,Organization 1 - Name,Group Membership,Birthday',
    'Mario,Rossi,mario@example.com,+39 333 1,ACME,* myContacts ::: Clienti,1980-05-04',
    'Mario,Rossi,MARIO@example.com,,ACME,,',
    '"Bianchi, Laura",,laura@example.com,,,,',
  ].join('\n');
  const list = s.contactsFromCSV(csv);
  assert.equal(list.length, 3);
  assert.deepEqual(list[0].tags, ['Clienti']);
  const r = s.importContacts(list);
  assert.deepEqual(r, { added: 2, skipped: 1 });
  const mario = s.all('contacts').find((c) => c.firstName === 'Mario');
  assert.equal(mario.birthday, '1980-05-04');
  assert.equal(mario.company, 'ACME');
});

test('CSV esportato si reimporta correttamente', () => {
  const s1 = createStore(memoryStorage());
  s1.replaceAll(demoData('2026-12-19'));
  const s2 = createStore(memoryStorage());
  const r = s2.importContacts(s2.contactsFromCSV(s1.contactsCSV()));
  assert.equal(r.added, 5);
  const g = s2.all('contacts').find((c) => c.firstName === 'Giulia');
  assert.equal(g.category, 'partner');
  assert.deepEqual(g.tags, ['legale', 'networking']);
});

test('import vCard', () => {
  const vcf = [
    'BEGIN:VCARD', 'VERSION:3.0', 'N:Neri;Paolo;;;', 'FN:Paolo Neri', 'ORG:Studio Neri;',
    'item1.EMAIL;TYPE=INTERNET:paolo@example.com', 'TEL;TYPE=CELL:+39 340 123', 'BDAY:19750102',
    'NOTE:Riga 1\\nRiga 2', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'FN:Solo Nome', 'END:VCARD',
  ].join('\r\n');
  const cards = U.parseVCards(vcf);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].firstName, 'Paolo');
  assert.equal(cards[0].lastName, 'Neri');
  assert.equal(cards[0].company, 'Studio Neri');
  assert.equal(cards[0].email, 'paolo@example.com');
  assert.equal(cards[0].birthday, '1975-01-02');
  assert.equal(cards[0].notes, 'Riga 1\nRiga 2');
  assert.equal(cards[1].firstName, 'Solo');
});

test('utilità di data e ricerca', () => {
  assert.equal(U.addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(U.daysBetween('2026-03-28', '2026-03-30'), 2); // attraverso il cambio dell'ora legale
  assert.equal(U.relDate('2026-12-20', '2026-12-19'), 'domani');
  assert.equal(U.relDate('2026-12-16', '2026-12-19'), '3 giorni fa');
  assert.equal(U.nextAnniversary('1984-01-05', '2026-12-19'), '2027-01-05');
  assert.ok(U.matches('citta mil', 'Città di Milano'));
  assert.equal(U.safeUrl('javascript:alert(1)'), '');
  assert.equal(U.safeUrl('example.org'), 'https://example.org');
  assert.equal(U.esc('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
});

test('ricerca globale', () => {
  const s = createStore(memoryStorage());
  s.replaceAll(demoData('2026-12-19'));
  const r = s.search('fondazione');
  assert.equal(r.contacts[0].lastName, 'Bellini');
  assert.equal(s.search('sito').projects[0].name, 'Nuovo sito istituzionale');
});

test('eliminazione multipla con un solo salvataggio e annullamento completo', () => {
  const s = createStore(memoryStorage());
  s.replaceAll(demoData());
  let saves = 0;
  s.subscribe(() => { saves++; });
  const before = JSON.stringify(s.syncPayload().contacts);
  const { result, undo } = s.undoable(() => s.removeMany('contacts', ['c1', 'c3']));
  assert.equal(result, 2);
  assert.equal(saves, 1);
  assert.equal(s.get('contacts', 'c1'), null);
  assert.equal(s.get('tasks', 't1').contactId, '');
  assert.ok(!s.get('projects', 'p1').contactIds.includes('c3'));
  assert.equal(s.get('interactions', 'i3'), null); // collegata solo al contatto
  s.restore(undo);
  assert.equal(s.get('contacts', 'c1').firstName, 'Giulia');
  assert.equal(s.get('tasks', 't1').contactId, 'c3');
  assert.ok(s.get('projects', 'p1').contactIds.includes('c3'));
  assert.ok(s.get('interactions', 'i3'));
  assert.equal(s.syncPayload().deleted.c1, undefined);
  const strip = (list) => JSON.parse(list).map(({ updatedAt, ...rest }) => rest);
  assert.deepEqual(strip(JSON.stringify(s.syncPayload().contacts)), strip(before));
});

test('il ripristino prevale su un dispositivo che ha ricevuto l\'eliminazione', () => {
  const a = createStore(memoryStorage());
  a.replaceAll(demoData());
  const b = createStore(memoryStorage());
  b.mergeData(a.syncPayload());
  const { undo } = a.undoable(() => a.removeMany('contacts', ['c2']));
  b.mergeData(a.syncPayload());
  assert.equal(b.get('contacts', 'c2'), null);
  a.restore(undo);
  b.mergeData(a.syncPayload());
  assert.equal(b.get('contacts', 'c2').lastName, 'Bellini');
});

test('modifica in blocco: categoria e tag', () => {
  const s = createStore(memoryStorage());
  s.replaceAll(demoData());
  assert.equal(s.updateMany('contacts', ['c1', 'c2'], () => ({ category: 'cliente' })), 2);
  assert.equal(s.get('contacts', 'c2').category, 'cliente');
  s.updateMany('contacts', ['c1', 'c5'], (c) => ({ tags: [...c.tags, 'vip'] }));
  assert.deepEqual(s.get('contacts', 'c5').tags, ['vip']);
  assert.ok(s.get('contacts', 'c1').tags.includes('legale'));
  assert.equal(s.updateMany('contacts', ['c1'], () => ({ category: 'cliente' })), 0, 'nessuna modifica reale');
});

test('trova i duplicati per email, telefono o nome e li unisce', () => {
  const s = createStore(memoryStorage());
  const a = s.save('contacts', { firstName: 'Anna', lastName: 'Verdi', email: 'anna@example.com', tags: ['bandi'], notes: 'Prima nota' });
  const b = s.save('contacts', { firstName: 'Anna', lastName: 'Verdi', phone: '+39 333 123 4567', company: 'Ente X', tags: ['legale'], notes: 'Seconda nota' });
  const c = s.save('contacts', { firstName: 'A.', lastName: '', phone: '333 1234567' });
  s.save('contacts', { firstName: 'Bruno', lastName: 'Neri', email: 'bruno@example.com' });
  const groups = s.findDuplicates();
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].map((x) => x.id).sort(), [a.id, b.id, c.id].sort());

  const t = s.save('tasks', { title: 'Chiamare', contactId: b.id });
  const i = s.save('interactions', { type: 'call', date: '2026-01-01', contactId: c.id, summary: 'x' });
  const p = s.save('projects', { name: 'P', contactIds: [a.id, b.id] });
  const { undo } = s.undoable(() => s.mergeContacts(a.id, [b.id, c.id]));
  const m = s.get('contacts', a.id);
  assert.equal(m.company, 'Ente X');
  assert.equal(m.email, 'anna@example.com');
  assert.deepEqual(m.tags, ['bandi', 'legale']);
  assert.equal(m.notes, 'Prima nota\n\nSeconda nota');
  assert.equal(s.get('contacts', b.id), null);
  assert.equal(s.get('tasks', t.id).contactId, a.id);
  assert.equal(s.get('interactions', i.id).contactId, a.id);
  assert.deepEqual(s.get('projects', p.id).contactIds, [a.id]);
  assert.equal(s.findDuplicates().length, 0);

  s.restore(undo);
  assert.equal(s.get('tasks', t.id).contactId, b.id);
  assert.ok(!s.get('contacts', a.id).company);
  assert.equal(s.findDuplicates().length, 1);
});

test('i contatti segnati come diversi non vengono più proposti', () => {
  const s = createStore(memoryStorage());
  const a = s.save('contacts', { firstName: 'Luca', lastName: 'Rossi' });
  const b = s.save('contacts', { firstName: 'Luca', lastName: 'Rossi', company: 'Altra' });
  assert.equal(s.findDuplicates().length, 1);
  s.markDistinct([a.id, b.id]);
  assert.equal(s.findDuplicates().length, 0);
  s.save('contacts', { firstName: 'Luca', lastName: 'Rossi', city: 'Bari' });
  assert.equal(s.findDuplicates()[0].length, 3, 'un nuovo omonimo riapre il gruppo');
});

test('raggruppa i contatti per categoria, azienda, tag e follow-up', () => {
  const s = createStore(memoryStorage());
  const ref = '2026-06-15';
  const a = s.save('contacts', { firstName: 'Anna', category: 'cliente', company: 'Alfa', tags: ['bandi', 'vip'], followUpDate: '2026-06-10' });
  const b = s.save('contacts', { firstName: 'Bruno', category: 'partner', company: 'alfa ', tags: ['bandi'], followUpDate: '2026-06-20' });
  const c = s.save('contacts', { firstName: 'Carla', category: '', company: 'Beta', tags: [] });
  const d = s.save('contacts', { firstName: 'Ëlia', category: 'cliente', company: '', tags: [] });
  const list = [a, b, c, d];
  const labels = (by) => s.groupContacts(list, by, ref).map((g) => `${g.label}:${g.items.length}`);
  assert.deepEqual(labels('category'), ['Cliente:2', 'Partner:1', 'Senza categoria:1']);
  assert.deepEqual(labels('company'), ['Alfa:2', 'Beta:1', 'Senza azienda:1'], 'stessa azienda con maiuscole o spazi diversi');
  assert.deepEqual(labels('tag'), ['bandi:2', 'vip:1', 'Senza tag:2']);
  assert.deepEqual(labels('letter'), ['A:1', 'B:1', 'C:1', 'E:1']);
  assert.deepEqual(labels('followup'), ['Da ricontattare (scaduto):1', 'Entro 7 giorni:1', 'Nessun follow-up:2']);
  s.save('interactions', { type: 'call', date: '2026-06-01', contactId: a.id, summary: 'x' });
  s.save('interactions', { type: 'call', date: '2025-01-01', contactId: b.id, summary: 'x' });
  assert.deepEqual(labels('recency'), ['Negli ultimi 30 giorni:1', 'Oltre 6 mesi fa:1', 'Mai contattati:2']);
  assert.deepEqual(labels(''), [':4'], 'senza raggruppamento un solo gruppo');
});

test('importi scritti all\'italiana', () => {
  for (const [text, n] of [['10.000', 10000], ['8950', 8950], ['17.900 €', 17900], ['1.234,50', 1234.5], ['1.250.000', 1250000], ['12,5', 12.5], ['0', 0], ['', ''], ['circa 5', null], ['-3', null], ['1.2.3', null]]) assert.equal(U.parseAmount(text), n, text);
  for (const [n, text] of [[17900, '17.900'], [950, '950'], [1234.5, '1.234,50'], [1250000, '1.250.000'], ['', ''], [undefined, ''], [0, '0']]) assert.equal(U.fmtAmount(n), text);
});

test('progetti fermi, attese e ordine della ricerca', () => {
  const s = createStore(null);
  const old = '2026-11-01T10:00:00.000Z';
  s.replaceAll({ contacts: [{ id: 'l', firstName: 'Ada', lastName: 'Zeta', tags: ['LinkedIn'] }, { id: 'n', firstName: 'Bruno', lastName: 'Alfa', tags: ['x'], notes: 'amico di Ada' }, { id: 'a', firstName: 'Ada', lastName: 'Verdi', tags: ['x'] }],
    projects: ['p1', 'p2', 'p3', 'p4'].map((id) => ({ id, name: id, status: 'active', contactIds: [], createdAt: old })),
    tasks: [{ id: 't2', title: 'x', status: 'todo', projectId: 'p2', createdAt: old, due: '2026-11-05' }, { id: 't3', title: 'x', status: 'todo', projectId: 'p3', createdAt: old, due: '2026-12-31' },
      { id: 't4', title: 'x', status: 'waiting', projectId: 'p4', contactId: 'a', createdAt: old }],
    interactions: [{ id: 'i', type: 'email', date: '2026-12-20', contactId: 'a', projectId: 'p4', summary: 'Ada scrive' }] });
  const pulse = (id) => s.projectPulse(s.get('projects', id), '2026-12-29').blocked;
  assert.equal(pulse('p1'), 'step'); // niente in programma
  assert.equal(pulse('p2'), 'still'); // scadenza passata e nessun movimento
  assert.equal(pulse('p3'), ''); // c'è una scadenza davanti
  assert.equal(pulse('p4'), ''); // sentito da poco
  assert.deepEqual(s.search('ada').contacts.map((c) => c.id), ['a', 'l', 'n']);
  assert.equal(s.search('scrive').interactions.length, 1);
});
