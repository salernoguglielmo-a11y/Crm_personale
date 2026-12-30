/* CRM Personale — la Home: la settimana, cosa tocca a me, le risposte che aspetto, ciò che è fermo.
 * Qui stanno anche le azioni che ne nascono: dare una data, pianificare in serie, sollecitare. */
(function (root) {
  'use strict';

  const U = root.CRMUtils;
  const UI = root.CRMUI;
  const A = root.CRMAreas;
  const Q = root.CRMQuick;
  const CRM = root.CRM;
  const V = CRM.views;
  const S = () => CRM.store;
  const esc = U.esc;
  const icon = UI.icon;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  const st = (CRM.viewState.home = { week: 0, tab: 'mine', all: false, day: '' });
  const scope = () => CRM.viewState.scope;
  const inScope = (coll, x) => S().inArea(coll, x, scope().area, scope().line);
  const RANK = { high: 0, medium: 1, low: 2 };
  const WD = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
  const TABS = ['mine', 'waiting', 'stuck', 'people'];

  /* ---------- Che cosa c'è da vedere ---------- */

  const openTasks = () => S().tasksFor({ open: true }).filter((t) => {
    if (!inScope('tasks', t)) return false;
    const p = t.projectId && S().get('projects', t.projectId);
    return !p || !['archived', 'done', 'paused'].includes(p.status);
  });

  /** Prima ciò che scade entro la settimana, poi le priorità alte senza data, poi il resto. */
  function mine(tasks = openTasks()) {
    const soon = U.addDays(U.today(), 7);
    const group = (t) => (t.due && t.due <= soon ? 0 : t.priority === 'high' ? 1 : t.due ? 3 : 2);
    const prio = (t) => (group(t) === 0 ? 0 : RANK[t.priority] ?? 1);
    return tasks.filter((t) => t.status !== 'waiting')
      .sort((a, b) => group(a) - group(b) || prio(a) - prio(b) || S().compareTasks(a, b));
  }

  const waiting = (tasks = openTasks()) => tasks.filter((t) => t.status === 'waiting')
    .map((t) => ({ t, since: S().waitingSince(t) })).sort((a, b) => a.since.localeCompare(b.since) || S().compareTasks(a.t, b.t));

  const stuck = () => S().all('projects')
    .filter((p) => p.status === 'active' && p.stage !== 'Persa' && inScope('projects', p))
    .map((p) => ({ p, pulse: S().projectPulse(p) })).filter((x) => x.pulse.blocked)
    .sort((a, b) => (RANK[a.p.priority] ?? 1) - (RANK[b.p.priority] ?? 1) || b.pulse.still - a.pulse.still);

  const people = () => S().followUps(U.today(), 7).filter((x) => S().inArea('contacts', x.contact, scope().area));

  const undated = () => mine().filter((t) => !t.due);

  /* ---------- Settimana ---------- */

  const areaClass = (place) => (place.area ? `area-${place.area}` : '');

  function dayItems(iso, tasks) {
    const s = S();
    const today = U.today();
    const items = tasks.filter((t) => (iso === today ? t.due && t.due <= today : t.due === iso))
      .map((t) => `<button type="button" class="wk-item ${areaClass(s.taskPlace(t))} ${t.status === 'waiting' ? 'is-waiting' : ''} ${t.due < today ? 'is-late' : ''}"
          draggable="true" data-drag-task="${t.id}" data-action="edit-task" data-id="${t.id}"
          title="${esc(`${t.status === 'waiting' ? 'In attesa: ' : ''}${t.title}${t.due < today ? ` (scaduta ${U.relDate(t.due)})` : ''}`)}"><span>${esc(t.title)}</span></button>`);
    s.all('projects').filter((p) => p.dueDate === iso && p.status === 'active' && p.stage !== 'Persa' && inScope('projects', p))
      .forEach((p) => items.unshift(`<a class="wk-item is-deadline ${areaClass(A.placeOf(p))}" href="#/progetti/${p.id}" title="Scadenza: ${esc(p.name)}"><span>${icon('flag')}${esc(p.name)}</span></a>`));
    people().filter((x) => (iso === today ? x.due <= today : x.due === iso))
      .forEach(({ contact: c }) => items.push(`<a class="wk-item is-person" href="#/contatti/${c.id}" data-preview="${esc(c.id)}"><span>${icon('phone')}${esc(s.contactName(c))}</span></a>`));
    if (!scope().area) {
      s.upcomingBirthdays(iso, 0).forEach(({ contact: c }) => items.push(`<a class="wk-item is-person" href="#/contatti/${c.id}" data-preview="${esc(c.id)}"><span>${icon('gift')}${esc(s.contactName(c))}</span></a>`));
    }
    return items;
  }

  function week(tasks) {
    const today = U.today();
    const from = U.addDays(today, st.week * 7);
    const days = Array.from({ length: 7 }, (_, i) => U.addDays(from, i));
    const picked = days.includes(st.day) ? st.day : days[0];
    const cells = days.map((iso) => {
      const d = U.parseISO(iso);
      const items = dayItems(iso, tasks);
      const max = items.length > 3 ? 2 : 3;
      return { iso, items, html: `<div class="wk-day ${iso === today ? 'is-today' : ''} ${[0, 6].includes(d.getDay()) ? 'is-weekend' : ''} ${iso === picked ? 'is-picked' : ''}" data-drop-day="${iso}">
          <button type="button" class="wk-head" data-action="pick-day" data-day="${iso}" title="Aggiungi un'attività per ${esc(U.fmtLongDate(iso))}" aria-label="${esc(U.fmtLongDate(iso))}, ${plural(items.length, 'cosa', 'cose')}">
            <span class="wk-name">${WD[d.getDay()]}</span><span class="wk-num">${d.getDate()}</span><span class="wk-dots" aria-hidden="true">${'<i></i>'.repeat(Math.min(3, items.length))}</span>
          </button>
          <div class="wk-items">${items.slice(0, max).join('')}${items.length > max ? `<a class="wk-more" href="#/attivita">altre ${items.length - max}</a>` : ''}</div>
        </div>` };
    });
    const sel = cells.find((c) => c.iso === picked);
    const a = U.parseISO(days[0]);
    const b = U.parseISO(days[6]);
    const month = (d) => U.monthLabel(U.toISO(d)).split(' ')[0].toLowerCase();
    const range = a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${month(b)}` : `${a.getDate()} ${month(a)} – ${b.getDate()} ${month(b)}`;
    return `<section class="week" aria-label="Settimana">
        <div class="wk-nav"><button type="button" class="icon-btn" data-action="week" data-dir="-1" aria-label="Settimana precedente" ${st.week <= 0 ? 'disabled' : ''}>${icon('back')}</button>
          <button type="button" class="wk-range" data-action="week" data-dir="0" title="Torna a oggi">${range}</button>
          <button type="button" class="icon-btn" data-action="week" data-dir="1" aria-label="Settimana successiva">${icon('chevron')}</button></div>
        <div class="wk-days">${cells.map((c) => c.html).join('')}</div>
        <div class="wk-picked"><strong>${picked === today ? 'Oggi' : esc(U.fmtLongDate(picked).replace(/ \d{4}$/, ''))}</strong>${sel.items.join('') || '<span class="muted">Niente in programma.</span>'}
          <button type="button" class="btn small ghost" data-action="new-task" data-due="${picked}">${icon('plus')} Aggiungi</button></div>
      </section>`;
  }

  /* ---------- Novità dalle mail ---------- */

  const NEWS = 3;
  const place = (p) => (p ? areaClass(A.placeOf(p)) : '');

  /** Fin dove è stata letta ogni casella: se una resta indietro lo si dice, così il silenzio non sembra assenza di novità. */
  function newsStatus(file) {
    const box = file.caselle || {};
    const when = (iso) => { const d = new Date(iso); return `${U.relDate(U.toISO(d))}${U.toISO(d) === U.today() ? ` alle ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : ''}`; };
    const old = (iso) => !iso || U.daysBetween(U.toISO(new Date(iso)), U.today()) >= 2;
    const main = box.info ? `Mail lette ${when(box.info)}` : 'Mail non ancora lette';
    const late = old(box.gsalerno) ? `<span class="since">g.salerno@ ${box.gsalerno ? `letta ${when(box.gsalerno)}` : 'non ancora letta'}: serve Chrome aperto</span>` : '';
    return `<span class="${old(box.info) ? 'since is-long' : ''}">${main}</span>${late}`;
  }

  function newsRow(x) {
    const d = root.CRMNovita.describe(S(), x);
    const src = x.source;
    const label = `${src.box === 'calendario' ? 'calendario' : 'mail'}: ${src.from}, ${U.fmtDate(src.date, false)}`;
    return `<li class="task ${place(d.project)}"><div class="task-main"><p class="news-what"><strong>${esc(d.verb)}</strong> ${esc(d.what)}</p>
        <div class="row-sub">${d.due ? `<span class="due">${esc(U.fmtLongDate(d.due).replace(/ \d{4}$/, ''))}</span>` : ''}${d.project ? `<a class="row-project" href="#/progetti/${esc(d.project.id)}">${esc(d.project.name)}</a>` : ''}
          ${src.url ? `<a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : `<span>${esc(label)}</span>`}</div></div>
      <div class="news-answer"><button type="button" class="btn small primary" data-action="news" data-yes="1" data-id="${esc(x.id)}" aria-label="Sì: ${esc(d.verb)} ${esc(d.what)}">Sì</button>
        <button type="button" class="btn small" data-action="news" data-yes="" data-id="${esc(x.id)}" aria-label="No: ${esc(d.verb)} ${esc(d.what)}">No</button></div></li>`;
  }

  function news() {
    const file = CRM.novita && CRM.novita.file;
    if (!file) return '';
    const list = root.CRMNovita.pending(S(), file);
    if (!list.length) return `<p class="news-status">${newsStatus(file)}<span>Niente da confermare</span></p>`;
    return `<section class="news" aria-label="Novità da confermare"><div class="news-head"><h2>Novità da confermare <span class="n">${list.length}</span></h2><p class="news-status">${newsStatus(file)}</p></div>
      <ul class="tasks">${(st.news ? list : list.slice(0, NEWS)).map(newsRow).join('')}</ul>
      ${list.length > NEWS ? `<button type="button" class="link queue-more" data-action="news-all">${st.news ? 'Mostra meno' : `Vedi tutte (${list.length})`}</button>` : ''}</section>`;
  }

  function answer(id, yes) {
    const x = CRM.novita.file.items.find((i) => i.id === id);
    const undo = x && root.CRMNovita.decide(S(), x, yes);
    if (undo) CRM.forms.offerUndo(yes ? 'Fatto' : 'Scartata', undo);
  }

  /* ---------- Code di lavoro ---------- */

  function waitingRow({ t, since }) {
    const n = U.daysBetween(since, U.today());
    return V.taskRow(t, { lead: `<span class="since ${n >= 10 ? 'is-long' : ''}">${n ? `da ${plural(n, 'giorno', 'giorni')}` : 'da oggi'}</span>`,
      tool: `<button type="button" class="btn small" data-action="nudge" data-id="${t.id}">Sollecita</button>` });
  }

  function stuckRow({ p, pulse }) {
    const deal = A.isDeal(p);
    const idea = deal && p.nextAction && pulse.blocked === 'step' ? p.nextAction : '';
    const why = pulse.blocked === 'still' ? `Fermo da ${plural(pulse.still, 'giorno', 'giorni')}` : idea ? `Annotato: ${idea}` : 'Nessun prossimo passo';
    return `<li class="task ${areaClass(A.placeOf(p))}"><span class="row-mark" aria-hidden="true"></span>
        <div class="task-main"><a class="task-title" href="#/progetti/${p.id}">${esc(p.name)}</a>
          <div class="row-sub"><span>${esc(why)}</span>${deal ? `<span>Opportunità, ${esc(p.stage.toLowerCase())}</span>` : ''}</div></div>
        ${idea ? `<button type="button" class="btn small" data-action="adopt-step" data-id="${p.id}">Metti in agenda</button>`
          : `<button type="button" class="btn small" data-action="new-task" data-project="${p.id}">Prossimo passo</button>`}
      </li>`;
  }

  function personRow({ contact: c, due, reason }) {
    return `<li class="task"><span class="row-avatar">${V.avatar(S().contactName(c), 'sm')}</span>
        <div class="task-main"><a class="task-title" href="#/contatti/${c.id}" data-preview="${esc(c.id)}">${esc(S().contactName(c))}</a>
          <div class="row-sub">${c.company ? `<span>${esc(c.company)}</span>` : ''}<span>${reason === 'cadence' ? `ogni ${Number(c.cadenceDays)} giorni` : 'promemoria'}</span></div></div>
        ${V.dueChip(due)}<button type="button" class="btn small" data-action="log-interaction" data-contact="${c.id}">Registra</button></li>`;
  }

  function queue(tasks) {
    const sets = { mine: mine(tasks), waiting: waiting(tasks), stuck: stuck(), people: people() };
    const labels = { mine: 'Tocca a te', waiting: 'Aspetti risposta', stuck: 'Da sbloccare', people: 'Da risentire' };
    const rows = { mine: (t) => V.taskRow(t), waiting: waitingRow, stuck: stuckRow, people: personRow };
    const none = {
      mine: 'Non c\'è niente che tocchi a te.', waiting: 'Nessuna risposta in sospeso.',
      stuck: 'Ogni progetto ha un prossimo passo.', people: 'Nessuno da risentire nei prossimi 7 giorni. Nella scheda di un contatto puoi fissare una data o una frequenza.',
    };
    const tab = TABS.includes(st.tab) ? st.tab : 'mine';
    const list = sets[tab];
    const size = 8;
    const loose = sets.mine.filter((t) => !t.due).length;
    return `<section class="queue">
        <div class="queue-head"><div class="tabs" role="tablist" aria-label="Cosa guardare">${TABS.map((k) => `<button type="button" role="tab" id="tab-${k}" aria-selected="${k === tab}" class="${k === tab ? 'on' : ''}" data-action="home-tab" data-tab="${k}">${labels[k]} <span class="n">${sets[k].length}</span></button>`).join('')}</div>
          ${tab === 'mine' && loose ? `<button type="button" class="btn small" data-action="plan" title="Una alla volta, scegli quando farle">${icon('calendar')} Dai una data a ${loose}</button>` : ''}</div>
        <div role="tabpanel" aria-labelledby="tab-${tab}">${list.length ? `<ul class="tasks">${(st.all ? list : list.slice(0, size)).map(rows[tab]).join('')}</ul>` : `<p class="empty-line">${none[tab]}</p>`}
        ${list.length > size ? `<button type="button" class="link queue-more" data-action="home-all">${st.all ? 'Mostra meno' : `Vedi tutto (${list.length})`}</button>` : ''}</div>
      </section>`;
  }

  /* ---------- Quadro degli ambiti ---------- */

  function areaTable(tasks) {
    const s = S();
    const active = s.all('projects').filter((p) => p.status === 'active');
    const cell = (k, n, href, label) => `<td><button type="button" data-action="open-area" data-area="${k}" data-line="" data-href="${href}" aria-label="${esc(label)}">${n}</button></td>`;
    const rows = Object.entries(A.CLUSTERS).map(([k, a]) => {
      const mineP = active.filter((p) => !A.isDeal(p) && s.inArea('projects', p, k)).length;
      const deals = a.deals ? CRM.network.dealSummary(k) : null;
      const nT = tasks.filter((t) => s.inArea('tasks', t, k)).length;
      return `<tr class="area-${k}"><th scope="row"><button type="button" data-action="set-area" data-area="${k}">${esc(a.label)}</button></th>
          ${cell(k, mineP, '#/progetti', `${a.label}: ${plural(mineP, 'progetto', 'progetti')}`)}
          ${deals ? cell(k, `${deals.n}<small>${deals.value}</small>`, '#/opportunita', `${a.label}: ${plural(deals.n, 'opportunità', 'opportunità')} per ${deals.value}`) : '<td class="muted">–</td>'}
          ${cell(k, nT, '#/attivita', `${a.label}: ${plural(nT, 'attività', 'attività')}`)}</tr>`;
    });
    return `<table class="area-table"><thead><tr><td></td><th scope="col">Progetti</th><th scope="col">Opportunità</th><th scope="col">Attività</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  }

  function projectSteps() {
    const { area } = scope();
    const list = S().all('projects').filter((p) => p.status === 'active' && !A.isDeal(p) && inScope('projects', p) && (area || p.priority === 'high'))
      .sort((a, b) => (RANK[a.priority] ?? 1) - (RANK[b.priority] ?? 1) || a.name.localeCompare(b.name, 'it'));
    return `<h2>${area ? 'Progetti attivi' : 'Progetti prioritari'}</h2>
      ${list.length ? `<ul class="step-list">${list.map((p) => `<li class="${areaClass(A.placeOf(p))}"><a href="#/progetti/${p.id}"><strong>${esc(p.name)}</strong>${V.stepHtml(p)}</a></li>`).join('')}</ul>`
        : `<p class="empty-line">${area ? 'Nessun progetto attivo qui.' : 'Nessun progetto a priorità alta.'} <button type="button" class="link" data-action="new-project">Creane uno</button></p>`}`;
  }

  function render() {
    const { area, line } = scope();
    const ar = A.CLUSTERS[area];
    const tasks = openTasks();
    const today = U.fmtLongDate(U.today()).replace(/ \d{4}$/, '');
    const late = tasks.filter((t) => t.due && t.due < U.today()).length;
    const now = tasks.filter((t) => t.due === U.today()).length;
    const say = [late && `<span class="danger-text">${plural(late, 'cosa scaduta', 'cose scadute')}</span>`, now ? `${plural(now, 'cosa', 'cose')} per oggi` : 'Niente in scadenza oggi'].filter(Boolean).join(', ');
    const orphans = area ? 0 : S().all('projects').filter((p) => !A.placeOf(p).area && ['active', 'paused', 'idea'].includes(p.status)).length;
    return `<div class="page-head home-head"><h1>${today.charAt(0).toUpperCase() + today.slice(1)}</h1>
        <p>${ar ? `<strong>${esc(ar.label)}${line ? `, ${esc(ar.groups[line].label.toLowerCase())}` : ''}.</strong> ` : ''}${say}</p></div>
      ${V.backupBanner()}
      ${orphans ? `<div class="banner banner-info">${icon('folder')}<p><strong>${plural(orphans, 'progetto senza ambito', 'progetti senza ambito')}.</strong> Finché non lo indichi compaiono solo in "Tutto".</p><a class="btn small" href="#/progetti">Assegna</a></div>` : ''}
      ${week(tasks)}
      ${news()}
      <div class="home-grid">${queue(tasks)}<aside class="home-side">${area ? '' : areaTable(tasks)}${projectSteps()}</aside></div>
      <p class="home-links"><a href="#/diario">Diario</a><a href="#/aziende">Aziende</a><a href="#/dati">Dati e sincronizzazione</a></p>`;
  }

  /* ---------- Dare una data ---------- */

  function setDue(id, due) {
    const t = S().get('tasks', id);
    if (!t || (t.due || '') === due) return;
    const { undo } = S().undoable(() => S().save('tasks', { id, due }));
    CRM.forms.offerUndo(due ? `Spostata a ${U.fmtLongDate(due).replace(/ \d{4}$/, '')}` : 'Data tolta', undo);
  }

  const load = (iso) => S().all('tasks').filter((t) => t.status !== 'done' && t.due === iso).length;
  const shortDay = (iso) => `${WD[U.parseISO(iso).getDay()]} ${U.fmtDate(iso, false)}`;

  let pop = null;
  function closeWhen() {
    if (!pop) return;
    const { el, anchor } = pop;
    pop = null;
    el.remove();
    if (anchor.isConnected && !document.body.classList.contains('modal-open')) anchor.focus({ preventScroll: true });
  }

  /** Piccolo menu con le date più comuni, accanto al pulsante premuto. */
  function openWhen(anchor) {
    const same = pop && pop.anchor === anchor;
    closeWhen();
    if (same) return;
    const t = S().get('tasks', anchor.dataset.id);
    if (!t) return;
    const el = document.createElement('div');
    el.className = 'when-pop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Quando');
    el.innerHTML = `${Q.dayOptions().map((o) => `<button type="button" data-when="${o.iso}" class="${o.iso === t.due ? 'on' : ''}"><span>${o.label}</span><small>${shortDay(o.iso)}</small></button>`).join('')}
      <label><span>Altra data</span><input type="date" value="${esc(t.due || '')}"></label>${t.due ? '<button type="button" data-when="">Togli la data</button>' : ''}`;
    document.body.appendChild(el);
    pop = { el, anchor };
    const r = anchor.getBoundingClientRect();
    const h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${r.bottom + h + 8 < innerHeight ? r.bottom + 4 : Math.max(8, Math.min(r.top - h - 4, innerHeight - h - 8))}px`;
    const pick = (due) => { closeWhen(); setDue(t.id, due); };
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-when]'); if (b) pick(b.dataset.when); });
    const input = el.querySelector('input');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && input.value) pick(input.value); });
    // Il selettore del sistema conferma con "change"; scrivendo a mano si conferma con Invio o uscendo dal campo.
    let typed = false;
    input.addEventListener('keydown', () => { typed = true; });
    input.addEventListener('change', () => { if (!typed && U.isISODate(input.value)) pick(input.value); });
    input.addEventListener('blur', () => { if (typed && pop && U.isISODate(input.value) && input.value !== (t.due || '')) pick(input.value); });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeWhen(); return; }
      const all = [...el.querySelectorAll('button')];
      const i = all.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); all[Math.min(i + 1, all.length - 1)].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); all[Math.max(i - 1, 0)].focus(); }
    });
    el.querySelector('button').focus({ preventScroll: true });
  }
  document.addEventListener('mousedown', (e) => { if (pop && !pop.el.contains(e.target) && !pop.anchor.contains(e.target)) closeWhen(); });
  window.addEventListener('hashchange', closeWhen);
  window.addEventListener('scroll', () => { if (pop && !pop.el.contains(document.activeElement)) closeWhen(); }, { passive: true });

  /* ---------- Pianificare in serie ---------- */

  /** Le attività senza data, una alla volta: un tasto e si passa alla successiva. */
  function plan() {
    const ids = undated().map((t) => t.id);
    if (!ids.length) { UI.toast('Tutte le attività hanno già una data'); return; }
    let i = 0;
    let done = 0;
    const past = [];
    const m = UI.openModal({ title: 'Quando le fai?', body: '<div class="plan" tabindex="-1"></div>', onClose: () => { document.removeEventListener('keydown', onKey, true); if (done) UI.toast(`${plural(done, 'attività sistemata', 'attività sistemate')}`); } });
    const box = m.el.querySelector('.plan');
    m.el.querySelector('.modal').classList.add('modal-plan');

    function act(fn, moved = true) {
      const token = fn ? S().undoable(fn).undo : null;
      past.push([i, token, moved]);
      if (moved) done++;
      i++;
      draw();
    }
    function back() {
      const p = past.pop();
      if (!p) return;
      if (p[1]) S().restore(p[1]);
      if (p[2]) done--;
      i = p[0];
      draw();
    }
    function draw() {
      while (i < ids.length && !S().get('tasks', ids[i])) i++;
      const t = i < ids.length && S().get('tasks', ids[i]);
      if (!t) {
        const left = undated().length;
        box.innerHTML = `<div class="plan-end">${icon('check')}<h3>${left ? 'Giro finito' : 'Tutto ha una data'}</h3><p class="muted">${left ? `${plural(left, 'attività resta', 'attività restano')} senza data perché ${left === 1 ? 'l\'hai saltata' : 'le hai saltate'}.` : 'Le ritrovi nella settimana, il giorno giusto.'}</p>
          <button type="button" class="btn primary" data-plan="close">Chiudi</button></div>`;
        box.querySelector('button').focus();
        return;
      }
      const p = t.projectId && S().get('projects', t.projectId);
      const c = t.contactId && S().get('contacts', t.contactId);
      const opts = Q.dayOptions();
      box.innerHTML = `<div class="plan-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${ids.length}" aria-valuenow="${i}"><span style="width:${(i / ids.length) * 100}%"></span></div>
        <p class="plan-count">${i + 1} di ${ids.length}</p>
        <div class="plan-task ${areaClass(S().taskPlace(t))}"><h3>${esc(t.title)}</h3>
          <p class="row-sub">${p ? `<span class="row-project">${esc(p.name)}</span>` : ''}${c ? `<span>${esc(S().contactName(c))}</span>` : ''}${t.priority === 'high' ? '<span class="prio prio-high">Priorità alta</span>' : ''}</p>
          ${t.notes ? `<p class="plan-notes">${esc(t.notes)}</p>` : ''}</div>
        <div class="plan-days">${opts.map((o, k) => { const n = load(o.iso); return `<button type="button" data-plan="due" data-due="${o.iso}"><kbd>${k + 1}</kbd><strong>${o.label}</strong><small>${shortDay(o.iso)}${n ? `, già ${n}` : ''}</small></button>`; }).join('')}</div>
        <div class="plan-foot"><button type="button" class="btn small ghost" data-plan="back" ${past.length ? '' : 'disabled'}>Indietro</button><span class="spacer"></span>
          <button type="button" class="btn small" data-plan="done">Già fatta</button><button type="button" class="btn small" data-plan="drop">Non serve più</button><button type="button" class="btn small" data-plan="skip">Salta</button></div>`;
      box.focus({ preventScroll: true });
    }
    function run(kind, due) {
      if (kind === 'close') { m.close(); return; }
      if (kind === 'back') { back(); return; }
      const id = ids[i];
      if (kind === 'due') act(() => S().save('tasks', { id, due }));
      if (kind === 'done') act(() => S().save('tasks', { id, status: 'done' }));
      if (kind === 'drop') act(() => S().removeMany('tasks', [id]));
      if (kind === 'skip') act(null, false);
    }
    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || i >= ids.length) return;
      const o = Q.dayOptions()[Number(e.key) - 1];
      if (/^[1-9]$/.test(e.key) && o) { e.preventDefault(); run('due', o.iso); }
      if (e.key === 'ArrowRight') { e.preventDefault(); run('skip'); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); run('back'); }
    }
    document.addEventListener('keydown', onKey, true);
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-plan]'); if (b) run(b.dataset.plan, b.dataset.due); });
    setTimeout(draw, 30);
    draw();
  }

  /* ---------- Sollecitare ---------- */

  function nudge(id) {
    const s = S();
    const t = s.get('tasks', id);
    if (!t) return;
    const p = t.projectId && s.get('projects', t.projectId);
    const ids = [...new Set([t.contactId, ...(p ? p.contactIds : [])])].filter((x) => x && s.get('contacts', x));
    if (!ids.length) {
      UI.toast('Manca la persona: indicala sull\'attività, poi potrai sollecitarla', 'warn');
      CRM.forms.task(id);
      return;
    }
    let formal = false;
    const about = p ? p.name : t.title;
    const text = (c) => {
      const name = c.firstName || s.contactName(c);
      return formal ? `Gentile ${s.contactName(c)},\n\ntorno su "${about}" per sapere se ci sono novità. Quando ha un momento mi faccia sapere.\n\nCordiali saluti`
        : `Ciao ${name},\n\ntorno su "${about}" per sapere se ci sono novità. Quando hai un momento fammi sapere.\n\nGrazie`;
    };
    const m = UI.openModal({
      title: 'Sollecita',
      body: `<p class="nudge-what">${esc(t.title)}</p>
        <div class="nudge-row">${ids.length > 1 ? `<select data-who aria-label="A chi">${ids.map((x) => `<option value="${x}">${esc(s.contactName(s.get('contacts', x)))}</option>`).join('')}</select>` : `<strong>${esc(s.contactName(s.get('contacts', ids[0])))}</strong>`}
          <div class="seg" role="group" aria-label="Tono"><button type="button" class="on" data-tone="tu" aria-pressed="true">Tu</button><button type="button" data-tone="lei" aria-pressed="false">Lei</button></div></div>
        <textarea data-text rows="7" aria-label="Messaggio"></textarea><div class="btn-row" data-send></div>
        <p class="muted small">Il messaggio si apre già scritto. Lo invii tu.</p>`,
      footer: '<button type="button" class="btn" data-close>Chiudi</button><button type="button" class="btn primary" data-ok>Segna come sollecitato</button>',
    });
    const $ = (q) => m.el.querySelector(q);
    let used = 'message';
    const who = () => s.get('contacts', $('[data-who]') ? $('[data-who]').value : ids[0]);
    const links = () => {
      const c = who();
      const body = encodeURIComponent($('[data-text]').value);
      const wa = V.whatsappUrl(c.phone);
      $('[data-send]').innerHTML = [
        c.email && `<a class="btn" data-kind="email" target="_blank" rel="noopener noreferrer" href="https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(c.email)}&su=${encodeURIComponent(about)}&body=${body}">${icon('mail')} Gmail</a>`,
        wa && `<a class="btn" data-kind="message" target="_blank" rel="noopener noreferrer" href="${esc(wa)}?text=${body}">${icon('chat')} WhatsApp</a>`,
        c.phone && `<a class="btn" data-kind="call" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${icon('phone')} Chiama</a>`,
      ].filter(Boolean).join('') || '<p class="muted small">Nella scheda non ci sono email né telefono.</p>';
    };
    const fill = () => { $('[data-text]').value = text(who()); links(); };
    fill();
    $('[data-text]').addEventListener('input', links);
    if ($('[data-who]')) $('[data-who]').addEventListener('change', fill);
    m.el.querySelectorAll('[data-tone]').forEach((b) => b.addEventListener('click', () => {
      formal = b.dataset.tone === 'lei';
      m.el.querySelectorAll('[data-tone]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      fill();
    }));
    $('[data-send]').addEventListener('click', (e) => { const a = e.target.closest('[data-kind]'); if (a) used = a.dataset.kind; });
    $('[data-ok]').addEventListener('click', () => {
      const due = U.addDays(U.today(), 7);
      const c = who();
      const { undo } = s.undoable(() => {
        s.logInteraction({ type: used, date: U.today(), contactId: c.id, projectId: t.projectId || '', summary: `Sollecito: ${t.title}` });
        s.save('tasks', { id, due });
      });
      m.close();
      CRM.forms.offerUndo(`Annotato nel diario. Te lo ricordo ${shortDay(due)}`, undo);
    });
  }

  /** La prossima azione scritta su un'opportunità diventa un'attività vera. */
  function adoptStep(id) {
    const p = S().get('projects', id);
    CRM.forms.task(null, { title: p.nextAction, projectId: id, contactId: p.contactIds[0] || '', due: '' });
  }

  CRM.home = { render, answer, state: st, openWhen, closeWhen, setDue, plan, nudge, adoptStep };
})(window);
