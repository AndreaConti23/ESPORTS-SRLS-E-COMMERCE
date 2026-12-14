const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const ROOT = __dirname;
const MAX_BODY_BYTES = 1024 * 1024;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const STRIPE_API_URL = "https://api.stripe.com/v1";

const initialProducts = [
  ["Phantom X Pro", "Mouse wireless · 26K DPI", "Mouse", 8900, "Scelto dai player", "https://images.unsplash.com/photo-1527814050087-3793815479db?auto=format&fit=crop&w=900&q=80", "Mouse da gaming nero"],
  ["Strike 75", "Tastiera meccanica · RGB", "Tastiere", 12900, "Hot swap", "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80", "Tastiera meccanica da gaming"],
  ["Pulse H7", "Headset wireless · 7.1", "Audio", 11900, "", "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80", "Cuffie over-ear nere"],
  ["ESPORTS SRLS Team Jersey", "Jersey performance · Black", "Apparel", 5900, "Nuovo drop", "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80", "Maglia sportiva nera"],
  ["Control XL", "Mousepad speed · 900×400 mm", "Mouse", 3900, "", "https://images.unsplash.com/photo-1612287230202-1ff1d85d1bdf?auto=format&fit=crop&w=900&q=80", "Mousepad nero per gaming"],
  ["Trigger Pro", "Controller wireless · PC", "Controller", 7900, "Bestseller", "https://images.unsplash.com/photo-1606144042614-b2417e99c4e3?auto=format&fit=crop&w=900&q=80", "Controller da gaming"],
  ["Strike 60", "Tastiera compatta · RGB", "Tastiere", 9900, "", "https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&w=900&q=80", "Tastiera compatta da gaming"],
  ["ESPORTS SRLS Oversized", "Felpa premium · Carbon", "Apparel", 7400, "Limited", "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=80", "Felpa nera con cappuccio"]
];

const initialPosts = [
  ["Costruisci il setup competitivo: da dove iniziare", "Setup", "Le priorità per scegliere le periferiche giuste senza sprecare il budget.", "Parti da ciò che usi ogni match: mouse, tastiera e audio. Scegli un mouse comodo per la tua presa, una tastiera affidabile e un headset che ti permetta di comunicare con il team. Aggiorna il resto del setup un pezzo alla volta.", "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1000&q=80", "2026-11-18", 1],
  ["Switch meccanici: quale scegliere per il tuo stile", "Gear guide", "Lineari, tattili o clicky? Ecco cosa cambia nella pratica e in partita.", "Gli switch lineari hanno una corsa fluida, quelli tattili offrono un riscontro sotto il dito e i clicky aggiungono un feedback sonoro. Non esiste una scelta universale: prova diverse sensazioni e considera anche il rumore nel tuo spazio di gioco.", "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=1000&q=80", "2026-11-05", 1],
  ["Routine pre-match: prepara setup e concentrazione", "Performance", "Piccoli controlli prima della queue per entrare in partita con la testa giusta.", "Regola sedia e monitor, controlla sensibilità e audio, libera la scrivania e fai qualche minuto di riscaldamento. Una routine breve e ripetibile aiuta a concentrarsi, senza trasformare la preparazione in un'altra fonte di stress.", "https://images.unsplash.com/photo-1593305841991-05c297ba4575?auto=format&fit=crop&w=1000&q=80", "2026-10-22", 1]
];

const initialMonitoringColumns = [
  { id: "monitor-date", name: "Data" },
  { id: "monitor-item", name: "Voce" },
  { id: "monitor-category", name: "Categoria" },
  { id: "monitor-status", name: "Stato" },
  { id: "monitor-notes", name: "Note" }
];

