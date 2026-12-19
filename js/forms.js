/* CRM Personale — moduli di inserimento e modifica (contatti, attività, progetti, interazioni). */
(function (root) {
  'use strict';

  const U = root.CRMUtils;
  const UI = root.CRMUI;
  const CRM = (root.CRM = root.CRM || {});
  const S = () => CRM.store;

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
    return [['', emptyLabel], ...list.map((p) => [p.id, p.name])];
  }

  async function confirmDelete(coll, id, label) {
    const s = S();
    const impact = s.removalImpact(coll, id);
    const extra = [];
    if (impact.tasks) extra.push(`${impact.tasks} attività`);
    if (impact.interactions) extra.push(`${impact.interactions} voci del diario`);
    const msg = `Eliminare definitivamente ${label}?` + (extra.length ? ` Verranno eliminate anche ${extra.join(' e ')} collegate.` : '');
    const ok = await UI.confirm(msg, { okLabel: 'Elimina', danger: true, title: 'Elimina' });
    if (ok) {
      s.remove(coll, id);
      UI.toast('Eliminato');
    }
    return ok;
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
      values: existing || defaults,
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
      onDelete: existing ? async () => {
        const ok = await confirmDelete('contacts', existing.id, s.contactName(existing));
        if (ok && location.hash.includes(existing.id)) location.hash = '#/contatti';
        return ok;
      } : null,
    });
  }

  /* ---------- Attività ---------- */

  function task(id, defaults = {}) {
    const s = S();
    const existing = id ? s.get('tasks', id) : null;
    const values = existing || { status: 'todo', priority: 'medium', ...defaults };
    const fields = [
      { name: 'title', label: 'Titolo', required: true, full: true, placeholder: 'Cosa c\'è da fare?' },
      { name: 'status', label: 'Stato', type: 'select', options: entries(s.LABELS.taskStatus) },
      { name: 'priority', label: 'Priorità', type: 'select', options: entries(s.LABELS.priority) },
      { name: 'due', label: 'Scadenza', type: 'date' },
      { name: 'projectId', label: 'Progetto', type: 'select', options: projectOptions('— Nessun progetto —', values.projectId) },
      { name: 'contactId', label: 'Contatto', type: 'select', options: contactOptions('— Nessun contatto —') },
      { name: 'notes', label: 'Note', type: 'textarea', full: true, rows: 3 },
    ];
    return UI.form({
      title: existing ? 'Modifica attività' : 'Nuova attività',
      fields,
      values,
      submitLabel: existing ? 'Salva' : 'Crea attività',
      onSubmit(v) {
        s.save('tasks', { ...v, id: existing ? existing.id : undefined });
        UI.toast(existing ? 'Attività aggiornata' : 'Attività creata');
      },
      onDelete: existing ? () => confirmDelete('tasks', existing.id, `l'attività "${existing.title}"`) : null,
    });
  }

  /* ---------- Progetto ---------- */

  function project(id, defaults = {}) {
    const s = S();
    const existing = id ? s.get('projects', id) : null;
    const values = existing || { status: 'active', priority: 'medium', startDate: U.today(), ...defaults };
    const allTags = [...new Set(s.all('projects').flatMap((p) => p.tags))];
    const fields = [
      { name: 'name', label: 'Nome del progetto', required: true, full: true },
      { name: 'status', label: 'Stato', type: 'select', options: entries(s.LABELS.projectStatus) },
      { name: 'priority', label: 'Priorità', type: 'select', options: entries(s.LABELS.priority) },
      { name: 'startDate', label: 'Inizio', type: 'date' },
      { name: 'dueDate', label: 'Scadenza', type: 'date' },
      { name: 'tags', label: 'Tag', type: 'tags', full: true, hint: 'Separati da virgola', list: allTags },
      { name: 'description', label: 'Descrizione e obiettivi', type: 'textarea', full: true },
      { name: 'links', label: 'Risorse e link', type: 'links', full: true, placeholder: 'Cartella Drive | https://drive.google.com/…\nhttps://github.com/…', hint: 'Una risorsa per riga, nel formato "Etichetta | indirizzo" (l\'etichetta è facoltativa)' },
      { name: 'contactIds', label: 'Persone coinvolte', type: 'contacts', full: true, options: contactOptions().slice(1) },
    ];
    return UI.form({
      title: existing ? 'Modifica progetto' : 'Nuovo progetto',
      fields,
      values,
      submitLabel: existing ? 'Salva' : 'Crea progetto',
      onSubmit(v) {
        const item = s.save('projects', { ...v, id: existing ? existing.id : undefined });
        UI.toast(existing ? 'Progetto aggiornato' : 'Progetto creato');
        if (!existing) location.hash = `#/progetti/${item.id}`;
      },
      onDelete: existing ? async () => {
        const ok = await confirmDelete('projects', existing.id, `il progetto "${existing.name}"`);
        if (ok) location.hash = '#/progetti';
        return ok;
      } : null,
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
      { name: 'contactId', label: 'Contatto', type: 'select', options: contactOptions('— Nessun contatto —') },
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
      onDelete: existing ? () => confirmDelete('interactions', existing.id, 'questa voce del diario') : null,
    });
  }

  CRM.forms = { contact, task, project, interaction, confirmDelete };
})(window);
