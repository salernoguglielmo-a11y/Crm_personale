const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore } = require('../js/store.js');
const N = require('../js/novita.js');
const agent = require('../agente/crm.js');

const src = (o = {}) => ({ box: 'info', ref: 'm1', from: 'Sara Conti', date: '2026-12-29', url: 'https://mail.google.com/mail/#all/1', ...o });
function base() {
  const s = createStore(null);
  s.replaceAll({
    contacts: [{ id: 'c1', firstName: 'Sara', lastName: 'Conti', email: 'sara@example.com' }],
    projects: [{ id: 'p1', name: 'Sito', area: 'siavs', line: 'consulenza', status: 'active', contactIds: ['c1'] }, { id: 'o1', name: 'Gara', area: 'siavs', line: 'consulenza', status: 'active', stage: 'Proposta', contactIds: [] }],
    tasks: [{ id: 't1', title: 'Mandare la bozza', status: 'todo', projectId: 'p1', due: '' }], interactions: [],
  });
  return s;
}
const empty = { version: 1, caselle: {}, items: [] };
const now = new Date('2026-12-30T07:00:00Z');
const run = (s, file, proposte, caselle = {}) => agent.add(s, file, { proposte, caselle }, now);

test('le proposte valide si applicano solo dopo il sì, e si possono annullare', () => {
  const s = base();
  const { file, report } = run(s, empty, [
    { kind: 'task-done', data: { taskId: 't1' }, source: src() },
    { kind: 'task-new', data: { title: 'Fissare la call', due: '2027-01-08', projectId: 'p1' }, source: src() },
    { kind: 'stage', data: { projectId: 'o1', stage: 'Incarico' }, source: src() },
    { kind: 'contact-new', data: { firstName: 'Ugo', lastName: 'Neri', email: 'ugo@example.com', projectId: 'p1' }, source: src() },
    { kind: 'deal-new', data: { name: 'Formazione 231', place: 'siavs/consulenza', amount: 3000 }, source: src() },
  ]);
  assert.deepEqual([report.aggiunte, report.scartate.length], [5, 0]);
  assert.equal(N.pending(s, file).length, 5);
  assert.equal(s.get('tasks', 't1').status, 'todo');
  for (const x of N.pending(s, file)) assert.ok(N.describe(s, x).what);
  const undo = N.decide(s, file.items[0], true);
  assert.equal(s.get('tasks', 't1').status, 'done');
  s.restore(undo);
  assert.equal(s.get('tasks', 't1').status, 'todo');
  assert.equal(N.pending(s, file).length, 5);
  file.items.forEach((x) => N.decide(s, x, true));
  assert.equal(N.pending(s, file).length, 0);
  assert.equal(s.get('projects', 'o1').stage, 'Incarico');
  assert.equal(s.get('projects', 'p1').contactIds.length, 2);
  assert.equal(s.all('projects').find((p) => p.name === 'Formazione 231').amount, 3000);
});

test('ciò che si rifiuta non ritorna, nemmeno rileggendo la stessa mail', () => {
  const s = base();
  const p = [{ kind: 'task-new', data: { title: 'Fissare la call', projectId: 'p1' }, source: src() }];
  const { file } = run(s, empty, p);
  N.decide(s, file.items[0], false);
  assert.equal(N.pending(s, file).length, 0);
  assert.equal(s.all('tasks').length, 1);
  assert.deepEqual([run(s, file, p).report.aggiunte, run(s, file, p).report.doppie], [0, 1]);
  assert.equal(run(s, empty, p).report.doppie, 1);
});

test('il diario si annota da solo, una volta sola, e ciò che si elimina non ritorna', () => {
  const a = base();
  const { file } = run(a, empty, [{ kind: 'diary', data: { type: 'email', date: '2026-12-29', summary: 'Ha approvato la bozza.', projectId: 'p1', contactId: 'c1' }, source: src() }]);
  const b = base();
  assert.equal(N.pending(a, file).length, 0);
  assert.equal(N.record(a, file), 1);
  assert.equal(N.record(a, file), 0);
  N.record(b, file);
  a.mergeData(b.syncPayload());
  assert.equal(a.all('interactions').length, 1);
  a.remove('interactions', a.all('interactions')[0].id);
  assert.equal(N.record(a, file), 0);
});

test('richieste non previste, collegamenti falsi e fonti sospette vengono scartati', () => {
  const s = base();
  const bad = [
    { kind: 'delete', data: { projectId: 'p1' }, source: src() },
    { kind: 'constructor', data: {}, source: src() },
    { kind: 'task-done', data: { taskId: 'zzz' }, source: src() },
    { kind: 'stage', data: { projectId: 'p1', stage: 'Persa' }, source: src() },
    { kind: 'stage', data: { projectId: 'o1', stage: 'Regalata' }, source: src() },
    { kind: 'task-new', data: { title: 'x', due: 'domani' }, source: src() },
    { kind: 'task-new', data: { title: 'x', projectId: 'zzz' }, source: src() },
    { kind: 'task-new', data: { title: 'x' }, source: src({ url: 'javascript:alert(1)' }) },
    { kind: 'task-new', data: { title: 'x' }, source: src({ url: 'https://mail.google.com.example.com/' }) },
    { kind: 'task-new', data: { title: 'x' }, source: src({ box: 'altra' }) },
    { kind: 'diary', data: { type: 'email', date: '2026-12-29', summary: 'a'.repeat(301), projectId: 'p1' }, source: src() },
    { kind: 'contact-new', data: { firstName: 'Ugo', email: 'non-valida' }, source: src() },
    { kind: 'deal-new', data: { name: 'x', place: 'ets/probono' }, source: src() },
  ];
  const { report, file } = run(s, empty, bad);
  assert.equal(report.scartate.length, bad.length);
  assert.equal(file.items.length, 0);
  assert.equal(N.pending(s, { items: bad.map((x, i) => ({ id: `x${i}`, ...x })) }).length, 0);
});

test('caselle: ognuna ricorda fin dove è stata letta', () => {
  const s = base();
  const one = run(s, empty, [], { info: '2026-12-30T06:50:00Z' }).file;
  assert.equal(one.caselle.gsalerno, undefined);
  const two = run(s, one, [], { gsalerno: '2026-12-28T08:00:00Z', info: '2026-12-29T06:50:00Z' }).file;
  assert.deepEqual(two.caselle, { info: '2026-12-30T06:50:00Z', gsalerno: '2026-12-28T08:00:00Z' });
  assert.throws(() => run(s, one, [], { spam: '2026-12-28T08:00:00Z' }));
});

test('le risposte si sincronizzano tra dispositivi', () => {
  const a = base();
  const b = base();
  const { file } = run(a, empty, [{ kind: 'task-new', data: { title: 'Chiamare' }, source: src() }]);
  N.decide(a, file.items[0], false);
  b.mergeData(a.syncPayload());
  assert.equal(N.pending(b, file).length, 0);
});