function createDatabase(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      detail TEXT NOT NULL,
      category TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK(price_cents >= 0),
      tag TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      alt_text TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      body TEXT NOT NULL,
      image_url TEXT NOT NULL,
      published_at TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS community (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      kicker TEXT NOT NULL,
      headline TEXT NOT NULL,
      body TEXT NOT NULL,
      discord_url TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      email TEXT NOT NULL,
      shipping_address TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal_cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'In attesa',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS analytics (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      total_page_views INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO analytics (id, total_page_views) VALUES (1, 0);
    CREATE TABLE IF NOT EXISTS monitoring (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      columns_json TEXT NOT NULL,
      rows_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  if (db.prepare("SELECT COUNT(*) AS count FROM products").get().count === 0) {
    const insert = db.prepare("INSERT INTO products (name, detail, category, price_cents, tag, image_url, alt_text) VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (const product of initialProducts) insert.run(...product);
  }
  if (db.prepare("SELECT COUNT(*) AS count FROM posts").get().count === 0) {
    const insert = db.prepare("INSERT INTO posts (title, category, summary, body, image_url, published_at, published) VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (const post of initialPosts) insert.run(...post);
  }
  if (!db.prepare("SELECT id FROM community WHERE id = 1").get()) {
    db.prepare("INSERT INTO community (id, kicker, headline, body, discord_url) VALUES (1, ?, ?, ?, ?)")
      .run(
        "Più di una semplice community",
        "Il prossimo livello si gioca insieme.",
        "Dalla collaborazione tra ESPORTS SRLS e NOXUS ESPORTS nasce uno spazio dedicato alla community Noxus: un luogo per condividere la passione per gli e-sports, incontrarsi e crescere insieme, dentro e fuori dal match.",
        "https://discord.gg/Nt8kT285P3"
      );
  }
  if (!db.prepare("SELECT id FROM monitoring WHERE id = 1").get()) {
    db.prepare("INSERT INTO monitoring (id, columns_json, rows_json, updated_at) VALUES (1, ?, '[]', ?)")
      .run(JSON.stringify(initialMonitoringColumns), new Date().toISOString());
  }
  return db;
}

function publicProduct(row) {
  return {
    id: row.id,
    name: row.name,
    detail: row.detail,
    category: row.category,
    price: row.price_cents / 100,
    tag: row.tag,
    image: row.image_url,
    alt: row.alt_text
  };
}

function publicPost(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    summary: row.summary,
    body: row.body,
    image: row.image_url,
    date: row.published_at,
    published: Boolean(row.published)
  };
}

function validImageUrl(value) {
  if (typeof value !== "string" || value.length > 2000) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function requireText(value, label, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `${label} non valido.`);
  }
  return value.trim();
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function createAppServer(options = {}) {
  const db = createDatabase(options.dbPath || process.env.ESPORTS_DB_PATH || path.join(ROOT, "esports.db"));
  const adminPassword = options.adminPassword || process.env.ESPORTS_ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 12) {
    db.close();
    throw new Error("Imposta ESPORTS_ADMIN_PASSWORD con almeno 12 caratteri prima di avviare il server.");
  }
  const passwordSalt = crypto.randomBytes(16);
  const passwordHash = crypto.scryptSync(adminPassword, passwordSalt, 64);
  const sessions = new Map();
  const liveVisitors = new Map();
  const cookieSecure = options.cookieSecure ?? process.env.COOKIE_SECURE === "1";
  const allowedFiles = new Map([
    ["/", ["index.html", "text/html; charset=utf-8"]],
    ["/index.html", ["index.html", "text/html; charset=utf-8"]],
    ["/admin", ["admin.html", "text/html; charset=utf-8"]],
    ["/admin.html", ["admin.html", "text/html; charset=utf-8"]],
    ["/community.jpeg", ["community.jpeg", "image/jpeg"]]
  ]);

  function setSecurityHeaders(res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' https://images.unsplash.com data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'");
  }

  function sendJson(res, status, value, extraHeaders = {}) {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    });
    res.end(JSON.stringify(value));
  }

  function sessionFor(req) {
    const cookieHeader = req.headers.cookie || "";
    const cookie = cookieHeader.split(";").map(item => item.trim()).find(item => item.startsWith("esports_session="));
    if (!cookie) return null;
    const token = decodeURIComponent(cookie.slice("esports_session=".length));
    const session = sessions.get(token);
    if (!session || session.expiresAt <= Date.now()) {
      sessions.delete(token);
      return null;
    }
    session.expiresAt = Date.now() + SESSION_TTL_MS;
    return session;
  }

  function requireAdmin(req) {
    const session = sessionFor(req);
    if (!session) throw new HttpError(401, "Accesso amministratore richiesto.");
    if (!["GET", "HEAD"].includes(req.method) && req.headers["x-csrf-token"] !== session.csrfToken) {
      throw new HttpError(403, "Token di sicurezza non valido. Ricarica il pannello.");
    }
    return session;
  }

  async function readJson(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) throw new HttpError(413, "Richiesta troppo grande.");
      chunks.push(chunk);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new HttpError(400, "JSON non valido.");
    }
  }

  async function readRaw(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) throw new HttpError(413, "Richiesta troppo grande.");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  function verifyStripeSignature(rawBody, signatureHeader) {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret || !signatureHeader) return false;
    const timestamp = signatureHeader.split(",").find(part => part.startsWith("t="))?.slice(2);
    const signatures = signatureHeader.split(",").filter(part => part.startsWith("v1=")).map(part => part.slice(3));
    if (!timestamp || !signatures.length) return false;
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
    const expected = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody.toString("utf8")}`).digest("hex");
    return signatures.some(signature => {
      const supplied = Buffer.from(signature, "hex");
      const calculated = Buffer.from(expected, "hex");
      return supplied.length === calculated.length && crypto.timingSafeEqual(supplied, calculated);
    });
  }

  function productInput(value) {
    const price = Number(value.price);
    if (!Number.isFinite(price) || price < 0 || price > 100000) throw new HttpError(400, "Prezzo non valido.");
    if (!validImageUrl(value.image)) throw new HttpError(400, "Inserisci un URL immagine http o https valido.");
    return {
      name: requireText(value.name, "Nome prodotto", 120),
      detail: requireText(value.detail, "Dettaglio prodotto", 200),
      category: requireText(value.category, "Categoria", 60),
      priceCents: Math.round(price * 100),
      tag: typeof value.tag === "string" ? value.tag.trim().slice(0, 60) : "",
      image: value.image,
      alt: requireText(value.alt, "Testo alternativo", 200)
    };
  }

  function postInput(value) {
    const image = requireText(value.image, "URL immagine", 2000);
    if (!validImageUrl(image)) throw new HttpError(400, "Inserisci un URL immagine http o https valido.");
    const date = requireText(value.date, "Data", 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
      throw new HttpError(400, "La data deve essere nel formato AAAA-MM-GG.");
    }
    return {
      title: requireText(value.title, "Titolo", 180),
      category: requireText(value.category, "Categoria", 60),
      summary: requireText(value.summary, "Sommario", 500),
      body: requireText(value.body, "Testo articolo", 12000),
      image,
      date,
      published: value.published === true
    };
  }

  function monitoringInput(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new HttpError(400, "Dati della tabella non validi.");
    }
    if (!Array.isArray(value.columns) || value.columns.length < 1 || value.columns.length > 20) {
      throw new HttpError(400, "La tabella deve avere da 1 a 20 colonne.");
    }
    if (!Array.isArray(value.rows) || value.rows.length > 500) {
      throw new HttpError(400, "La tabella può contenere al massimo 500 righe.");
    }

    const columnIds = new Set();
    const columns = value.columns.map(column => {
      if (!column || typeof column.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(column.id) || columnIds.has(column.id)) {
        throw new HttpError(400, "Identificativo colonna non valido o duplicato.");
      }
      columnIds.add(column.id);
      return { id: column.id, name: requireText(column.name, "Nome colonna", 80) };
    });

    const rowIds = new Set();
    const rows = value.rows.map(row => {
      if (!row || typeof row.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(row.id) || rowIds.has(row.id)) {
        throw new HttpError(400, "Identificativo riga non valido o duplicato.");
      }
      rowIds.add(row.id);
      if (!row.cells || typeof row.cells !== "object" || Array.isArray(row.cells)) {
        throw new HttpError(400, "Valori della riga non validi.");
      }
      const cells = {};
      for (const column of columns) {
        const cell = row.cells[column.id] ?? "";
        if (typeof cell !== "string" || cell.length > 5000) throw new HttpError(400, "Una cella supera il limite di 5000 caratteri.");
        cells[column.id] = cell;
      }
      return { id: row.id, cells };
    });
    return { columns, rows };
  }

  function getAdminCollection(req, res, table) {
    requireAdmin(req);
    const rows = table === "products"
      ? db.prepare("SELECT * FROM products ORDER BY id DESC").all().map(publicProduct)
      : db.prepare("SELECT * FROM posts ORDER BY published_at DESC, id DESC").all().map(publicPost);
    sendJson(res, 200, rows);
  }

  function saveProduct(req, res, id, body) {
    requireAdmin(req);
    const product = productInput(body);
    if (id === null) {
      const result = db.prepare("INSERT INTO products (name, detail, category, price_cents, tag, image_url, alt_text) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(product.name, product.detail, product.category, product.priceCents, product.tag, product.image, product.alt);
      sendJson(res, 201, { id: Number(result.lastInsertRowid) });
      return;
    }
    const result = db.prepare("UPDATE products SET name = ?, detail = ?, category = ?, price_cents = ?, tag = ?, image_url = ?, alt_text = ? WHERE id = ?")
      .run(product.name, product.detail, product.category, product.priceCents, product.tag, product.image, product.alt, id);
    if (result.changes === 0) throw new HttpError(404, "Prodotto non trovato.");
    sendJson(res, 200, { ok: true });
  }

  function savePost(req, res, id, body) {
    requireAdmin(req);
    const post = postInput(body);
    if (id === null) {
      const result = db.prepare("INSERT INTO posts (title, category, summary, body, image_url, published_at, published) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(post.title, post.category, post.summary, post.body, post.image, post.date, Number(post.published));
      sendJson(res, 201, { id: Number(result.lastInsertRowid) });
      return;
    }
    const result = db.prepare("UPDATE posts SET title = ?, category = ?, summary = ?, body = ?, image_url = ?, published_at = ?, published = ? WHERE id = ?")
      .run(post.title, post.category, post.summary, post.body, post.image, post.date, Number(post.published), id);
    if (result.changes === 0) throw new HttpError(404, "Articolo non trovato.");
    sendJson(res, 200, { ok: true });
  }

  async function handleApi(req, res, url) {
    const pathname = url.pathname;
    const method = req.method;

    if (pathname === "/api/public" && method === "GET") {
      const products = db.prepare("SELECT * FROM products ORDER BY id").all().map(publicProduct);
      const posts = db.prepare("SELECT * FROM posts WHERE published = 1 ORDER BY published_at DESC, id DESC").all().map(publicPost);
      const community = db.prepare("SELECT kicker, headline, body, discord_url AS discordUrl FROM community WHERE id = 1").get();
      sendJson(res, 200, { products, posts, community });
      return;
    }

    if (pathname === "/api/checkout" && method === "POST") {
      const secretKey = process.env.STRIPE_SECRET_KEY;
      if (!secretKey) throw new HttpError(503, "Pagamenti non configurati sul server.");
      const body = await readJson(req);
      const name = requireText(body.name, "Nome", 120);
      const email = requireText(body.email, "Email", 254);
      const address = requireText(body.address, "Indirizzo", 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Indirizzo email non valido.");
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) throw new HttpError(400, "Il carrello non contiene articoli validi.");

      const orderItems = [];
      for (const item of body.items) {
        const id = Number(item.id);
        const quantity = Number(item.quantity);
        if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new HttpError(400, "Quantità prodotto non valida.");
        const product = db.prepare("SELECT id, name, price_cents FROM products WHERE id = ?").get(id);
        if (!product) throw new HttpError(400, "Un prodotto del carrello non è più disponibile.");
        orderItems.push({ id: product.id, name: product.name, priceCents: product.price_cents, quantity });
      }

      const orderNumber = `ES-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const siteUrl = (process.env.SITE_URL || `http://${req.headers.host || "127.0.0.1:8000"}`).replace(/\/$/, "");
      const params = new URLSearchParams();
      params.set("mode", "payment");
      params.set("customer_email", email);
      params.set("success_url", `${siteUrl}/?payment=success&session_id={CHECKOUT_SESSION_ID}`);
      params.set("cancel_url", `${siteUrl}/?payment=cancelled`);
      params.set("billing_address_collection", "auto");
      params.set("metadata[order_number]", orderNumber);
      params.set("metadata[customer_name]", name);
      params.set("metadata[customer_email]", email);
      params.set("metadata[shipping_address]", address);
      params.set("metadata[order_items]", JSON.stringify(orderItems.map(item => ({ id: item.id, quantity: item.quantity }))));
      orderItems.forEach((item, index) => {
        params.set(`line_items[${index}][quantity]`, String(item.quantity));
        params.set(`line_items[${index}][price_data][currency]`, "eur");
        params.set(`line_items[${index}][price_data][unit_amount]`, String(item.priceCents));
        params.set(`line_items[${index}][product_data][name]`, item.name);
      });

      const stripeResponse = await fetch(`${STRIPE_API_URL}/checkout/sessions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: params
      });
      const session = await stripeResponse.json();
      if (!stripeResponse.ok || !session.url) {
        throw new HttpError(502, session.error?.message || "Impossibile avviare il pagamento.");
      }
      sendJson(res, 200, { url: session.url, orderNumber });
      return;
    }

    if (pathname === "/api/stripe/webhook" && method === "POST") {
      const rawBody = await readRaw(req);
      if (!verifyStripeSignature(rawBody, req.headers["stripe-signature"])) {
        throw new HttpError(400, "Firma Stripe non valida.");
      }
      let event;
      try {
        event = JSON.parse(rawBody.toString("utf8"));
      } catch {
        throw new HttpError(400, "Evento Stripe non valido.");
      }
      if (event.type === "checkout.session.completed" && event.data?.object?.payment_status === "paid") {
        const session = event.data.object;
        const metadata = session.metadata || {};
        const orderNumber = requireText(metadata.order_number, "Numero ordine", 120);
        const existing = db.prepare("SELECT id FROM orders WHERE order_number = ?").get(orderNumber);
        if (!existing) {
          let orderItems = [];
          try {
            const compactItems = JSON.parse(metadata.order_items || "[]");
            orderItems = compactItems.map(compactItem => {
              const product = db.prepare("SELECT id, name, price_cents FROM products WHERE id = ?").get(compactItem.id);
              if (!product) return null;
              return {
                id: product.id,
                name: product.name,
                priceCents: product.price_cents,
                quantity: compactItem.quantity
              };
            }).filter(Boolean);
          } catch {
            orderItems = [];
          }
          const subtotalCents = orderItems.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
          db.prepare("INSERT INTO orders (order_number, customer_name, email, shipping_address, items_json, subtotal_cents, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'Pagato', ?)")
            .run(
              orderNumber,
              requireText(metadata.customer_name, "Nome cliente", 120),
              requireText(metadata.customer_email, "Email cliente", 254),
              requireText(metadata.shipping_address, "Indirizzo cliente", 400),
              JSON.stringify(orderItems),
              subtotalCents,
              new Date().toISOString()
            );
        }
      }
      sendJson(res, 200, { received: true });
      return;
    }

    if (pathname === "/api/orders" && method === "POST") {
      const body = await readJson(req);
      const name = requireText(body.name, "Nome", 120);
      const email = requireText(body.email, "Email", 254);
      const address = requireText(body.address, "Indirizzo", 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Indirizzo email non valido.");
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) throw new HttpError(400, "Il carrello non contiene articoli validi.");

      const orderItems = [];
      let subtotalCents = 0;
      for (const item of body.items) {
        const id = Number(item.id);
        const quantity = Number(item.quantity);
        if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new HttpError(400, "Quantità prodotto non valida.");
        const product = db.prepare("SELECT id, name, price_cents FROM products WHERE id = ?").get(id);
        if (!product) throw new HttpError(400, "Un prodotto del carrello non è più disponibile.");
        orderItems.push({ id: product.id, name: product.name, priceCents: product.price_cents, quantity });
        subtotalCents += product.price_cents * quantity;
      }

      const orderNumber = `ES-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const createdAt = new Date().toISOString();
      db.prepare("INSERT INTO orders (order_number, customer_name, email, shipping_address, items_json, subtotal_cents, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'In attesa', ?)")
        .run(orderNumber, name, email, address, JSON.stringify(orderItems), subtotalCents, createdAt);
      sendJson(res, 201, { orderNumber, status: "In attesa", subtotal: subtotalCents / 100 });
      return;
    }

    if (pathname === "/api/visits" && method === "POST") {
      const body = await readJson(req);
      if (typeof body.visitorId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.visitorId)) {
        throw new HttpError(400, "Sessione visita non valida.");
      }
      const now = Date.now();
      if (body.event === "leave") {
        liveVisitors.delete(body.visitorId);
        sendJson(res, 202, { accepted: true });
        return;
      }
      const activeWindowMs = 30_000;
      for (const [visitorId, visitor] of liveVisitors) {
        if (now - visitor.lastSeen > activeWindowMs) liveVisitors.delete(visitorId);
      }
      const visitor = liveVisitors.get(body.visitorId) || { lastSeen: now, lastPageViewAt: 0 };
      visitor.lastSeen = now;
      if (body.pageView === true && now - visitor.lastPageViewAt > 2_000) {
        db.prepare("UPDATE analytics SET total_page_views = total_page_views + 1 WHERE id = 1").run();
        visitor.lastPageViewAt = now;
      }
      liveVisitors.set(body.visitorId, visitor);
      sendJson(res, 202, { accepted: true });
      return;
    }

    if (pathname === "/api/admin/analytics" && method === "GET") {
      requireAdmin(req);
      const now = Date.now();
      for (const [visitorId, visitor] of liveVisitors) {
        if (now - visitor.lastSeen > 30_000) liveVisitors.delete(visitorId);
      }
      const analytics = db.prepare("SELECT total_page_views AS totalPageViews FROM analytics WHERE id = 1").get();
      sendJson(res, 200, {
        totalPageViews: analytics.totalPageViews,
        activeSessions: liveVisitors.size,
        updatedAt: new Date(now).toISOString()
      });
      return;
    }

    if (pathname === "/api/admin/session" && method === "GET") {
      const session = sessionFor(req);
      sendJson(res, 200, session ? { authenticated: true, csrfToken: session.csrfToken } : { authenticated: false });
      return;
    }

    if (pathname === "/api/admin/login" && method === "POST") {
      const body = await readJson(req);
      const supplied = typeof body.password === "string" ? body.password : "";
      const suppliedHash = crypto.scryptSync(supplied, passwordSalt, 64);
      if (!crypto.timingSafeEqual(passwordHash, suppliedHash)) throw new HttpError(401, "Password non corretta.");
      const token = crypto.randomBytes(32).toString("base64url");
      const csrfToken = crypto.randomBytes(32).toString("base64url");
      sessions.set(token, { csrfToken, expiresAt: Date.now() + SESSION_TTL_MS });
      const cookie = `esports_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${cookieSecure ? "; Secure" : ""}`;
      sendJson(res, 200, { authenticated: true, csrfToken }, { "Set-Cookie": cookie });
      return;
    }

    if (pathname === "/api/admin/logout" && method === "POST") {
      requireAdmin(req);
      const cookieHeader = req.headers.cookie || "";
      const cookie = cookieHeader.split(";").map(item => item.trim()).find(item => item.startsWith("esports_session="));
      if (cookie) sessions.delete(decodeURIComponent(cookie.slice("esports_session=".length)));
      sendJson(res, 200, { ok: true }, { "Set-Cookie": "esports_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
      return;
    }

    if (pathname === "/api/admin/products" && method === "GET") {
      getAdminCollection(req, res, "products");
      return;
    }
    if (pathname === "/api/admin/posts" && method === "GET") {
      getAdminCollection(req, res, "posts");
      return;
    }

    const collectionRoute = pathname.match(/^\/api\/admin\/(products|posts)(?:\/(\d+))?$/);
    if (collectionRoute && ["POST", "PUT", "DELETE"].includes(method)) {
      requireAdmin(req);
      const collection = collectionRoute[1];
      const id = collectionRoute[2] ? Number(collectionRoute[2]) : null;
      if (method === "POST" && id !== null) throw new HttpError(405, "Metodo non consentito.");
      if (method !== "POST" && id === null) throw new HttpError(405, "Metodo non consentito.");
      if (method === "DELETE") {
        const table = collection === "products" ? "products" : "posts";
        const result = db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
        if (result.changes === 0) throw new HttpError(404, "Elemento non trovato.");
        sendJson(res, 200, { ok: true });
        return;
      }
      const body = await readJson(req);
      if (collection === "products") saveProduct(req, res, id, body);
      else savePost(req, res, id, body);
      return;
    }

    if (pathname === "/api/admin/community" && method === "GET") {
      requireAdmin(req);
      const community = db.prepare("SELECT kicker, headline, body, discord_url AS discordUrl FROM community WHERE id = 1").get();
      sendJson(res, 200, community);
      return;
    }
    if (pathname === "/api/admin/community" && method === "PUT") {
      requireAdmin(req);
      const body = await readJson(req);
      const kicker = requireText(body.kicker, "Sottotitolo", 120);
      const headline = requireText(body.headline, "Titolo community", 180);
      const text = requireText(body.body, "Descrizione community", 1200);
      const discordUrl = requireText(body.discordUrl, "Link Discord", 300);
      let parsedDiscord;
      try {
        parsedDiscord = new URL(discordUrl);
      } catch {
        throw new HttpError(400, "Link Discord non valido.");
      }
      if (parsedDiscord.protocol !== "https:" || !["discord.gg", "discord.com"].includes(parsedDiscord.hostname)) {
        throw new HttpError(400, "Il link deve puntare a discord.gg o discord.com.");
      }
      db.prepare("UPDATE community SET kicker = ?, headline = ?, body = ?, discord_url = ? WHERE id = 1")
        .run(kicker, headline, text, discordUrl);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === "/api/admin/monitoring" && method === "GET") {
      requireAdmin(req);
      const state = db.prepare("SELECT columns_json AS columns, rows_json AS rows, updated_at AS updatedAt FROM monitoring WHERE id = 1").get();
      sendJson(res, 200, {
        columns: JSON.parse(state.columns),
        rows: JSON.parse(state.rows),
        updatedAt: state.updatedAt
      });
      return;
    }
    if (pathname === "/api/admin/monitoring" && method === "PUT") {
      requireAdmin(req);
      const state = monitoringInput(await readJson(req));
      const updatedAt = new Date().toISOString();
      db.prepare("UPDATE monitoring SET columns_json = ?, rows_json = ?, updated_at = ? WHERE id = 1")
        .run(JSON.stringify(state.columns), JSON.stringify(state.rows), updatedAt);
      sendJson(res, 200, { ok: true, updatedAt });
      return;
    }

    if (pathname === "/api/admin/orders" && method === "GET") {
      requireAdmin(req);
      const orders = db.prepare("SELECT * FROM orders ORDER BY id DESC").all().map(order => ({
        id: order.id,
        orderNumber: order.order_number,
        name: order.customer_name,
        email: order.email,
        address: order.shipping_address,
        items: JSON.parse(order.items_json),
        subtotal: order.subtotal_cents / 100,
        status: order.status,
        createdAt: order.created_at
      }));
      sendJson(res, 200, orders);
      return;
    }
    const orderRoute = pathname.match(/^\/api\/admin\/orders\/(\d+)$/);
    if (orderRoute && method === "PATCH") {
      requireAdmin(req);
      const body = await readJson(req);
      const allowedStatuses = ["In attesa", "Pagato", "In preparazione", "Spedito", "Annullato"];
      if (!allowedStatuses.includes(body.status)) throw new HttpError(400, "Stato ordine non valido.");
      const result = db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(body.status, Number(orderRoute[1]));
      if (result.changes === 0) throw new HttpError(404, "Ordine non trovato.");
      sendJson(res, 200, { ok: true });
      return;
    }

    throw new HttpError(404, "Risorsa non trovata.");
  }

  const server = http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname.startsWith("/api/")) {
        await handleApi(req, res, url);
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "Metodo non consentito.");
      const fileEntry = allowedFiles.get(url.pathname);
      if (!fileEntry) throw new HttpError(404, "Pagina non trovata.");
      const [filename, contentType] = fileEntry;
      const filePath = path.join(ROOT, filename);
      const content = await fs.promises.readFile(filePath);
      res.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": "no-cache"
      });
      res.end(req.method === "HEAD" ? undefined : content);
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message });
        return;
      }
      console.error("Richiesta fallita:", error.message);
      sendJson(res, 500, { error: "Errore interno del server." });
    }
  });

  server.on("close", () => db.close());
  return server;
}

if (require.main === module) {
  const host = process.env.HOST || "127.0.0.1";
  const port = Number(process.env.PORT || 8000);
  try {
    const server = createAppServer();
    server.listen(port, host, () => {
      console.log(`ESPORTS SRLS disponibile su http://${host}:${port}`);
      console.log(`Pannello amministratore: http://${host}:${port}/admin`);
      console.log("Il server locale non è pubblicato su Internet.");
    });
    const shutdown = () => server.close(() => process.exit(0));
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { createAppServer };
