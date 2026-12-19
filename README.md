# CRM Personale

Un CRM personale leggero per avere **contatti, attività e progetti sempre sotto mano**.
È un'app web che funziona interamente nel browser: niente server, niente account, nessuna dipendenza da installare.
Si può usare dal computer e dal telefono (installabile come app) e funziona anche offline.

## Cosa fa

| Sezione | A cosa serve |
| --- | --- |
| **Home** | Il quadro della giornata: attività scadute e di oggi, i prossimi 7 giorni, chi ricontattare, progetti attivi con avanzamento, ultime interazioni, compleanni in arrivo. |
| **Contatti** | Rubrica con categoria, tag, recapiti (link diretti a email, telefono e WhatsApp), note. Ogni scheda mostra attività, progetti e cronologia delle interazioni con quella persona. |
| **Follow-up** | Per ogni contatto puoi fissare una data per risentirlo oppure una frequenza ("ogni 30 giorni"): la Home ti avvisa quando è ora. Registrando un'interazione il follow-up scaduto si chiude da solo. |
| **Attività** | Cose da fare con stato (da fare, in corso, in attesa, fatto), priorità, scadenza, progetto e contatto collegati. Vista a elenco raggruppata per scadenza oppure a **bacheca** con trascinamento. |
| **Progetti** | Archivio dei progetti che segui: stato, priorità, date, obiettivi, avanzamento calcolato dalle attività, persone coinvolte, **risorse e link** (documenti, cartelle condivise, repository…) e un **diario del progetto**. |
| **Diario** | Tutte le chiamate, email, incontri, messaggi e note in ordine cronologico, filtrabili per tipo e testo. |
| **Dati** | Backup e ripristino completo (JSON), import di contatti da CSV (Google Contatti, Outlook, Excel) o vCard (`.vcf`, rubrica del telefono), export CSV, dati di esempio. |

Altre comodità: ricerca globale (tasto <kbd>/</kbd>), menu "Nuovo" (tasto <kbd>N</kbd>), aggiunta rapida di attività
dalle schede di progetti e contatti, <kbd>Ctrl</kbd>+<kbd>Invio</kbd> per salvare, tema chiaro/scuro automatico.

## Come si usa

### In locale sul computer

```bash
python3 -m http.server 8080
```

Poi apri <http://localhost:8080>. In alternativa puoi aprire direttamente `index.html` con un doppio clic
(in quel caso l'uso offline/installazione come app non è disponibile, ma tutto il resto funziona).

### Sul telefono e su più dispositivi

L'app è un insieme di file statici: puoi pubblicarla su un qualunque hosting statico (GitHub Pages, Netlify,
Cloudflare Pages…) e aprirla dal telefono. Da lì usa "Aggiungi alla schermata Home" per installarla come app.

> **Importante:** i dati vengono salvati nel browser del dispositivo che stai usando (localStorage)
> e **non** vengono sincronizzati automaticamente tra dispositivi. Per spostarli usa *Dati → Esporta backup*
> su un dispositivo e *Importa backup → Unisci* sull'altro. La Home ti ricorda di fare un backup
> se l'ultimo risale a più di 14 giorni fa.

## Privacy

Nessun dato esce dal tuo browser: non ci sono server, analytics o servizi esterni.
I file di backup ed export (`crm-backup-*.json`, `contatti-*.csv`, `*.vcf`) sono esclusi dal repository
tramite `.gitignore`, così non finiscono per errore su GitHub.

## Struttura del codice

```
index.html            struttura della pagina
css/style.css         stile (chiaro/scuro, responsive)
js/utils.js           date, testo, CSV, vCard
js/store.js           archivio dati: CRUD, follow-up, statistiche, import/export, dati di esempio
js/ui.js              icone, finestre modali, moduli, notifiche
js/forms.js           moduli per contatti, attività, progetti, interazioni
js/views.js           pagine dell'app
js/app.js             avvio, navigazione, eventi, ricerca, scorciatoie
sw.js                 service worker per l'uso offline
tests/                test automatici dell'archivio dati
```

JavaScript puro, senza framework né build. I test richiedono solo Node.js 18+:

```bash
npm test
```

## Possibili sviluppi

- Sincronizzazione automatica tra dispositivi (ad es. salvando il backup in un repository privato o su un cloud personale).
- Promemoria/notifiche per scadenze e follow-up.
- Allegati e modelli di progetto ricorrenti.
