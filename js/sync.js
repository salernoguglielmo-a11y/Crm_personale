/* CRM Personale — sincronizzazione tra dispositivi tramite un repository GitHub privato.
 *
 * I dati vengono salvati in un file JSON del repository (API "contents" di GitHub).
 * A ogni sincronizzazione: si legge il file remoto, lo si unisce ai dati locali
 * (vince la modifica più recente, le eliminazioni si propagano) e, se serve, si
 * carica il risultato. Ogni caricamento è un commit: la cronologia del repository
 * è anche lo storico delle versioni dei dati.
 *
 * createSync({ store, storage, fetchFn }) funziona anche in Node, per i test. */
(function (root) {
  'use strict';

  const SETTINGS_KEY = 'crm-personale:sync';
  const API = 'https://api.github.com';
  const AUTO_DELAY = 4000; // attesa dopo una modifica prima di caricare
  const MAX_ATTEMPTS = 4; // tentativi in caso di modifiche contemporanee da più dispositivi

  class SyncError extends Error {
    constructor(message, code) {
      super(message);
      this.name = 'SyncError';
      this.code = code;
    }
  }

  function b64encode(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function b64decode(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function httpError(r, what = '') {
    const detail = r.data && r.data.message ? ` (${r.data.message})` : '';
    if (r.status === 401) return new SyncError('Token non valido o scaduto: creane uno nuovo e aggiorna le impostazioni.', 'auth');
    if (r.status === 403 || r.status === 429) {
      return new SyncError(`GitHub ha rifiutato l'operazione: il token deve avere il permesso "Contents: Read and write" sul repository dei dati, oppure è stato raggiunto il limite di richieste${detail}.`, 'forbidden');
    }
    if (r.status === 404) return new SyncError(`${what || 'Risorsa'} non trovata o non accessibile con questo token.`, 'notfound');
    return new SyncError(`Errore di GitHub ${r.status}${detail}.`, 'http');
  }

  function guessDevice() {
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    if (/iPhone|Android.+Mobile|Mobile/i.test(ua)) return 'Telefono';
    if (/iPad|Tablet|Android/i.test(ua)) return 'Tablet';
    return 'Computer';
  }

  function createSync({ store, storage, fetchFn, now = () => new Date().toISOString() }) {
    const doFetch = fetchFn || ((...args) => fetch(...args));
    let settings = loadSettings();
    let status = { state: settings ? 'idle' : 'off', message: '', lastSyncAt: settings ? settings.lastSyncAt || null : null };
    const listeners = new Set();
    let running = null;
    let again = false;
    let timer = null;
    let applyingRemote = false;

    function loadSettings() {
      try {
        const s = JSON.parse(storage.getItem(SETTINGS_KEY) || 'null');
        return s && s.owner && s.repo && s.token ? s : null;
      } catch (e) {
        return null;
      }
    }

    function saveSettings() {
      if (settings) storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      else if (storage.removeItem) storage.removeItem(SETTINGS_KEY);
      else storage.setItem(SETTINGS_KEY, 'null');
    }

    function setStatus(patch) {
      status = { ...status, ...patch };
      listeners.forEach((fn) => fn(status));
    }

    async function gh(cfg, path, { method = 'GET', body } = {}) {
      let res;
      try {
        res = await doFetch(API + path, {
          method,
          cache: 'no-store',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${cfg.token}`,
            'X-GitHub-Api-Version': '2022-11-28',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (err) {
        throw new SyncError('GitHub non è raggiungibile: controlla la connessione. Riproverò in automatico.', 'network');
      }
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
      return { status: res.status, ok: res.ok, data };
    }

    const repoPath = (cfg) => `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
    const filePath = (cfg) => `${repoPath(cfg)}/contents/${cfg.path.split('/').map(encodeURIComponent).join('/')}`;

    async function readRemote(cfg) {
      const r = await gh(cfg, filePath(cfg) + (cfg.branch ? `?ref=${encodeURIComponent(cfg.branch)}` : ''));
      if (r.status === 404) return null; // file non ancora creato (o repository vuoto)
      if (!r.ok) throw httpError(r, 'Il file dei dati');
      if (Array.isArray(r.data)) throw new SyncError(`"${cfg.path}" nel repository è una cartella: indica il percorso di un file.`, 'format');
      const sha = r.data.sha;
      let text = '';
      if (r.data.content) {
        text = b64decode(r.data.content);
      } else if (r.data.size > 0) {
        // Oltre 1 MB l'API "contents" non restituisce il contenuto: lo si legge come blob.
        const b = await gh(cfg, `${repoPath(cfg)}/git/blobs/${sha}`);
        if (!b.ok) throw httpError(b, 'Il file dei dati');
        text = b64decode(b.data.content);
      }
      if (!text.trim()) return { sha, data: null };
      try {
        return { sha, data: JSON.parse(text) };
      } catch (e) {
        throw new SyncError(`Il file "${cfg.path}" nel repository non è un JSON valido: correggilo o indica un altro file.`, 'format');
      }
    }

    /** Legge un altro file JSON accanto ai dati (per esempio le novità dalle mail). null se non c'è. */
    async function readBeside(name) {
      if (!settings) return null;
      const dir = settings.path.includes('/') ? settings.path.replace(/[^/]*$/, '') : '';
      const r = await readRemote({ ...settings, path: dir + name });
      return r && r.data;
    }

    async function writeRemote(cfg, text, sha) {
      const body = { message: `CRM: aggiornamento da ${cfg.device || 'dispositivo'}`, content: b64encode(text) };
      if (sha) body.sha = sha;
      if (cfg.branch) body.branch = cfg.branch;
      const r = await gh(cfg, filePath(cfg), { method: 'PUT', body });
      if (r.status === 409 || r.status === 422) {
        throw new SyncError('Il file è stato modificato nel frattempo da un altro dispositivo.', 'conflict');
      }
      if (!r.ok) throw httpError(r, 'Il repository');
      return r.data && r.data.content ? r.data.content.sha : null;
    }

    // Base comune per il confronto a tre vie. Non include credenziali.
    async function baseline(cfg, value) {
      if (!root.indexedDB) return null;
      const key = JSON.stringify([cfg.owner,cfg.repo,cfg.branch,cfg.path]);
      try {
        return await new Promise((resolve,reject)=>{
          const req=root.indexedDB.open('crm-sync-base',1);
          req.onupgradeneeded=()=>req.result.createObjectStore('snapshots');
          req.onerror=req.onblocked=()=>reject(req.error);
          req.onsuccess=()=>{
            const db=req.result;
            const tx=db.transaction('snapshots',value?'readwrite':'readonly');
            const obj=tx.objectStore('snapshots');
            const op=value?obj.put(value,key):obj.get(key);
            tx.oncomplete=()=>{db.close();resolve(op.result)};
            tx.onabort=()=>{db.close();reject(tx.error)};
          };
        });
      } catch { return null; }
    }

    async function syncOnce(cfg) {
      const remote = await readRemote(cfg);
      let pulled = null;
      const previous=remote && cfg.lastSha && remote.sha!==cfg.lastSha ? await baseline(cfg) : null;
      let combined=false;
      if (remote && remote.data) {
        if (remote.data.app && remote.data.app !== 'crm-personale') {
          throw new SyncError(`Il file "${cfg.path}" non sembra appartenere al CRM: indica un altro file.`, 'format');
        }
        applyingRemote = true;
        try {
          // Unisci solo modifiche a campi distinti. Sul medesimo campo prevale la scheda più recente.
          if(previous && previous.sha===cfg.lastSha && Array.isArray(previous.contacts) && Array.isArray(remote.data.contacts)){
            const base=new Map(previous.contacts.map(c=>[c.id,c]));
            const local=new Map(store.all('contacts').map(c=>[c.id,c]));
            for(const other of remote.data.contacts){
              const old=base.get(other.id), mine=local.get(other.id);
              if(!old||!mine||mine.updatedAt===old.updatedAt||other.updatedAt===old.updatedAt)continue;
              const newer=mine.updatedAt>other.updatedAt?mine:other;
              const older=newer===mine?other:mine;
              const merged={...newer};
              let changed=false;
              for(const field of ['firstName','lastName','company','role','phone','email','linkedin','website','city','birthday','notes','sector','level','network','category','tags','followUpDate','cadenceDays']){
                const same=(a,b)=>JSON.stringify(a[field])===JSON.stringify(b[field]);
                if(same(newer,old)&&!same(older,old)&&older[field]!==undefined){
                  merged[field]=older[field];changed=true;
                }
              }
              if(changed){
                merged.updatedAt=new Date(Math.max(Date.parse(now()),Date.parse(newer.updatedAt)+1)).toISOString();
                Object.assign(other,merged);combined=true;
              }
            }
          }
          pulled=store.mergeData(remote.data);
        } finally { applyingRemote = false; }
      }
      const needPush = combined || !remote || !remote.data || !store.matchesPayload(remote.data);
      let sha = remote ? remote.sha : null;
      let saved=remote?.data;
      if (needPush) {
        const payload = { ...store.syncPayload(), updatedAt: now(), device: cfg.device || '' };
        saved=payload;
        sha = await writeRemote(cfg, JSON.stringify(payload), remote && remote.sha);
      }
      if(sha && saved && (sha!==cfg.lastSha || !cfg.hasBase)){ cfg.hasBase=!!(await baseline(cfg,{sha,contacts:saved.contacts})); }
      return { pulled, pushed: needPush, sha };
    }

    /** Esegue una sincronizzazione completa. Con quiet gli errori non vengono rilanciati. */
    function sync({ quiet = false } = {}) {
      if (!settings) return Promise.resolve(null);
      clearTimeout(timer);
      if (running) {
        again = true;
        return running;
      }
      const cfg = settings;
      running = (async () => {
        setStatus({ state: 'syncing' });
        try {
          let result;
          for (let attempt = 1; ; attempt++) {
            try {
              result = await syncOnce(cfg);
              break;
            } catch (err) {
              if (err.code !== 'conflict' || attempt >= MAX_ATTEMPTS) throw err;
            }
          }
          if (settings === cfg) {
            cfg.lastSyncAt = now();
            cfg.lastSha = result.sha;
            saveSettings();
            setStatus({ state: 'ok', message: '', lastSyncAt: cfg.lastSyncAt });
          }
          return result;
        } catch (err) {
          if (settings === cfg) {
            setStatus({ state: err.code === 'network' ? 'offline' : 'error', message: err.message });
          }
          if (!quiet) throw err;
          return null;
        } finally {
          running = null;
          if (again && settings) {
            again = false;
            schedule(500);
          }
        }
      })();
      return running;
    }

    function schedule(delay = AUTO_DELAY) {
      if (!settings) return;
      clearTimeout(timer);
      timer = setTimeout(() => { sync({ quiet: true }); }, delay);
    }

    /** Da chiamare a ogni modifica locale: programma un caricamento. */
    function onLocalChange() {
      if (!settings || applyingRemote) return;
      if (running) { again = true; return; }
      setStatus({ state: 'pending' });
      schedule();
    }

    /** Verifica le impostazioni, le salva ed esegue la prima sincronizzazione. */
    async function connect(input) {
      const cfg = {
        owner: String(input.owner || '').trim().replace(/^@/, ''),
        repo: String(input.repo || '').trim(),
        branch: String(input.branch || '').trim(),
        path: String(input.path || '').trim().replace(/^\/+/, '') || 'crm-dati.json',
        token: String(input.token || '').trim() || (settings ? settings.token : ''),
        device: String(input.device || '').trim() || guessDevice(),
      };
      const fromUrl = cfg.repo.match(/github\.com\/([^/]+)\/([^/#?]+)/i);
      if (fromUrl) { cfg.owner = fromUrl[1]; cfg.repo = fromUrl[2]; }
      cfg.repo = cfg.repo.replace(/\.git$/, '');
      if (!cfg.owner || !cfg.repo) throw new SyncError('Indica utente (o organizzazione) e nome del repository.', 'input');
      if (!cfg.token) throw new SyncError('Inserisci il token di accesso.', 'input');

      const r = await gh(cfg, repoPath(cfg));
      if (!r.ok) throw httpError(r, `Il repository ${cfg.owner}/${cfg.repo}`);
      if (!r.data.private) {
        throw new SyncError(`Il repository ${cfg.owner}/${cfg.repo} è pubblico: chiunque potrebbe leggere i tuoi contatti. Usa un repository privato.`, 'public');
      }
      if (cfg.branch && cfg.branch !== r.data.default_branch) {
        const b = await gh(cfg, `${repoPath(cfg)}/branches/${encodeURIComponent(cfg.branch)}`);
        if (b.status === 404) throw new SyncError(`Il ramo "${cfg.branch}" non esiste nel repository. Lascia il campo vuoto per usare quello principale.`, 'input');
        if (!b.ok) throw httpError(b, 'Il ramo');
      }
      if (cfg.branch === r.data.default_branch) cfg.branch = '';

      const sameTarget = settings && settings.owner === cfg.owner && settings.repo === cfg.repo
        && settings.path === cfg.path && settings.branch === cfg.branch;
      settings = { ...cfg, lastSyncAt: sameTarget ? settings.lastSyncAt : null, lastSha: sameTarget ? settings.lastSha : null };
      saveSettings();
      setStatus({ state: 'idle', message: '', lastSyncAt: settings.lastSyncAt });
      return sync();
    }

    function disconnect() {
      clearTimeout(timer);
      settings = null;
      again = false;
      saveSettings();
      setStatus({ state: 'off', message: '', lastSyncAt: null });
    }

    return {
      sync,
      connect,
      disconnect,
      onLocalChange,
      readBeside,
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      isConfigured: () => !!settings,
      hasPendingChanges: () => status.state === 'pending',
      get status() { return status; },
      /** Impostazioni senza il token, da mostrare nell'interfaccia. */
      get settings() {
        if (!settings) return null;
        const { token, ...rest } = settings;
        return { ...rest, hasToken: !!token };
      },
    };
  }

  const API_EXPORT = { createSync, SyncError, SETTINGS_KEY, guessDevice, b64encode, b64decode };
  if (typeof module === 'object' && module.exports) module.exports = API_EXPORT;
  else root.CRMSync = API_EXPORT;
})(typeof window !== 'undefined' ? window : globalThis);
