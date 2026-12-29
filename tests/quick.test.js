const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../js/quick.js');

const ref = '2026-12-29'; // martedì
const projects = [{ id: 'sito', name: 'Nuovo sito – Conti Digital' }, { id: 'bando', name: 'Bando formazione 2027' }];
const contacts = [{ id: 'c1', name: 'Sara Conti' }, { id: 'c2', name: 'Nicolò D\'Amico' }, { id: 'c3', name: 'Marco Bellini' }];
const p = (t) => Q.parse(t, { ref, projects, contacts });

test('date in italiano', () => {
  const cases = {
    'Chiama domani': '2026-12-30', 'Chiama dopodomani': '2026-12-31', 'Chiama oggi': ref,
    'Chiama lunedì': '2027-01-04', 'Chiama martedì': '2027-01-05', 'Chiama venerdì prossimo': '2027-01-01',
    'Chiama tra 3 giorni': '2027-01-01', 'Chiama fra due settimane': '2027-01-12', 'Chiama tra un mese': '2027-01-29',
    'Chiama la prossima settimana': '2027-01-04', 'Chiama entro fine mese': '2026-12-31',
    'Chiama il 15 gennaio': '2027-01-15', 'Chiama entro il 15/1': '2027-01-15', 'Chiama 31 dic': '2026-12-31',
    'Chiama 3 marzo 2028': '2028-03-03', 'Chiama 5/2/27': '2027-02-05', 'Chiama': '',
  };
  for (const [text, due] of Object.entries(cases)) {
    assert.equal(p(text).due, due, text);
    assert.equal(p(text).title, 'Chiama', text);
  }
});

test('ciò che non è una data resta nel titolo', () => {
  for (const t of ['Modello 231/2001', 'Rivedere D.Lgs. 231/2001', 'Chiamare il 31/2', 'Tra le parti', 'Call alle 15:30', 'Marzocchi']) {
    assert.equal(p(t).due, '', t);
    assert.equal(p(t).title, t);
  }
  assert.equal(p('Rinnovo del 29 febbraio').due, '');
});

test('progetto, persona, priorità e attesa', () => {
  const a = p('manda la bozza a @sara domani #sito !');
  assert.deepEqual(a, { title: 'Manda la bozza a Sara Conti', due: '2026-12-30', priority: 'high', status: 'todo', projectId: 'sito', contactId: 'c1' });
  assert.equal(p('Sentire Marco Bellini lunedì').contactId, 'c3');
  assert.equal(p('Sentire nicolo d\'amico').contactId, 'c2');
  assert.equal(p('Sentire @marco bellini per il bando').title, 'Sentire Marco Bellini per il bando');
  assert.equal(p('Aspetto la firma di Sara Conti').status, 'waiting');
  assert.equal(p('Nota #inesistente').title, 'Nota #inesistente');
  assert.equal(p('Offerta urgente per il 12 gennaio').priority, 'high');
  assert.equal(p('Offerta urgente per il 12 gennaio').title, 'Offerta');
});

test('date proposte senza doppioni', () => {
  assert.deepEqual(Q.dayOptions(ref).map((x) => x.iso), ['2026-12-29', '2026-12-30', '2027-01-01', '2027-01-04', '2027-01-11', '2027-01-29']);
  for (let i = 0; i < 7; i++) {
    const isos = Q.dayOptions(`2027-01-0${i + 1}`).map((x) => x.iso);
    assert.equal(new Set(isos).size, isos.length);
  }
});
