/* CRM Personale — moduli di inserimento e modifica (contatti, attività, progetti, interazioni). */
(function (root) {
  'use strict';

  const U = root.CRMUtils;
  const UI = root.CRMUI;
  const CRM = (root.CRM = root.CRM || {});
  const S = () => CRM.store;
  const A = root.CRMAreas;
  /* Ambito proposto per ciò che si crea: nel raggruppamento SIAVS e Studio è la SIAVS. */
  const homeArea = () => (CRM.viewState.scope.area ? A.areasIn(CRM.viewState.scope.area)[0] : '');
  /** Posto già scelto con la barra in alto, se non lascia dubbi. */
  function homePlace() {
    const { area, line } = CRM.viewState.scope;
    const places = !area ? [] : line ? A.CLUSTERS[area].groups[line].places : Object.keys(A.CLUSTERS[area].groups).length ? [] : [area];
    return places.length === 1 ? places[0] : '';
  }
  const areaOptions = () => Object.entries(A.AREAS).map(([k, a]) => [k, a.label]);

  function entries(map, emptyLabel) {
    const list = Object.entries(map);
    return emptyLabel !== undefined ? [['', emptyLabel], ...list] : list;
  }

  function contactOptions(emptyLabel = '— Nessuno —') {
    const s = S();
    return [['', emptyLabel], ...s.sortContacts(s.all('contacts')).map((c) => [
      c.id, s.contactName(c) + (c.company && (c.firstName || c.lastName) ? ` · ${c.company}` : ''),
    ])];
  }

  function projectOptions(emptyLabel = '— Nessuno —', keepId = '') {
    const s = S();
    const list = s.all('projects')
      .filter((p) => !['done', 'archived'].includes(p.status) || p.id === keepId)
      .sort((a, b) => a.name.localeCompare(b.name, 'it'));
    return [['', emptyLabel], ...list.map((p) => [p.id, (A.AREAS[A.placeOf(p).area] ? A.AREAS[A.placeOf(p).area].label + ' · ' : '') + p.name])];
  }

  const NOUN = {
    contacts: ['Contatto eliminato', 'contatti eliminati'],
    tasks: ['Attività eliminata', 'attività eliminate'],
    projects: ['Progetto eliminato', 'progetti eliminati'],
    interactions: ['Voce del diario eliminata', 'voci del diario eliminate'],
  };

  /** Elimina subito, senza chiedere conferma, e offre "Annulla" (anche con Ctrl+Z) per qualche secondo. */
  function deleteWithUndo(coll, ids, { onUndo } = {}) {
    const s = S();
    const list = Array.isArray(ids) ? ids : [ids];
    const impact = s.removalImpact(coll, list);
    const { result: n, undo } = s.undoable(() => s.removeMany(coll, list));
    if (!n) return 0;
    const extra = [];
    if (impact.tasks) extra.push(`${impact.tasks} attività`);
    if (impact.interactions) extra.push(`${impact.interactions} ${impact.interactions === 1 ? 'voce' : 'voci'} di diario`);
    const msg = (n === 1 ? NOUN[coll][0] : `${n} ${NOUN[coll][1]}`) + (extra.length ? ` (con ${extra.join(' e ')})` : '');
    offerUndo(msg, undo, onUndo);
    return n;
  }

  /** Mostra una notifica con "Annulla" per un'operazione registrata con store.undoable(). */
  function offerUndo(message, undo, onUndo) {
    if (!undo) { UI.toast(message); return; }
    let used = false;
    let toastEl = null;
    const run = () => {
      if (used) return;
      used = true;
      if (toastEl) toastEl.remove();
      if (CRM.lastUndo && CRM.lastUndo.run === run) CRM.lastUndo = null;
      S().restore(undo);
      UI.toast('Operazione annullata');
      if (onUndo) onUndo();
    };
    // Resta annullabile solo l'ultima operazione: la notifica precedente sparisce.
    if (CRM.lastUndo && CRM.lastUndo.toast) CRM.lastUndo.toast.remove();
    toastEl = UI.toast(message, 'ok', { action: { label: 'Annulla', run } });
    CRM.lastUndo = { run, toast: toastEl, expires: Date.now() + 7000 };
  }

  /* ---------- Contatto ---------- */

  function contact(id, defaults = {}, { navigate = true } = {}) {
    const s = S();
    const existing = id ? s.get('contacts', id) : null;
    const fields = [
      { name: 'firstName', label: 'Nome', placeholder: 'Mario' },
      { name: 'lastName', label: 'Cognome', placeholder: 'Rossi' },
      { name: 'company', label: 'Azienda / ente' },
      { name: 'role', label: 'Ruolo' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'phone', label: 'Telefono', type: 'tel' },
      { name: 'city', label: 'Città' },
      { name: 'areas', label: 'Ambito', type: 'checks', full: true, options: areaOptions(), hint: 'Una persona può stare in più ambiti, ad esempio un ente pro bono dell\'ETS che diventa cliente della SIAVS.' },
      ...CRM.network.fields(),
      { name: 'category', label: 'Categoria', type: 'select', options: entries(s.LABELS.category, '— Nessuna —') },
      { name: 'tags', label: 'Tag', type: 'tags', placeholder: 'es. bandi, legale', hint: 'Separati da virgola', list: s.allTags() },
      { name: 'birthday', label: 'Compleanno', type: 'date' },
      { name: 'website', label: 'Sito web', placeholder: 'www.esempio.it' },
      { name: 'linkedin', label: 'LinkedIn', placeholder: 'https://www.linkedin.com/in/…' },
      { name: 'followUpDate', label: 'Prossimo follow-up', type: 'date', hint: 'Quando vuoi risentirlo' },
      { name: 'cadenceDays', label: 'Ricontatta ogni (giorni)', type: 'number', min: 0, hint: 'Promemoria ricorrente, es. 30' },
      { name: 'notes', label: 'Note', type: 'textarea', full: true },
    ];
    return UI.form({
      title: existing ? 'Modifica contatto' : 'Nuovo contatto',
      fields,
      values: existing ? { ...existing, areas: s.contactAreas(existing) } : { areas: homeArea() ? [homeArea()] : [], ...defaults },
      submitLabel: existing ? 'Salva' : 'Crea contatto',
      onSubmit(values) {
        if (!values.firstName && !values.lastName && !values.company) {
          UI.toast('Inserisci almeno nome, cognome o azienda', 'warn');
          return false;
        }
        const item = s.save('contacts', { ...values, id: existing ? existing.id : undefined });
        UI.toast(existing ? 'Contatto aggiornato' : 'Contatto creato');
        if (!existing && navigate) location.hash = `#/contatti/${item.id}`;
        return true;
      },
      onDelete: existing ? () => deleteContact(existing.id) : null,
    });
  }

  /** Elimina un contatto; se ne stavi guardando la scheda torni all'elenco, e "Annulla" ti riporta lì. */
  function deleteContact(id) {
    const onPage = location.hash === `#/contatti/${id}`;
    const n = deleteWithUndo('contacts', id, { onUndo: onPage ? () => { location.hash = `#/contatti/${id}`; } : null });
    if (n && onPage) location.hash = '#/contatti';
    return n > 0;
  }

  function deleteProject(id) {
    const onPage = location.hash === `#/progetti/${id}`;
    const n = deleteWithUndo('projects', id, { onUndo: onPage ? () => { location.hash = `#/progetti/${id}`; } : null });
    if (n && onPage) location.hash = '#/progetti';
    return n > 0;
  }

  /* ---------- Attività ---------- */

  function task(id, defaults = {}) {
    const s = S();
    const existing = id ? s.get('tasks', id) : null;
    const values = existing || { status: 'todo', priority: 'medium', area: defaults.projectId ? '' : homeArea(), ...defaults };
    const fields = [
      { name: 'title', label: 'Titolo', required: true, full: true, placeholder: 'Cosa c\'è da fare?' },
      { name: 'status', label: 'Stato', type: 'select', options: entries(s.LABELS.taskStatus) },
      { name: 'priority', label: 'Priorità', type: 'select', options: entries(s.LABELS.priority) },
      { name: 'due', label: 'Scadenza', type: 'date' },
      { name: 'projectId', label: 'Progetto', type: 'select', options: projectOptions('— Nessun progetto —', values.projectId) },
      { name: 'contactId', label: 'Contatto', type: 'lookup', options: contactOptions() },
      { name: 'area', label: 'Ambito', type: 'select', options: [['', '—'], ...areaOptions()], hint: 'Solo se non c\'è un progetto: altrimenti vale quello del progetto.' },
      { name: 'notes', label: 'Note', type: 'textarea', full: true, rows: 3 },
    ];
    return UI.form({
      title: existing ? 'Modifica attività' : 'Nuova attività',
      fields,
      values,
      submitLabel: existing ? 'Salva' : 'Crea attività',
      onSubmit(v) {
        if (v.projectId) v.area = '';
        s.save('tasks', { ...v, id: existing ? existing.id : undefined });
        UI.toast(existing ? 'Attività aggiornata' : 'Attività creata');
      },
      onDelete: existing ? () => deleteWithUndo('tasks', existing.id) > 0 : null,
    });
  }

  /* ---------- Progetto ---------- */

  function project(id, defaults = {}) {
    const s = S();
    const existing = id ? s.get('projects', id) : null;
    const base = existing || { status: 'active', priority: 'medium', startDate: U.today(), place: homePlace(), ...defaults };
    const deal = !!base.stage && (!existing || A.isDeal(existing));
    // Un nuovo elemento eredita l'ambito in cui ti trovi, se la linea è già scelta o non serve.
    const options = A.placeOptions({ dealsOnly: deal });
    const keys = options.flatMap((o) => (Array.isArray(o) ? [o[0]] : o.options.map((x) => x[0])));
    const key = existing ? A.toKey(A.placeOf(existing)) : base.place;
    if (existing && key && !keys.includes(key)) options.unshift([key, `${A.AREAS[A.fromKey(key).area].label} – linea da scegliere`]);
    const values = { ...base, place: existing || keys.includes(key) ? key : '' };
    const allTags = [...new Set(s.all('projects').flatMap((p) => p.tags))];
    const fields = [
      { name: 'name', label: deal ? 'Nome opportunità' : 'Nome del progetto', required: true, full: true },
      { name: 'place', label: 'Ambito', type: 'select', required: true, full: true, options: [['', 'Scegli dove rientra…'], ...options] },
      ...(deal ? CRM.network.dealFields() : [
        { name: 'status', label: 'Stato', type: 'select', options: entries(s.LABELS.projectStatus) },
        ...(A.AREAS[A.fromKey(key).area]?.deals || base.amount ? [{ name: 'amount', label: 'Valore dell\'incarico (€)', type: 'money', placeholder: 'Facoltativo' }] : []),
      ]),
      { name: 'priority', label: 'Priorità', type: 'select', options: entries(s.LABELS.priority) },
      { name: 'startDate', label: 'Inizio', type: 'date' },
      { name: 'dueDate', label: 'Scadenza', type: 'date' },
      { name: 'contactIds', label: 'Persone coinvolte', type: 'contacts', full: true, options: contactOptions().slice(1) },
      { name: 'description', label: 'Descrizione e obiettivi', type: 'textarea', full: true },
      { name: 'links', label: 'Risorse e link', type: 'links', full: true, placeholder: 'Cartella Drive | https://drive.google.com/…\nhttps://github.com/…', hint: 'Una risorsa per riga, nel formato "Etichetta | indirizzo" (l\'etichetta è facoltativa)' },
      { name: 'tags', label: 'Tag', type: 'tags', full: true, hint: 'Facoltativi, separati da virgola', list: allTags },
    ];
    return UI.form({
      title: deal ? (existing ? 'Modifica opportunità' : 'Nuova opportunità') : (existing ? 'Modifica progetto' : 'Nuovo progetto'),
      fields,
      values,
      submitLabel: existing ? 'Salva' : deal ? 'Crea opportunità' : 'Crea progetto',
      onSubmit({ place, ...v }) {
        Object.assign(v, A.fromKey(place));
        if (v.amount === null) { UI.toast('Scrivi il valore in cifre, ad esempio 8.950', 'warn'); return false; }
        if (v.probability < 0 || v.probability > 100) { UI.toast('La probabilità va da 0 a 100', 'warn'); return false; }
        if (deal) Object.assign(v, CRM.network.stagePatch(v.stage));
        const item = s.save('projects', { ...v, id: existing ? existing.id : undefined });
        const won = v.stage === 'Incarico' && (!existing || existing.stage !== 'Incarico');
        UI.toast(won ? 'Opportunità vinta: ora è tra i progetti' : A.isDeal(item) ? 'Opportunità salvata' : existing ? 'Progetto aggiornato' : 'Progetto creato');
        if (!existing && !deal) location.hash = `#/progetti/${item.id}`;
      },
      onDelete: existing ? () => deleteProject(existing.id) : null,
    });
  }

  /* ---------- Interazione / voce di diario ---------- */

  function interaction(id, defaults = {}) {
    const s = S();
    const existing = id ? s.get('interactions', id) : null;
    const values = existing || { type: defaults.projectId && !defaults.contactId ? 'note' : 'call', date: U.today(), ...defaults };
    const fields = [
      { name: 'type', label: 'Tipo', type: 'select', options: entries(s.LABELS.interactionType) },
      { name: 'date', label: 'Data', type: 'date', required: true },
      { name: 'contactId', label: 'Contatto', type: 'lookup', options: contactOptions() },
      { name: 'projectId', label: 'Progetto', type: 'select', options: projectOptions('— Nessun progetto —', values.projectId) },
      { name: 'summary', label: 'Cosa è successo / note', type: 'textarea', required: true, full: true, rows: 5, placeholder: 'Punti emersi, decisioni, prossimi passi…' },
    ];
    if (!existing) {
      fields.push({
        name: 'nextFollowUp', label: 'Prossimo follow-up col contatto', type: 'date',
        hint: 'Facoltativo. Se lo lasci vuoto, un follow-up già scaduto viene considerato fatto.',
      });
    }
    return UI.form({
      title: existing ? 'Modifica voce' : 'Registra interazione',
      fields,
      values,
      submitLabel: existing ? 'Salva' : 'Registra',
      onSubmit(v) {
        const { nextFollowUp, ...data } = v;
        if (!U.isISODate(data.date)) data.date = U.today();
        if (existing) s.save('interactions', { ...data, id: existing.id });
        else s.logInteraction(data, nextFollowUp);
        UI.toast(existing ? 'Voce aggiornata' : 'Interazione registrata');
      },
      onDelete: existing ? () => deleteWithUndo('interactions', existing.id) > 0 : null,
    });
  }

  /* ---------- Contatti: tag in blocco, duplicati e unione ---------- */

  function bulkTags(ids) {
    const s = S();
    return UI.form({
      title: ids.length === 1 ? 'Tag del contatto selezionato' : `Tag dei ${ids.length} contatti selezionati`,
      fields: [
        { name: 'add', label: 'Aggiungi i tag', type: 'tags', full: true, placeholder: 'es. newsletter, evento 2027', hint: 'Separati da virgola', list: s.allTags() },
        { name: 'remove', label: 'Togli i tag', type: 'tags', full: true, list: s.allTags() },
      ],
      submitLabel: 'Applica',
      onSubmit(v) {
        if (!v.add.length && !v.remove.length) {
          UI.toast('Indica almeno un tag da aggiungere o da togliere', 'warn');
          return false;
        }
        const rm = new Set(v.remove.map((t) => t.toLowerCase()));
        const { result: n, undo } = s.undoable(() => s.updateMany('contacts', ids, (c) => ({
          tags: [...c.tags.filter((t) => !rm.has(t.toLowerCase())), ...v.add],
        })));
        offerUndo(n ? `Tag aggiornati su ${n} ${n === 1 ? 'contatto' : 'contatti'}` : 'I contatti avevano già questi tag', n ? undo : null);
        return true;
      },
    });
  }

  function contactFacts(c) {
    const s = S();
    const n = s.interactionsFor({ contactId: c.id }).length;
    const t = s.tasksFor({ contactId: c.id }).length;
    return [c.company, c.email, c.phone, c.city,
      n ? `${n} ${n === 1 ? 'interazione' : 'interazioni'}` : '', t ? `${t} attività` : '',
      c.createdAt ? `aggiunto il ${U.fmtDate(U.toISO(new Date(c.createdAt)))}` : '',
    ].filter(Boolean).join(' · ');
  }

  /** Rivede i possibili duplicati (ids assente) oppure unisce i contatti indicati. */
  function mergeContacts(ids, { onDone } = {}) {
    const s = S();
    const fixed = Array.isArray(ids) ? ids : null;
    const m = UI.openModal({
      title: fixed ? 'Unisci contatti' : 'Possibili duplicati',
      wide: true,
      body: '<div data-dup></div>',
      footer: '<button type="button" class="btn" data-close>Chiudi</button>',
    });
    const box = m.el.querySelector('[data-dup]');
    const groups = () => (fixed
      ? [fixed.map((id) => s.get('contacts', id)).filter(Boolean)].filter((g) => g.length > 1)
      : s.findDuplicates());

    function draw() {
      const gs = groups();
      if (!gs.length) {
        box.innerHTML = `<div class="dup-done">${UI.icon('check')}<p><strong>Nessun duplicato da rivedere.</strong></p></div>`;
        return;
      }
      box.innerHTML = `<p class="muted small">Scegli quale scheda tenere: le altre vengono unite a questa (i campi vuoti si completano,
          tag e note si sommano, attività e interazioni passano tutte qui). Potrai annullare subito dopo.</p>
        ${gs.map((g, gi) => `<section class="dup-group">
          ${g.map((c, i) => `<label class="dup-item">
              <input type="radio" name="keep-${gi}" value="${c.id}" ${i === 0 ? 'checked' : ''}>
              ${CRM.views.avatar(s.contactName(c), 'sm')}
              <span><strong>${U.esc(s.contactName(c))}</strong><small class="muted">${U.esc(contactFacts(c)) || 'scheda vuota'}</small></span>
              <span class="dup-keep">da tenere</span>
            </label>`).join('')}
          <div class="btn-row">
            <button type="button" class="btn primary small" data-merge="${gi}" data-ids="${g.map((c) => c.id).join(',')}">Unisci ${g.length} schede</button>
            ${fixed ? '' : `<button type="button" class="btn small ghost" data-distinct data-ids="${g.map((c) => c.id).join(',')}">Sono persone diverse</button>`}
          </div>
        </section>`).join('')}`;
    }

    box.addEventListener('click', (e) => {
      const merge = e.target.closest('[data-merge]');
      const distinct = e.target.closest('[data-distinct]');
      if (merge) {
        const group = merge.dataset.ids.split(',');
        const keep = box.querySelector(`input[name="keep-${merge.dataset.merge}"]:checked`).value;
        const { result, undo } = s.undoable(() => s.mergeContacts(keep, group));
        offerUndo(`${group.length} schede unite in "${s.contactName(result)}"`, undo);
        if (onDone) onDone(keep);
        if (fixed) m.close(); else draw();
      }
      if (distinct) {
        s.markDistinct(distinct.dataset.ids.split(','));
        UI.toast('Non verranno più proposti come duplicati');
        draw();
      }
    });
    draw();
    return m;
  }

  /* ---------- Sincronizzazione ---------- */

  function syncSetup() {
    const sync = CRM.sync;
    const current = sync.settings;
    const intro = `<div class="sync-help">
        <p><strong>Una tantum, su GitHub</strong> (dal computer è più comodo):</p>
        <ol>
          <li>Crea un <a href="https://github.com/new" target="_blank" rel="noopener">nuovo repository</a> <strong>privato</strong>
            dedicato ai dati, ad esempio <code>crm-dati</code>. Non usare il repository dell'app se è pubblico.</li>
          <li>Crea un <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">token "fine-grained"</a>:
            in <em>Repository access</em> scegli <em>Only select repositories</em> e seleziona solo il repository dei dati;
            in <em>Permissions → Repository permissions</em> imposta <em>Contents</em> su <em>Read and write</em>. Copia il token.</li>
        </ol>
        <p><strong>Su ogni dispositivo</strong>: compila questo modulo con lo stesso repository e lo stesso token.
          I dati già presenti vengono uniti a quelli del repository, senza perdere nulla.</p>
        <p class="muted small">Il token resta salvato solo in questo browser e serve unicamente a leggere e scrivere il file dei dati.</p>
      </div>`;
    const fields = [
      { name: 'owner', label: 'Utente o organizzazione GitHub', required: true, placeholder: 'es. mario-rossi' },
      { name: 'repo', label: 'Repository dei dati', required: true, placeholder: 'crm-dati' },
      { name: 'token', label: 'Token di accesso', type: 'password', full: true, required: !current,
        placeholder: current ? 'Lascia vuoto per mantenere quello attuale' : 'github_pat_…',
        hint: 'Inizia di solito con "github_pat_".' },
      { name: 'device', label: 'Nome di questo dispositivo', placeholder: 'es. Portatile, Telefono', hint: 'Compare nella cronologia del repository.' },
      { name: 'path', label: 'File dei dati', placeholder: 'crm-dati.json', hint: 'Facoltativo.' },
      { name: 'branch', label: 'Ramo', placeholder: 'quello principale', hint: 'Facoltativo: lascia vuoto.' },
    ];
    const values = current || { repo: 'crm-dati', path: 'crm-dati.json', device: root.CRMSync.guessDevice() };
    const m = UI.form({
      title: current ? 'Impostazioni di sincronizzazione' : 'Configura la sincronizzazione',
      intro,
      fields,
      values,
      submitLabel: current ? 'Salva e sincronizza' : 'Connetti e sincronizza',
      onSubmit(v) {
        const btn = m.el.querySelector('[data-submit]');
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Connessione…';
        sync.connect(v).then(() => {
          m.close();
          UI.toast('Sincronizzazione attiva');
        }).catch((err) => {
          btn.disabled = false;
          btn.textContent = label;
          let box = m.el.querySelector('.form-error');
          if (!box) {
            box = document.createElement('p');
            box.className = 'form-error';
            box.setAttribute('role', 'alert');
            m.el.querySelector('.form').prepend(box);
          }
          box.textContent = err.message || 'Connessione non riuscita.';
          box.scrollIntoView({ block: 'nearest' });
        });
        return false;
      },
    });
    m.el.querySelector('.modal').classList.add('modal-wide');
    return m;
  }

  CRM.forms = {
    contact, task, project, interaction, syncSetup, deleteWithUndo, offerUndo, deleteContact, deleteProject,
    bulkTags, mergeContacts,
  };
})(window);
