/* CRM Personale — novità dalle mail e dal calendario.
 *
 * Un agente esterno legge la posta e scrive le sue proposte in "novita.json", accanto al file dei dati: non tocca mai i dati.
 * Qui l'app le controlla, annota da sola i fatti nel diario e chiede conferma per tutto il resto.
 * Le proposte ammesse sono solo quelle elencate in KINDS: qualunque altra cosa viene ignorata. */
(function (root) {
  'use strict';

  const node = typeof module === 'object' && module.exports;
  const U = node ? require('./utils.js') : root.CRMUtils;
  const A = node ? require('./areas.js') : root.CRMAreas;

  const STAGES = ['Da contattare', 'Primo incontro', 'Proposta', 'Negoziazione', 'Incarico', 'Persa'];
  const BOXES = { info: 'info@', gsalerno: 'g.salerno@', calendario: 'calendario' };
  const LOG_TYPES = ['email', 'call', 'meeting', 'message', 'note'];
  const LINK = /^https:\/\/(mail|calendar|meet)\.google\.com\//;

  const text = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  const optional = (v, ok) => v === undefined || v === '' || ok(v);
  const has = (s, coll, id) => optional(id, (x) => !!s.get(coll, x));
  const openTask = (s, id) => { const t = s.get('tasks', id); return t && t.status !== 'done' ? t : null; };
  const deal = (s, id) => { const p = s.get('projects', id); return p && A.isDeal(p) ? p : null; };

  /** Per ogni tipo: check restituisce il motivo del rifiuto o '', done dice se è già così, apply esegue. */
  const KINDS = {
    diary: {
      auto: true,
      check: (s, d) => (!text(d.summary, 300) ? 'manca la sintesi' : !LOG_TYPES.includes(d.type) ? 'tipo di voce non valido' : !U.isISODate(d.date) ? 'data non valida'
        : !d.projectId && !d.contactId ? 'serve un progetto o un contatto' : !has(s, 'projects', d.projectId) || !has(s, 'contacts', d.contactId) ? 'collegamento inesistente' : ''),
      done: () => false,
      apply: (s, d, id) => s.save('interactions', { id: `nov-${id}`, type: d.type, date: d.date, summary: d.summary, projectId: d.projectId || '', contactId: d.contactId || '' }),
    },
    'task-new': {
      check: (s, d) => (!text(d.title, 160) ? 'manca il titolo' : !optional(d.due, U.isISODate) ? 'data non valida' : !optional(d.status, (x) => ['todo', 'waiting'].includes(x)) ? 'stato non valido'
        : !optional(d.priority, (x) => ['high', 'medium', 'low'].includes(x)) ? 'priorità non valida' : !has(s, 'projects', d.projectId) || !has(s, 'contacts', d.contactId) ? 'collegamento inesistente' : ''),
      done: (s, d) => s.all('tasks').some((t) => t.status !== 'done' && (t.projectId || '') === (d.projectId || '') && U.norm(t.title) === U.norm(d.title)),
      apply: (s, d, id) => s.save('tasks', { id: `nov-${id}`, title: d.title, due: d.due || '', status: d.status || 'todo', priority: d.priority || 'medium', projectId: d.projectId || '', contactId: d.contactId || '', notes: '' }),
      say: (s, d) => [d.status === 'waiting' ? 'Aspetti' : 'Da fare', d.title, d.projectId, d.due],
    },
    'task-done': {
      check: (s, d) => (s.get('tasks', d.taskId) ? '' : 'attività inesistente'),
      done: (s, d) => !openTask(s, d.taskId),
      apply: (s, d) => s.save('tasks', { id: d.taskId, status: 'done' }),
      say: (s, d) => { const t = s.get('tasks', d.taskId); return ['Fatta', t.title, t.projectId]; },
    },
    'task-due': {
      check: (s, d) => (!s.get('tasks', d.taskId) ? 'attività inesistente' : !U.isISODate(d.due) ? 'data non valida' : ''),
      done: (s, d) => { const t = openTask(s, d.taskId); return !t || t.due === d.due; },
      apply: (s, d) => s.save('tasks', { id: d.taskId, due: d.due }),
      say: (s, d) => { const t = s.get('tasks', d.taskId); return ['Nuova data', t.title, t.projectId, d.due]; },
    },
    stage: {
      check: (s, d) => (!deal(s, d.projectId) ? 'non è un\'opportunità aperta' : !STAGES.includes(d.stage) ? 'fase non valida' : ''),
      done: (s, d) => s.get('projects', d.projectId).stage === d.stage,
      apply: (s, d) => s.save('projects', { id: d.projectId, stage: d.stage, ...(d.stage === 'Incarico' ? { status: 'active', probability: 100 } : d.stage === 'Persa' ? { status: 'archived', probability: 0 } : { status: 'active' }) }),
      say: (s, d) => [d.stage === 'Incarico' ? 'Vinta' : d.stage === 'Persa' ? 'Persa' : `Fase ${d.stage.toLowerCase()}`, s.get('projects', d.projectId).name],
    },
    next: {
      check: (s, d) => (!s.get('projects', d.projectId) ? 'opportunità inesistente' : !text(d.nextAction, 200) ? 'manca la prossima azione' : ''),
      done: (s, d) => U.norm(s.get('projects', d.projectId).nextAction || '') === U.norm(d.nextAction),
      apply: (s, d) => s.save('projects', { id: d.projectId, nextAction: d.nextAction }),
      say: (s, d) => ['Prossima azione', d.nextAction, d.projectId],
    },
    'contact-new': {
      check: (s, d) => (!text(d.firstName || d.lastName || d.company, 120) ? 'manca il nome' : !optional(d.email, (x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) ? 'email non valida' : !has(s, 'projects', d.projectId) ? 'collegamento inesistente'
        : ['firstName', 'lastName', 'company', 'role', 'phone'].some((k) => !optional(d[k], (x) => text(x, 160))) ? 'campo troppo lungo' : ''),
      done: (s, d) => s.all('contacts').some((c) => (d.email && U.norm(c.email || '') === U.norm(d.email)) || (d.firstName && d.lastName && U.norm(s.contactName(c)) === U.norm(`${d.firstName} ${d.lastName}`))),
      apply: (s, d, id) => {
        const c = s.save('contacts', { id: `nov-${id}`, firstName: d.firstName || '', lastName: d.lastName || '', company: d.company || '', role: d.role || '', email: d.email || '', phone: d.phone || '', category: '', tags: [], notes: '' });
        const p = d.projectId && s.get('projects', d.projectId);
        if (p) s.save('projects', { id: p.id, contactIds: [...new Set([...p.contactIds, c.id])] });
      },
      say: (s, d) => ['Nuovo contatto', [[d.firstName, d.lastName].filter(Boolean).join(' '), d.role, d.company].filter(Boolean).join(', '), d.projectId],
    },
    'deal-new': {
      check: (s, d) => (!text(d.name, 160) ? 'manca il nome' : !(A.AREAS[A.fromKey(d.place || '').area] || {}).deals ? 'ambito non valido' : !optional(d.stage, (x) => STAGES.slice(0, 4).includes(x)) ? 'fase non valida'
        : !optional(d.amount, (x) => typeof x === 'number' && x >= 0) ? 'valore non valido' : !optional(d.nextAction, (x) => text(x, 200)) ? 'prossima azione troppo lunga' : !has(s, 'contacts', d.contactId) ? 'collegamento inesistente' : ''),
      done: (s, d) => s.all('projects').some((p) => U.norm(p.name) === U.norm(d.name)),
      apply: (s, d, id) => s.save('projects', { id: `nov-${id}`, name: d.name, ...A.fromKey(d.place), stage: d.stage || 'Da contattare', status: 'active', priority: 'medium', amount: d.amount ?? '', probability: '', nextAction: d.nextAction || '', contactIds: d.contactId ? [d.contactId] : [], tags: [], links: [], description: '', startDate: '', dueDate: '' }),
      say: (s, d) => ['Nuova opportunità', d.name],
    },
  };

  /** '' se la proposta si può eseguire su questi dati, altrimenti il motivo. */
  function check(store, item) {
    if (!item || typeof item !== 'object' || !text(item.id, 80) || !/^[\w-]+$/.test(item.id)) return 'proposta senza identificativo';
    const kind = Object.prototype.hasOwnProperty.call(KINDS, item.kind) && KINDS[item.kind];
    if (!kind) return 'tipo di proposta non previsto';
    if (!item.data || typeof item.data !== 'object') return 'proposta senza contenuto';
    if (!item.source || !BOXES[item.source.box] || !U.isISODate(item.source.date) || !text(item.source.from, 160)) return 'manca la fonte';
    if (!optional(item.source.url, (x) => LINK.test(x))) return 'collegamento alla fonte non valido';
    try { return kind.check(store, item.data); } catch (e) { return 'contenuto non valido'; }
  }

  const items = (file) => (file && Array.isArray(file.items) ? file.items : []);
  const usable = (store, item) => !check(store, item) && !store.get('decisions', item.id) && !store.wasDeleted(`nov-${item.id}`) && !KINDS[item.kind].done(store, item.data);

  /** Da confermare, dalla più recente. */
  const pending = (store, file) => items(file).filter((x) => usable(store, x) && !KINDS[x.kind].auto)
    .sort((a, b) => b.source.date.localeCompare(a.source.date));

  /** Annota nel diario i fatti nuovi. L'identificativo è fisso: due dispositivi non creano doppioni e ciò che si elimina non ritorna. */
  function record(store, file) {
    const fresh = items(file).filter((x) => usable(store, x) && KINDS[x.kind].auto && !store.get('interactions', `nov-${x.id}`));
    fresh.forEach((x) => KINDS[x.kind].apply(store, x.data, x.id));
    return fresh.length;
  }

  /** Risponde a una proposta. Restituisce quanto serve per annullare. */
  function decide(store, item, yes) {
    if (yes && check(store, item)) return null;
    return store.undoable(() => {
      if (yes) KINDS[item.kind].apply(store, item.data, item.id);
      store.save('decisions', { id: item.id, yes });
    }).undo;
  }

  /** { verb, what, project, due } da mostrare. */
  function describe(store, item) {
    const [verb, what, projectId, due] = KINDS[item.kind].say(store, item.data);
    const p = projectId && store.get('projects', projectId);
    return { verb, what, project: p || null, due: due || '' };
  }

  const API = { KINDS, STAGES, BOXES, check, pending, record, decide, describe };
  if (node) module.exports = API;
  else root.CRMNovita = API;
})(typeof window !== 'undefined' ? window : globalThis);
