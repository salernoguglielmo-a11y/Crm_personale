/* CRM Personale — avvio, navigazione e gestione degli eventi. */
(function (root) {
  'use strict';

  const U = root.CRMUtils;
  const UI = root.CRMUI;
  const CRM = (root.CRM = root.CRM || {});

  /* ---------- Archivio ---------- */

  function pickStorage() {
    try {
      const k = '__crm_test__';
      localStorage.setItem(k, k);
      localStorage.removeItem(k);
      return localStorage;
    } catch (e) {
      const mem = new Map();
      setTimeout(() => UI.toast('Il browser non consente il salvataggio: i dati andranno persi alla chiusura.', 'error'), 500);
      return {
        getItem: (key) => (mem.has(key) ? mem.get(key) : null),
        setItem: (key, v) => mem.set(key, String(v)),
        removeItem: (key) => mem.delete(key),
      };
    }
  }

  CRM.STORAGE_KEY = root.CRMStore.STORAGE_KEY;
  const storage = pickStorage();
  const store = (CRM.store = root.CRMStore.createStore(storage));
  const sync = (CRM.sync = root.CRMSync.createSync({ store, storage }));
  const V = CRM.views;
  const F = CRM.forms;
  const state = CRM.viewState;

  /* ---------- Navigazione ---------- */

  const view = document.getElementById('view');
  const scopeBar = document.getElementById('scope-bar');
  const lineBar = document.getElementById('line-bar');
  const phone = matchMedia('(max-width: 860px)');
  let current = { page: 'dashboard', id: null };

  const ROUTES = {
    '': { page: 'dashboard', title: 'Home', nav: 'home' },
    aziende: {page:'companies',title:'Aziende',nav:'contatti'},
    opportunita: {page:'deals',title:'Opportunità',nav:'opportunita'},
    contatti: { page: 'contacts', title: 'Contatti', nav: 'contatti' },
    attivita: { page: 'tasks', title: 'Attività', nav: 'attivita' },
    progetti: { page: 'projects', title: 'Progetti', nav: 'progetti' },
    diario: { page: 'diary', title: 'Diario', nav: 'diario' },
    dati: { page: 'data', title: 'Dati', nav: 'dati' },
  };

  function parseHash() {
    const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
    const route = ROUTES[parts[0] || ''] || ROUTES[''];
    return { ...route, id: parts[1] || null };
  }

  function renderPage(r) {
    switch (r.page) {
      case 'companies': return CRM.network.companies(r.id);
      case 'deals': return CRM.network.pipeline();
      case 'contacts': return r.id ? V.contactDetail(r.id) : V.contactsPage.render();
      case 'tasks': return V.tasksPage.render();
      case 'projects': return r.id ? V.projectDetail(r.id) : V.projectsPage.render();
      case 'diary': return V.diaryPage.render();
      case 'data': return V.dataPage();
      default: return V.dashboard();
    }
  }

  function pageTitle(r) {
    if (r.id && r.page === 'contacts') { const c = store.get('contacts', r.id); if (c) return store.contactName(c); }
    if (r.id && r.page === 'projects') { const p = store.get('projects', r.id); if (p) return p.name; }
    return r.title;
  }

  /** Ridisegna la pagina corrente; keepScroll mantiene la posizione (aggiornamenti dei dati). */
  function render(keepScroll = false) {
    const r = parseHash();
    const changed = r.page !== current.page || r.id !== current.id;
    current = r;
    const scroll = window.scrollY;
    const focusedFilter = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.filter : null;
    // Un aggiornamento da un altro dispositivo non deve cancellare un valore che stai scrivendo.
    const typing = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.deal ? document.activeElement : null;
    if (changed && r.page !== 'contacts') state.contacts.selected.clear();
    scopeBar.innerHTML = V.scopeBar(r.page);
    lineBar.innerHTML = V.lineBar(r.page, r.id);
    view.innerHTML = renderPage(r);
    markIndeterminate(view);
    document.title = `${pageTitle(r)} · CRM Personale`;
    const open = r.page === 'projects' && r.id && store.get('projects', r.id);
    const nav = open && root.CRMAreas.isDeal(open) ? 'opportunita' : r.nav;
    document.querySelectorAll('[data-nav]').forEach((a) => {
      const on = a.dataset.nav === nav;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (changed) {
      view.classList.remove('page-enter', 'step-prev', 'step-next');
      if (view.dataset.step) { view.classList.add(`step-${view.dataset.step}`); delete view.dataset.step; }
      void view.offsetWidth; // riavvia l'animazione d'ingresso solo quando si cambia pagina
      view.classList.add('page-enter');
      clearTimeout(render.enterTimer);
      render.enterTimer = setTimeout(() => view.classList.remove('page-enter', 'step-prev', 'step-next'), 450);
    }
    if (keepScroll && !changed) window.scrollTo(0, scroll);
    else window.scrollTo(0, 0);
    if (typing && !changed) {
      const el = view.querySelector(`[data-deal="${typing.dataset.deal}"][data-id="${CSS.escape(typing.dataset.id)}"]`);
      if (el) { el.value = typing.value; el.focus(); }
    }
    if (focusedFilter) {
      const el = view.querySelector(`[data-filter="${focusedFilter}"]`);
      if (el) el.focus();
    }
  }

  function markIndeterminate(scope) {
    scope.querySelectorAll('[data-indeterminate]').forEach((el) => { el.indeterminate = true; });
  }

  function refreshList() {
    const pages = { contacts: V.contactsPage, tasks: V.tasksPage, projects: V.projectsPage, diary: V.diaryPage };
    const page = pages[current.page];
    const list = document.getElementById('list');
    if (page && list && !current.id) {
      list.innerHTML = page.list();
      markIndeterminate(list);
      if (page.updateSelection) page.updateSelection();
    }
  }

  window.addEventListener('hashchange', () => { closeSearch(); UI.closeAll(); render(false); });
  // Un valore scritto direttamente sulla scheda non ridisegna la pagina: il cursore passa libero al campo successivo.
  let inPlace = false;
  store.subscribe(() => {
    CRM.network.invalidate();
    if (!inPlace) render(true);
    sync.onLocalChange();
  });

  /* ---------- Azioni (delegazione degli eventi) ---------- */

  function ctx(el) {
    return {
      id: el.dataset.id || '',
      contactId: el.dataset.contact || '',
      projectId: el.dataset.project || '',
    };
  }

  /** Cambia ambito in tutto il CRM. Da una scheda si torna all'elenco, che è ciò che l'ambito filtra. */
  function setScope(area, line = '', href = '') {
    state.scope = { area, line };
    state.contacts.category = '';
    state.contacts.page = 0;
    state.tasks.projectId = '';
    CRM.savePrefs();
    const list = { contacts: '#/contatti', projects: '#/progetti', companies: '#/aziende' }[current.page];
    const target = href || (current.id && list) || '';
    if (target && target !== location.hash) location.hash = target; else render(false);
  }

  let filterTimer;
  const actions = {
    'page-contacts': el=>{state.contacts.page=Number(el.dataset.page);refreshList();window.scrollTo(0,0)},
    'reset-contacts': ()=>{Object.assign(state.contacts,{q:'',category:'',tag:'',group:'',sector:'',level:'',network:'',quality:'',page:0});render()},
    'set-area': (el) => setScope(el.dataset.area),
    'set-line': (el) => setScope(state.scope.area, el.dataset.line),
    'open-area': (el) => setScope(el.dataset.area, el.dataset.line, el.dataset.href),
    'toggle-filters': () => { state.contacts.filtersOpen = !state.contacts.filtersOpen; render(true); },
    'new-deal': el=>F.project(null,{stage:'Da contattare',contactIds:el.dataset.contact?[el.dataset.contact]:[]}),

    'new-contact': () => F.contact(null),
    'edit-contact': (el) => F.contact(el.dataset.id),
    'new-task': (el) => {
      const { contactId, projectId } = ctx(el);
      const defaults = { contactId, projectId };
      if (el.dataset.status) defaults.status = el.dataset.status;
      if (el.dataset.due) defaults.due = el.dataset.due;
      if (!projectId && current.page === 'projects' && current.id) defaults.projectId = current.id;
      if (!contactId && current.page === 'contacts' && current.id) defaults.contactId = current.id;
      F.task(null, defaults);
    },
    'edit-task': (el) => F.task(el.dataset.id),
    'delete-task': (el) => F.deleteWithUndo('tasks', el.dataset.id),
    'clear-done': (el) => F.deleteWithUndo('tasks', el.dataset.ids.split(',').filter(Boolean)),
    'delete-contact': (el) => {
      state.contacts.selected.delete(el.dataset.id);
      F.deleteContact(el.dataset.id);
    },
    'delete-project': (el) => F.deleteProject(el.dataset.id),
    'delete-interaction': (el) => F.deleteWithUndo('interactions', el.dataset.id),
    'review-duplicates': () => F.mergeContacts(),
    'bulk-tags': () => F.bulkTags(selectedContacts()),
    'bulk-merge': () => F.mergeContacts(selectedContacts(), { onDone: (keep) => { state.contacts.selected = new Set([keep]); } }),
    'bulk-export': () => {
      const ids = selectedContacts();
      UI.download(`contatti-${U.today()}.csv`, '\uFEFF' + store.contactsCSV(ids), 'text/csv');
      UI.toast(ids.length === 1 ? 'Contatto esportato' : `${ids.length} contatti esportati`);
    },
    'bulk-delete': () => {
      const ids = selectedContacts();
      state.contacts.selected.clear();
      F.deleteWithUndo('contacts', ids);
    },
    'bulk-clear': () => {
      state.contacts.selected.clear();
      V.contactsPage.updateSelection();
    },
    'filter-category': (el) => {
      state.contacts.page=0; state.contacts.category = state.contacts.category === el.dataset.value ? '' : el.dataset.value;
      refreshList();
    },
    'toggle-group': (el) => {
      const set = state.contacts.collapsed;
      if (set.has(el.dataset.key)) set.delete(el.dataset.key); else set.add(el.dataset.key);
      refreshList();
      const again = view.querySelector(`[data-action="toggle-group"][data-key="${CSS.escape(el.dataset.key)}"]`);
      if (again) again.focus();
    },
    'groups-collapse': (el) => {
      const st = state.contacts;
      const keys = V.contactsPage.groups(V.contactsPage.rows()).map((g) => `${st.group}:${g.key}`);
      keys.forEach((k) => (el.dataset.mode === 'all' ? st.collapsed.add(k) : st.collapsed.delete(k)));
      refreshList();
    },
    'contact-step': (el) => stepContact(Number(el.dataset.dir)),
    'toggle-task': (el) => {
      const t = store.get('tasks', el.dataset.id);
      if (!t) return;
      const done = t.status !== 'done';
      const { undo } = store.undoable(() => store.save('tasks', { id: t.id, status: done ? 'done' : 'todo' }));
      if (!done) return;
      const p = t.projectId && store.get('projects', t.projectId);
      // Completata l'ultima attività, il progetto resterebbe senza un prossimo passo: è il momento di scriverlo.
      if (p && p.status === 'active' && !store.tasksFor({ projectId: p.id, open: true }).length) {
        UI.toast(`Fatto. Era l'ultima di "${p.name}"`, 'ok', { action: { label: 'Prossimo passo', run: () => F.task(null, { projectId: p.id }) } });
      } else F.offerUndo('Attività completata', undo);
    },
    when: (el) => CRM.home.openWhen(el),
    plan: () => CRM.home.plan(),
    nudge: (el) => CRM.home.nudge(el.dataset.id),
    'adopt-step': (el) => CRM.home.adoptStep(el.dataset.id),
    week: (el) => {
      const dir = Number(el.dataset.dir);
      CRM.home.state.week = dir ? Math.max(0, CRM.home.state.week + dir) : 0;
      CRM.home.state.day = '';
      render(true);
      const again = view.querySelector(`[data-action="week"][data-dir="${dir}"]:not(:disabled)`);
      if (again) again.focus({ preventScroll: true });
    },
    'pick-day': (el) => {
      if (!phone.matches) { F.task(null, { due: el.dataset.day }); return; }
      CRM.home.state.day = el.dataset.day;
      render(true);
    },
    'home-tab': (el) => {
      Object.assign(CRM.home.state, { tab: el.dataset.tab, all: false });
      render(true);
      const again = document.getElementById(`tab-${el.dataset.tab}`);
      if (again) again.focus({ preventScroll: true });
    },
    news: (el) => CRM.home.answer(el.dataset.id, !!el.dataset.yes),
    'news-all': () => { CRM.home.state.news = !CRM.home.state.news; render(true); },
    'home-all': () => { CRM.home.state.all = !CRM.home.state.all; render(true); },
    'new-project': (el) => F.project(null, el.dataset.area ? { place: el.dataset.area } : {}),
    'edit-project': (el) => F.project(el.dataset.id),
    'to-deal': (el) => {
      const p = store.get('projects', el.dataset.id);
      const { undo } = store.undoable(() => store.save('projects', { id: p.id, ...CRM.network.stagePatch('Primo incontro'), probability: '' }));
      F.offerUndo('Ora è tra le opportunità', undo);
    },
    'log-interaction': (el) => {
      const { contactId, projectId } = ctx(el);
      const defaults = { contactId, projectId };
      if (!contactId && !projectId && current.id) {
        if (current.page === 'contacts') defaults.contactId = current.id;
        if (current.page === 'projects') defaults.projectId = current.id;
      }
      F.interaction(null, defaults);
    },
    'edit-interaction': (el) => F.interaction(el.dataset.id),
    'followup-in': (el) => {
      const due = U.addDays(U.today(), Number(el.dataset.days));
      store.save('contacts', { id: el.dataset.id, followUpDate: due });
      UI.toast(`Follow-up fissato per ${U.fmtDate(due)}`);
    },
    'followup-clear': (el) => {
      store.save('contacts', { id: el.dataset.id, followUpDate: '' });
      UI.toast('Follow-up annullato');
    },
    'task-view': (el) => {
      state.tasks.view = el.dataset.view;
      CRM.savePrefs();
      render(true);
    },
    'quick-add': () => openQuickMenu(),
    'export-json': exportJSON,
    'import-json': importJSON,
    'export-csv': () => {
      UI.download(`contatti-${U.today()}.csv`, '\uFEFF' + store.contactsCSV(), 'text/csv');
      UI.toast('Contatti esportati');
    },
    'import-contacts': importContacts,
    'load-demo': async () => {
      if (sync.isConfigured()) {
        UI.toast('Con la sincronizzazione attiva i dati di esempio finirebbero su tutti i dispositivi: disconnettila prima.', 'warn');
        return;
      }
      if (!store.isEmpty()) {
        const ok = await UI.confirm('I dati di esempio sostituiranno tutti i dati attuali. Continuare?', { okLabel: 'Carica esempio', danger: true });
        if (!ok) return;
      }
      store.replaceAll(root.CRMStore.demoData());
      location.hash = '#/';
      UI.toast('Dati di esempio caricati');
    },
    'sync-setup': () => F.syncSetup(),
    'sync-now': () => syncNow(),
    'sync-indicator': () => {
      if (sync.status.state === 'error') location.hash = '#/dati';
      else syncNow();
    },
    'sync-disconnect': async () => {
      const pending = sync.hasPendingChanges();
      const ok = await UI.confirm(
        `Disconnettere questo dispositivo dalla sincronizzazione? I dati restano qui e nel repository, ma smetteranno di aggiornarsi a vicenda.${pending ? ' Attenzione: ci sono modifiche non ancora caricate.' : ''}`,
        { okLabel: 'Disconnetti', danger: true, title: 'Disconnetti' },
      );
      if (!ok) return;
      sync.disconnect();
      UI.toast('Sincronizzazione disconnessa');
    },
    reset: async () => {
      const synced = sync.isConfigured();
      const msg = synced
        ? 'Cancellare tutti i dati da questo browser? La sincronizzazione verrà disconnessa su questo dispositivo; i dati nel repository GitHub e sugli altri dispositivi restano intatti.'
        : 'Cancellare tutti i contatti, le attività, i progetti e il diario da questo browser? L\'operazione non si può annullare.';
      const ok = await UI.confirm(msg, { okLabel: 'Cancella tutto', danger: true, title: 'Cancella tutti i dati' });
      if (!ok) return;
      if (synced) sync.disconnect();
      store.reset();
      location.hash = '#/';
      UI.toast('Tutti i dati sono stati cancellati');
    },
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    // Un link dentro un elemento cliccabile (es. una scheda) ha la precedenza.
    const link = e.target.closest('a[href]');
    if (link && link !== el && el.contains(link)) return;
    const fn = actions[el.dataset.action];
    if (!fn) return;
    if (el.tagName === 'A') e.preventDefault();
    if (el.dataset.action !== 'quick-add') closeQuickMenu();
    try {
      fn(el, e);
    } catch (err) {
      console.error(err);
      UI.toast(UI.storageErrorMessage(err), 'error');
    }
  });

  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && el.matches && el.matches('article[data-action]')) {
      e.preventDefault();
      el.click();
    }
  });

  // Filtri: aggiornano solo l'elenco, senza perdere il focus.
  view.addEventListener('input', (e) => {
    const key = e.target.dataset.filter;
    if (!key) return;
    const [page, field] = key.split('.');
    state[page][field] = e.target.value;
    clearTimeout(filterTimer);
    if(page==='contacts'){state.contacts.page=0;if(field==='q'){filterTimer=setTimeout(refreshList,160);return;}}
    if (key === 'contacts.group' || key === 'contacts.sort') CRM.savePrefs();
    if (page === 'contacts' && field !== 'q') { render(true); return; } // aggiorna anche il pulsante Filtri
    refreshList();
  });

  /* ---------- Scheda contatto: precedente / successivo ---------- */

  /** Passa al contatto precedente (-1) o successivo (+1) nell'ordine dell'elenco.
   *  Sostituisce la voce di cronologia: "Indietro" riporta sempre all'elenco. */
  function stepContact(dir) {
    if (current.page !== 'contacts' || !current.id) return false;
    const nb = V.contactNeighbors(current.id);
    const target = dir < 0 ? nb.prev : nb.next;
    if (!target) {
      UI.toast(dir < 0 ? 'Sei al primo contatto' : 'Sei all\'ultimo contatto', 'warn');
      return false;
    }
    view.dataset.step = dir < 0 ? 'prev' : 'next';
    // replaceState non genera "hashchange": ridisegniamo subito, senza aspettare il browser.
    history.replaceState(history.state, '', `#/contatti/${target}`);
    closeSearch();
    UI.closeAll();
    render(false);
    return true;
  }

  // Sul telefono: scorrere col dito a sinistra o a destra cambia contatto.
  let touch = null;
  view.addEventListener('touchstart', (e) => {
    if (current.page !== 'contacts' || !current.id || e.touches.length !== 1) { touch = null; return; }
    if (e.target.closest('input, textarea, select, .board, .filter-selects, .seg-chips')) { touch = null; return; }
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });
  view.addEventListener('touchend', (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    const quick = Date.now() - touch.t < 700;
    touch = null;
    if (quick && Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * 0.5) stepContact(dx < 0 ? 1 : -1);
  }, { passive: true });

  function selectedContacts() {
    return [...state.contacts.selected].filter((id) => store.get('contacts', id));
  }

  view.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.filter && el.tagName === 'SELECT') return; // già gestito da 'input'
    if (el.dataset.select !== undefined && el.dataset.select) {
      const sel = state.contacts.selected;
      if (el.checked) sel.add(el.dataset.select); else sel.delete(el.dataset.select);
      V.contactsPage.updateSelection();
      return;
    }
    if (el.dataset.selectGroup !== undefined) {
      const ids = V.contactsPage.groupIds[Number(el.dataset.selectGroup)] || [];
      ids.forEach((id) => (el.checked ? state.contacts.selected.add(id) : state.contacts.selected.delete(id)));
      V.contactsPage.updateSelection();
      return;
    }
    if (el.matches('[data-select-all]')) {
      state.contacts.selected = new Set(el.checked ? V.contactsPage.visibleIds : []);
      V.contactsPage.updateSelection();
      return;
    }
    if (el.dataset.bulk === 'category' && el.value) {
      const category = el.value === '__none' ? '' : el.value;
      const ids = selectedContacts();
      const { result: n, undo } = store.undoable(() => store.updateMany('contacts', ids, () => ({ category })));
      F.offerUndo(n ? `Categoria ${category ? `"${store.LABELS.category[category]}"` : 'rimossa'} su ${n} ${n === 1 ? 'contatto' : 'contatti'}` : 'Nessuna modifica', n ? undo : null);
      el.value = '';
      return;
    }
    if (el.dataset.bulk === 'area' && el.value) {
      const add = el.value === '__none' ? null : el.value;
      const { result: n, undo } = store.undoable(() => store.updateMany('contacts', selectedContacts(), (c) => ({
        areas: add ? [...new Set([...store.contactAreas(c), add])] : [],
      })));
      F.offerUndo(n ? `${add ? `Ambito ${root.CRMAreas.AREAS[add].label} aggiunto` : 'Ambiti rimossi'} su ${n} ${n === 1 ? 'contatto' : 'contatti'}` : 'Nessuna modifica', n ? undo : null);
      el.value = '';
      return;
    }
    if (el.dataset.change === 'project-status') {
      store.save('projects', { id: el.dataset.id, status: el.value });
      UI.toast(`Stato: ${store.LABELS.projectStatus[el.value]}`);
    }
    if (el.dataset.change === 'deal-stage') moveDeal(el.dataset.id, el.value);
  });

  // Valore e probabilità di un'opportunità: si salvano uscendo dal campo o con Invio.
  view.addEventListener('focusout', (e) => {
    const el = e.target;
    const field = el.dataset && el.dataset.deal;
    const p = field && store.get('projects', el.dataset.id);
    if (!p) return;
    const show = (v) => (field === 'amount' ? U.fmtAmount(v) : v ?? '');
    const v = U.parseAmount(el.value.replace('%', ''));
    if (v === null || (field === 'probability' && v > 100)) {
      UI.toast(field === 'amount' ? 'Scrivi il valore in cifre, ad esempio 8.950' : 'La probabilità va da 0 a 100', 'warn');
      el.value = show(p[field]);
      return;
    }
    el.value = show(v);
    if (String(v) === String(p[field] ?? '')) return;
    inPlace = true;
    try { store.save('projects', { id: p.id, [field]: v }); } finally { inPlace = false; }
    const totals = view.querySelector('[data-deal-totals]');
    if (totals) totals.textContent = CRM.network.dealTotals();
    view.querySelectorAll('[data-lane-total]').forEach((x) => { x.textContent = CRM.network.laneTotal(x.dataset.laneTotal); });
  });
  view.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.deal) { e.preventDefault(); e.target.blur(); }
  });

  // Aggiunta rapida di attività (pagine di progetto e contatto).
  view.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-quick-task]');
    if (!form) return;
    e.preventDefault();
    const title = form.elements.title.value.trim();
    if (!title) { form.elements.title.focus(); return; }
    store.save('tasks', {
      title,
      due: form.elements.due.value || '',
      status: 'todo',
      priority: 'medium',
      area: form.dataset.project || !state.scope.area ? '' : root.CRMAreas.areasIn(state.scope.area)[0],
      projectId: form.dataset.project || '',
      contactId: form.dataset.contact || '',
      notes: '',
    });
    UI.toast('Attività aggiunta');
    const again = view.querySelector('[data-quick-task] input[name="title"]');
    if (again) again.focus();
  });

  /* ---------- Trascina e rilascia: attività su un giorno o una colonna, opportunità su una fase ---------- */

  let drag = null;
  const dropZone = (e) => drag && e.target.closest(drag.kind === 'deal' ? '[data-drop-stage]' : '[data-drop-status], [data-drop-day]');
  const clearOver = (keep) => view.querySelectorAll('.drop-over').forEach((c) => c !== keep && c.classList.remove('drop-over'));
  view.addEventListener('dragstart', (e) => {
    const card = e.target.closest && e.target.closest('[data-drag-task], [data-drag-deal]');
    if (!card) return;
    if (e.target.matches('input')) { e.preventDefault(); return; }
    drag = card.dataset.dragDeal ? { kind: 'deal', id: card.dataset.dragDeal } : { kind: 'task', id: card.dataset.dragTask };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', card.querySelector('a, .task-title')?.textContent || card.textContent.trim());
    // La classe si aggiunge dopo: cambiare la pagina durante "dragstart" annulla il trascinamento in Chrome.
    setTimeout(() => { if (drag) { card.classList.add('dragging'); view.classList.add(`dragging-${drag.kind}`); } });
  });
  view.addEventListener('dragend', () => {
    view.querySelectorAll('.dragging').forEach((c) => c.classList.remove('dragging'));
    view.classList.remove('dragging-task', 'dragging-deal');
    clearOver();
    drag = null;
  });
  view.addEventListener('dragover', (e) => {
    const zone = dropZone(e);
    clearOver(zone);
    if (!zone) return;
    e.preventDefault();
    zone.classList.add('drop-over');
  });
  view.addEventListener('drop', (e) => {
    const zone = dropZone(e);
    if (!zone) return;
    e.preventDefault();
    const { kind, id } = drag;
    drag = null;
    view.classList.remove('dragging-task', 'dragging-deal');
    if (kind === 'deal') { moveDeal(id, zone.dataset.dropStage); return; }
    if (zone.dataset.dropDay) { CRM.home.setDue(id, zone.dataset.dropDay); return; }
    const t = store.get('tasks', id);
    if (t && t.status !== zone.dataset.dropStatus) store.save('tasks', { id, status: zone.dataset.dropStatus });
  });

  function moveDeal(id, stage) {
    const p = store.get('projects', id);
    if (!p || p.stage === stage) return;
    const { undo } = store.undoable(() => store.save('projects', { id, ...CRM.network.stagePatch(stage) }));
    F.offerUndo(stage === 'Incarico' ? 'Opportunità vinta: ora è tra i progetti' : stage === 'Persa' ? 'Opportunità persa' : `Fase: ${stage}`, undo);
  }

  /* ---------- Menu "Nuovo" ---------- */

  const quickMenu = document.getElementById('quick-menu');
  function openQuickMenu() {
    quickMenu.hidden = !quickMenu.hidden;
    if (!quickMenu.hidden) quickMenu.querySelector('button').focus();
  }
  function closeQuickMenu() {
    if (quickMenu && !quickMenu.hidden) quickMenu.hidden = true;
  }
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('.quick-add-wrap')) closeQuickMenu();
    if (!e.target.closest('.search')) closeSearch();
  });

  /* ---------- Cerca o scrivi cosa fare ---------- */

  const searchInput = document.getElementById('global-search');
  const searchBox = document.getElementById('search-results');
  const A = root.CRMAreas;
  let draft = null;
  let known = null; // nomi riconosciuti dalla scrittura rapida, ricalcolati quando cambiano i dati
  store.subscribe(() => { known = null; });

  function knownNames() {
    if (known) return known;
    const own = store.all('contacts').map((c) => [store.isLinkedInOnly(c) ? 1 : 0, { id: c.id, name: store.contactName(c) }]);
    const live = (p) => (['done', 'archived'].includes(p.status) ? 1 : 0);
    return (known = {
      contacts: own.sort((a, b) => a[0] - b[0]).map(([, x]) => x),
      projects: store.all('projects').slice().sort((a, b) => live(a) - live(b)).map(({ id, name }) => ({ id, name })),
    });
  }

  function closeSearch() {
    searchBox.hidden = true;
    searchInput.setAttribute('aria-expanded', 'false');
    searchInput.removeAttribute('aria-activedescendant');
  }

  function createItem() {
    const p = draft.projectId && store.get('projects', draft.projectId);
    const c = draft.contactId && store.get('contacts', draft.contactId);
    const facts = [draft.due && U.fmtLongDate(draft.due).replace(/ \d{4}$/, ''), draft.priority === 'high' && 'priorità alta',
      draft.status === 'waiting' && 'in attesa', p && p.name, c && store.contactName(c)].filter(Boolean);
    return `<button type="button" class="sr-item sr-create" data-create>${UI.icon('plus')}<span>${U.esc(draft.title)}
        <small>${facts.length ? facts.map((f) => `<b>${U.esc(f)}</b>`).join('') : 'Crea attività'}</small></span></button>`;
  }

  function renderSearch() {
    const q = searchInput.value;
    if (!U.norm(q)) {
      searchBox.innerHTML = `<div class="sr-hint"><p>Scrivi un nome per cercare, oppure cosa devi fare:</p>
        <p><kbd>chiama Rossi domani</kbd> <kbd>bozza statuto venerdì #progetto</kbd> <kbd>offerta entro il 12/1 !</kbd></p>
        <p class="muted small">Con <strong>#</strong> scegli il progetto, con <strong>@</strong> la persona, con <strong>!</strong> la priorità alta. Se inizi con "aspetto" finisce tra le risposte in attesa.</p></div>`;
      searchBox.hidden = document.activeElement !== searchInput;
      return;
    }
    draft = root.CRMQuick.parse(q, knownNames());
    const r = store.search(q);
    const section = (title, items) => (items.length ? `<div class="sr-group"><h4>${title}</h4>${items.join('')}</div>` : '');
    const found = section('Persone', r.contacts.map((c) => `<a class="sr-item" href="#/contatti/${c.id}">${V.avatar(store.contactName(c), 'sm')}<span>${U.esc(store.contactName(c))}<small>${U.esc(c.company || c.email || '')}</small></span></a>`))
      + section('Progetti e opportunità', r.projects.map((p) => `<a class="sr-item" href="#/progetti/${p.id}">${UI.icon(A.isDeal(p) ? 'flag' : 'folder')}<span>${U.esc(p.name)}<small>${U.esc([(A.AREAS[A.placeOf(p).area] || {}).label, A.isDeal(p) ? p.stage : store.LABELS.projectStatus[p.status]].filter(Boolean).join(', '))}</small></span></a>`))
      + section('Attività', r.tasks.map((t) => `<button type="button" class="sr-item" data-action="edit-task" data-id="${t.id}">${UI.icon('check')}<span>${U.esc(t.title)}<small>${U.esc(store.LABELS.taskStatus[t.status])}${t.due ? `, ${U.esc(U.relDate(t.due))}` : ''}</small></span></button>`))
      + section('Diario', r.interactions.map((x) => `<button type="button" class="sr-item" data-action="edit-interaction" data-id="${x.id}">${UI.icon('book')}<span>${U.esc(x.summary.slice(0, 90))}<small>${U.esc(U.relDate(x.date))}</small></span></button>`));
    // Se c'è una data, un progetto o una frase intera è una cosa da fare; una o due parole sono una ricerca.
    const isTask = draft.title && (!found || draft.due || draft.projectId || draft.priority === 'high' || /[@]/.test(q) || q.trim().split(/\s+/).length > 3);
    const make = draft.title ? `<div class="sr-group">${createItem()}</div>` : '';
    searchBox.innerHTML = isTask ? make + found : found + make;
    searchBox.querySelectorAll('.sr-item').forEach((x, i) => { x.id = `sr-${i}`; x.tabIndex = -1; });
    searchBox.hidden = false;
    searchInput.setAttribute('aria-expanded', 'true');
    mark(0);
  }

  const items = () => [...searchBox.querySelectorAll('.sr-item')];
  function mark(i) {
    const all = items();
    all.forEach((x, k) => x.classList.toggle('on', k === i));
    if (!all[i]) return;
    searchInput.setAttribute('aria-activedescendant', all[i].id);
    all[i].scrollIntoView({ block: 'nearest' });
  }

  function createFromDraft() {
    if (!draft || !draft.title) return;
    const area = draft.projectId || !state.scope.area ? '' : A.areasIn(state.scope.area)[0];
    const t = store.save('tasks', { ...draft, area, notes: '' });
    UI.toast(t.due ? `Aggiunta per ${U.relDate(t.due)}` : 'Attività aggiunta', 'ok', { action: { label: 'Apri', run: () => F.task(t.id) } });
  }

  function leaveSearch() { searchInput.value = ''; draft = null; closeSearch(); searchInput.blur(); }

  searchInput.addEventListener('input', renderSearch);
  searchInput.addEventListener('focus', renderSearch);
  searchInput.addEventListener('keydown', (e) => {
    const all = items();
    const i = all.findIndex((x) => x.classList.contains('on'));
    if (e.key === 'Escape') { leaveSearch(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!all.length) return;
      e.preventDefault();
      mark((i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length);
    }
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (all[i]) all[i].click(); }
  });
  searchBox.addEventListener('click', (e) => {
    const item = e.target.closest('.sr-item');
    if (!item) return;
    if (item.dataset.create !== undefined) createFromDraft();
    leaveSearch();
  });

  /* ---------- Scorciatoie da tastiera ---------- */

  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = ['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable;
    // Ctrl/Cmd+Z annulla l'ultima eliminazione o modifica in blocco finché la notifica è visibile.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing
        && CRM.lastUndo && Date.now() < CRM.lastUndo.expires && !document.body.classList.contains('modal-open')) {
      e.preventDefault();
      CRM.lastUndo.run();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k' && !document.body.classList.contains('modal-open')) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && state.contacts.selected.size && !document.body.classList.contains('modal-open')) {
      state.contacts.selected.clear();
      V.contactsPage.updateSelection();
      return;
    }
    if (typing && !(tag === 'input' && e.target.type === 'checkbox')) return;
    if (document.body.classList.contains('modal-open')) return;
    if (e.key === '/') { e.preventDefault(); searchInput.focus(); }
    if (current.page === 'contacts' && current.id && !typing) {
      if (e.key === 'ArrowLeft' || e.key === 'k') { e.preventDefault(); stepContact(-1); return; }
      if (e.key === 'ArrowRight' || e.key === 'j') { e.preventDefault(); stepContact(1); return; }
    }
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openQuickMenu(); }
    if (e.key === 'Escape') closeQuickMenu();
  });

  /* ---------- Import / export ---------- */

  function exportJSON() {
    UI.download(`crm-backup-${U.today()}.json`, store.exportJSON());
    store.markBackup();
    UI.toast('Backup esportato');
  }

  async function importJSON() {
    const file = await UI.pickFile('.json,application/json');
    if (!file) return;
    let mode = 'merge';
    if (!store.isEmpty()) {
      mode = await new Promise((resolve) => {
        let chosen = null;
        const m = UI.openModal({
          title: 'Importa backup',
          body: `<p>Come vuoi importare <strong>${U.esc(file.name)}</strong>?</p>
            <ul class="choice-help">
              <li><strong>Unisci</strong>: aggiunge gli elementi nuovi e aggiorna quelli modificati più di recente nel backup.</li>
              <li><strong>Sostituisci</strong>: cancella i dati attuali e li rimpiazza con quelli del backup${sync.isConfigured() ? ' (anche sugli altri dispositivi sincronizzati)' : ''}.</li>
            </ul>`,
          footer: `<button type="button" class="btn" data-close>Annulla</button>
            <button type="button" class="btn danger" data-mode="replace">Sostituisci</button>
            <button type="button" class="btn primary" data-mode="merge">Unisci</button>`,
          onClose: () => resolve(chosen),
        });
        m.el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
          chosen = b.dataset.mode;
          m.close();
        }));
      });
      if (!mode) return;
    }
    try {
      const r = store.importJSON(file.text, mode);
      UI.toast(mode === 'replace' ? 'Backup ripristinato' : (r.added || r.updated ? `Nuovi elementi: ${r.added}, aggiornati: ${r.updated}` : 'Nessuna novità: i dati erano già aggiornati'));
    } catch (err) {
      console.error(err);
      UI.toast(err instanceof SyntaxError ? 'Il file non è un JSON valido.' : (err.message || 'Importazione non riuscita'), 'error');
    }
  }

  async function importContacts() {
    const file = await UI.pickFile('.zip,.csv,.vcf,.vcard,text/csv,text/vcard');
    if (!file) return;
    if(await CRM.network.importLinkedIn(file))return;
    const isVcf = /\.vcf$|\.vcard$/i.test(file.name) || /BEGIN:VCARD/i.test(file.text.slice(0, 2000));
    const list = isVcf ? U.parseVCards(file.text) : store.contactsFromCSV(file.text);
    if (!list.length) {
      UI.toast('Nessun contatto riconosciuto nel file. Per i CSV servono intestazioni come Nome, Cognome, Email.', 'warn');
      return;
    }
    const r = store.importContacts(list);
    UI.toast(`${r.added === 1 ? 'Importato 1 contatto' : `Importati ${r.added} contatti`}${r.skipped ? `, ${r.skipped} saltati (duplicati o vuoti)` : ''}`);
    if (r.added) location.hash = '#/contatti';
  }

  /* ---------- Avvio ---------- */

  document.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
    closeQuickMenu();
    const kind = b.dataset.quick;
    if (kind === 'contact') F.contact(null);
    if (kind === 'task') actions['new-task'](b);
    if (kind === 'project') F.project(null);
    if (kind === 'deal') actions['new-deal'](b);
    if (kind === 'interaction') actions['log-interaction'](b);
  }));

  render(false);

  /* ---------- Sincronizzazione ---------- */

  const indicator = document.getElementById('sync-indicator');
  const INDICATOR_ICON = { ok: 'cloud', pending: 'cloud', syncing: 'refresh', offline: 'cloudOff', error: 'alert', idle: 'cloud' };

  const storageNote = document.getElementById('storage-note');

  function updateIndicator(st) {
    storageNote.title = st.state === 'off' ? 'I dati restano in questo browser' : 'Dati sincronizzati con GitHub';
    indicator.hidden = st.state === 'off';
    if (indicator.hidden) return;
    const [label, tone] = CRM.SYNC_STATE[st.state] || CRM.SYNC_STATE.idle;
    indicator.className = `sync-indicator ${tone} ${st.state === 'syncing' ? 'spinning' : ''}`;
    indicator.querySelector('.sync-icon').innerHTML = UI.icon(INDICATOR_ICON[st.state] || 'cloud');
    indicator.querySelector('.sync-label').textContent = st.state === 'ok' ? 'Sincronizzato' : label.split(':')[0];
    const when = st.lastSyncAt ? ` · ultima: ${new Date(st.lastSyncAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}` : '';
    indicator.title = `${label}${st.message ? ' — ' + st.message : ''}${when}. Clic per sincronizzare.`;
    indicator.setAttribute('aria-label', indicator.title);
  }

  /* ---------- Novità dalle mail ---------- */

  const NEWS_KEY = `${CRM.STORAGE_KEY}:novita`;
  CRM.novita = { file: null };
  try { CRM.novita.file = JSON.parse(storage.getItem(NEWS_KEY) || 'null'); } catch (e) { /* si rilegge alla prossima sincronizzazione */ }
  let newsAt = 0;
  /** Dopo ogni sincronizzazione riuscita: i dati sono già allineati, quindi le proposte si valutano su quelli veri. */
  async function readNews() {
    if (Date.now() - newsAt < 20000) return;
    newsAt = Date.now();
    try {
      const file = await sync.readBeside('novita.json');
      if (!file || !Array.isArray(file.items)) return;
      const changed = JSON.stringify(file) !== JSON.stringify(CRM.novita.file);
      CRM.novita.file = file;
      storage.setItem(NEWS_KEY, JSON.stringify(file));
      if (!root.CRMNovita.record(store, file) && changed && current.page === 'dashboard') render(true);
    } catch (err) { console.warn('Novità non lette', err); }
  }

  let lastShownState = sync.status.state;
  sync.subscribe((st) => {
    updateIndicator(st);
    const settled = !['syncing', 'pending'].includes(st.state);
    if (settled && (current.page === 'data' || current.page === 'dashboard') && lastShownState !== st.state) render(true);
    if (settled) lastShownState = st.state;
    if (st.state === 'ok') readNews();
  });
  updateIndicator(sync.status);

  async function syncNow() {
    if (!sync.isConfigured()) { F.syncSetup(); return; }
    try {
      const r = await sync.sync();
      const got = r && r.pulled ? r.pulled.added + r.pulled.updated + r.pulled.removed : 0;
      UI.toast(got ? `Sincronizzato: ${got} ${got === 1 ? 'modifica ricevuta' : 'modifiche ricevute'}` : 'Tutto sincronizzato');
    } catch (err) {
      UI.toast(err.message, 'error');
    }
  }

  // Scarica le novità all'apertura, quando si torna sull'app, al ritorno della rete e ogni pochi minuti.
  const lastAgo = () => (sync.status.lastSyncAt ? Date.now() - new Date(sync.status.lastSyncAt).getTime() : Infinity);
  if (sync.isConfigured()) sync.sync({ quiet: true });
  document.addEventListener('visibilitychange', () => {
    if (!sync.isConfigured()) return;
    if (document.visibilityState === 'visible' && lastAgo() > 20000) sync.sync({ quiet: true });
    if (document.visibilityState === 'hidden' && sync.hasPendingChanges()) sync.sync({ quiet: true });
  });
  window.addEventListener('online', () => { if (sync.isConfigured()) sync.sync({ quiet: true }); });
  setInterval(() => {
    if (sync.isConfigured() && document.visibilityState === 'visible' && lastAgo() > 4 * 60000) sync.sync({ quiet: true });
  }, 60000);
  window.addEventListener('beforeunload', (e) => {
    if (sync.hasPendingChanges()) { sync.sync({ quiet: true }); e.preventDefault(); e.returnValue = ''; }
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker non registrato', err));
    });
  }
})(window);
