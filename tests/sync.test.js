const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore, demoData } = require('../js/store.js');
const { createSync, b64encode, b64decode } = require('../js/sync.js');

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

/** Simulazione minima dell'API GitHub: un repository con un file. */
function fakeGitHub({ isPrivate = true, token = 'tok' } = {}) {
  const gh = { file: null, sha: null, commits: 0, puts: 0, conflicts: 0 };
  let n = 0;
  const reply = (status, data) => ({ status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(data) });
  gh.fetch = async (url, opts = {}) => {
    if (opts.headers.Authorization !== `Bearer ${token}`) return reply(401, { message: 'Bad credentials' });
    const path = url.replace('https://api.github.com', '').split('?')[0];
    if (path === '/repos/me/crm-dati') return reply(200, { private: isPrivate, default_branch: 'main' });
    if (path === '/repos/me/crm-dati/contents/crm-dati.json') {
      if ((opts.method || 'GET') === 'GET') {
        if (!gh.file) return reply(404, { message: 'Not Found' });
        return reply(200, { sha: gh.sha, size: gh.file.length, content: b64encode(gh.file) });
      }
      const body = JSON.parse(opts.body);
      gh.puts++;
      if ((gh.file && body.sha !== gh.sha) || (!gh.file && body.sha)) {
        gh.conflicts++;
        return reply(409, { message: 'conflict' });
      }
      gh.file = b64decode(body.content);
      gh.sha = `sha${++n}`;
      gh.commits++;
      return reply(200, { content: { sha: gh.sha } });
    }
    return reply(404, { message: 'Not Found' });
  };
  return gh;
}

function device(gh, name) {
  const storage = memoryStorage();
  const store = createStore(storage);
  const sync = createSync({ store, storage, fetchFn: gh.fetch });
  return { store, sync, storage, name };
}

const cfg = (name) => ({ owner: 'me', repo: 'crm-dati', token: 'tok', device: name });

test('connessione: rifiuta token errati e repository pubblici', async () => {
  const gh = fakeGitHub();
  const a = device(gh, 'A');
  await assert.rejects(a.sync.connect({ ...cfg('A'), token: 'sbagliato' }), /Token non valido/);
  assert.equal(a.sync.isConfigured(), false);
  const pub = fakeGitHub({ isPrivate: false });
  const b = device(pub, 'B');
  await assert.rejects(b.sync.connect(cfg('B')), /pubblico/);
  assert.equal(b.sync.isConfigured(), false);
});

test('connessione: accetta anche l\'indirizzo completo del repository e non espone il token', async () => {
  const gh = fakeGitHub();
  const a = device(gh, 'A');
  await a.sync.connect({ repo: 'https://github.com/me/crm-dati.git', token: 'tok', device: 'A' });
  assert.equal(a.sync.settings.owner, 'me');
  assert.equal(a.sync.settings.repo, 'crm-dati');
  assert.equal(a.sync.settings.token, undefined);
  assert.equal(a.sync.settings.hasToken, true);
});

test('due dispositivi si scambiano dati, modifiche ed eliminazioni', async () => {
  const gh = fakeGitHub();
  const a = device(gh, 'A');
  const b = device(gh, 'B');

  a.store.replaceAll(demoData('2026-12-19'));
  await a.sync.connect(cfg('A'));
  assert.equal(gh.commits, 1);

  // B ha già un contatto suo: dopo la connessione ha l'unione dei dati
  b.store.save('contacts', { firstName: 'Solo su B' });
  await b.sync.connect(cfg('B'));
  assert.equal(b.store.all('contacts').length, 6);
  await a.sync.sync();
  assert.equal(a.store.all('contacts').length, 6);

  // nessuna modifica: nessun nuovo commit
  const commits = gh.commits;
  await a.sync.sync();
  await b.sync.sync();
  assert.equal(gh.commits, commits);

  // A modifica, B elimina un progetto (con le sue attività)
  a.store.save('contacts', { id: 'c1', role: 'Avvocata e mediatrice' });
  b.store.remove('projects', 'p1');
  await a.sync.sync();
  await b.sync.sync();
  await a.sync.sync();
  for (const d of [a, b]) {
    assert.equal(d.store.get('contacts', 'c1').role, 'Avvocata e mediatrice', d.name);
    assert.equal(d.store.get('projects', 'p1'), null, d.name);
    assert.equal(d.store.all('tasks').filter((t) => t.projectId === 'p1').length, 0, d.name);
  }
  assert.ok(a.store.matchesPayload(JSON.parse(gh.file)));
  assert.ok(b.store.matchesPayload(JSON.parse(gh.file)));
});

