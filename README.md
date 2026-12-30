# CRM Personale

Un CRM personale leggero per avere **contatti, attività e progetti sempre sotto mano**.
È un'app web che funziona interamente nel browser: niente server, niente account, nessuna dipendenza da installare.
Si può usare dal computer e dal telefono (installabile come app) e funziona anche offline.

## Cosa fa

| Sezione | A cosa serve |
| --- | --- |
| **Home** | La **settimana** giorno per giorno, poi quattro code: **Tocca a te**, **Aspetti risposta** (da quanti giorni, con il sollecito già scritto), **Da sbloccare** (progetti senza prossimo passo o fermi da due settimane) e **Da risentire**. "Dai una data" passa in rassegna le attività senza data una alla volta. |
| **Novità dalle mail** | Un agente legge posta e calendario e propone gli aggiornamenti in `novita.json`, accanto al file dei dati. L'app annota da sola i fatti nel diario e chiede un sì o un no per tutto il resto (attività, fasi, contatti, opportunità). L'agente non modifica mai i dati. |
| **Scrittura rapida** | Nella barra in alto si cerca o si scrive cosa fare: "chiama Rossi domani #progetto !" diventa un'attività con data, progetto e priorità. `@nome` collega la persona; se inizia con "aspetto" va tra le attese. Le regole sono in `js/quick.js` e funzionano anche offline. |
| **Contatti** | Rubrica con categoria, tag, recapiti (link diretti a email, telefono e WhatsApp), note. Ogni scheda mostra attività, progetti e cronologia delle interazioni con quella persona. |
| **Gruppi e navigazione** | L'elenco si può raggruppare per categoria, azienda, tag, città, iniziale, follow-up o data dell'ultimo contatto, con gruppi comprimibili e selezionabili in blocco; i pulsanti delle categorie mostrano quanti contatti ci sono in ciascuna. Nella scheda di un contatto le frecce (o i tasti <kbd>←</kbd> <kbd>→</kbd>, o uno scorrimento del dito sul telefono) passano al precedente o al successivo, nello stesso ordine e con gli stessi filtri dell'elenco. |
| **Gestione rapida** | Seleziona più contatti con le caselle per cambiare categoria, aggiungere o togliere tag, esportarli, unirli o eliminarli insieme. Ogni riga ha azioni dirette (email, chiamata, modifica, elimina). L'app segnala i **possibili duplicati** (stessa email, telefono o nome) e li unisce in una sola scheda spostando attività e cronologia. |
| **Follow-up** | Per ogni contatto puoi fissare una data per risentirlo oppure una frequenza ("ogni 30 giorni"): la Home ti avvisa quando è ora. Registrando un'interazione il follow-up scaduto si chiude da solo. |
| **Attività** | Cose da fare con stato (da fare, in corso, in attesa, fatto), priorità, scadenza, progetto e contatto collegati. La data si cambia con un clic o trascinando la riga su un giorno della settimana. Vista a elenco oppure a **bacheca**. |
| **Progetti** | Archivio dei progetti che segui: stato, priorità, date, obiettivi, avanzamento calcolato dalle attività, persone coinvolte, **risorse e link** (documenti, cartelle condivise, repository…) e un **diario del progetto**. |
| **Diario** | Tutte le chiamate, email, incontri, messaggi e note in ordine cronologico, filtrabili per tipo e testo. |
| **Sincronizzazione** | Gli stessi dati su computer, telefono e tablet tramite un tuo repository GitHub privato: le modifiche si caricano da sole pochi secondi dopo averle fatte e si scaricano quando apri l'app. Ogni salvataggio è un commit, quindi hai lo storico completo delle versioni. |
| **Dati** | Backup e ripristino completo (JSON), import di contatti da CSV (Google Contatti, Outlook, Excel) o vCard (`.vcf`, rubrica del telefono), export CSV, dati di esempio. |

Eliminare è immediato, senza finestre di conferma: contatti, attività, progetti e voci di diario si eliminano con
un clic e per qualche secondo compare **Annulla** (oppure <kbd>Ctrl</kbd>+<kbd>Z</kbd>), che ripristina tutto, anche
gli elementi collegati e anche sugli altri dispositivi sincronizzati. Lo stesso vale per unioni e modifiche in blocco.

Altre comodità: ricerca e scrittura rapida (tasto <kbd>/</kbd> o <kbd>Ctrl</kbd>+<kbd>K</kbd>), menu "Nuovo" (tasto <kbd>N</kbd>), aggiunta rapida di attività
dalle schede di progetti e contatti, "Elimina completate" nelle attività, <kbd>Ctrl</kbd>+<kbd>Invio</kbd> per salvare,
<kbd>Esc</kbd> per chiudere o deselezionare, tema chiaro/scuro automatico.

## Ambiti: SIAVS e Studio, ETS, Personale

La barra in alto filtra tutte le pagine. Ogni ambito ha il suo colore (SIAVS arancio, ETS verde, Studio blu): il resto dell'app è neutro, quindi un colore dice sempre di chi è il lavoro. La consulenza è un'unica area di lavoro, divisa al suo interno tra SIAVS e Studio a seconda del cliente; l'ETS è un ente distinto e resta separato:

