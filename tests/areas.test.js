const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../js/areas.js');
const { createStore } = require('../js/store.js');

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('SIAVS ed ETS restano distinti anche partendo dai soli tag', () => {
  assert.deepEqual(A.placeOf({ tags: ['SIAVS', 'Clienti'] }), { area: 'siavs', line: 'consulenza' });
  assert.deepEqual(A.placeOf({ tags: ['SIAVS', "Volontariato d'impresa"] }), { area: 'siavs', line: 'volontariato' });
  assert.deepEqual(A.placeOf({ tags: ['APS ETS', 'Pro bono'] }), { area: 'ets', line: 'probono' });
  assert.deepEqual(A.placeOf({ tags: ['Varie'] }), { area: '', line: '' });
});

test('l\'ambito indicato a mano prevale sui tag e le linee non si mescolano', () => {
  assert.deepEqual(A.placeOf({ area: 'ets', line: 'formazione', tags: ['SIAVS'] }), { area: 'ets', line: 'formazione' });
  assert.deepEqual(A.placeOf({ area: 'ets', line: 'consulenza', tags: [] }), { area: 'ets', line: '' });
  assert.deepEqual(A.fromKey('siavs/probono'), { area: 'siavs', line: '' });
  assert.equal(A.toKey(A.fromKey('siavs/volontariato')), 'siavs/volontariato');
});

test('un ente pro bono che diventa cliente compare in entrambi gli ambiti', () => {
  const s = createStore(memory());
  const c = s.save('contacts', { firstName: 'Ente', lastName: 'Prova', tags: ['ETS'] });
  assert.deepEqual(s.contactAreas(c), ['ets']);
  s.save('projects', { name: 'Modello 231', area: 'siavs', line: 'consulenza', contactIds: [c.id] });
  assert.deepEqual(s.contactAreas(s.get('contacts', c.id)), ['siavs', 'ets']);
  s.updateMany('contacts', [c.id], () => ({ areas: [] }));
  assert.deepEqual(s.contactAreas(s.get('contacts', c.id)), ['siavs'], 'restano gli ambiti dei progetti');
});

test('le attività ereditano l\'ambito del progetto', () => {
  const s = createStore(memory());
  const p = s.save('projects', { name: 'P', area: 'siavs', line: 'consulenza' });
  const t = s.save('tasks', { title: 'T', status: 'todo', projectId: p.id, area: 'ets' });
  const free = s.save('tasks', { title: 'F', status: 'todo', projectId: '', area: 'studio' });
  assert.ok(s.inArea('tasks', t, 'siavs', 'consulenza'));
  assert.ok(!s.inArea('tasks', t, 'ets'));
  assert.ok(!s.inArea('tasks', t, 'siavs', 'volontariato'));
  assert.ok(s.inArea('tasks', free, 'studio'));
});

test('opportunità fino all\'incarico, poi progetto', () => {
  assert.ok(A.isDeal({ stage: 'Proposta' }));
  assert.ok(!A.isDeal({ stage: 'Incarico' }));
  assert.ok(!A.isDeal({ stage: '' }));
});

test('un contatto solo LinkedIn smette di esserlo appena lo si usa', () => {
  const s = createStore(memory());
  const c = s.save('contacts', { firstName: 'L', lastName: 'In', tags: ['LinkedIn'] });
  assert.ok(s.isLinkedInOnly(c));
  s.save('interactions', { type: 'call', date: '2026-01-10', contactId: c.id, summary: 'Prima call' });
  assert.ok(!s.isLinkedInOnly(s.get('contacts', c.id)));
});

test('unendo due schede si conservano gli ambiti di entrambe', () => {
  const s = createStore(memory());
  const a = s.save('contacts', { firstName: 'A', lastName: 'B', tags: ['Donor'] });
  const b = s.save('contacts', { firstName: 'A', lastName: 'B', tags: [], areas: ['siavs'] });
  assert.deepEqual(s.contactAreas(s.mergeContacts(a.id, [b.id])), ['siavs', 'ets']);
});

test('la consulenza riunisce SIAVS e Studio, il volontariato resta della SIAVS, l\'ETS è a parte', () => {
  const s = createStore(memory());
  const mk = (area, line) => s.save('projects', { name: area + line, area, line });
  const sc = mk('siavs', 'consulenza'); const st = mk('studio', ''); const vo = mk('siavs', 'volontariato'); const et = mk('ets', 'probono');
  const names = (g) => [sc, st, vo, et].filter((p) => s.inArea('projects', p, 'impresa', g)).map((p) => p.name);
  assert.deepEqual(names('consulenza'), [sc.name, st.name]);
  assert.deepEqual(names('volontariato'), [vo.name]);
  assert.deepEqual(names(''), [sc.name, st.name, vo.name]);
  assert.ok(s.inArea('projects', et, 'ets', 'probono'));
  const c = s.save('contacts', { firstName: 'C', tags: [], areas: ['studio'] });
  assert.ok(s.inArea('contacts', c, 'impresa') && !s.inArea('contacts', c, 'ets'));
});