test('modifiche fatte su entrambi i dispositivi si uniscono', async () => {
  const gh = fakeGitHub();
  const a = device(gh, 'A');
  const b = device(gh, 'B');
  await a.sync.connect(cfg('A'));
  await b.sync.connect(cfg('B'));

  a.store.save('tasks', { title: 'Da A', status: 'todo' });
  b.store.save('tasks', { title: 'Da B', status: 'todo' });
  await b.sync.sync();
  await a.sync.sync();
  await b.sync.sync();
  const titles = (d) => d.store.all('tasks').map((t) => t.title).sort();
  assert.deepEqual(titles(a), ['Da A', 'Da B']);
  assert.deepEqual(titles(b), ['Da A', 'Da B']);
});

test('conflitto reale durante il caricamento', async () => {
  const gh = fakeGitHub();
  const a = device(gh, 'A');
  const b = device(gh, 'B');
  await a.sync.connect(cfg('A'));
  await b.sync.connect(cfg('B'));
  a.store.save('contacts', { firstName: 'Nuovo da A' });
  b.store.save('contacts', { firstName: 'Nuovo da B' });
  // B carica proprio mentre A sta per scrivere: la scrittura di A fallisce con 409 e viene ripetuta
  let injected = false;
  const originalFetch = gh.fetch;
  gh.fetch = async (url, opts = {}) => {
    if (!injected && opts.method === 'PUT') {
      injected = true;
      await b.sync.sync();
    }
    return originalFetch(url, opts);
  };
  const a2 = createSync({ store: a.store, storage: a.storage, fetchFn: gh.fetch });
  await a2.sync();
  assert.equal(gh.conflicts, 1);
  await b.sync.sync();
  const names = (d) => d.store.all('contacts').map((c) => c.firstName).sort();
  assert.deepEqual(names(a), ['Nuovo da A', 'Nuovo da B']);
  assert.deepEqual(names(b), ['Nuovo da A', 'Nuovo da B']);
});

test('una modifica successiva all\'eliminazione fa ricomparire l\'elemento', async () => {
  const s = createStore(memoryStorage());
  const c = s.save('contacts', { firstName: 'Eva' });
  const copy = JSON.parse(JSON.stringify(s.syncPayload()));
  s.remove('contacts', c.id);
  assert.equal(s.get('contacts', c.id), null);
  // un altro dispositivo l'ha modificato DOPO l'eliminazione
  const edited = copy.contacts[0];
  edited.updatedAt = new Date(Date.now() + 60000).toISOString();
  edited.notes = 'aggiornato altrove';
  s.mergeData(copy);
  assert.equal(s.get('contacts', c.id).notes, 'aggiornato altrove');
  assert.equal(s.syncPayload().deleted[c.id], undefined);
});

test('errore di rete: stato offline, nessuna eccezione in modalità silenziosa', async () => {
  const gh = fakeGitHub();
  const a = device(gh, 'A');
  await a.sync.connect(cfg('A'));
  const offline = createSync({ store: a.store, storage: a.storage, fetchFn: async () => { throw new TypeError('Failed to fetch'); } });
  const r = await offline.sync({ quiet: true });
  assert.equal(r, null);
  assert.equal(offline.status.state, 'offline');
});

test('disconnessione: dimentica impostazioni e token', async () => {
  const gh = fakeGitHub();
  const a = device(gh, 'A');
  await a.sync.connect(cfg('A'));
  a.sync.disconnect();
  assert.equal(a.sync.isConfigured(), false);
  const again = createSync({ store: a.store, storage: a.storage, fetchFn: gh.fetch });
  assert.equal(again.isConfigured(), false);
});

test('codifica base64 di testo con accenti ed emoji', () => {
  const s = 'Città, perché — “virgolette” 🎉';
  assert.equal(b64decode(b64encode(s)), s);
});
