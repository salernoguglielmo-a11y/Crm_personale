/* CRM Personale — componenti di interfaccia: icone, finestre modali, moduli, notifiche. */
(function (root) {
  'use strict';

  const U = root.CRMUtils;

  const ICON_PATHS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/><path d="M16 4.2a4 4 0 0 1 0 7.6"/><path d="M22 21c0-3-1.6-5.2-4-6"/>',
    check: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12.5l3 3 5-6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    book: '<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>',
    database: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8C10 4 6.5 5 7.5 8M12 8c2-4 5.5-3 4.5 0"/>',
    pin: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    upload: '<path d="M12 15V4M7 9l5-5 5 5M5 20h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    board: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="11" rx="1"/><rect x="17" y="4" width="4" height="7" rx="1"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
    cloud: '<path d="M7 19h10.5a4.5 4.5 0 0 0 .6-8.96A6.5 6.5 0 0 0 5.6 11.5 3.75 3.75 0 0 0 7 19z"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5M4 13a8 8 0 0 0 14.6 4.5"/><path d="M5 3v4h4M19 21v-4h-4"/>',
    flag: '<path d="M5 21V4h13l-3 4.5L18 13H5"/>',
    chevron: '<path d="M9 5l7 7-7 7"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
    merge: '<path d="M6 3v6a6 6 0 0 0 6 6h0a6 6 0 0 1 6 6"/><path d="M18 3v6a6 6 0 0 1-3 5.2"/><path d="M3 6l3-3 3 3M15 6l3-3 3 3"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    cloudOff: '<path d="M7 19h10.5a4.5 4.5 0 0 0 .6-8.96A6.5 6.5 0 0 0 5.6 11.5 3.75 3.75 0 0 0 7 19z"/><path d="M4 4l16 16"/>',
  };

  function icon(name, cls = '') {
    return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name] || ''}</svg>`;
  }

  /* ---------- Notifiche ---------- */

  /** Notifica breve. opts.action = { label, run } aggiunge un pulsante (es. "Annulla"). */
  function toast(message, type = 'ok', opts = {}) {
    const rootEl = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.textContent = message;
    el.appendChild(text);
    let timer;
    const leave = () => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 300);
    };
    if (opts.action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'toast-action';
      b.textContent = opts.action.label;
      b.addEventListener('click', () => {
        clearTimeout(timer);
        el.remove();
        opts.action.run();
      });
      el.appendChild(b);
      el.classList.add('has-action');
      el.addEventListener('mouseenter', () => clearTimeout(timer));
      el.addEventListener('mouseleave', () => { timer = setTimeout(leave, 2500); });
    }
    rootEl.appendChild(el);
    while (rootEl.children.length > 3) rootEl.firstElementChild.remove();
    timer = setTimeout(leave, opts.duration || (opts.action ? 7000 : 2600));
    return el;
  }

  /* ---------- Finestre modali ---------- */

  let openCount = 0;
  const openModals = new Set();

  /** Chiude tutte le finestre aperte (es. quando si cambia pagina col tasto Indietro). */
  function closeAll() {
    [...openModals].forEach((close) => close());
  }

  function openModal({ title, body, footer = '', wide = false, onClose }) {
    const rootEl = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${U.esc(title)}">
        <header class="modal-head">
          <h2>${U.esc(title)}</h2>
          <button type="button" class="icon-btn" data-close aria-label="Chiudi">${icon('x')}</button>
        </header>
        <div class="modal-body">${body}</div>
        ${footer ? `<footer class="modal-foot">${footer}</footer>` : ''}
      </div>`;
    const previousFocus = document.activeElement;
    rootEl.appendChild(wrap);
    openCount++;
    document.body.classList.add('modal-open');

    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      openModals.delete(close);
      wrap.remove();
      document.removeEventListener('keydown', onKey, true);
      openCount--;
      if (!openCount) document.body.classList.remove('modal-open');
      if (previousFocus && previousFocus.focus) previousFocus.focus();
      if (onClose) onClose();
    }
    function onKey(e) {
      if (e.key === 'Escape' && wrap === rootEl.lastElementChild) { e.stopPropagation(); close(); }
    }
    openModals.add(close);
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));

    const first = wrap.querySelector('.modal-body input:not([type=hidden]):not([type=checkbox]), .modal-body textarea, .modal-body select');
    setTimeout(() => (first || wrap.querySelector('.modal')).focus(), 20);
    return { el: wrap, close };
  }

  function confirm(message, { okLabel = 'Conferma', danger = false, title = 'Conferma' } = {}) {
    return new Promise((resolve) => {
      let answered = false;
      const m = openModal({
        title,
        body: `<p class="confirm-text">${U.esc(message)}</p>`,
        footer: `<button type="button" class="btn" data-close>Annulla</button>
                 <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-ok>${U.esc(okLabel)}</button>`,
        onClose: () => { if (!answered) resolve(false); },
      });
      const ok = m.el.querySelector('[data-ok]');
      ok.addEventListener('click', () => { answered = true; m.close(); resolve(true); });
      setTimeout(() => ok.focus(), 30);
    });
  }

  /* ---------- Moduli ----------
   * field: { name, label, type, options:[[value,label]], required, placeholder, full, hint, min }
   * type: text | email | tel | url | date | number | textarea | select | tags | contacts | links */

  function option([v, l], value) {
    return `<option value="${U.esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${U.esc(l)}</option>`;
  }

  /** Id scelto in un campo "lookup": null se il testo non corrisponde a nessuna voce. */
  function lookupValue(f, text, current) {
    if (!text) return '';
    const same = f.options.filter(([v, l]) => v && l === text);
    if (!same.length) return null;
    return (same.find(([v]) => v === current) || same[0])[0];
  }

  function fieldHtml(f, value) {
    const id = `f-${f.name}`;
    const req = f.required ? 'required' : '';
    const ph = f.placeholder ? `placeholder="${U.esc(f.placeholder)}"` : '';
    let input;
    switch (f.type) {
      case 'textarea':
        input = `<textarea id="${id}" name="${f.name}" rows="${f.rows || 4}" ${ph} ${req}>${U.esc(value)}</textarea>`;
        break;
      case 'select':
        input = `<select id="${id}" name="${f.name}" ${req}>${f.options.map((o) => (Array.isArray(o) ? option(o, value)
          : `<optgroup label="${U.esc(o.group)}">${o.options.map((x) => option(x, value)).join('')}</optgroup>`)).join('')}</select>`;
        break;
      case 'checks':
        input = `<div class="checks" id="${id}" role="group" aria-label="${U.esc(f.label)}">${f.options.map(([v, l]) => `
          <label class="check-pill"><input type="checkbox" name="${f.name}" value="${U.esc(v)}" ${(value || []).includes(v) ? 'checked' : ''}> ${U.esc(l)}</label>`).join('')}</div>`;
        break;
      case 'lookup': {
        // Un elenco di migliaia di contatti non si scorre: si scrive il nome e si sceglie dai suggerimenti.
        const cur = f.options.find(([v]) => v && v === value);
        input = `<input id="${id}" name="${f.name}" type="text" list="${id}-list" value="${U.esc(cur ? cur[1] : '')}" autocomplete="off"
            placeholder="${U.esc(f.placeholder || 'Scrivi un nome…')}">
          <datalist id="${id}-list">${f.options.filter(([v]) => v).map(([, l]) => `<option value="${U.esc(l)}">`).join('')}</datalist>`;
        break;
      }
      case 'tags':
        input = `<input id="${id}" name="${f.name}" type="text" value="${U.esc((value || []).join(', '))}" ${ph} ${f.list ? `list="${id}-list"` : ''}>
          ${f.list ? `<datalist id="${id}-list">${f.list.map((t) => `<option value="${U.esc(t)}">`).join('')}</datalist>` : ''}`;
        break;
      case 'links':
        input = `<textarea id="${id}" name="${f.name}" rows="3" ${ph}>${U.esc((value || []).map((l) => (l.label && l.label !== l.url ? `${l.label} | ${l.url}` : l.url)).join('\n'))}</textarea>`;
        break;
      case 'contacts': {
        const selected = new Set(value || []);
        input = `<div class="picker" data-picker>
            <input type="search" class="picker-filter" placeholder="Scrivi un nome per aggiungere una persona…" aria-label="Cerca contatti">
            <div class="picker-list">${f.options.length ? [...f.options].sort((a, b) => selected.has(b[0]) - selected.has(a[0])).map(([v, l]) => `
              <label class="picker-item" ${f.options.length > 30 && !selected.has(v) ? 'hidden' : ''}><input type="checkbox" name="${f.name}" value="${U.esc(v)}" ${selected.has(v) ? 'checked' : ''}> <span>${U.esc(l)}</span></label>`).join('')
              : '<p class="muted small">Nessun contatto ancora.</p>'}</div>
          </div>`;
        break;
      }
      case 'money':
        input = `<input id="${id}" name="${f.name}" type="text" inputmode="decimal" autocomplete="off" value="${U.esc(U.fmtAmount(value))}" ${ph} ${req}>`;
        break;
      default:
        input = `<input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${U.esc(value)}" ${ph} ${req} ${f.min != null ? `min="${f.min}"` : ''}>`;
    }
    return `<div class="field ${f.full ? 'full' : ''}">
        <label for="${id}">${U.esc(f.label)}${f.required ? ' <span class="req">*</span>' : ''}</label>
        ${input}
        ${f.hint ? `<small class="hint">${U.esc(f.hint)}</small>` : ''}
      </div>`;
  }

  function parseLinks(text) {
    return String(text || '').split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
      const [a, b] = line.includes('|') ? line.split('|').map((s) => s.trim()) : ['', line];
      const url = U.safeUrl(b) || b;
      return { label: a || b, url };
    }).filter((l) => l.url);
  }

  function readForm(formEl, fields, values = {}) {
    const out = {};
    for (const f of fields) {
      if (f.type === 'contacts' || f.type === 'checks') {
        out[f.name] = [...formEl.querySelectorAll(`input[name="${f.name}"]:checked`)].map((i) => i.value);
        continue;
      }
      const el = formEl.elements[f.name];
      const v = el ? el.value.trim() : '';
      if (f.type === 'tags') out[f.name] = U.parseTags(v);
      else if (f.type === 'lookup') out[f.name] = lookupValue(f, v, values[f.name]) || '';
      else if (f.type === 'links') out[f.name] = parseLinks(v);
      else if (f.type === 'money') out[f.name] = U.parseAmount(v);
      else if (f.type === 'number') out[f.name] = v === '' ? '' : Number(v);
      else out[f.name] = v;
    }
    return out;
  }

  function form({ title, fields, values = {}, submitLabel = 'Salva', onSubmit, onDelete, deleteLabel = 'Elimina', intro = '' }) {
    const m = openModal({
      title,
      wide: fields.length > 6,
      body: `<form class="form" novalidate>
          ${intro}
          <div class="form-grid">${fields.map((f) => fieldHtml(f, values[f.name])).join('')}</div>
          <button type="submit" hidden></button>
        </form>`,
      footer: `${onDelete ? `<button type="button" class="btn danger-ghost" data-delete>${icon('trash')} ${U.esc(deleteLabel)}</button>` : ''}
               <span class="spacer"></span>
               <button type="button" class="btn" data-close>Annulla</button>
               <button type="button" class="btn primary" data-submit>${U.esc(submitLabel)}</button>`,
    });
    const formEl = m.el.querySelector('form');

    m.el.querySelectorAll('[data-picker]').forEach((picker) => {
      picker.querySelector('.picker-filter').addEventListener('input', (e) => {
        const items = [...picker.querySelectorAll('.picker-item')];
        const q = e.target.value.trim();
        items.forEach((item) => {
          const on = item.querySelector('input').checked;
          item.hidden = q ? !U.matches(q, item.textContent) : items.length > 30 && !on;
        });
      });
    });

    function submit() {
      const missing = fields.filter((f) => f.required && !String(formEl.elements[f.name]?.value || '').trim());
      formEl.querySelectorAll('.field.invalid').forEach((el) => el.classList.remove('invalid'));
      if (missing.length) {
        missing.forEach((f) => formEl.elements[f.name].closest('.field').classList.add('invalid'));
        formEl.elements[missing[0].name].focus();
        toast(`Compila il campo "${missing[0].label}"`, 'warn');
        return;
      }
      const unknown = fields.find((f) => f.type === 'lookup' && lookupValue(f, formEl.elements[f.name].value.trim(), values[f.name]) === null);
      if (unknown) {
        formEl.elements[unknown.name].closest('.field').classList.add('invalid');
        formEl.elements[unknown.name].focus();
        toast(`"${unknown.label}": scegli un nome dai suggerimenti`, 'warn');
        return;
      }
      try {
        if (onSubmit(readForm(formEl, fields, values)) !== false) m.close();
      } catch (err) {
        console.error(err);
        toast(storageErrorMessage(err), 'error');
      }
    }
    formEl.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    m.el.querySelector('[data-submit]').addEventListener('click', submit);
    formEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
    });
    const del = m.el.querySelector('[data-delete]');
    if (del) {
      del.addEventListener('click', async () => {
        const done = await onDelete();
        if (done) m.close();
      });
    }
    return m;
  }

  function storageErrorMessage(err) {
    if (err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message || ''))) {
      return 'Spazio del browser esaurito: esporta un backup e rimuovi dati non necessari.';
    }
    return 'Operazione non riuscita: ' + (err && err.message ? err.message : 'errore sconosciuto');
  }

  /* ---------- File ---------- */

  function download(filename, content, mime = 'application/json') {
    const blob = new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) return resolve(null);
        if (/\.zip$/i.test(file.name)) return resolve({name:file.name,blob:file});
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, text: String(reader.result) });
        reader.onerror = () => resolve(null);
        reader.readAsText(file);
      });
      input.click();
    });
  }

  root.CRMUI = { icon, toast, openModal, closeAll, confirm, form, download, pickFile, storageErrorMessage };
})(window);
