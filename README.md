# ESPORTS SRLS: sito e pannello admin

## Avvio locale

Serve Node.js 22.5 o superiore, con il modulo SQLite integrato.

1. Apri PowerShell nella cartella del progetto.
2. Avvia `powershell -ExecutionPolicy Bypass -File .\run-admin.ps1`.
3. Inserisci una password amministratore di almeno 12 caratteri.
4. Apri `http://127.0.0.1:8000` per il sito oppure `http://127.0.0.1:8000/admin` per il pannello.

Per un avvio rapido senza terminale puoi usare PowerShell:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
cd "C:\Users\acont\Downloads\ESPORTS SRLS E-COMMERCE"
.\start-esports.ps1
```

Lo script chiede la password amministratore una volta, avvia il server in background e apre sito e pannello. Per fermarlo usa `.\stop-esports.ps1`.

## Avvio automatico dopo l'accensione

In PowerShell esegui una sola volta:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
cd "C:\Users\acont\Downloads\ESPORTS SRLS E-COMMERCE"
.\setup-auto-start.ps1
```

Verrà creata un'attività Windows che avvia il server dopo l'accesso. La password viene salvata criptata per il tuo account Windows.
Il sito non diventa pubblico spegnendo o riavviando il PC: `127.0.0.1` resta accessibile solo da quel computer.
Per rimuovere l'avvio automatico usa `.\remove-auto-start.ps1`.

Il database `esports.db` viene creato e inizializzato al primo avvio. Rimane nella cartella del progetto; non eliminarlo se vuoi conservare catalogo, articoli e ordini.

## Funzioni disponibili

- Creazione, modifica, pubblicazione e rimozione di articoli.
- Gestione del catalogo, prezzi, descrizioni complete, quantità e avvisi di scorte basse.
- Pagina dedicata per ogni prodotto, con galleria fino a 15 immagini. Nel pannello puoi caricare più file JPG, PNG o WebP (massimo 4 MB ciascuno), aggiungere URL, vedere l’anteprima, riordinare e rimuovere immagini prima di salvare; la prima immagine è la copertina. I file caricati sono conservati accanto al database, quindi su Render nel disco persistente `/var/data/product-images`.
- Modifica dei testi della community e del link Discord, con un secondo banner configurabile (immagine, titolo, testo, pulsante e visibilità).
- Footer centrato con i dati societari e PEC; accesso amministrativo non esposto nel footer pubblico.
- Modifica dal pannello dei testi promozionali della home: hero, vantaggi, catalogo, community, blog, newsletter e footer. Le modifiche vengono salvate in SQLite e mostrate dal sito; checkout e messaggi tecnici restano invariati.
- Consultazione degli ordini, stato, corriere e codice di tracciamento.
- Checkout con campi cliente raggruppati per destinatario, contatti e indirizzo di consegna.
- Statistiche ricavi, ordini pagati e prodotti più venduti.
- Codici sconto percentuali o fissi collegati ai pagamenti Stripe.
- Impostazioni di spedizione, contatti, banner promozionali e SEO della home.
- Campi SEO per gli articoli, anteprima in admin e pagine articolo indicizzabili.
- Sezione Monitoraggio con righe e colonne personalizzabili, salvataggio su SQLite ed esportazione CSV/PDF compatibili rispettivamente con Excel e file PDF scaricabile.
- Contabilità interna con ricavi, costi, margine, movimenti inventario e fatture fiscali PDF con IVA 22%, intestazione ESPORTS SRLS e numerazione progressiva annuale.
- Accesso al pannello con account personali e ruoli: Amministratore (tutto), Ordini (ordini e tracking) e Contenuti (prodotti, blog, community e testi del sito). Gli account si creano e disattivano dalla sezione Utenti; ogni password ha almeno 12 caratteri. Il titolare usa `admin` e la password `ESPORTS_ADMIN_PASSWORD`.
- Visite totali persistenti e sessioni attive aggiornate nella dashboard ogni 5 secondi.
- Gli articoli pubblicati, il catalogo e i contenuti community vengono letti dal sito dal database.

Il conteggio visite usa un identificativo casuale temporaneo per scheda, non salva indirizzi IP e considera le sessioni attive scadute dopo 30 secondi senza heartbeat. Una sessione corrisponde a una scheda del browser, non necessariamente a una persona.

## Pubblicazione su Render con Stripe

Il progetto include `render.yaml` per creare un servizio Node.js con disco persistente da 1 GB e HTTPS.

Dominio selezionato: `esportssrls.com`.

1. Crea un repository Git con i file della cartella permanente.
2. In Render seleziona **New > Blueprint** e collega il repository.
3. Imposta `SITE_URL` con l'URL pubblico HTTPS definitivo.
4. In Stripe crea o usa un account, poi configura una chiave segreta in modalità test (`STRIPE_SECRET_KEY`).
5. Imposta un endpoint webhook Stripe verso `https://DOMINIO/api/stripe/webhook` e inserisci il segreto restituito in `STRIPE_WEBHOOK_SECRET`.
6. Configura gli eventi `checkout.session.completed` e `checkout.session.expired`.
7. Prima dell'avvio commerciale sostituisci la chiave test con la chiave live e verifica account Stripe, privacy, condizioni di vendita e spedizioni.

Il database resta sul disco persistente configurato in `/var/data/esports.db`. Le migrazioni aggiungono i nuovi campi senza cancellare i dati esistenti. Conserva backup prima di deploy e modifiche. Stripe gestisce il pagamento; l'ordine viene registrato come pagato dal webhook dopo la conferma Stripe. Le scorte e gli utilizzi dei codici vengono riservati per 35 minuti durante il checkout e rilasciati quando Stripe segnala la scadenza (o al successivo checkout).

### Notifiche email degli ordini

Per ricevere un'email a `esportsrls@legalmail.it` dopo ogni pagamento Stripe confermato, configura in Render:

- `SMTP_HOST`: `sendm.cert.legalmail.it`
- `SMTP_PORT`: `465`
- `SMTP_SECURE`: `true` (connessione SSL/TLS)
- `SMTP_USER`: indirizzo completo della casella Legalmail
- `SMTP_PASSWORD`: password della casella oppure credenziale SMTP prevista dal tuo account
- `ORDER_NOTIFICATION_EMAIL`: `esportsrls@legalmail.it`

Le variabili `SMTP_USER` e `SMTP_PASSWORD` sono segrete: inseriscile direttamente nella sezione **Environment** di Render, non nel codice o in chat. Verifica nella guida/area assistenza Legalmail i parametri SMTP validi per il tuo specifico piano. Se l'invio fallisce, l'ordine resta registrato e la notifica viene ritentata automaticamente; i retry Stripe non inviano una seconda email dopo un invio riuscito. L'email contiene numero ordine, dati cliente, articoli e totale.

Nel pannello **Ordini**, inserisci corriere e codice di tracciamento, imposta lo stato su **Spedito** e salva: il cliente riceve un'email con i dati di tracking. Le notifiche di spedizione vengono ritentate in caso di errore e non vengono duplicate se salvi di nuovo gli stessi dati.