| Barra | Voci | Opportunità commerciali |
| --- | --- | --- |
| **SIAVS e Studio** | Volontariato di competenze (SIAVS) · Consulenza (SIAVS / Studio) | sì |
| **ETS** (APS) | Progetti pro bono · Formazione · Bandi e vita associativa | no |
| **Personale** | | no |

- Un **progetto** sta in un solo ambito. Finché non è indicato si ricava dai tag (es. "SIAVS", "APS ETS", "Pro bono").
- Un'**attività** eredita l'ambito del progetto.
- Un **contatto** può stare in più ambiti: quelli indicati nella scheda più quelli dei suoi progetti. Per l'ETS si distinguono Donor, candidati, enti partner e organi.
- Un'**opportunità** è un lavoro ancora da vincere: ha fase, valore e probabilità, modificabili sulla scheda, e nessuno stato "attivo". Quando è vinta passa tra i progetti, con il valore dell'incarico.
- Un **progetto** è un lavoro acquisito o deciso. Se non lo è ancora, dalla scheda si può spostare tra le opportunità.
- I collegamenti importati da LinkedIn e mai usati stanno sotto "Solo LinkedIn"; la ricerca li trova comunque.

Ambiti, linee e tag riconosciuti si modificano in `js/areas.js`.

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

I dati vengono salvati nel browser del dispositivo che stai usando. Per averli ovunque attiva la sincronizzazione
(sotto). Senza sincronizzazione puoi spostarli a mano con *Dati → Esporta backup* e *Importa backup → Unisci*;
la Home ti ricorda di fare un backup se l'ultimo risale a più di 14 giorni fa.

## Sincronizzazione tra dispositivi

I dati vengono salvati in un file JSON (`crm-dati.json`) dentro un **repository GitHub privato dedicato**.
Ogni dispositivo legge il file, lo unisce ai propri dati e carica il risultato:

- per ogni elemento vince la modifica più recente, e le eliminazioni si propagano agli altri dispositivi;
- se due dispositivi salvano nello stesso momento, l'app riunisce i dati e riprova da sola;
- le modifiche vengono caricate pochi secondi dopo averle fatte; le novità si scaricano all'apertura,
  quando torni sull'app, al ritorno della connessione e ogni pochi minuti;
- ogni salvataggio è un commit: dalla cronologia del repository puoi recuperare qualunque versione precedente.

**Configurazione (una volta sola):**

1. Crea su GitHub un [nuovo repository](https://github.com/new) **privato**, ad esempio `crm-dati`.
   Non usare il repository dell'app: è pubblico, e l'app rifiuta comunque i repository pubblici.
2. Crea un [token fine-grained](https://github.com/settings/personal-access-tokens/new):
   *Repository access → Only select repositories* → solo il repository dei dati;
   *Permissions → Repository permissions → Contents → Read and write*. Imposta una scadenza a tuo piacere.
3. Nell'app apri *Dati → Configura la sincronizzazione* e inserisci utente GitHub, nome del repository e token.
   Ripeti sugli altri dispositivi con lo stesso repository e lo stesso token.

Il token viene salvato solo nel browser di ciascun dispositivo e dà accesso esclusivamente al repository dei dati.
Se lo perdi o temi che sia stato esposto, revocalo da GitHub e creane uno nuovo. Quando scade, l'app te lo segnala e
basta inserire quello nuovo in *Dati → Impostazioni*.

Note: "Cancella tutti i dati" su un dispositivo sincronizzato cancella solo quel browser e lo disconnette
(il repository resta intatto); i dati di esempio si possono caricare solo con la sincronizzazione disattivata.

## Privacy

Non ci sono server, analytics o servizi esterni: senza sincronizzazione nessun dato esce dal tuo browser;
con la sincronizzazione i dati vanno solo nel tuo repository GitHub privato.
I file di backup ed export (`crm-backup-*.json`, `contatti-*.csv`, `*.vcf`) sono esclusi dal repository
tramite `.gitignore`, così non finiscono per errore su GitHub.

## Struttura del codice

```
index.html            struttura della pagina
css/style.css         stile (chiaro/scuro, responsive)
js/utils.js           date, testo, CSV, vCard
js/areas.js           ambiti e linee (SIAVS, ETS, Studio, Personale)
js/quick.js           scrittura rapida: riconosce date, progetti, persone e priorità
js/store.js           archivio dati: CRUD, follow-up, statistiche, import/export, dati di esempio
js/ui.js              icone, finestre modali, moduli, notifiche
js/forms.js           moduli per contatti, attività, progetti, interazioni
js/views.js           pagine dell'app
js/network.js         opportunità, aziende, import LinkedIn
js/novita.js          controllo ed esecuzione delle proposte dell'agente
agente/crm.js         strumento dell'agente: legge i dati e scrive solo novita.json
js/home.js            Home, date, pianificazione e solleciti
js/sync.js            sincronizzazione con un repository GitHub privato
js/app.js             avvio, navigazione, eventi, ricerca, scorciatoie
fonts/                carattere Archivo (licenza OFL), servito dall'app senza richieste esterne
sw.js                 service worker per l'uso offline
tests/                test automatici (archivio dati, scrittura rapida, ambiti e sincronizzazione)
```

JavaScript puro, senza framework né build. I test richiedono solo Node.js 18+:

```bash
npm test
```

## Possibili sviluppi

- Promemoria/notifiche per scadenze e follow-up.
- Allegati e modelli di progetto ricorrenti.
