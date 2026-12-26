/* CRM Personale — pagine dell'applicazione. Ogni pagina restituisce HTML;
 * le pagine con filtri espongono anche list() per aggiornare solo l'elenco. */
(function (root) {
  'use strict';

  const U = root.CRMUtils;
  const UI = root.CRMUI;
  const CRM = (root.CRM = root.CRM || {});
  const S = () => CRM.store;
  const L = () => CRM.store.LABELS;
  const esc = U.esc;
  const icon = UI.icon;
  const A = root.CRMAreas;

  const PREFS_KEY = 'crm-personale:preferenze';
  let savedPrefs = {};
  try { savedPrefs = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch (e) { savedPrefs = {}; }

  const validArea = A.CLUSTERS[savedPrefs.area] ? savedPrefs.area : '';
  const state = (CRM.viewState = {
    scope: { area: validArea, line: validArea && A.CLUSTERS[validArea].groups[savedPrefs.line] ? savedPrefs.line : '' },
    contacts: {
      q: '', category: '', tag: '', selected: new Set(), collapsed: new Set(),
      sort: ['name', 'recent', 'followup', 'created'].includes(savedPrefs.contactSort) ? savedPrefs.contactSort : 'name',
      group: savedPrefs.contactGroup || '',
    },
    tasks: { q: '', status: 'open', priority: '', projectId: '', view: savedPrefs.taskView === 'board' ? 'board' : 'list' },
    projects: { q: '', status: 'current' },
    diary: { q: '', type: '' },
  });

  CRM.savePrefs = function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({
        area: state.scope.area, line: state.scope.line,
        taskView: state.tasks.view, contactSort: state.contacts.sort, contactGroup: state.contacts.group,
      }));
    } catch (e) { /* ignora */ }
  };

  const TYPE_ICON = { call: 'phone', email: 'mail', meeting: 'users', message: 'chat', event: 'calendar', note: 'book' };
  const PROJECT_ORDER = { active: 0, paused: 1, idea: 2, done: 3, archived: 4 };
  const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

  /* ---------- Componenti ---------- */

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function avatar(name, size = '') {
    return `<span class="avatar ${size}" style="--h:${U.hue(name)}" aria-hidden="true">${esc(U.initials(name))}</span>`;
  }

  function contactChip(id) {
    const c = S().get('contacts', id);
    return c ? `<a class="chip" href="#/contatti/${c.id}">${avatar(S().contactName(c), 'xs')}${esc(S().contactName(c))}</a>` : '';
  }

  const inScope = (coll, x) => S().inArea(coll, x, state.scope.area, state.scope.line);

  /** Etichetta colorata dell'ambito, con la linea se richiesta. */
  function areaPill({ area, line } = {}, { withLine = false } = {}) {
    const a = A.AREAS[area];
    if (!a) return '';
    return `<span class="area-pill area-${area}" title="${esc(a.full)}">${esc(a.label)}${withLine && a.lines[line] ? ` · ${esc(a.lines[line])}` : ''}</span>`;
  }

  /** Ambiti di un contatto; per l'ETS anche il ruolo (Donor, ente partner…). */
  function contactPills(c) {
    const roles = A.etsRolesOf(c).map((k) => ({ donor: 'Donor', candidati: 'candidato Donor', enti: 'ente partner', organi: 'organi' }[k]));
    return S().contactAreas(c).map((area) => (area === 'ets' && roles.length
      ? `<span class="area-pill area-ets" title="${esc(A.AREAS.ets.full)}">ETS · ${esc(roles.join(', '))}</span>` : areaPill({ area }))).join('');
  }

  /** Barra degli ambiti: la scelta vale per tutte le pagine. */
  function scopeBar(page, id) {
    const { area, line } = state.scope;
    if (page === 'data') return '';
    const tab = (k, label, title) => `<button type="button" class="scope-tab ${k ? `area-${k}` : ''} ${area === k ? 'on' : ''}" data-action="set-area" data-area="${k}"
        aria-pressed="${area === k}" title="${esc(title)}">${k ? '<span class="scope-dot"></span>' : ''}${esc(label)}</button>`;
    const lines = area ? Object.entries(A.CLUSTERS[area].groups) : [];
    const showLines = lines.length && !id && ['dashboard', 'projects', 'tasks', 'deals'].includes(page);
    const sub = (k, label) => `<button type="button" class="${line === k ? 'on' : ''}" data-action="set-line" data-line="${k}" aria-pressed="${line === k}">${esc(label)}</button>`;
    return `<div class="scope-tabs" role="group" aria-label="Ambito">${tab('', 'Tutto', 'Tutti gli ambiti')}${Object.entries(A.CLUSTERS).map(([k, a]) => tab(k, a.label, a.full)).join('')}</div>
      ${showLines ? `<div class="scope-lines" role="group" aria-label="Linea">${sub('', 'Tutte le linee')}${lines.map(([k, g]) => sub(k, g.label)).join('')}</div>` : ''}`;
  }

  function projectChip(id) {
    const p = S().get('projects', id);
    return p ? `<a class="chip chip-project" href="#/progetti/${p.id}">${icon('folder')}${esc(p.name)}</a>` : '';
  }

  function dueChip(due, done = false) {
    if (!due) return '';
    const t = U.today();
    let cls = '';
    if (!done) {
      if (due < t) cls = 'overdue';
      else if (due === t) cls = 'today';
      else if (U.daysBetween(t, due) <= 3) cls = 'soon';
    }
    return `<span class="due ${cls}" title="${esc(U.fmtDate(due))}">${icon('calendar')}${esc(U.relDate(due))}</span>`;
  }

  function priorityTag(p) {
    if (!p || !L().priority[p]) return '';
    return `<span class="prio prio-${p}" title="Priorità ${esc(L().priority[p].toLowerCase())}">${esc(L().priority[p])}</span>`;
  }

  function badge(kind, key) {
    const map = kind === 'task' ? L().taskStatus : L().projectStatus;
    return `<span class="badge ${kind}-${key}">${esc(map[key] || key)}</span>`;
  }

  function categoryBadge(cat) {
    return cat && L().category[cat] ? `<span class="badge cat-${cat}">${esc(L().category[cat])}</span>` : '';
  }

  function tagList(tags) {
    return (tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  }

  function progress(pct, label = '') {
    return `<div class="progress-wrap">
        <div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
        ${label ? `<span class="progress-label">${label}</span>` : ''}
      </div>`;
  }

  function taskRow(t, { showProject = true, showContact = true } = {}) {
    const done = t.status === 'done';
    return `<li class="task ${done ? 'is-done' : ''}">
        <input type="checkbox" class="task-check" data-action="toggle-task" data-id="${t.id}" ${done ? 'checked' : ''}
          aria-label="${done ? 'Riapri' : 'Completa'}: ${esc(t.title)}">
        <div class="task-main">
          <button type="button" class="task-title" data-action="edit-task" data-id="${t.id}">${esc(t.title)}</button>
          <div class="meta">
            ${!done && t.status !== 'todo' ? badge('task', t.status) : ''}
            ${!done && t.priority === 'high' ? priorityTag('high') : ''}
            ${dueChip(t.due, done)}
            ${showProject && (!state.scope.area || state.scope.area === 'impresa') ? areaPill(S().taskPlace(t)) : ''}
            ${showProject && t.projectId ? projectChip(t.projectId) : ''}
            ${showContact && t.contactId ? contactChip(t.contactId) : ''}
          </div>
        </div>
        <button type="button" class="icon-btn row-tool icon-danger" data-action="delete-task" data-id="${t.id}" title="Elimina" aria-label="Elimina: ${esc(t.title)}">${icon('trash')}</button>
      </li>`;
  }

  function taskList(tasks, opts) {
    return `<ul class="tasks">${tasks.map((t) => taskRow(t, opts)).join('')}</ul>`;
  }

  function quickTask({ projectId = '', contactId = '' }) {
    return `<form class="quick-add" data-quick-task data-project="${esc(projectId)}" data-contact="${esc(contactId)}">
        <input name="title" type="text" placeholder="Aggiungi un'attività e premi Invio" aria-label="Nuova attività" autocomplete="off">
        <input name="due" type="date" aria-label="Scadenza">
        <button type="submit" class="btn small">${icon('plus')}<span class="sr-only">Aggiungi</span></button>
      </form>`;
  }

  function interactionItem(i, { showContact = true, showProject = true } = {}) {
    const typeLabel = L().interactionType[i.type] || 'Nota';
    return `<li class="tl-item">
        <span class="tl-icon type-${esc(i.type)}">${icon(TYPE_ICON[i.type] || 'chat')}</span>
        <div class="tl-body">
          <div class="tl-head">
            <strong>${esc(typeLabel)}</strong>
            <span class="muted" title="${esc(U.fmtDate(i.date))}">${esc(U.relDate(i.date))}</span>
            ${showContact && i.contactId ? contactChip(i.contactId) : ''}
            ${showProject && i.projectId ? projectChip(i.projectId) : ''}
            <span class="tl-tools">
              <button type="button" class="icon-btn" data-action="edit-interaction" data-id="${i.id}" title="Modifica" aria-label="Modifica voce">${icon('edit')}</button>
              <button type="button" class="icon-btn icon-danger" data-action="delete-interaction" data-id="${i.id}" title="Elimina" aria-label="Elimina voce">${icon('trash')}</button>
            </span>
          </div>
          <p class="tl-text">${esc(i.summary)}</p>
        </div>
      </li>`;
  }

  function timeline(items, opts) {
    return `<ul class="timeline">${items.map((i) => interactionItem(i, opts)).join('')}</ul>`;
  }

  function empty(iconName, title, text = '', actions = '') {
    return `<div class="empty">
        <div class="empty-icon">${icon(iconName)}</div>
        <h3>${esc(title)}</h3>
        ${text ? `<p>${esc(text)}</p>` : ''}
        ${actions ? `<div class="empty-actions">${actions}</div>` : ''}
      </div>`;
  }

  function cardHead(title, actions = '') {
    return `<header class="card-head"><h2>${title}</h2>${actions ? `<div class="card-actions">${actions}</div>` : ''}</header>`;
  }

  function select(filterKey, value, options, label) {
    return `<select data-filter="${filterKey}" aria-label="${esc(label)}">${options.map(([v, l]) => (
      `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`
    )).join('')}</select>`;
  }

  function notFound(title, back, backLabel) {
    return `<a class="back" href="${back}">${icon('back')} ${esc(backLabel)}</a>
      ${empty('alert', title, 'Potrebbe essere stato eliminato.')}`;
  }

  function backupBanner() {
    const s = S();
    const sync = CRM.sync;
    if (sync && sync.isConfigured()) {
      const st = sync.status;
      if (st.state === 'error') {
        return `<div class="banner banner-error">
            ${icon('alert')}
            <p><strong>La sincronizzazione non riesce.</strong> ${esc(st.message)}</p>
            <a class="btn small" href="#/dati">Dettagli</a>
          </div>`;
      }
      const lastSync = st.lastSyncAt ? U.daysBetween(U.toISO(new Date(st.lastSyncAt)), U.today()) : null;
      if (lastSync !== null && lastSync < 14) return '';
    }
    const last = s.meta.lastBackupAt;
    const days = last ? U.daysBetween(U.toISO(new Date(last)), U.today()) : null;
    if (last && days < 14) return '';
    const msg = last
      ? `L'ultimo backup risale a ${days} giorni fa.`
      : 'Non hai ancora esportato un backup dei tuoi dati.';
    return `<div class="banner">
        ${icon('alert')}
        <p><strong>${esc(msg)}</strong> I dati sono salvati solo in questo browser: un backup ti protegge se cancelli la cronologia o cambi dispositivo. Oppure attiva la <a href="#/dati">sincronizzazione</a>.</p>
        <button type="button" class="btn small" data-action="export-json">${icon('download')} Esporta ora</button>
      </div>`;
  }

  /* ---------- Dashboard ---------- */

  function welcome() {
    return `<section class="welcome">
        <div class="welcome-mark">${icon('users')}</div>
        <h1>Il tuo CRM personale</h1>
        <p>Contatti, attività e progetti in un unico posto. Inizia aggiungendo qualcosa oppure importa i contatti che hai già.</p>
        <div class="welcome-actions">
          <button type="button" class="btn primary" data-action="new-contact">${icon('plus')} Aggiungi un contatto</button>
          <button type="button" class="btn" data-action="new-project">${icon('folder')} Crea un progetto</button>
          <button type="button" class="btn" data-action="import-contacts">${icon('upload')} Importa contatti (CSV o vCard)</button>
          <button type="button" class="btn" data-action="import-json">${icon('database')} Ripristina un backup</button>
        </div>
        <p class="muted small">Vuoi prima dare un'occhiata? <button type="button" class="link" data-action="load-demo">Carica dati di esempio</button> (potrai cancellarli dalla sezione Dati).</p>
      </section>`;
  }

  /** Prossimo passo di un progetto: la prima attività aperta, prima quelle su cui tocca a me. */
  function nextStep(projectId) {
    const open = S().tasksFor({ projectId, open: true });
    return open.find((t) => t.status !== 'waiting') || open[0] || null;
  }

  function stepHtml(p) {
    const t = nextStep(p.id);
    if (!t) return '<small class="step step-none">Nessun prossimo passo</small>';
    return `<small class="step">${t.status === 'waiting' ? '<em>In attesa:</em> ' : ''}${esc(t.title)}${t.due ? ` ${dueChip(t.due)}` : ''}</small>`;
  }

  const activeProjects = () => S().all('projects').filter((p) => p.status === 'active' && !A.isDeal(p));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  /** Riquadro di un ambito in Home: quante cose sono in piedi, divise per linea. */
  function areaCard(k) {
    const s = S();
    const a = A.CLUSTERS[k];
    const projects = activeProjects().filter((p) => s.inArea('projects', p, k));
    const tasks = s.tasksFor({ open: true }).filter((t) => s.inArea('tasks', t, k));
    const late = tasks.filter((t) => t.due && t.due < U.today()).length;
    const deals = a.deals ? CRM.network.dealSummary(k) : null;
    const people = k === 'ets' ? s.all('contacts').filter((c) => s.inArea('contacts', c, 'ets')).map((c) => A.etsRolesOf(c)) : [];
    const row = (label, value, line = '', href = '#/progetti') => `<a class="ac-row" href="${href}" data-action="open-area" data-area="${k}" data-line="${line}" data-href="${href}">
        <span>${esc(label)}</span><strong>${value}</strong></a>`;
    // Una riga per voce; la consulenza si divide tra SIAVS e Studio.
    const lines = Object.entries(a.groups).flatMap(([g, { label, places }]) => places.map((pl) => [g, pl,
      places.length > 1 ? `${label} · ${A.AREAS[A.fromKey(pl).area].label}` : label]));
    return `<section class="card area-card area-${k}">
        <button type="button" class="ac-head" data-action="set-area" data-area="${k}"><h2>${esc(a.label)}</h2><span class="muted small">${esc(a.full)}</span></button>
        <div class="ac-rows">
          ${lines.length ? lines.map(([g, pl, label]) => row(label, projects.filter((p) => A.toKey(A.placeOf(p)) === pl).length, g)).join('') : row('Progetti', projects.length)}
          ${deals ? row(deals.n ? `Opportunità · ${deals.value}` : 'Opportunità', deals.n, '', '#/opportunita') : ''}
          ${k === 'ets' ? row('Donor', people.filter((r) => r.includes('donor')).length, '', '#/contatti') + row('Enti partner', people.filter((r) => r.includes('enti')).length, '', '#/contatti') : ''}
        </div>
        <p class="ac-foot muted small">${plural(tasks.length, 'attività aperta', 'attività aperte')}${late ? ` · <span class="danger-text">${plural(late, 'scaduta', 'scadute')}</span>` : ''}</p>
      </section>`;
  }

  function dashboard() {
    const s = S();
    if (s.isEmpty()) return welcome();
    const t = U.today();
    const { area, line } = state.scope;
    const open = s.tasksFor({ open: true }).filter((x) => inScope('tasks', x));
    const overdue = open.filter((x) => x.due && x.due < t);
    const dueToday = open.filter((x) => x.due === t);
    const week = open.filter((x) => x.due && x.due > t && x.due <= U.addDays(t, 7));
    const follow = s.followUps(t, 7).filter((x) => s.inArea('contacts', x.contact, area));
    const active = activeProjects().filter((p) => inScope('projects', p))
      .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1));
    const shown = area ? active : active.filter((p) => p.priority === 'high');
    const recent = s.interactionsFor().filter((i) => inScope('interactions', i)).slice(0, 4);
    const bdays = area ? [] : s.upcomingBirthdays(t, 30);
    const orphans = area ? 0 : s.all('projects').filter((p) => !A.placeOf(p).area && ['active', 'paused', 'idea'].includes(p.status)).length;
    const h = new Date().getHours();
    const greet = h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera';
    const ar = A.CLUSTERS[area];

    const projectsHtml = shown.length ? `<ul class="step-list">${shown.map((p) => `<li><a href="#/progetti/${p.id}">
          <span class="step-name"><strong>${esc(p.name)}</strong>${['ets', 'personale'].includes(area) ? '' : areaPill(A.placeOf(p))}</span>${stepHtml(p)}
        </a></li>`).join('')}</ul>` : `<p class="empty-line">${area ? 'Nessun progetto attivo qui.' : 'Nessun progetto a priorità alta.'} <button type="button" class="link" data-action="new-project">Creane uno</button></p>`;

    return `
      <div class="page-head">
        <div><h1>${ar ? esc(ar.label) : greet}</h1><p class="muted">${ar ? `${esc(ar.full)}${line ? ` · ${esc(ar.groups[line].label)}` : ''}` : esc(cap(U.fmtLongDate(t)))}</p></div>
      </div>
      ${backupBanner()}
      ${orphans ? `<div class="banner banner-info">${icon('folder')}<p><strong>${plural(orphans, 'progetto senza ambito', 'progetti senza ambito')}.</strong> Finché non lo indichi compaiono solo in "Tutto".</p><a class="btn small" href="#/progetti">Assegna</a></div>` : ''}
      ${area ? '' : `<div class="area-cards">${Object.keys(A.CLUSTERS).map(areaCard).join('')}</div>`}
      <div class="dash-grid">
        <div class="dash-col">
        <section class="card">
          ${cardHead('Da fare adesso', `<button type="button" class="btn small" data-action="new-task" data-due="${t}">${icon('plus')} Attività</button>`)}
          ${overdue.length ? `<h3 class="sub danger-text">Scadute</h3>${taskList(overdue)}` : ''}
          ${dueToday.length ? `<h3 class="sub">Oggi</h3>${taskList(dueToday)}` : ''}
          ${week.length ? `<h3 class="sub">Prossimi 7 giorni</h3>${taskList(week)}` : ''}
          ${overdue.length + dueToday.length + week.length ? '' : '<p class="empty-line">Niente in scadenza nei prossimi 7 giorni.</p>'}
          ${follow.length ? `<h3 class="sub">Da ricontattare</h3><ul class="people">${follow.map(({ contact: c, due, reason }) => `
            <li class="person">
              <a href="#/contatti/${c.id}" class="person-link">${avatar(s.contactName(c))}
                <span><strong>${esc(s.contactName(c))}</strong>
                <small class="muted">${reason === 'cadence' ? `ogni ${Number(c.cadenceDays)} giorni` : 'follow-up programmato'}${c.company ? ' · ' + esc(c.company) : ''}</small></span>
              </a>
              ${dueChip(due)}
              <button type="button" class="btn small" data-action="log-interaction" data-contact="${c.id}" title="Registra un contatto avvenuto">Registra</button>
            </li>`).join('')}</ul>` : ''}
          <p class="card-more"><a href="#/attivita">Tutte le ${open.length} attività aperte</a></p>
        </section>
        <section class="card">
          ${cardHead('Ultime interazioni', `<button type="button" class="btn small" data-action="log-interaction">${icon('plus')} Registra</button>`)}
          ${recent.length ? `${timeline(recent)}<p class="card-more"><a href="#/diario">Apri il diario</a></p>` : '<p class="empty-line">Registra chiamate, incontri e messaggi per ricordare cosa vi siete detti.</p>'}
        </section>
        ${bdays.length ? `<section class="card">
          ${cardHead('Compleanni in arrivo')}
          <ul class="people">${bdays.map(({ contact: c, date }) => `
            <li class="person"><a class="person-link" href="#/contatti/${c.id}">${avatar(s.contactName(c))}
              <span><strong>${esc(s.contactName(c))}</strong><small class="muted">${esc(U.fmtDate(date, false))}</small></span></a>
              <span class="due ${date === t ? 'today' : ''}">${icon('gift')}${esc(U.relDate(date))}</span></li>`).join('')}</ul>
        </section>` : ''}
        </div>
        <div class="dash-col">
        <section class="card">
          ${cardHead(area ? 'Progetti e prossimo passo' : 'Priorità e prossimo passo')}
          ${projectsHtml}
          ${area ? '' : `<p class="card-more"><a href="#/progetti">Tutti i ${active.length} progetti attivi</a></p>`}
        </section>
        </div>
      </div>
      <p class="home-links"><a href="#/diario">Diario</a><a href="#/aziende">Aziende</a><a href="#/dati">Dati e sincronizzazione</a></p>`;
  }

  /* ---------- Contatti ---------- */

  function telHref(phone) {
    return `tel:${String(phone || '').replace(/[^\d+]/g, '')}`;
  }

  const CONTACT_SORT = [['name', 'Ordina per nome'], ['recent', 'Contattati di recente'], ['followup', 'Prossimo follow-up'], ['created', 'Aggiunti di recente']];

  /** Persone e aziende sono due modi di vedere la stessa rubrica. */
  function contactTabs(on) {
    return `<nav class="page-tabs" aria-label="Rubrica"><a href="#/contatti" class="${on === 'contacts' ? 'on' : ''}">Persone</a><a href="#/aziende" class="${on === 'companies' ? 'on' : ''}">Aziende ed enti</a></nav>`;
  }

  const LINKEDIN = '__linkedin';
  const FILTER_KEYS = ['sector', 'level', 'network', 'quality', 'group', 'tag'];

  const contactsPage = {
    visibleIds: [],
    groupIds: [],
    render() {
      const s = S();
      const st = state.contacts;
      const linked = s.all('contacts').filter((c) => s.isLinkedInOnly(c)).length;
      const own = s.all('contacts').length - linked;
      const inArea = state.scope.area ? s.all('contacts').filter((c) => s.inArea('contacts', c, state.scope.area)).length : 0;
      const nFilters = FILTER_KEYS.filter((k) => st[k]).length;
      return `
        <div class="page-head">
          <div><h1>Contatti</h1><p class="muted">${state.scope.area ? `${plural(inArea, 'contatto', 'contatti')} · ${esc(A.CLUSTERS[state.scope.area].label)}` : `${plural(own, 'contatto', 'contatti')}${linked ? ` · altri ${linked} solo da LinkedIn` : ''}`}</p></div>
          <div class="actions">
            <button type="button" class="btn" data-action="import-contacts">${icon('upload')} Importa</button>
            <button type="button" class="btn primary" data-action="new-contact">${icon('plus')} Nuovo contatto</button>
          </div>
        </div>
        ${contactTabs('contacts')}
        <div class="filters">
          <input type="search" data-filter="contacts.q" value="${esc(st.q)}" placeholder="Cerca per nome, azienda, email, tag…" aria-label="Cerca contatti">
          <button type="button" class="btn ${nFilters ? 'has-filters' : ''}" data-action="toggle-filters" aria-expanded="${!!st.filtersOpen}">Filtri${nFilters ? ` · ${nFilters}` : ''}</button>
          ${nFilters || st.q || st.category ? '<button type="button" class="btn ghost" data-action="reset-contacts">Azzera</button>' : ''}
          <div class="filter-selects" ${st.filtersOpen ? '' : 'hidden'}>
            ${CRM.network.filters(st,select)}
            ${select('contacts.group', st.group, [['', 'Nessun raggruppamento'], ...Object.entries(s.GROUP_BY).map(([k, v]) => [k, `Raggruppa: ${v.toLowerCase()}`])], 'Raggruppa')}
            ${select('contacts.tag', st.tag, [['', 'Tutti i tag'], ...s.allTags().map((t) => [t, t])], 'Tag')}
            ${select('contacts.sort', st.sort, CONTACT_SORT, 'Ordinamento')}
          </div>
        </div>
        <div id="list">${this.list()}</div>
        <div id="bulk">${this.bulkBar()}</div>`;
    },
    /** Contatti che passano i filtri, nell'ordine scelto. Con skipCategory ignora il filtro di categoria (per i conteggi). */
    rows({ skipCategory = false } = {}) {
      const s = S();
      const st = state.contacts;
      const rows = s.all('contacts')
        .filter((c) => s.inArea('contacts', c, state.scope.area)
          && (skipCategory || this.inCategory(c, st))
          && (!st.tag || c.tags.some((t) => t.toLowerCase() === st.tag.toLowerCase()))
          && CRM.network.match(c,st))
        .map((c) => ({ c, last: s.lastInteractionDate(c.id), fu: s.followUpOf(c) }));
      const byName = (a, b) => s.contactName(a.c).localeCompare(s.contactName(b.c), 'it');
      const sorters = {
        name: byName,
        recent: (a, b) => (b.last || '').localeCompare(a.last || '') || byName(a, b),
        followup: (a, b) => ((a.fu && a.fu.due) || '9999').localeCompare((b.fu && b.fu.due) || '9999') || byName(a, b),
        created: (a, b) => (b.c.createdAt || '').localeCompare(a.c.createdAt || ''),
      };
      if(skipCategory) return rows;
      return rows.sort(sorters[st.sort] || byName);
    },
    /** Pulsanti sopra l'elenco. I contatti presenti solo per LinkedIn restano a parte, ma la ricerca li trova sempre. */
    inCategory(c, st) {
      const linked = S().isLinkedInOnly(c);
      if (st.category === LINKEDIN) return linked;
      if (!st.category) return !linked || !!st.q || FILTER_KEYS.some((k) => st[k]);
      if (st.category.startsWith('area:')) return S().contactAreas(c).includes(st.category.slice(5));
      if (st.category.startsWith('ets:')) return A.etsRolesOf(c).includes(st.category.slice(4));
      if (st.category === '__none') return !linked && !L().category[c.category];
      return c.category === st.category;
    },
    groups(rows) {
      const byId = new Map(rows.map((r) => [r.c.id, r]));
      return S().groupContacts(rows.map((r) => r.c), state.contacts.group)
        .map((g) => ({ ...g, rows: g.items.map((c) => byId.get(c.id)) }));
    },
    /** Ordine dei contatti come appare nell'elenco (serve alle frecce della scheda contatto). */
    order() {
      const seen = new Set();
      for (const g of this.groups(this.rows())) for (const r of g.rows) seen.add(r.c.id);
      return [...seen];
    },
    categoryChips() {
      const st = state.contacts;
      const base = this.rows({ skipCategory: true });
      const counts = {};
      const add = (k) => { counts[k] = (counts[k] || 0) + 1; };
      const ets = state.scope.area === 'ets';
      const parts = state.scope.area && A.areasIn(state.scope.area).length > 1 ? A.areasIn(state.scope.area) : [];
      for (const { c } of base) {
        S().contactAreas(c).forEach((a) => add(`area:${a}`));
        if (S().isLinkedInOnly(c)) add(LINKEDIN);
        else if (ets) A.etsRolesOf(c).forEach((k) => add(`ets:${k}`));
        else add(L().category[c.category] ? c.category : '__none');
      }
      const all = base.filter(({ c }) => this.inCategory(c, { ...st, category: '' })).length;
      const chip = (value, label, n, cls = '') => `<button type="button" class="seg-chip ${cls} ${st.category === value ? 'on' : ''}"
          data-action="filter-category" data-value="${value}" aria-pressed="${st.category === value}">${esc(label)} <span class="n">${n}</span></button>`;
      return `<div class="seg-chips" role="group" aria-label="Filtra per categoria">
          ${chip('', 'Tutti', all)}
          ${parts.map((a) => chip(`area:${a}`, A.AREAS[a].label, counts[`area:${a}`] || 0)).join('')}
          ${ets ? Object.entries(A.ETS_ROLES).map(([k, [label]]) => chip(`ets:${k}`, label, counts[`ets:${k}`] || 0)).join('') : ''}
          ${Object.entries(L().category).filter(([k]) => counts[k] || st.category === k).map(([k, v]) => chip(k, v, counts[k] || 0, `cat-${k}`)).join('')}
          ${counts.__none || st.category === '__none' ? chip('__none', 'Senza categoria', counts.__none || 0) : ''}
          ${counts[LINKEDIN] || st.category === LINKEDIN ? chip(LINKEDIN, 'Solo LinkedIn', counts[LINKEDIN] || 0) : ''}
        </div>`;
    },
    rowHtml({ c, last, fu }) {
      const s = S();
      const name = s.contactName(c);
      const on = state.contacts.selected.has(c.id);
      return `
            <div class="tr ${on ? 'selected' : ''}" data-row="${c.id}">
              <span class="cell-check"><input type="checkbox" data-select="${c.id}" ${on ? 'checked' : ''} aria-label="Seleziona ${esc(name)}"></span>
              <span class="cell-name">${avatar(name)}
                <span><a class="row-link" data-preview="${esc(c.id)}" href="#/contatti/${c.id}"><strong>${esc(name)}</strong></a>
                <small class="muted">${esc([c.role, c.firstName || c.lastName ? c.company : ''].filter(Boolean).join(' · '))}</small></span>
              </span>
              <span class="cell-tags">${contactPills(c)}${categoryBadge(c.category)}${tagList(c.tags.slice(0, 3))}${c.tags.length > 3 ? `<span class="tag" title="${esc(c.tags.slice(3).join(', '))}">+${c.tags.length - 3}</span>` : ''}</span>
              <span class="cell-muted">${last ? esc(U.relDate(last)) : '<span class="muted">—</span>'}</span>
              <span class="cell-fu">${fu ? dueChip(fu.due) : '<span class="muted">—</span>'}</span>
              <span class="row-actions">
                ${c.email ? `<a class="icon-btn" href="mailto:${esc(c.email)}" title="Scrivi a ${esc(c.email)}" aria-label="Email a ${esc(name)}">${icon('mail')}</a>` : ''}
                ${c.phone ? `<a class="icon-btn" href="${esc(telHref(c.phone))}" title="Chiama ${esc(c.phone)}" aria-label="Chiama ${esc(name)}">${icon('phone')}</a>` : ''}
                <button type="button" class="icon-btn" data-action="edit-contact" data-id="${c.id}" title="Modifica" aria-label="Modifica ${esc(name)}">${icon('edit')}</button>
                <button type="button" class="icon-btn icon-danger" data-action="delete-contact" data-id="${c.id}" title="Elimina" aria-label="Elimina ${esc(name)}">${icon('trash')}</button>
              </span>
            </div>`;
    },
    list() {
      const s = S();
      const st = state.contacts;
      const all = s.all('contacts');
      if (!all.length) {
        this.visibleIds = [];
        this.groupIds = [];
        st.selected.clear();
        return empty('users', 'Nessun contatto', 'Aggiungi le persone con cui lavori o importa la tua rubrica.',
          `<button type="button" class="btn primary" data-action="new-contact">${icon('plus')} Nuovo contatto</button>
           <button type="button" class="btn" data-action="import-contacts">${icon('upload')} Importa CSV o vCard</button>`);
      }
      const filtered = this.rows();
      const size=50, total=filtered.length;
      st.page=Math.min(st.page||0,Math.max(0,Math.ceil(total/size)-1));
      const rows=filtered.slice(st.page*size,(st.page+1)*size);
      const groups=this.groups(rows);
      // La selezione vale solo per i contatti visibili: niente eliminazioni "nascoste" dai filtri.
      this.visibleIds = rows.map((r) => r.c.id);
      this.groupIds = groups.map((g) => g.rows.map((r) => r.c.id));
      const visible = new Set(this.visibleIds);
      for (const id of [...st.selected]) if (!visible.has(id)) st.selected.delete(id);
      const dups = CRM.network.duplicates();
      const dupBanner = dups.length ? `<div class="banner banner-info">
          ${icon('users')}
          <p><strong>${dups.length === 1 ? 'Un possibile duplicato' : `${dups.length} gruppi di possibili duplicati`}</strong>
            <span class="hide-sm">tra i contatti: stessa email, telefono, nome o profilo LinkedIn.</span></p>
          <button type="button" class="btn small" data-action="review-duplicates">Rivedi e unisci</button>
        </div>` : '';
      const grouped = !!st.group;
      const head = `${dupBanner}<div class="list-tools">${this.categoryChips()}
          ${grouped && groups.length > 1 ? `<span class="group-tools">
            <button type="button" class="btn small ghost" data-action="groups-collapse" data-mode="all">Comprimi tutti</button>
            <button type="button" class="btn small ghost" data-action="groups-collapse" data-mode="none">Espandi tutti</button>
          </span>` : ''}</div>`;
      if (!rows.length) return head + empty('search', 'Nessun risultato', 'Prova a cambiare i filtri.');
      const nSel = st.selected.size;
      const body = groups.map((g, gi) => {
        if (!grouped) return g.rows.map((r) => this.rowHtml(r)).join('');
        const ck = `${st.group}:${g.key}`;
        const closed = st.collapsed.has(ck);
        const nOn = g.rows.filter((r) => st.selected.has(r.c.id)).length;
        return `<div class="tr group-head ${closed ? 'collapsed' : ''}">
            <span class="cell-check"><input type="checkbox" data-select-group="${gi}" aria-label="Seleziona il gruppo ${esc(g.label)}"
              ${nOn && nOn === g.rows.length ? 'checked' : ''} ${nOn && nOn < g.rows.length ? 'data-indeterminate' : ''}></span>
            <button type="button" class="group-toggle" data-action="toggle-group" data-key="${esc(ck)}" aria-expanded="${!closed}">
              ${icon('chevron')}<strong>${esc(g.label)}</strong><span class="count">${g.rows.length}</span>
            </button>
          </div>
          ${closed ? '' : g.rows.map((r) => this.rowHtml(r)).join('')}`;
      }).join('');
      const shown = grouped ? `${groups.length} ${groups.length === 1 ? 'gruppo' : 'gruppi'} · ` : '';
      return `${head}${CRM.network.pager(st.page,total,size)}<div class="table contacts-table ${grouped ? 'is-grouped' : ''}">
          <div class="tr th">
            <span class="cell-check"><input type="checkbox" data-select-all aria-label="Seleziona tutti i contatti visibili"
              ${nSel && nSel === rows.length ? 'checked' : ''} ${nSel && nSel < rows.length ? 'data-indeterminate' : ''}></span>
            <span>Nome</span><span>Ambito, categoria e tag</span><span>Ultimo contatto</span><span>Follow-up</span><span class="sr-only">Azioni</span>
          </div>
          ${body}
        </div>
        <p class="muted small list-foot">${shown}${rows.length} visibili su ${total} risultati · gruppi e selezione limitati alla pagina · seleziona più righe per modificarle o eliminarle insieme</p>`;
    },
    bulkBar() {
      const n = state.contacts.selected.size;
      if (!n) return '';
      return `<div class="bulk-bar" role="region" aria-label="Azioni sui contatti selezionati">
          <strong class="bulk-count">${n} ${n === 1 ? 'selezionato' : 'selezionati'}</strong>
          <select data-bulk="category" aria-label="Cambia categoria ai selezionati">
            <option value="">Categoria…</option>
            ${Object.entries(L().category).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
            <option value="__none">Nessuna categoria</option>
          </select>
          <select data-bulk="area" aria-label="Aggiungi un ambito ai selezionati">
            <option value="">Ambito…</option>
            ${Object.entries(A.AREAS).map(([k, a]) => `<option value="${k}">Aggiungi ${esc(a.label)}</option>`).join('')}
            <option value="__none">Togli tutti gli ambiti</option>
          </select>
          <button type="button" class="btn small" data-action="bulk-tags" title="Aggiungi o togli tag">${icon('tag')} Tag</button>
          ${n >= 2 ? `<button type="button" class="btn small" data-action="bulk-merge" title="Unisci in un solo contatto">${icon('merge')} Unisci</button>` : ''}
          <button type="button" class="btn small" data-action="bulk-export" title="Esporta in CSV" aria-label="Esporta in CSV">${icon('download')}<span class="hide-sm">Esporta</span></button>
          <button type="button" class="btn small danger" data-action="bulk-delete">${icon('trash')} Elimina</button>
          <button type="button" class="icon-btn" data-action="bulk-clear" title="Deseleziona (Esc)" aria-label="Deseleziona tutti">${icon('x')}</button>
        </div>`;
    },
    /** Aggiorna righe, caselle "tutti" e di gruppo e barra senza ridisegnare l'elenco (mantiene il focus). */
    updateSelection() {
      const sel = state.contacts.selected;
      document.querySelectorAll('[data-row]').forEach((row) => {
        const on = sel.has(row.dataset.row);
        row.classList.toggle('selected', on);
        const cb = row.querySelector('[data-select]');
        if (cb) cb.checked = on;
      });
      const mark = (cb, ids) => {
        const n = ids.filter((id) => sel.has(id)).length;
        cb.checked = n > 0 && n === ids.length;
        cb.indeterminate = n > 0 && n < ids.length;
      };
      const all = document.querySelector('[data-select-all]');
      if (all) mark(all, this.visibleIds);
      document.querySelectorAll('[data-select-group]').forEach((cb) => mark(cb, this.groupIds[Number(cb.dataset.selectGroup)] || []));
      const bulk = document.getElementById('bulk');
      if (bulk) bulk.innerHTML = this.bulkBar();
    },
  };

  /** Contatto precedente e successivo nell'ordine dell'elenco (con filtri, ordinamento e gruppi attuali).
   *  Se il contatto non rientra nei filtri si usa la rubrica completa in ordine alfabetico. */
  function contactNeighbors(id) {
    let order = contactsPage.order();
    let filtered = order.length < S().all('contacts').length;
    if (!order.includes(id)) {
      order = S().sortContacts(S().all('contacts')).map((c) => c.id);
      filtered = false;
    }
    const i = order.indexOf(id);
    return { index: i, total: order.length, filtered, prev: i > 0 ? order[i - 1] : null, next: i >= 0 && i < order.length - 1 ? order[i + 1] : null };
  }

  function contactPager(id) {
    const s = S();
    const nb = contactNeighbors(id);
    if (nb.total < 2) return '';
    const nameOf = (cid) => esc(s.contactName(s.get('contacts', cid)));
    return `<div class="pager" role="group" aria-label="Scorri i contatti">
        <span class="pager-pos">${nb.index + 1} di ${nb.total}${nb.filtered ? ' <span class="hide-sm">filtrati</span>' : ''}</span>
        <button type="button" class="icon-btn pager-btn" data-action="contact-step" data-dir="-1" ${nb.prev ? '' : 'disabled'}
          title="${nb.prev ? `Precedente: ${nameOf(nb.prev)} (←)` : 'Sei al primo contatto'}" aria-label="Contatto precedente">${icon('back')}</button>
        <button type="button" class="icon-btn pager-btn" data-action="contact-step" data-dir="1" ${nb.next ? '' : 'disabled'}
          title="${nb.next ? `Successivo: ${nameOf(nb.next)} (→)` : 'Sei all\'ultimo contatto'}" aria-label="Contatto successivo">${icon('chevron')}</button>
      </div>`;
  }

  /** Data estesa tra parentesi, solo se la forma relativa non la mostra già. */
  function withDate(iso) {
    return U.relDate(iso) === U.fmtDate(iso, U.parseISO(iso).getFullYear() !== U.parseISO(U.today()).getFullYear())
      ? '' : ` <small class="muted">${esc(U.fmtDate(iso))}</small>`;
  }

  function whatsappUrl(phone) {
    let digits = String(phone || '').replace(/[^\d+]/g, '');
    if (!digits) return '';
    if (digits.startsWith('+')) digits = digits.slice(1);
    else if (digits.startsWith('00')) digits = digits.slice(2);
    else if (/^3\d{8,9}$/.test(digits)) digits = '39' + digits; // cellulare italiano senza prefisso
    return `https://wa.me/${digits}`;
  }

  function contactDetail(id) {
    const s = S();
    const c = s.get('contacts', id);
    if (!c) return notFound('Contatto non trovato', '#/contatti', 'Contatti');
    const name = s.contactName(c);
    const fu = s.followUpOf(c);
    const last = s.lastInteractionDate(c.id);
    const tasks = s.tasksFor({ contactId: id });
    const openTasks = tasks.filter((t) => t.status !== 'done');
    const doneTasks = tasks.filter((t) => t.status === 'done');
    const projects = s.projectsOfContact(id);
    const history = s.interactionsFor({ contactId: id });
    const website = U.safeUrl(c.website);
    const linkedin = U.safeUrl(c.linkedin);
    const wa = whatsappUrl(c.phone);

    const info = [
      c.email && ['mail', 'Email', `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`],
      c.phone && ['phone', 'Telefono', `<a href="tel:${esc(c.phone.replace(/\s/g, ''))}">${esc(c.phone)}</a>${wa ? ` · <a href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}`],
      c.city && ['pin', 'Città', esc(c.city)],
      website && ['globe', 'Sito', `<a href="${esc(website)}" target="_blank" rel="noopener">${esc(c.website)}</a>`],
      linkedin && ['link', 'LinkedIn', `<a href="${esc(linkedin)}" target="_blank" rel="noopener">Profilo</a>`],
      c.birthday && ['gift', 'Compleanno', esc(U.fmtDate(c.birthday))],
    ].filter(Boolean);

    return `
      <div class="detail-nav">
        <a class="back" href="#/contatti">${icon('back')} Contatti</a>
        ${contactPager(c.id)}
      </div>
      <section class="card profile">
        ${avatar(name, 'lg')}
        <div class="profile-main">
          <h1>${esc(name)}</h1>
          ${c.role || c.company ? `<p class="muted">${esc([c.role, c.firstName || c.lastName ? c.company : ''].filter(Boolean).join(' · '))}</p>` : ''}
          <div class="tags-row">${contactPills(c)}${categoryBadge(c.category)}${tagList(c.tags)}</div>
        </div>
        <div class="profile-actions">
          <button type="button" class="btn primary" data-action="log-interaction" data-contact="${c.id}">${icon('chat')} Registra interazione</button>
          <button type="button" class="btn" data-action="new-task" data-contact="${c.id}">${icon('plus')} Attività</button>
          <button type="button" class="btn" data-action="edit-contact" data-id="${c.id}">${icon('edit')} Modifica</button>
          <button type="button" class="btn danger-ghost" data-action="delete-contact" data-id="${c.id}" title="Elimina il contatto (potrai annullare)">${icon('trash')}<span class="hide-sm">Elimina</span></button>
        </div>
      </section>
      <div class="detail-grid">
        <div class="col-main">
          <section class="card">
            ${cardHead(`Attività <span class="count">${openTasks.length}</span>`)}
            ${quickTask({ contactId: c.id })}
            ${openTasks.length ? taskList(openTasks, { showContact: false }) : '<p class="empty-line">Nessuna attività aperta.</p>'}
            ${doneTasks.length ? `<details class="done-group"><summary>Completate (${doneTasks.length})</summary>${taskList(doneTasks, { showContact: false })}</details>` : ''}
          </section>
          <section class="card">
            ${cardHead(`Cronologia <span class="count">${history.length}</span>`, `<button type="button" class="btn small" data-action="log-interaction" data-contact="${c.id}">${icon('plus')} Registra</button>`)}
            ${history.length ? timeline(history, { showContact: false }) : '<p class="empty-line">Ancora nessuna interazione registrata.</p>'}
          </section>
        </div>
        <aside class="col-side">
          <section class="card">
            ${cardHead('Follow-up')}
            <dl class="kv">
              <dt>Prossimo</dt><dd>${fu ? `${dueChip(fu.due)}${withDate(fu.due)}` : '<span class="muted">Non programmato</span>'}</dd>
              <dt>Ultimo contatto</dt><dd>${last ? `${esc(U.relDate(last))}${withDate(last)}` : '<span class="muted">—</span>'}</dd>
              ${Number(c.cadenceDays) > 0 ? `<dt>Frequenza</dt><dd>ogni ${Number(c.cadenceDays)} giorni</dd>` : ''}
            </dl>
            <div class="btn-row">
              <span class="muted small">Rimanda a:</span>
              <button type="button" class="btn small" data-action="followup-in" data-id="${c.id}" data-days="7">1 sett.</button>
              <button type="button" class="btn small" data-action="followup-in" data-id="${c.id}" data-days="30">1 mese</button>
              <button type="button" class="btn small" data-action="followup-in" data-id="${c.id}" data-days="90">3 mesi</button>
              ${c.followUpDate ? `<button type="button" class="btn small ghost" data-action="followup-clear" data-id="${c.id}">Annulla</button>` : ''}
            </div>
          </section>
          ${info.length ? `<section class="card">
            ${cardHead('Recapiti')}
            <ul class="info-list">${info.map(([ic, label, html]) => `<li>${icon(ic)}<div><small class="muted">${label}</small><div>${html}</div></div></li>`).join('')}</ul>
          </section>` : ''}
          <section class="card">
            ${cardHead('Progetti')}
            ${projects.length ? `<ul class="link-list">${projects.map((p) => `<li><a href="#/progetti/${p.id}">${icon('folder')}<span>${esc(p.name)}</span>${badge('project', p.status)}</a></li>`).join('')}</ul>`
              : '<p class="empty-line">Non coinvolto in nessun progetto.</p>'}
          </section>
          ${c.notes ? `<section class="card">${cardHead('Note')}<p class="prewrap">${esc(c.notes)}</p></section>` : ''}
        </aside>
      </div>`;
  }

  /* ---------- Attività ---------- */

  function groupTasks(tasks) {
    const t = U.today();
    const in7 = U.addDays(t, 7);
    const groups = [
      ['Scadute', 'danger-text', (x) => x.due && x.due < t],
      ['Oggi', '', (x) => x.due === t],
      ['Prossimi 7 giorni', '', (x) => x.due && x.due > t && x.due <= in7],
      ['Più avanti', '', (x) => x.due && x.due > in7],
      ['Senza scadenza', '', (x) => !x.due],
    ];
    const open = tasks.filter((x) => x.status !== 'done');
    const done = tasks.filter((x) => x.status === 'done')
      .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
    const out = groups.map(([label, cls, fn]) => ({ label, cls, items: open.filter(fn) })).filter((g) => g.items.length);
    if (done.length) out.push({ label: 'Completate', cls: 'muted', items: done, done: true });
    return out;
  }

  const tasksPage = {
    render() {
      const st = state.tasks;
      const projects = S().all('projects').filter((p) => inScope('projects', p)).sort((a, b) => a.name.localeCompare(b.name, 'it'));
      return `
        <div class="page-head">
          <div><h1>Attività</h1><p class="muted">${plural(S().tasksFor({ open: true }).filter((t) => inScope('tasks', t)).length, 'aperta', 'aperte')}</p></div>
          <div class="actions">
            <div class="seg" role="group" aria-label="Vista">
              <button type="button" class="${st.view === 'list' ? 'on' : ''}" data-action="task-view" data-view="list" aria-pressed="${st.view === 'list'}">${icon('list')} Elenco</button>
              <button type="button" class="${st.view === 'board' ? 'on' : ''}" data-action="task-view" data-view="board" aria-pressed="${st.view === 'board'}">${icon('board')} Bacheca</button>
            </div>
            <button type="button" class="btn primary" data-action="new-task">${icon('plus')} Nuova attività</button>
          </div>
        </div>
        <div class="filters">
          <input type="search" data-filter="tasks.q" value="${esc(st.q)}" placeholder="Cerca attività…" aria-label="Cerca attività">
          <div class="filter-selects">
            ${st.view === 'list' ? select('tasks.status', st.status, [['open', 'Aperte'], ['all', 'Tutte'], ...Object.entries(L().taskStatus)], 'Stato') : ''}
            ${select('tasks.priority', st.priority, [['', 'Tutte le priorità'], ...Object.entries(L().priority)], 'Priorità')}
            ${select('tasks.projectId', st.projectId, [['', 'Tutti i progetti'], ['__none', 'Senza progetto'], ...projects.map((p) => [p.id, p.name])], 'Progetto')}
          </div>
        </div>
        <div id="list">${this.list()}</div>`;
    },
    filtered(ignoreStatus) {
      const st = state.tasks;
      return S().all('tasks').filter((t) => {
        if (!inScope('tasks', t)) return false;
        if (!ignoreStatus) {
          if (st.status === 'open' && t.status === 'done') return false;
          if (!['open', 'all'].includes(st.status) && t.status !== st.status) return false;
        }
        if (st.priority && t.priority !== st.priority) return false;
        if (st.projectId === '__none' && t.projectId) return false;
        if (st.projectId && st.projectId !== '__none' && t.projectId !== st.projectId) return false;
        return U.matches(st.q, t.title, t.notes);
      }).sort(S().compareTasks);
    },
    list() {
      if (!S().all('tasks').length) {
        return empty('check', 'Nessuna attività', 'Annota le cose da fare, collegale a progetti e persone e tieni d\'occhio le scadenze.',
          `<button type="button" class="btn primary" data-action="new-task">${icon('plus')} Nuova attività</button>`);
      }
      if (state.tasks.view === 'board') return board(this.filtered(true));
      const groups = groupTasks(this.filtered(false));
      if (!groups.length) return empty('check', 'Tutto fatto!', 'Nessuna attività corrisponde ai filtri.');
      return groups.map((g) => `<section class="card task-group">
          ${cardHead(`<span class="${g.cls}">${esc(g.label)}</span> <span class="count">${g.items.length}</span>`,
            g.done ? `<button type="button" class="btn small danger-ghost" data-action="clear-done" data-ids="${g.items.map((t) => t.id).join(',')}">${icon('trash')} Elimina completate</button>` : '')}
          ${taskList(g.items)}
        </section>`).join('');
    },
  };

  function board(tasks, { projectId = '' } = {}) {
    const cols = Object.entries(L().taskStatus);
    return `<div class="board">${cols.map(([status, label]) => {
      let items = tasks.filter((t) => t.status === status);
      let more = 0;
      if (status === 'done') {
        items = items.sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
        more = Math.max(0, items.length - 15);
        items = items.slice(0, 15);
      }
      return `<div class="board-col" data-drop-status="${status}">
          <header><span class="dot st-${status}"></span>${esc(label)} <span class="count">${items.length + more}</span></header>
          <div class="board-cards">
            ${items.map((t) => `<article class="board-card ${t.status === 'done' ? 'is-done' : ''}" draggable="true" data-drag-task="${t.id}" data-action="edit-task" data-id="${t.id}" tabindex="0">
                <p>${esc(t.title)}</p>
                <div class="meta">${priorityTag(t.priority === 'high' ? 'high' : '')}${dueChip(t.due, t.status === 'done')}${!projectId && t.projectId ? projectChip(t.projectId) : ''}${t.contactId ? contactChip(t.contactId) : ''}</div>
              </article>`).join('')}
            ${more ? `<p class="muted small">…e altre ${more}</p>` : ''}
          </div>
          ${status !== 'done' ? `<button type="button" class="board-add" data-action="new-task" data-status="${status}" data-project="${esc(projectId)}">${icon('plus')} Aggiungi</button>` : ''}
        </div>`;
    }).join('')}</div>`;
  }

  /* ---------- Progetti ---------- */

  const projectsPage = {
    render() {
      const st = state.projects;
      return `
        <div class="page-head">
          <div><h1>Progetti</h1><p class="muted">Lavori acquisiti o decisi, da portare a termine.</p><p class="muted">${plural(activeProjects().filter((p) => inScope('projects', p)).length, 'attivo', 'attivi')}</p></div>
          <div class="actions"><button type="button" class="btn primary" data-action="new-project">${icon('plus')} Nuovo progetto</button></div>
        </div>
        <div class="filters">
          <input type="search" data-filter="projects.q" value="${esc(st.q)}" placeholder="Cerca progetti…" aria-label="Cerca progetti">
          ${select('projects.status', st.status, [['current', 'In corso (attivi, in pausa, idee)'], ['all', 'Tutti'], ...Object.entries(L().projectStatus)], 'Stato')}
        </div>
        <div id="list">${this.list()}</div>`;
    },
    list() {
      const s = S();
      const st = state.projects;
      const { area, line } = state.scope;
      const all = s.all('projects').filter((p) => !A.isDeal(p));
      if (!all.length) {
        return empty('folder', 'Nessun progetto', 'Raccogli qui i progetti che segui: obiettivi, attività, persone coinvolte, documenti e diario.',
          `<button type="button" class="btn primary" data-action="new-project">${icon('plus')} Nuovo progetto</button>`);
      }
      const list = all.filter((p) => {
        if (!inScope('projects', p)) return false;
        if (st.status === 'current' && !['active', 'paused', 'idea'].includes(p.status)) return false;
        if (!['current', 'all'].includes(st.status) && p.status !== st.status) return false;
        return U.matches(st.q, p.name, p.description, p.tags);
      }).sort((a, b) => (PROJECT_ORDER[a.status] ?? 9) - (PROJECT_ORDER[b.status] ?? 9)
        || (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1)
        || (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
      if (st.q && !list.length) return empty('search', 'Nessun progetto trovato', 'Prova a cambiare i filtri o a scegliere "Tutto".');
      return this.sections(list, area, line, !st.q && ['current', 'active'].includes(st.status));
    },
    /** Una sezione per ambito, divisa per linea. Con showEmpty le linee vuote restano visibili, pronte da riempire. */
    sections(list, area, line, showEmpty) {
      const grid = (items) => `<div class="project-grid">${items.map((p) => this.card(p)).join('')}</div>`;
      const count = (n) => `<span class="count">${n}</span>`;
      const block = (k) => {
        const a = A.CLUSTERS[k];
        const mine = list.filter((p) => a.areas.includes(A.placeOf(p).area));
        if (!mine.length && !showEmpty) return '';
        const at = (pl) => mine.filter((p) => A.toKey(A.placeOf(p)) === pl);
        const add = (pl) => `<button type="button" class="btn small ghost" data-action="new-project" data-area="${pl}">${icon('plus')} Progetto</button>`;
        const none = '<p class="empty-line">Nessun progetto.</p>';
        const noneAt = (pl) => {
          const n = S().all('projects').filter((p) => A.isDeal(p) && p.stage !== 'Persa' && !['archived', 'done'].includes(p.status) && A.toKey(A.placeOf(p)) === pl).length;
          return n ? `<p class="empty-line">Nessun progetto avviato. <a href="#/opportunita">${plural(n, 'trattativa aperta', 'trattative aperte')}</a></p>` : none;
        };
        const groups = Object.entries(a.groups).filter(([g]) => !line || g === line);
        const group = ({ label, places }) => {
          const n = places.reduce((v, pl) => v + at(pl).length, 0);
          if (!n && !showEmpty) return '';
          if (places.length === 1) {
            return `<div class="line-block"><header><h3>${esc(label)} ${count(n)}</h3>${add(places[0])}</header>${n ? grid(at(places[0])) : noneAt(places[0])}</div>`;
          }
          // Un'unica area di lavoro divisa per ente, a seconda del cliente.
          return `<div class="line-block"><header><h3>${esc(label)} ${count(n)}</h3></header>${places.map((pl) => {
            const items = at(pl);
            return items.length || showEmpty ? `<div class="part area-${A.fromKey(pl).area}"><header>${areaPill(A.fromKey(pl))}${count(items.length)}${add(pl)}</header>${items.length ? grid(items) : noneAt(pl)}</div>` : '';
          }).join('')}</div>`;
        };
        const loose = line ? [] : mine.filter((p) => groups.length && !groups.some(([, g]) => g.places.includes(A.toKey(A.placeOf(p)))));
        return `<section class="area-block area-${k}">
            ${area && groups.length ? '' : `<header class="area-head"><h2>${esc(a.label)}</h2><span class="muted small">${esc(a.full)}</span>${groups.length ? '' : add(k)}</header>`}
            ${groups.length ? groups.map(([, g]) => group(g)).join('') : mine.length ? grid(mine) : none}
            ${loose.length ? `<div class="line-block"><header><h3>Linea da scegliere ${count(loose.length)}</h3></header>${grid(loose)}</div>` : ''}
          </section>`;
      };
      const orphans = area ? [] : list.filter((p) => !A.placeOf(p).area);
      const html = (orphans.length ? `<section class="area-block"><header class="area-head"><h2>Senza ambito</h2><span class="muted small">Apri il progetto e scegli dove rientra</span></header>${grid(orphans)}</section>` : '')
        + Object.keys(A.CLUSTERS).filter((k) => !area || k === area).map(block).join('');
      return html || empty('folder', 'Nessun progetto', 'Prova a cambiare i filtri.');
    },
    card(p) {
      const s = S();
        const stats = s.projectStats(p.id);
        const people = p.contactIds.map((id) => s.get('contacts', id)).filter(Boolean);
        return `<a class="card project-card status-${p.status}" href="#/progetti/${p.id}">
            <div class="pc-head"><h3>${esc(p.name)}</h3>${p.status === 'active' ? '' : badge('project', p.status)}</div>
            ${stepHtml(p)}
            ${stats.total ? progress(stats.progress, `${stats.done}/${stats.total}`) : ''}
            <div class="pc-foot">
              <div class="meta">${priorityTag(p.priority)}${p.dueDate ? dueChip(p.dueDate, p.status === 'done') : ''}${stats.overdue ? `<span class="due overdue">${stats.overdue} scadut${stats.overdue === 1 ? 'a' : 'e'}</span>` : ''}</div>
              <div class="avatars">${people.slice(0, 4).map((c) => avatar(s.contactName(c), 'sm')).join('')}${people.length > 4 ? `<span class="avatar sm more">+${people.length - 4}</span>` : ''}</div>
            </div>
          </a>`;
    },
  };

  function projectDetail(id) {
    const s = S();
    const p = s.get('projects', id);
    if (!p) return notFound('Progetto non trovato', '#/progetti', 'Progetti');
    const stats = s.projectStats(id);
    const tasks = s.tasksFor({ projectId: id });
    const people = p.contactIds.map((cid) => s.get('contacts', cid)).filter(Boolean);
    const journal = s.interactionsFor({ projectId: id });
    const order = ['doing', 'todo', 'waiting'];
    const done = tasks.filter((t) => t.status === 'done');
    const deal = A.isDeal(p);

    return `
      <a class="back" href="${A.isDeal(p) ? '#/opportunita' : '#/progetti'}">${icon('back')} ${A.isDeal(p) ? 'Opportunità' : 'Progetti'}</a>
      <section class="card project-hero">
        <div class="ph-top">
          <div>
            <p class="place-line">${areaPill(A.placeOf(p), { withLine: true }) || `<button type="button" class="link" data-action="edit-project" data-id="${p.id}">Scegli l'ambito</button>`}</p>
            <h1>${esc(p.name)}</h1>
            ${deal ? `${CRM.network.dealControls(p)}<p>${p.nextAction ? `<strong>Prossima azione:</strong> ${esc(p.nextAction)}` : ''}${[p.service, p.referrer && `Segnalatore ${p.referrer}`].filter(Boolean).map((x) => ` · ${esc(x)}`).join('')}</p>`
              : Number(p.amount) ? `<p>Valore dell'incarico: <strong>${U.fmtAmount(p.amount)} €</strong></p>` : ''}
            <div class="meta">
              ${priorityTag(p.priority)}
              ${p.startDate ? `<span class="muted small">Dal ${esc(U.fmtDate(p.startDate))}</span>` : ''}
              ${p.dueDate ? `<span class="muted small">Scadenza</span> ${dueChip(p.dueDate, p.status === 'done')}` : ''}
              ${tagList(p.tags)}
            </div>
          </div>
          <div class="profile-actions">
            ${deal ? '' : `<select class="status-select" data-change="project-status" data-id="${p.id}" aria-label="Stato del progetto">
              ${Object.entries(L().projectStatus).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>${A.AREAS[A.placeOf(p).area]?.deals ? `<button type="button" class="btn ghost" data-action="to-deal" data-id="${p.id}" title="Il lavoro non è ancora acquisito">Sposta tra le opportunità</button>` : ''}`}
            <button type="button" class="btn" data-action="edit-project" data-id="${p.id}">${icon('edit')} Modifica</button>
            <button type="button" class="btn danger-ghost" data-action="delete-project" data-id="${p.id}" title="Elimina (potrai annullare)">${icon('trash')}<span class="hide-sm">Elimina</span></button>
          </div>
        </div>
        ${deal ? '' : progress(stats.progress, `${stats.progress}%`)}
        <div class="ph-stats">
          <span><strong>${stats.open}</strong> aperte</span>
          <span><strong>${stats.done}</strong> completate</span>
          ${stats.overdue ? `<span class="danger-text"><strong>${stats.overdue}</strong> scadute</span>` : ''}
          <span><strong>${journal.length}</strong> ${journal.length === 1 ? 'voce' : 'voci'} di diario</span>
        </div>
      </section>
      <div class="detail-grid">
        <div class="col-main">
          <section class="card">
            ${cardHead(`Attività <span class="count">${stats.open}</span>`, `<button type="button" class="btn small" data-action="new-task" data-project="${p.id}">${icon('plus')} Dettagliata</button>`)}
            ${quickTask({ projectId: p.id })}
            ${order.map((st) => {
              const items = tasks.filter((t) => t.status === st);
              return items.length ? `<h3 class="sub"><span class="dot st-${st}"></span>${esc(L().taskStatus[st])}</h3>${taskList(items, { showProject: false })}` : '';
            }).join('')}
            ${!stats.open ? '<p class="empty-line">Nessuna attività aperta.</p>' : ''}
            ${done.length ? `<details class="done-group"><summary>Completate (${done.length})</summary>${taskList(done, { showProject: false })}</details>` : ''}
          </section>
          <section class="card">
            ${cardHead(deal ? 'Diario' : 'Diario del progetto', `<button type="button" class="btn small" data-action="log-interaction" data-project="${p.id}">${icon('plus')} Nuova voce</button>`)}
            ${journal.length ? timeline(journal, { showProject: false }) : '<p class="empty-line">Annota decisioni, riunioni e aggiornamenti: avrai la storia del progetto sempre a portata di mano.</p>'}
          </section>
        </div>
        <aside class="col-side">
          <section class="card">
            ${cardHead('Descrizione')}
            ${p.description ? `<p class="prewrap">${esc(p.description)}</p>` : '<p class="empty-line">Nessuna descrizione.</p>'}
          </section>
          <section class="card">
            ${cardHead('Risorse e link', `<button type="button" class="btn small ghost" data-action="edit-project" data-id="${p.id}">Gestisci</button>`)}
            ${p.links.length ? `<ul class="link-list">${p.links.map((l) => {
              const url = U.safeUrl(l.url);
              return `<li>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${icon('link')}<span>${esc(l.label || l.url)}</span></a>` : `<span class="plain">${icon('link')}<span>${esc(l.label || l.url)}</span></span>`}</li>`;
            }).join('')}</ul>` : '<p class="empty-line">Aggiungi documenti, cartelle condivise, repository…</p>'}
          </section>
          <section class="card">
            ${cardHead(`Persone coinvolte <span class="count">${people.length}</span>`, `<button type="button" class="btn small ghost" data-action="edit-project" data-id="${p.id}">Gestisci</button>`)}
            ${people.length ? `<ul class="people">${people.map((c) => `
              <li class="person"><a class="person-link" href="#/contatti/${c.id}">${avatar(s.contactName(c))}
                <span><strong>${esc(s.contactName(c))}</strong><small class="muted">${esc([c.role, c.company].filter(Boolean).join(' · '))}</small></span></a>
                <button type="button" class="icon-btn" data-action="log-interaction" data-contact="${c.id}" data-project="${p.id}" title="Registra interazione" aria-label="Registra interazione con ${esc(s.contactName(c))}">${icon('chat')}</button>
              </li>`).join('')}</ul>` : '<p class="empty-line">Nessuno collegato.</p>'}
          </section>
        </aside>
      </div>`;
  }

  /* ---------- Diario ---------- */

  const diaryPage = {
    render() {
      const st = state.diary;
      return `
        <div class="page-head">
          <div><h1>Diario</h1><p class="muted">Tutte le interazioni e le note, in ordine cronologico</p></div>
          <div class="actions"><button type="button" class="btn primary" data-action="log-interaction">${icon('plus')} Nuova voce</button></div>
        </div>
        <div class="filters">
          <input type="search" data-filter="diary.q" value="${esc(st.q)}" placeholder="Cerca nel diario…" aria-label="Cerca nel diario">
          ${select('diary.type', st.type, [['', 'Tutti i tipi'], ...Object.entries(L().interactionType)], 'Tipo')}
        </div>
        <div id="list">${this.list()}</div>`;
    },
    list() {
      const s = S();
      const st = state.diary;
      const all = s.interactionsFor();
      if (!all.length) {
        return empty('book', 'Il diario è vuoto', 'Registra chiamate, incontri, email e note: ritroverai tutto qui e nelle schede di contatti e progetti.',
          `<button type="button" class="btn primary" data-action="log-interaction">${icon('plus')} Nuova voce</button>`);
      }
      const items = all.filter((i) => inScope('interactions', i) && (!st.type || i.type === st.type) && U.matches(st.q, i.summary,
        s.contactName(s.get('contacts', i.contactId)), (s.get('projects', i.projectId) || {}).name));
      if (!items.length) return empty('search', 'Nessuna voce trovata', 'Prova a cambiare i filtri.');
      const months = [];
      for (const i of items) {
        const key = (i.date || '').slice(0, 7);
        if (!months.length || months[months.length - 1].key !== key) months.push({ key, items: [] });
        months[months.length - 1].items.push(i);
      }
      return months.map((m) => `<section class="card">
          ${cardHead(esc(m.key ? U.monthLabel(m.key + '-01') : 'Senza data') + ` <span class="count">${m.items.length}</span>`)}
          ${timeline(m.items)}
        </section>`).join('');
    },
  };

  /* ---------- Dati ---------- */

  const SYNC_STATE = {
    off: ['Non attiva', ''],
    idle: ['In attesa', ''],
    pending: ['Modifiche da caricare', 'warn'],
    syncing: ['Sincronizzazione in corso…', ''],
    ok: ['Sincronizzato', 'ok'],
    offline: ['Offline: riproverò in automatico', 'warn'],
    error: ['Errore', 'danger'],
  };
  CRM.SYNC_STATE = SYNC_STATE;

  function lastSyncLabel(iso) {
    if (!iso) return 'mai';
    const d = new Date(iso);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return `${U.relDate(U.toISO(d))}, alle ${time}`;
  }

  function syncCard() {
    const sync = CRM.sync;
    const cfg = sync && sync.settings;
    if (!cfg) {
      return `<section class="card span-2 sync-card">
          ${cardHead(`${icon('cloud')} Sincronizzazione tra dispositivi`)}
          <p>Tieni gli stessi dati su computer, telefono e tablet. I dati vengono salvati in un tuo <strong>repository GitHub privato</strong>
            e ogni dispositivo scarica e carica le modifiche in automatico. Ogni salvataggio resta nella cronologia del repository,
            quindi puoi sempre recuperare una versione precedente.</p>
          <div class="btn-row"><button type="button" class="btn primary" data-action="sync-setup">${icon('cloud')} Configura la sincronizzazione</button></div>
        </section>`;
    }
    const st = sync.status;
    const [label, tone] = SYNC_STATE[st.state] || SYNC_STATE.idle;
    const repoUrl = `https://github.com/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
    return `<section class="card span-2 sync-card">
        ${cardHead(`${icon('cloud')} Sincronizzazione tra dispositivi`, `<span class="sync-pill ${tone}">${esc(label)}</span>`)}
        <dl class="kv">
          <dt>Repository</dt><dd><a href="${repoUrl}" target="_blank" rel="noopener">${esc(cfg.owner)}/${esc(cfg.repo)}</a></dd>
          <dt>File</dt><dd><code>${esc(cfg.path)}</code>${cfg.branch ? ` <span class="muted small">sul ramo ${esc(cfg.branch)}</span>` : ''}</dd>
          <dt>Questo dispositivo</dt><dd>${esc(cfg.device)}</dd>
          <dt>Ultima sincronizzazione</dt><dd>${esc(lastSyncLabel(st.lastSyncAt))}</dd>
        </dl>
        ${st.message ? `<p class="sync-msg ${tone}">${esc(st.message)}</p>` : ''}
        <p class="muted small">Le modifiche vengono caricate pochi secondi dopo averle fatte e scaricate all'apertura dell'app e quando ci torni.
          Lo storico delle versioni è nei <a href="${repoUrl}/commits" target="_blank" rel="noopener">commit del repository</a>.</p>
        <div class="btn-row">
          <button type="button" class="btn primary" data-action="sync-now" ${st.state === 'syncing' ? 'disabled' : ''}>${icon('refresh')} Sincronizza ora</button>
          <button type="button" class="btn" data-action="sync-setup">${icon('edit')} Impostazioni</button>
          <button type="button" class="btn danger-ghost" data-action="sync-disconnect">Disconnetti questo dispositivo</button>
        </div>
      </section>`;
  }

  function dataPage() {
    const s = S();
    const n = s.counts();
    const last = s.meta.lastBackupAt;
    let size = 0;
    try { size = (localStorage.getItem(CRM.STORAGE_KEY) || '').length; } catch (e) { size = 0; }
    return `
      <div class="page-head"><div><h1>Dati e backup</h1><p class="muted">${CRM.sync && CRM.sync.isConfigured()
        ? 'I dati sono salvati in questo browser e sincronizzati con il tuo repository GitHub privato.'
        : 'I dati restano nel tuo browser, su questo dispositivo. Nessun server, nessun account.'}</p></div></div>
      <div class="data-grid">
        ${syncCard()}
        <section class="card">
          ${cardHead('Riepilogo')}
          <dl class="kv">
            <dt>Contatti</dt><dd>${n.contacts}</dd>
            <dt>Attività</dt><dd>${n.tasks}</dd>
            <dt>Progetti</dt><dd>${n.projects}</dd>
            <dt>Voci di diario</dt><dd>${n.interactions}</dd>
            <dt>Spazio usato</dt><dd>${(size / 1024).toFixed(1)} KB</dd>
            <dt>Ultimo backup</dt><dd>${last ? esc(U.fmtDate(U.toISO(new Date(last)))) : '<span class="danger-text">mai</span>'}</dd>
          </dl>
        </section>
        <section class="card">
          ${cardHead('Backup completo')}
          <p>Salva tutto in un file <code>.json</code>. Conservalo in un posto sicuro (es. cloud personale): ti serve per ripristinare i dati o spostarli su un altro dispositivo.</p>
          <div class="btn-row">
            <button type="button" class="btn primary" data-action="export-json">${icon('download')} Esporta backup</button>
            <button type="button" class="btn" data-action="import-json">${icon('upload')} Importa backup</button>
          </div>
        </section>
        <section class="card">
          ${cardHead('Rubrica')}
          <p>Importa contatti da un file <strong>CSV</strong> (es. esportato da Google Contatti, Outlook o Excel) o <strong>vCard</strong> (<code>.vcf</code>, dalla rubrica del telefono). I duplicati vengono saltati.</p>
          <div class="btn-row">
            <button type="button" class="btn" data-action="import-contacts">${icon('upload')} Importa contatti</button>
            <button type="button" class="btn" data-action="export-csv">${icon('download')} Esporta contatti in CSV</button>
          </div>
        </section>
        <section class="card">
          ${cardHead('Dati di esempio')}
          <p>Carica alcuni contatti, progetti e attività inventati per provare l'app. Sostituiscono i dati attuali.</p>
          <div class="btn-row"><button type="button" class="btn" data-action="load-demo">Carica esempio</button></div>
        </section>
        <section class="card danger-zone">
          ${cardHead('Cancella tutto')}
          <p>Elimina tutti i dati da questo browser. Esporta prima un backup se potrebbero servirti.</p>
          <div class="btn-row"><button type="button" class="btn danger" data-action="reset">${icon('trash')} Cancella tutti i dati</button></div>
        </section>
        <section class="card">
          ${cardHead('Scorciatoie')}
          <dl class="kv shortcuts">
            <dt><kbd>/</kbd></dt><dd>Cerca</dd>
            <dt><kbd>N</kbd></dt><dd>Nuovo elemento</dd>
            <dt><kbd>Ctrl</kbd> + <kbd>Invio</kbd></dt><dd>Salva il modulo aperto</dd>
            <dt><kbd>Esc</kbd></dt><dd>Chiudi la finestra o deseleziona</dd>
            <dt><kbd>Ctrl</kbd> + <kbd>Z</kbd></dt><dd>Annulla l'ultima eliminazione</dd>
            <dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Contatto precedente / successivo (nella scheda)</dd>
          </dl>
        </section>
      </div>`;
  }

  CRM.views = {
    areaPill, contactPills, contactTabs, scopeBar, dashboard, contactsPage, contactDetail, tasksPage, projectsPage, projectDetail, diaryPage, dataPage,
    avatar, projectChip, contactChip, dueChip, contactNeighbors,
  };
})(window);
