/* CRM Personale — archivio dati.
 * Tutti i dati vivono in un unico oggetto JSON salvato nel localStorage del browser.
 * createStore(storage) accetta qualunque oggetto con getItem/setItem (utile nei test). */
(function (root) {
  'use strict';

  const U = (typeof module === 'object' && module.exports) ? require('./utils.js') : root.CRMUtils;
  const A = (typeof module === 'object' && module.exports) ? require('./areas.js') : root.CRMAreas;

  const STORAGE_KEY = 'crm-personale';
  const SCHEMA_VERSION = 1;
  // decisions: risposte date alle proposte dell'agente (js/novita.js), { id, yes }.
  const COLLECTIONS = ['contacts', 'tasks', 'projects', 'interactions', 'decisions'];

  const LABELS = {
    taskStatus: { todo: 'Da fare', doing: 'In corso', waiting: 'In attesa', done: 'Fatto' },
    priority: { high: 'Alta', medium: 'Media', low: 'Bassa' },
    projectStatus: {
      idea: 'Idea', active: 'Attivo', paused: 'In pausa', done: 'Completato', archived: 'Archiviato',
    },
    category: {
      cliente: 'Cliente', ente: 'Ente partner', partner: 'Partner', fornitore: 'Fornitore', collega: 'Collega',
      istituzione: 'Istituzione', amico: 'Amici e famiglia', altro: 'Altro',
    },
    interactionType: {
      call: 'Chiamata', email: 'Email', meeting: 'Incontro', message: 'Messaggio', event: 'Evento', note: 'Nota',
    },
  };

  const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

  /* Intestazioni CSV riconosciute all'import (italiano, inglese, export Google/Outlook). */
  const CSV_HEADERS = {
    firstName: ['nome', 'first name', 'given name', 'firstname', 'nome proprio'],
    lastName: ['cognome', 'last name', 'family name', 'lastname', 'surname'],
    fullName: ['nome completo', 'name', 'full name', 'display name', 'nominativo'],
    company: ['azienda', 'organizzazione', 'societa', 'ente', 'company', 'organization',
      'organization name', 'organization 1 - name'],
    role: ['ruolo', 'qualifica', 'job title', 'title', 'position', 'organization title',
      'organization 1 - title'],
    email: ['email', 'e-mail', 'mail', 'email address', 'e-mail address', 'e-mail 1 - value', 'email 1'],
    phone: ['telefono', 'cellulare', 'tel', 'phone', 'mobile', 'mobile phone', 'phone number',
      'phone 1 - value', 'primary phone'],
    city: ['citta', 'localita', 'city', 'address 1 - city', 'home city', 'business city'],
    category: ['categoria', 'category'],
    tags: ['tag', 'tags', 'etichette', 'labels', 'group membership'],
    website: ['sito', 'sito web', 'website', 'web', 'url', 'website 1 - value', 'web page'],
    linkedin: ['linkedin'],
    notes: ['note', 'nota', 'notes'],
    birthday: ['compleanno', 'data di nascita', 'birthday'],
  };

  function emptyDb() {
    return {
      version: SCHEMA_VERSION,
      contacts: [],
      tasks: [],
      projects: [],
      interactions: [],
      decisions: [],
      deleted: {}, // id -> data di eliminazione: serve alla sincronizzazione per propagare le eliminazioni
      meta: { createdAt: new Date().toISOString(), lastBackupAt: null },
    };
  }

  /** JSON con chiavi ordinate: due contenuti uguali producono sempre la stessa stringa. */
  function stableStringify(v) {
    if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined)
        .map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
    }
    return JSON.stringify(v ?? null);
  }

  /** Porta dati di qualunque provenienza (import, versioni precedenti) alla forma attesa. */
  function normalizeDb(raw) {
    const db = emptyDb();
    if (!raw || typeof raw !== 'object') return db;
    for (const c of COLLECTIONS) {
      db[c] = Array.isArray(raw[c]) ? raw[c].filter((x) => x && typeof x === 'object' && x.id) : [];
    }
    db.meta = { ...db.meta, ...(raw.meta && typeof raw.meta === 'object' ? raw.meta : {}) };
    if (raw.deleted && typeof raw.deleted === 'object' && !Array.isArray(raw.deleted)) {
      for (const [id, at] of Object.entries(raw.deleted)) if (typeof at === 'string') db.deleted[id] = at;
    }
    db.contacts.forEach((c) => { c.tags = U.parseTags(c.tags); });
    db.projects.forEach((p) => {
      p.tags = U.parseTags(p.tags);
      p.contactIds = Array.isArray(p.contactIds) ? p.contactIds : [];
      p.links = Array.isArray(p.links) ? p.links.filter((l) => l && l.url) : [];
    });
    db.tasks.forEach((t) => { if (!LABELS.taskStatus[t.status]) t.status = 'todo'; });
    return db;
  }

  function createStore(storage) {
    let db = load();
    const listeners = new Set();
    const now = () => new Date().toISOString();

    function load() {
      let raw = null;
      try {
        raw = storage ? storage.getItem(STORAGE_KEY) : null;
        return raw ? normalizeDb(JSON.parse(raw)) : emptyDb();
      } catch (err) {
        // Non sovrascrivere mai dati illeggibili: ne conserviamo una copia.
        console.error('CRM: dati non leggibili, copia di sicurezza salvata', err);
        try { storage.setItem(`${STORAGE_KEY}:illeggibile-${Date.now()}`, raw); } catch (e) { /* ignora */ }
        return emptyDb();
      }
    }

    let lastDates;
    let areaIndex;
    function persist() {
      lastDates=null;
      areaIndex=null;
      if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(db));
      listeners.forEach((fn) => fn());
    }

    function subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    /* ---------- CRUD ---------- */

    function all(coll) { return db[coll]; }

    /** true se l'elemento è stato eliminato, qui o su un altro dispositivo. */
    const wasDeleted = (id) => !!db.deleted[id];

    function get(coll, id) { return db[coll].find((x) => x.id === id) || null; }

    function save(coll, data) {
      const list = db[coll];
      const idx = data.id ? list.findIndex((x) => x.id === data.id) : -1;
      let item;
      if (idx >= 0) {
        item = { ...list[idx], ...data, updatedAt: now() };
        list[idx] = item;
      } else {
        item = { ...data, id: data.id || U.uid(), createdAt: now(), updatedAt: now() };
        list.push(item);
      }
      if (coll === 'tasks') {
        if (item.status === 'done' && !item.completedAt) item.completedAt = now();
        if (item.status !== 'done') item.completedAt = null;
      }
      if (coll === 'contacts') item.tags = U.parseTags(item.tags);
      if (coll === 'projects') {
        item.tags = U.parseTags(item.tags);
        item.contactIds = item.contactIds || [];
        item.links = item.links || [];
      }
      persist();
      return item;
    }

    /** Quanti elementi collegati verrebbero eliminati insieme a uno o più elementi. */
    function removalImpact(coll, idOrIds) {
      const ids = new Set(Array.isArray(idOrIds) ? idOrIds : [idOrIds]);
      if (coll === 'projects') {
        return {
          tasks: db.tasks.filter((t) => ids.has(t.projectId)).length,
          interactions: db.interactions.filter((i) => ids.has(i.projectId) && !i.contactId).length,
        };
      }
      if (coll === 'contacts') {
        return {
          tasks: 0,
          interactions: db.interactions.filter((i) => ids.has(i.contactId) && !i.projectId).length,
        };
      }
      return { tasks: 0, interactions: 0 };
    }

    /** Elimina senza salvare: lascia una traccia (tombstone) per la sincronizzazione. */
    function dropWhere(c, test, stamp) {
      let n = 0;
      db[c] = db[c].filter((x) => {
        if (!test(x)) return true;
        db.deleted[x.id] = stamp;
        n++;
        return false;
      });
      return n;
    }

    function removeOne(coll, id, stamp) {
      const touch = (x, change) => { change(x); x.updatedAt = stamp; };
      const n = dropWhere(coll, (x) => x.id === id, stamp);
      if (!n) return 0;
      if (coll === 'contacts') {
        db.tasks.forEach((t) => { if (t.contactId === id) touch(t, () => { t.contactId = ''; }); });
        db.projects.forEach((p) => {
          if (p.contactIds.includes(id)) touch(p, () => { p.contactIds = p.contactIds.filter((c) => c !== id); });
        });
        dropWhere('interactions', (i) => i.contactId === id && !i.projectId, stamp);
        db.interactions.forEach((i) => { if (i.contactId === id) touch(i, () => { i.contactId = ''; }); });
      }
      if (coll === 'projects') {
        dropWhere('tasks', (t) => t.projectId === id, stamp);
        dropWhere('interactions', (i) => i.projectId === id && !i.contactId, stamp);
        db.interactions.forEach((i) => { if (i.projectId === id) touch(i, () => { i.projectId = ''; }); });
      }
      return n;
    }

    function remove(coll, id) {
      removeOne(coll, id, now());
      persist();
    }

    /** Elimina più elementi della stessa raccolta con un solo salvataggio. Restituisce quanti ne ha eliminati. */
    function removeMany(coll, ids) {
      const stamp = now();
      let n = 0;
      for (const id of new Set(ids)) n += removeOne(coll, id, stamp);
      if (n) persist();
      return n;
    }

    /** Applica a più elementi una modifica: change(item) restituisce i campi da cambiare (o null per saltarlo). */
    function updateMany(coll, ids, change) {
      const wanted = new Set(ids);
      const stamp = now();
      let n = 0;
      db[coll] = db[coll].map((x) => {
        if (!wanted.has(x.id)) return x;
        const patch = change(x);
        if (!patch) return x;
        const item = { ...x, ...patch };
        if (item.tags !== undefined) item.tags = U.parseTags(item.tags);
        if (stableStringify(item) === stableStringify(x)) return x;
        item.updatedAt = stamp;
        if (coll === 'tasks') {
          if (item.status === 'done' && !item.completedAt) item.completedAt = stamp;
          if (item.status !== 'done') item.completedAt = null;
        }
        n++;
        return item;
      });
      if (n) persist();
      return n;
    }

    /** Esegue fn e restituisce, oltre al suo risultato, quanto serve per annullarla:
     *  le versioni precedenti degli elementi modificati o eliminati e gli id di quelli creati. */
    function undoable(fn) {
      const before = new Map();
      for (const c of COLLECTIONS) for (const x of db[c]) before.set(x.id, [c, JSON.stringify(x)]);
      const result = fn();
      const items = [];
      const created = [];
      const seen = new Set();
      for (const c of COLLECTIONS) {
        for (const x of db[c]) {
          seen.add(x.id);
          const b = before.get(x.id);
          if (!b) created.push([c, x.id]);
          else if (b[1] !== JSON.stringify(x)) items.push([b[0], JSON.parse(b[1])]);
        }
      }
      for (const [id, [c, json]] of before) if (!seen.has(id)) items.push([c, JSON.parse(json)]);
      return { result, undo: items.length || created.length ? { items, created } : null };
    }

    /** Annulla un'operazione registrata con undoable(). Gli elementi ripristinati ricevono una data
     *  di modifica nuova, così il ripristino prevale anche sugli altri dispositivi sincronizzati. */
    function restore(token) {
      if (!token) return 0;
      const stamp = now();
      for (const [c, id] of token.created) dropWhere(c, (x) => x.id === id, stamp);
      for (const [c, item] of token.items) {
        // Deve risultare più recente dell'eliminazione, anche se avvenuta nello stesso millisecondo.
        const del = db.deleted[item.id];
        const at = del && del >= stamp ? new Date(new Date(del).getTime() + 1).toISOString() : stamp;
        const copy = { ...item, updatedAt: at };
        const idx = db[c].findIndex((x) => x.id === item.id);
        if (idx >= 0) db[c][idx] = copy; else db[c].push(copy);
        delete db.deleted[item.id];
      }
      persist();
      return token.items.length;
    }

    /* ---------- Raggruppamenti ---------- */

    const GROUP_BY = {
      category: 'Categoria', company: 'Azienda / ente', tag: 'Tag', city: 'Città', letter: 'Iniziale',
      followup: 'Follow-up', recency: 'Ultimo contatto',
    };

    /** Divide un elenco (già ordinato) di contatti in gruppi { key, label, items }.
     *  Con "tag" un contatto compare in ogni gruppo dei suoi tag. I gruppi "senza…" vanno in fondo. */
    function groupContacts(list, by, ref = U.today()) {
      if (!GROUP_BY[by]) return [{ key: '', label: '', items: list.slice() }];
      const groups = new Map();
      const put = (c, key, label, rank = 0) => {
        if (!groups.has(key)) groups.set(key, { key, label, rank, items: [] });
        groups.get(key).items.push(c);
      };
      const catOrder = Object.keys(LABELS.category);
      const byText = (c, field, none) => {
        const v = String(c[field] || '').trim();
        if (v) put(c, 'k:' + U.norm(v), v); else put(c, '', none, 99);
      };
      for (const c of list) {
        if (by === 'category') {
          if (LABELS.category[c.category]) put(c, c.category, LABELS.category[c.category], catOrder.indexOf(c.category));
          else put(c, '', 'Senza categoria', 99);
        } else if (by === 'company') byText(c, 'company', 'Senza azienda');
        else if (by === 'city') byText(c, 'city', 'Senza città');
        else if (by === 'tag') {
          if (c.tags.length) c.tags.forEach((t) => put(c, 't:' + t.toLowerCase(), t));
          else put(c, '', 'Senza tag', 99);
        } else if (by === 'letter') {
          const ch = U.norm(contactName(c)).charAt(0).toUpperCase();
          if (/[A-Z]/.test(ch)) put(c, ch, ch); else put(c, '#', '#', 99);
        } else if (by === 'followup') {
          const fu = followUpOf(c);
          const d = fu ? U.daysBetween(ref, fu.due) : null;
          if (d === null) put(c, 'none', 'Nessun follow-up', 99);
          else if (d < 0) put(c, 'late', 'Da ricontattare (scaduto)', 0);
          else if (d <= 7) put(c, 'week', 'Entro 7 giorni', 1);
          else if (d <= 30) put(c, 'month', 'Entro un mese', 2);
          else put(c, 'later', 'Più avanti', 3);
        } else if (by === 'recency') {
          const last = lastInteractionDate(c.id);
          const d = last ? U.daysBetween(last, ref) : null;
          if (d === null) put(c, 'never', 'Mai contattati', 99);
          else if (d <= 30) put(c, 'm1', 'Negli ultimi 30 giorni', 0);
          else if (d <= 90) put(c, 'm3', 'Da 1 a 3 mesi fa', 1);
          else if (d <= 180) put(c, 'm6', 'Da 3 a 6 mesi fa', 2);
          else put(c, 'old', 'Oltre 6 mesi fa', 3);
        }
      }
      // Per azienda, città e tag i gruppi più numerosi vengono prima: sono i "cluster" più rilevanti.
      const bySize = ['company', 'city', 'tag'].includes(by);
      return [...groups.values()]
        .sort((a, b) => a.rank - b.rank || (bySize ? b.items.length - a.items.length : 0) || a.label.localeCompare(b.label, 'it'))
        .map(({ key, label, items }) => ({ key, label, items }));
    }

    /* ---------- Duplicati ---------- */

    function phoneKey(phone) {
      let d = String(phone || '').replace(/\D/g, '');
      if (d.startsWith('00')) d = d.slice(2);
      return d.length >= 8 ? d.slice(-9) : '';
    }

    /** Gruppi di contatti che sembrano la stessa persona (stessa email, stesso telefono o stesso nome e cognome).
     *  Le coppie segnate come "non duplicati" (campo distinctFrom) vengono ignorate. */
    function findDuplicates() {
      const buckets = new Map();
      const add = (key, c) => { if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(c); };
      for (const c of db.contacts) {
        if (c.email) add('e:' + c.email.trim().toLowerCase(), c);
        const profile=U.norm(c.linkedin).match(/^(?:https?:\/\/)?(?:[a-z]+\.)?linkedin\.com\/in\/([^/?#]+)/);
        if(profile)add('li:'+profile[1],c);
        const ph = phoneKey(c.phone);
        if (ph) add('p:' + ph, c);
        if (c.firstName && c.lastName) add('n:' + U.norm(c.firstName + ' ' + c.lastName), c);
      }
      const parent = new Map(db.contacts.map((c) => [c.id, c.id]));
      const find = (id) => { while (parent.get(id) !== id) id = parent.get(id); return id; };
      const distinct = (a, b) => (a.distinctFrom || []).includes(b.id) || (b.distinctFrom || []).includes(a.id);
      for (const list of buckets.values()) {
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            if (list[i].id === list[j].id || distinct(list[i], list[j])) continue;
            parent.set(find(list[i].id), find(list[j].id));
          }
        }
      }
      const groups = new Map();
      for (const c of db.contacts) {
        const r = find(c.id);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r).push(c);
      }
      const filled = (c) => Object.values(c).filter((v) => v && (!Array.isArray(v) || v.length)).length;
      return [...groups.values()].filter((g) => g.length > 1)
        .map((g) => g.sort((a, b) => filled(b) - filled(a) || (a.createdAt || '').localeCompare(b.createdAt || '')))
        .sort((a, b) => contactName(a[0]).localeCompare(contactName(b[0]), 'it'));
    }

    /** Segna un gruppo di contatti come persone diverse: non verranno più proposti come duplicati. */
    function markDistinct(ids) {
      return updateMany('contacts', ids, (c) => ({
        distinctFrom: [...new Set([...(c.distinctFrom || []), ...ids.filter((id) => id !== c.id)])],
      }));
    }

    const MERGE_FIELDS = ['firstName', 'lastName', 'company', 'role', 'email', 'phone', 'city', 'category',
      'website', 'linkedin', 'birthday', 'cadenceDays','sector','level','network'];

    /** Unisce più contatti in uno: completa i campi vuoti, unisce tag e note e sposta su di esso
     *  attività, interazioni e progetti degli altri, che vengono poi eliminati. */
    function mergeContacts(keepId, otherIds) {
      const keep = get('contacts', keepId);
      const others = otherIds.filter((id) => id !== keepId).map((id) => get('contacts', id)).filter(Boolean);
      if (!keep || !others.length) return keep;
      const stamp = now();
      const merged = { ...keep };
      for (const o of others) {
        for (const f of MERGE_FIELDS) if (!merged[f] && o[f]) merged[f] = o[f];
        merged.tags = [...merged.tags, ...o.tags];
        const notes = (o.notes || '').trim();
        if (notes && !(merged.notes || '').includes(notes)) merged.notes = [merged.notes, notes].filter(Boolean).join('\n\n');
        if (U.isISODate(o.followUpDate) && (!U.isISODate(merged.followUpDate) || o.followUpDate < merged.followUpDate)) merged.followUpDate = o.followUpDate;
        if (o.createdAt && o.createdAt < (merged.createdAt || stamp)) merged.createdAt = o.createdAt;
      }
      const gone = new Set(others.map((o) => o.id));
      merged.tags = U.parseTags(merged.tags);
      if ([keep, ...others].some((c) => Array.isArray(c.areas))) merged.areas = [...new Set([keep, ...others].flatMap(contactAreas))];
      merged.distinctFrom = (merged.distinctFrom || []).filter((id) => !gone.has(id));
      merged.updatedAt = stamp;
      db.contacts[db.contacts.findIndex((x) => x.id === keepId)] = merged;
      const touch = (x) => { x.updatedAt = stamp; };
      db.tasks.forEach((t) => { if (gone.has(t.contactId)) { t.contactId = keepId; touch(t); } });
      db.interactions.forEach((i) => { if (gone.has(i.contactId)) { i.contactId = keepId; touch(i); } });
      db.projects.forEach((p) => {
        if (p.contactIds.some((id) => gone.has(id))) {
          p.contactIds = [...new Set(p.contactIds.map((id) => (gone.has(id) ? keepId : id)))];
          touch(p);
        }
      });
      dropWhere('contacts', (c) => gone.has(c.id), stamp);
      persist();
      return merged;
    }

    /** Registra un'interazione e aggiorna il follow-up del contatto:
     *  - con nextFollowUp indicato, diventa la nuova data di follow-up;
     *  - senza, un follow-up già arrivato a scadenza viene considerato fatto e azzerato. */
    function logInteraction(data, nextFollowUp) {
      const item = save('interactions', data);
      const c = item.contactId ? get('contacts', item.contactId) : null;
      if (c) {
        if (U.isISODate(nextFollowUp)) save('contacts', { id: c.id, followUpDate: nextFollowUp });
        else if (U.isISODate(c.followUpDate) && c.followUpDate <= item.date) save('contacts', { id: c.id, followUpDate: '' });
      }
      return item;
    }

    /* ---------- Ambiti (SIAVS, ETS, Studio, Personale) ---------- */

    /** Ambiti dei progetti di ogni contatto e contatti "vivi", ricalcolati solo quando cambiano i dati. */
    function areaIdx() {
      if (areaIndex) return areaIndex;
      const places = new Map(db.projects.map((p) => [p.id, A.placeOf(p)]));
      const byContact = new Map();
      const used = new Set();
      const link = (cid, pid) => {
        if (!cid) return;
        used.add(cid);
        const pl = places.get(pid);
        if (!pl || !pl.area) return;
        if (!byContact.has(cid)) byContact.set(cid, new Set());
        byContact.get(cid).add(pl.area);
      };
      db.projects.forEach((p) => p.contactIds.forEach((cid) => link(cid, p.id)));
      db.tasks.forEach((t) => link(t.contactId, t.projectId));
      db.interactions.forEach((i) => { if (i.contactId) used.add(i.contactId); });
      return (areaIndex = { places, byContact, used });
    }

    function contactAreas(c) { return A.areasOf(c, [...(areaIdx().byContact.get(c.id) || [])]); }

    /** Ambito di un'attività: quello del progetto; senza progetto, quello indicato sull'attività. */
    function taskPlace(t) {
      return areaIdx().places.get(t.projectId) || { area: A.AREAS[t.area] ? t.area : '', line: '' };
    }

    /** L'elemento rientra nell'ambito (e nella linea) scelti? Senza ambito rientra tutto. */
    function inArea(coll, x, area, line = '') {
      if (!area) return true;
      const ok = (pl) => A.within(pl, area, line);
      const mine = (c) => contactAreas(c).some((a) => A.areasIn(area).includes(a));
      if (coll === 'projects') return ok(A.placeOf(x));
      if (coll === 'tasks') return ok(taskPlace(x));
      if (coll === 'contacts') return mine(x);
      const pl = areaIdx().places.get(x.projectId);
      if (pl) return ok(pl);
      const c = x.contactId && get('contacts', x.contactId);
      return !!c && mine(c);
    }

    /** Collegamento importato da LinkedIn e mai usato: nessuna categoria, altro tag, scambio o progetto. */
    function isLinkedInOnly(c) {
      return c.tags.length === 1 && c.tags[0].toLowerCase() === 'linkedin' && !c.category && !c.followUpDate
        && !c.cadenceDays && !Array.isArray(c.areas) && !areaIdx().used.has(c.id);
    }

    /* ---------- Query ---------- */

    function contactName(c) {
      if (!c) return '';
      return [c.firstName, c.lastName].filter(Boolean).join(' ') || c.company || 'Senza nome';
    }

    function sortContacts(list) {
      return list.slice().sort((a, b) => contactName(a).localeCompare(contactName(b), 'it'));
    }

    function byDateDesc(a, b) {
      return (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '');
    }

    function interactionsFor({ contactId, projectId } = {}) {
      return db.interactions
        .filter((i) => (!contactId || i.contactId === contactId) && (!projectId || i.projectId === projectId))
        .sort(byDateDesc);
    }

    function lastInteractionDate(contactId) {
      if(!lastDates){
        lastDates=new Map();
        for(const i of db.interactions)if(i.date>(lastDates.get(i.contactId)||''))lastDates.set(i.contactId,i.date);
      }
      return lastDates.get(contactId)||null;
    }

    /** Quando ricontattare: la data esplicita o, se impostata, la cadenza dall'ultimo contatto. */
    function followUpOf(c) {
      const candidates = [];
      if (U.isISODate(c.followUpDate)) candidates.push({ due: c.followUpDate, reason: 'date' });
      const cadence = Number(c.cadenceDays);
      if (cadence > 0) {
        const base = lastInteractionDate(c.id) || (c.createdAt ? U.toISO(new Date(c.createdAt)) : U.today());
        candidates.push({ due: U.addDays(base, cadence), reason: 'cadence' });
      }
      candidates.sort((a, b) => a.due.localeCompare(b.due));
      return candidates[0] || null;
    }

    function followUps(ref = U.today(), horizonDays = 7) {
      const limit = U.addDays(ref, horizonDays);
      return db.contacts
        .map((c) => ({ contact: c, ...followUpOf(c) }))
        .filter((x) => x.due && x.due <= limit)
        .sort((a, b) => a.due.localeCompare(b.due));
    }

    function compareTasks(a, b) {
      const da = a.due || '9999-99-99';
      const dbb = b.due || '9999-99-99';
      return da.localeCompare(dbb)
        || (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1)
        || (a.createdAt || '').localeCompare(b.createdAt || '');
    }

    function tasksFor({ contactId, projectId, open } = {}) {
      return db.tasks
        .filter((t) => (!contactId || t.contactId === contactId)
          && (!projectId || t.projectId === projectId)
          && (open === undefined || (t.status !== 'done') === open))
        .sort(compareTasks);
    }

    function projectStats(projectId, ref = U.today()) {
      const tasks = db.tasks.filter((t) => t.projectId === projectId);
      const done = tasks.filter((t) => t.status === 'done').length;
      const overdue = tasks.filter((t) => t.status !== 'done' && t.due && t.due < ref).length;
      return {
        total: tasks.length,
        done,
        open: tasks.length - done,
        overdue,
        progress: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
      };
    }

    /** Un progetto si muove quando si registra qualcosa, si aggiunge o si completa un'attività: cambiare una data non conta.
     *  blocked: 'step' = non c'è niente da fare in programma, 'still' = fermo da due settimane senza scadenze davanti. */
    function projectPulse(p, ref = U.today()) {
      const day = (iso) => (iso ? U.toISO(new Date(iso)) : '');
      const tasks = tasksFor({ projectId: p.id });
      const open = tasks.filter((t) => t.status !== 'done');
      const last = [day(p.createdAt), ...tasks.flatMap((t) => [day(t.createdAt), day(t.completedAt)]),
        ...db.interactions.filter((i) => i.projectId === p.id && i.date <= ref).map((i) => i.date)].sort().pop() || ref;
      const still = Math.max(0, U.daysBetween(last, ref));
      const ahead = open.some((t) => t.due && t.due >= ref) || (p.dueDate && p.dueDate >= ref);
      return { last, still, open: open.length, blocked: !open.length ? 'step' : still >= 14 && !ahead ? 'still' : '' };
    }

    /** Da quando si aspetta: dalla creazione dell'attività o dall'ultimo scambio con quella persona, se più recente. */
    function waitingSince(t) {
      const created = t.createdAt ? U.toISO(new Date(t.createdAt)) : U.today();
      const last = t.contactId ? lastInteractionDate(t.contactId) || '' : '';
      return last > created && last <= U.today() ? last : created;
    }

    function projectsOfContact(contactId) {
      return db.projects.filter((p) => p.contactIds.includes(contactId)
        || db.tasks.some((t) => t.projectId === p.id && t.contactId === contactId));
    }

    function upcomingBirthdays(ref = U.today(), horizonDays = 30) {
      const limit = U.addDays(ref, horizonDays);
      return db.contacts
        .filter((c) => U.isISODate(c.birthday))
        .map((c) => ({ contact: c, date: U.nextAnniversary(c.birthday, ref) }))
        .filter((x) => x.date <= limit)
        .sort((a, b) => a.date.localeCompare(b.date));
    }

    function allTags() {
      const set = new Map();
      for (const c of db.contacts) for (const t of c.tags) set.set(t.toLowerCase(), t);
      return [...set.values()].sort((a, b) => a.localeCompare(b, 'it'));
    }

    /** Prima chi ha la parola nel nome, poi chi ce l'ha altrove; i collegamenti solo LinkedIn restano in fondo. */
    function search(query, limit = 6) {
      if (!U.norm(query)) return { contacts: [], projects: [], tasks: [], interactions: [] };
      const words = U.norm(query).split(/\s+/);
      const rank = (c) => {
        const name = U.norm(contactName(c)).split(/\s+/);
        return (words.every((w) => name.some((n) => n.startsWith(w))) ? 0 : 2) + (isLinkedInOnly(c) ? 1 : 0);
      };
      const found = db.contacts.filter((c) => U.matches(query, contactName(c), c.company, c.role, c.email, c.phone, c.city, c.tags, c.notes));
      const closed = (x) => ['done', 'archived'].includes(x.status);
      return {
        contacts: sortContacts(found).map((c) => [rank(c), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => c).slice(0, limit),
        projects: db.projects.filter((p) => U.matches(query, p.name, p.description, p.tags)).sort((a, b) => closed(a) - closed(b)).slice(0, limit),
        tasks: db.tasks.filter((t) => U.matches(query, t.title, t.notes)).sort((a, b) => closed(a) - closed(b) || compareTasks(a, b)).slice(0, limit),
        interactions: interactionsFor().filter((i) => U.matches(query, i.summary)).slice(0, 3),
      };
    }

    function isEmpty() {
      return COLLECTIONS.every((c) => c === 'decisions' || db[c].length === 0);
    }

    function counts() {
      return Object.fromEntries(COLLECTIONS.map((c) => [c, db[c].length]));
    }

    /* ---------- Backup, import ed export ---------- */

    function exportJSON() {
      return JSON.stringify({ app: 'crm-personale', exportedAt: now(), ...db }, null, 2);
    }

    function markBackup() {
      db.meta.lastBackupAt = now();
      persist();
    }

    /** mode = 'replace' (sostituisce tutto) | 'merge' (unisce per id, vince la versione più recente). */
    function importJSON(text, mode = 'merge') {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !COLLECTIONS.some((c) => Array.isArray(parsed[c]))) {
        throw new Error('Il file non sembra un backup del CRM.');
      }
      if (mode !== 'replace') return mergeData(parsed);
      const incoming = normalizeDb(parsed);
      // Ciò che non è nel backup risulta eliminato: così la sostituzione vale anche per i dispositivi sincronizzati.
      const keep = new Set(COLLECTIONS.flatMap((c) => incoming[c].map((x) => x.id)));
      const stamp = now();
      const deleted = { ...db.deleted, ...incoming.deleted };
      for (const c of COLLECTIONS) for (const x of db[c]) if (!keep.has(x.id)) deleted[x.id] = stamp;
      for (const id of keep) delete deleted[id];
      incoming.deleted = deleted;
      incoming.meta.lastBackupAt = db.meta.lastBackupAt;
      db = incoming;
      persist();
      return { added: COLLECTIONS.reduce((n, c) => n + db[c].length, 0), updated: 0, removed: 0 };
    }

    /** Unisce dati provenienti da un backup o da un altro dispositivo.
     *  Per ogni elemento vince la versione modificata più di recente; le eliminazioni si propagano. */
    function mergeData(raw) {
      const incoming = normalizeDb(raw);
      const result = { added: 0, updated: 0, removed: 0 };
      let tombstonesChanged = false;
      for (const [id, at] of Object.entries(incoming.deleted)) {
        if (!db.deleted[id] || at > db.deleted[id]) { db.deleted[id] = at; tombstonesChanged = true; }
      }
      const isDeleted = (x) => db.deleted[x.id] && db.deleted[x.id] >= (x.updatedAt || '');
      for (const c of COLLECTIONS) {
        const byId = new Map(db[c].map((x, i) => [x.id, i]));
        for (const item of incoming[c]) {
          if (isDeleted(item)) continue;
          if (byId.has(item.id)) {
            const idx = byId.get(item.id);
            if ((item.updatedAt || '') > (db[c][idx].updatedAt || '')) {
              db[c][idx] = item;
              result.updated++;
            }
          } else {
            db[c].push(item);
            byId.set(item.id, db[c].length - 1);
            result.added++;
          }
        }
        const before = db[c].length;
        db[c] = db[c].filter((x) => !isDeleted(x));
        result.removed += before - db[c].length;
      }
      // Un elemento ricreato o modificato dopo l'eliminazione torna valido.
      for (const c of COLLECTIONS) for (const x of db[c]) if (db.deleted[x.id]) { delete db.deleted[x.id]; tombstonesChanged = true; }
      if (result.added || result.updated || result.removed || tombstonesChanged) persist();
      return result;
    }

    /** Contenuto da sincronizzare (senza le informazioni locali come la data dell'ultimo backup). */
    function syncPayload() {
      const out = { app: 'crm-personale', version: SCHEMA_VERSION, deleted: { ...db.deleted } };
      for (const c of COLLECTIONS) out[c] = db[c].slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      return out;
    }

    /** true se un contenuto remoto coincide con i dati locali. */
    function matchesPayload(raw) {
      const other = normalizeDb(raw);
      const mine = syncPayload();
      if (stableStringify(mine.deleted) !== stableStringify(other.deleted)) return false;
      const sorted = (list) => list.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      return COLLECTIONS.every((c) => stableStringify(mine[c]) === stableStringify(sorted(other[c])));
    }

    function contactKey(c) {
      if (c.email) return 'e:' + c.email.trim().toLowerCase();
      return 'n:' + U.norm(contactName(c)) + '|' + U.norm(c.company);
    }

    /** Aggiunge contatti importati evitando i duplicati (stessa email o stesso nome+azienda). */
    function importContacts(list) {
      const existing = new Set(db.contacts.map(contactKey));
      let added = 0;
      let skipped = 0;
      const stamp = now();
      for (const raw of list) {
        const c = {
          firstName: '', lastName: '', company: '', role: '', email: '', phone: '', city: '',
          category: '', website: '', linkedin: '', birthday: '', notes: '', followUpDate: '', cadenceDays: '',
          ...raw,
        };
        c.tags = U.parseTags(c.tags);
        if (!LABELS.category[c.category]) {
          const match = Object.entries(LABELS.category)
            .find(([k, v]) => U.norm(v) === U.norm(c.category) || k === U.norm(c.category));
          c.category = match ? match[0] : '';
        }
        const key = contactKey(c);
        if (!(c.firstName || c.lastName || c.company) || existing.has(key)) { skipped++; continue; }
        existing.add(key);
        db.contacts.push({ ...c, id: U.uid(), createdAt: stamp, updatedAt: stamp });
        added++;
      }
      if (added) persist();
      return { added, skipped };
    }

    function contactsFromCSV(text) {
      const rows = U.parseCSV(text);
      if (rows.length < 2) return [];
      const header = rows[0].map((h) => U.norm(h).replace(/[*_]/g, ' ').replace(/\s+/g, ' ').trim());
      const colFor = {};
      for (const [field, names] of Object.entries(CSV_HEADERS)) {
        const idx = header.findIndex((h) => names.includes(h));
        if (idx >= 0) colFor[field] = idx;
      }
      return rows.slice(1).map((r) => {
        const c = {};
        for (const [field, idx] of Object.entries(colFor)) c[field] = (r[idx] || '').trim();
        if (c.fullName && !c.firstName && !c.lastName) {
          const parts = c.fullName.split(/\s+/);
          c.firstName = parts.shift();
          c.lastName = parts.join(' ');
        }
        delete c.fullName;
        if (c.tags) {
          c.tags = c.tags.split(/:::|,|;/).map((t) => t.replace(/^\*\s*/, '').trim())
            .filter((t) => t && !/^mycontacts$|^starred$/i.test(t));
        }
        if (c.birthday) c.birthday = U.normalizeBirthday(c.birthday);
        return c;
      });
    }

    function contactsCSV(ids) {
      const header = ['Nome', 'Cognome', 'Azienda', 'Ruolo', 'Email', 'Telefono', 'Città', 'Categoria',
        'Tag', 'Sito', 'LinkedIn', 'Compleanno', 'Note', 'Ultimo contatto', 'Prossimo follow-up'];
      const only = ids ? new Set(ids) : null;
      const rows = sortContacts(only ? db.contacts.filter((c) => only.has(c.id)) : db.contacts).map((c) => [
        c.firstName, c.lastName, c.company, c.role, c.email, c.phone, c.city,
        LABELS.category[c.category] || '', c.tags.join(', '), c.website, c.linkedin, c.birthday, c.notes,
        lastInteractionDate(c.id) || '', (followUpOf(c) || {}).due || '',
      ]);
      return U.toCSV([header, ...rows]);
    }

    function reset() {
      db = emptyDb();
      persist();
    }

    function replaceAll(data) {
      db = normalizeDb(data);
      persist();
    }

    return {
      LABELS, subscribe, all, get, save, remove, removeMany, updateMany, undoable, restore, removalImpact,
      wasDeleted,
      findDuplicates, markDistinct, mergeContacts, groupContacts, GROUP_BY, logInteraction, mergeData, syncPayload, matchesPayload,
      contactName, sortContacts, interactionsFor, lastInteractionDate, followUpOf, followUps,
      tasksFor, compareTasks, projectStats, projectPulse, waitingSince, projectsOfContact, upcomingBirthdays, allTags, search,
      contactAreas, taskPlace, inArea, isLinkedInOnly, isEmpty, counts, exportJSON, markBackup, importJSON, importContacts, contactsFromCSV,
      contactsCSV, reset, replaceAll,
      get meta() { return db.meta; },
    };
  }

  /* ---------- Dati di esempio (inventati, con date relative a oggi) ---------- */
  function demoData(ref = U.today()) {
    const d = (n) => U.addDays(ref, n);
    const ts = new Date().toISOString();
    const base = { createdAt: ts, updatedAt: ts };
    const contacts = [
      { id: 'c1', firstName: 'Giulia', lastName: 'Ferraris', company: 'Studio Ferraris & Partners', role: 'Avvocata', email: 'giulia.ferraris@example.com', phone: '+39 333 000 1111', city: 'Milano', category: 'partner', tags: ['legale', 'networking'], website: '', linkedin: '', birthday: U.addDays(ref, 12).replace(/^\d{4}/, '1984'), notes: 'Conosciuta al convegno sul Terzo Settore. Molto disponibile per pareri rapidi.', followUpDate: d(2), cadenceDays: '' },
      { id: 'c2', firstName: 'Marco', lastName: 'Bellini', company: 'Fondazione Orizzonti', role: 'Direttore generale', email: 'm.bellini@example.org', phone: '+39 347 000 2222', city: 'Torino', category: 'istituzione', tags: ['finanziatore', 'bandi'], website: 'example.org', linkedin: '', birthday: '', notes: 'Interessato a co-finanziare progetti di formazione.', followUpDate: '', cadenceDays: 30 },
      { id: 'c3', firstName: 'Sara', lastName: 'Conti', company: 'Conti Digital', role: 'Web designer', email: 'sara@example.com', phone: '+39 320 000 3333', city: 'Bologna', category: 'fornitore', tags: ['sito web'], website: '', linkedin: '', birthday: '', notes: '', followUpDate: d(-1), cadenceDays: '' },
      { id: 'c4', firstName: 'Luca', lastName: 'Moretti', company: 'Moretti Srl', role: 'CEO', email: 'luca.moretti@example.com', phone: '+39 335 000 4444', city: 'Roma', category: 'cliente', tags: ['sponsor'], website: '', linkedin: '', birthday: '', notes: 'Preferisce essere contattato al mattino.', followUpDate: d(5), cadenceDays: 45 },
      { id: 'c5', firstName: 'Elena', lastName: 'Ricci', company: '', role: '', email: 'elena.ricci@example.com', phone: '', city: 'Napoli', category: 'amico', tags: [], website: '', linkedin: '', birthday: U.addDays(ref, 3).replace(/^\d{4}/, '1990'), notes: '', followUpDate: '', cadenceDays: 60 },
    ].map((c) => ({ ...base, ...c }));
    const projects = [
      { id: 'p1', area: 'siavs', line: 'consulenza', name: 'Nuovo sito istituzionale', description: 'Rifacimento completo del sito: nuova grafica, sezione progetti e area donazioni.', status: 'active', priority: 'high', startDate: d(-20), dueDate: d(25), contactIds: ['c3'], tags: ['comunicazione'], links: [{ label: 'Bozza grafica', url: 'https://example.com/bozza' }, { label: 'Cartella documenti', url: 'https://example.com/drive' }] },
      { id: 'p2', area: 'ets', line: 'associazione', name: 'Bando formazione 2027', description: 'Candidatura al bando con la Fondazione come partner finanziatore.', status: 'active', priority: 'medium', startDate: d(-5), dueDate: d(40), contactIds: ['c2', 'c1'], tags: ['bandi'], links: [{ label: 'Testo del bando', url: 'https://example.org/bando' }] },
      { id: 'p3', area: 'personale', line: '', name: 'Evento di networking primaverile', description: 'Idea: incontro con partner e sponsor in primavera.', status: 'idea', priority: 'low', startDate: '', dueDate: '', contactIds: ['c4'], tags: ['eventi'], links: [] },
    ].map((p) => ({ ...base, ...p }));
    const tasks = [
      { id: 't1', title: 'Approvare il wireframe della home', notes: '', status: 'doing', priority: 'high', due: d(0), projectId: 'p1', contactId: 'c3' },
      { id: 't2', title: 'Inviare i testi della sezione "Chi siamo"', notes: '', status: 'todo', priority: 'medium', due: d(-2), projectId: 'p1', contactId: 'c3' },
      { id: 't3', title: 'Raccogliere le foto per il sito', notes: '', status: 'done', priority: 'low', due: d(-6), projectId: 'p1', contactId: '' },
      { id: 't4', title: 'Bozza del piano economico', notes: 'Usare il modello dello scorso anno.', status: 'todo', priority: 'high', due: d(4), projectId: 'p2', contactId: '' },
      { id: 't5', title: 'Lettera di partenariato dalla Fondazione', notes: '', status: 'waiting', priority: 'medium', due: d(10), projectId: 'p2', contactId: 'c2' },
      { id: 't6', title: 'Verificare la clausola di riservatezza', notes: '', status: 'todo', priority: 'medium', due: d(1), projectId: 'p2', contactId: 'c1' },
      { id: 't7', title: 'Rinnovare l\'abbonamento al dominio', notes: '', status: 'todo', priority: 'low', due: d(15), projectId: '', contactId: '' },
    ].map((t) => ({ ...base, completedAt: t.status === 'done' ? ts : null, ...t }));
    const interactions = [
      { id: 'i1', type: 'meeting', date: d(-3), contactId: 'c3', projectId: 'p1', summary: 'Revisione della prima proposta grafica: ok i colori, da rivedere il menu.' },
      { id: 'i2', type: 'call', date: d(-8), contactId: 'c2', projectId: 'p2', summary: 'Disponibile come partner. Attende la bozza del progetto entro fine mese.' },
      { id: 'i3', type: 'email', date: d(-15), contactId: 'c1', projectId: '', summary: 'Inviato il contratto da rivedere.' },
      { id: 'i4', type: 'note', date: d(-5), contactId: '', projectId: 'p2', summary: 'Kick-off interno: definiti obiettivi e calendario della candidatura.' },
      { id: 'i5', type: 'message', date: d(-50), contactId: 'c4', projectId: '', summary: 'Auguri e proposta di sentirci per l\'evento di primavera.' },
    ].map((i) => ({ ...base, ...i }));
    return { version: SCHEMA_VERSION, contacts, projects, tasks, interactions, deleted: {}, meta: { createdAt: ts, lastBackupAt: null } };
  }

  const API = { createStore, normalizeDb, emptyDb, demoData, stableStringify, LABELS, STORAGE_KEY };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.CRMStore = API;
})(typeof window !== 'undefined' ? window : globalThis);
