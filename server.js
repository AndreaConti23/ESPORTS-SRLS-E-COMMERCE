const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const nodemailer = require("nodemailer");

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
    CREATE TABLE IF NOT EXISTS store_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      shipping_fee_cents INTEGER NOT NULL DEFAULT 0,
      free_shipping_threshold_cents INTEGER NOT NULL DEFAULT 0,
      promo_banner_enabled INTEGER NOT NULL DEFAULT 0,
      promo_banner_text TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      seo_title TEXT NOT NULL DEFAULT 'ESPORTS SRLS — Gear da competizione',
      seo_description TEXT NOT NULL DEFAULT 'Gear e abbigliamento e-sports per portare il tuo game al livello successivo.'
    );
    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'fixed')),
      discount_value INTEGER NOT NULL,
      minimum_subtotal_cents INTEGER NOT NULL DEFAULT 0,
      usage_limit INTEGER NOT NULL DEFAULT 0,
      used_count INTEGER NOT NULL DEFAULT 0,
      reserved_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      stripe_coupon_id TEXT
    );
    CREATE TABLE IF NOT EXISTS checkout_reservations (
      order_number TEXT PRIMARY KEY,
      stripe_session_id TEXT,
      items_json TEXT NOT NULL,
      coupon_id INTEGER,
      coupon_code TEXT NOT NULL DEFAULT '',
      subtotal_cents INTEGER NOT NULL,
      shipping_cents INTEGER NOT NULL DEFAULT 0,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS order_email_notifications (
      order_number TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'sent')),
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT NOT NULL,
      sent_at TEXT
    );
    CREATE TABLE IF NOT EXISTS order_tracking_email_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      tracking_carrier TEXT NOT NULL,
      tracking_number TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'sent')),
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT NOT NULL,
      sent_at TEXT,
      UNIQUE(order_id, tracking_carrier, tracking_number)
    );
  `);

  const ensureColumn = (table, column, definition) => {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.some(item => item.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };
  ensureColumn("products", "stock_quantity", "INTEGER NOT NULL DEFAULT -1");
  ensureColumn("products", "low_stock_threshold", "INTEGER NOT NULL DEFAULT 5");
  ensureColumn("posts", "seo_title", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("posts", "seo_description", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("orders", "shipping_cents", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("orders", "discount_cents", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("orders", "coupon_code", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("orders", "tracking_carrier", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("orders", "tracking_number", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("orders", "paid_at", "TEXT");
  db.prepare("UPDATE orders SET paid_at = created_at WHERE paid_at IS NULL AND status IN ('Pagato', 'In preparazione', 'Spedito')").run();
  db.prepare("INSERT OR IGNORE INTO store_settings (id, free_shipping_threshold_cents, promo_banner_enabled, promo_banner_text) VALUES (1, 9900, 1, ?)")
    .run("Spedizione gratuita da 99€ · Gear pronto per il prossimo match");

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
    alt: row.alt_text,
    stockQuantity: row.stock_quantity >= 0 ? row.stock_quantity : null,
    lowStockThreshold: row.low_stock_threshold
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
    published: Boolean(row.published),
    seoTitle: row.seo_title || row.title,
    seoDescription: row.seo_description || row.summary,
    url: `/blog/${row.id}/${slugify(row.title)}`
  };
}

function slugify(value) {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100) || "articolo";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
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

function validDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function createAppServer(options = {}) {
  const smtpHost = process.env.SMTP_HOST;
  const smtpUser = process.env.SMTP_USER;
  const smtpPassword = process.env.SMTP_PASSWORD;
  const smtpConfigured = Boolean(smtpHost && smtpUser && smtpPassword);
  if ((smtpUser || smtpPassword) && !smtpConfigured) {
    throw new Error("Configura SMTP_HOST, SMTP_USER e SMTP_PASSWORD insieme per le notifiche ordine.");
  }
  const smtpPort = Number(process.env.SMTP_PORT || 465);
  if (smtpConfigured && (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535)) {
    throw new Error("SMTP_PORT deve essere un numero di porta valido.");
  }
  const emailTransporter = smtpConfigured
    ? nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: process.env.SMTP_SECURE !== "false",
      auth: { user: smtpUser, pass: smtpPassword },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000
    })
    : null;
  const sendOrderEmail = options.sendOrderEmail || (emailTransporter
    ? order => emailTransporter.sendMail({
      from: process.env.SMTP_FROM || smtpUser,
      to: process.env.ORDER_NOTIFICATION_EMAIL || "esportsrls@legalmail.it",
      subject: `Nuovo ordine ${order.orderNumber} - ESPORTS SRLS`,
      text: [
        `È arrivato un nuovo ordine pagato: ${order.orderNumber}`,
        `Cliente: ${order.customerName}`,
        `Email: ${order.email}`,
        `Indirizzo: ${order.shippingAddress}`,
        `Articoli: ${order.items.map(item => `${item.name} x${item.quantity}`).join(", ")}`,
        `Totale: €${(order.totalCents / 100).toFixed(2)}`
      ].join("\n"),
      html: `<h1>Nuovo ordine pagato</h1><p><strong>Ordine:</strong> ${escapeHtml(order.orderNumber)}</p><p><strong>Cliente:</strong> ${escapeHtml(order.customerName)}</p><p><strong>Email:</strong> ${escapeHtml(order.email)}</p><p><strong>Indirizzo:</strong> ${escapeHtml(order.shippingAddress)}</p><ul>${order.items.map(item => `<li>${escapeHtml(item.name)} × ${item.quantity} — €${(item.priceCents / 100).toFixed(2)}</li>`).join("")}</ul><p><strong>Totale:</strong> €${(order.totalCents / 100).toFixed(2)}</p>`
    })
    : null);
  const sendTrackingEmail = options.sendTrackingEmail || (emailTransporter
    ? order => emailTransporter.sendMail({
      from: process.env.SMTP_FROM || smtpUser,
      to: order.email,
      subject: `Il tuo ordine ${order.orderNumber} è stato spedito`,
      text: [
        `Ciao ${order.customerName},`,
        `il tuo ordine ${order.orderNumber} è stato affidato al corriere.`,
        `Corriere: ${order.trackingCarrier}`,
        `Codice di tracciamento: ${order.trackingNumber}`,
        "Puoi usare il codice sul sito o nell'app del corriere per seguire la spedizione.",
        "ESPORTS SRLS"
      ].join("\n"),
      html: `<p>Ciao ${escapeHtml(order.customerName)},</p><p>il tuo ordine <strong>${escapeHtml(order.orderNumber)}</strong> è stato affidato al corriere.</p><p><strong>Corriere:</strong> ${escapeHtml(order.trackingCarrier)}<br><strong>Codice di tracciamento:</strong> ${escapeHtml(order.trackingNumber)}</p><p>Puoi usare il codice sul sito o nell'app del corriere per seguire la spedizione.</p><p>ESPORTS SRLS</p>`
    })
    : null);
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
  const sendingOrderNotifications = new Set();
  const sendingTrackingNotifications = new Set();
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
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Dati prodotto non validi.");
    const price = Number(value.price);
    if (!Number.isFinite(price) || price < 0 || price > 100000) throw new HttpError(400, "Prezzo non valido.");
    if (!validImageUrl(value.image)) throw new HttpError(400, "Inserisci un URL immagine http o https valido.");
    const stockQuantity = value.stockQuantity === "" || value.stockQuantity === null || value.stockQuantity === undefined
      ? -1
      : Number(value.stockQuantity);
    const lowStockThreshold = value.lowStockThreshold === "" || value.lowStockThreshold === null || value.lowStockThreshold === undefined
      ? 5
      : Number(value.lowStockThreshold);
    if (!Number.isInteger(stockQuantity) || stockQuantity < -1 || stockQuantity > 1000000) {
      throw new HttpError(400, "La quantità a magazzino deve essere un numero intero non negativo o vuoto.");
    }
    if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0 || lowStockThreshold > 1000000) {
      throw new HttpError(400, "La soglia scorte deve essere un numero intero non negativo.");
    }
    return {
      name: requireText(value.name, "Nome prodotto", 120),
      detail: requireText(value.detail, "Dettaglio prodotto", 200),
      category: requireText(value.category, "Categoria", 60),
      priceCents: Math.round(price * 100),
      tag: typeof value.tag === "string" ? value.tag.trim().slice(0, 60) : "",
      image: value.image,
      alt: requireText(value.alt, "Testo alternativo", 200),
      stockQuantity,
      lowStockThreshold
    };
  }

  function postInput(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Dati articolo non validi.");
    const image = requireText(value.image, "URL immagine", 2000);
    if (!validImageUrl(image)) throw new HttpError(400, "Inserisci un URL immagine http o https valido.");
    const date = requireText(value.date, "Data", 10);
    if (!validDateOnly(date)) {
      throw new HttpError(400, "La data deve essere nel formato AAAA-MM-GG.");
    }
    return {
      title: requireText(value.title, "Titolo", 180),
      category: requireText(value.category, "Categoria", 60),
      summary: requireText(value.summary, "Sommario", 500),
      body: requireText(value.body, "Testo articolo", 12000),
      image,
      date,
      published: value.published === true,
      seoTitle: typeof value.seoTitle === "string" ? value.seoTitle.trim().slice(0, 180) : "",
      seoDescription: typeof value.seoDescription === "string" ? value.seoDescription.trim().slice(0, 300) : ""
    };
  }

  function settingsInput(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new HttpError(400, "Impostazioni del negozio non valide.");
    }
    const toCents = (input, label, max) => {
      const amount = Number(input);
      if (!Number.isFinite(amount) || amount < 0 || amount > max) throw new HttpError(400, `${label} non valido.`);
      return Math.round(amount * 100);
    };
    const contactEmail = typeof value.contactEmail === "string" ? value.contactEmail.trim() : "";
    if (contactEmail.length > 254 || (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))) {
      throw new HttpError(400, "Email di contatto non valida.");
    }
    const contactPhone = typeof value.contactPhone === "string" ? value.contactPhone.trim() : "";
    if (contactPhone.length > 40) throw new HttpError(400, "Numero di telefono troppo lungo.");
    const promoBannerText = typeof value.promoBannerText === "string" ? value.promoBannerText.trim() : "";
    if (promoBannerText.length > 180) throw new HttpError(400, "Il banner può contenere al massimo 180 caratteri.");
    const seoTitle = requireText(value.seoTitle, "Titolo SEO del negozio", 180);
    const seoDescription = requireText(value.seoDescription, "Descrizione SEO del negozio", 300);
    return {
      shippingFeeCents: toCents(value.shippingFee, "Costo di spedizione", 500),
      freeShippingThresholdCents: toCents(value.freeShippingThreshold, "Soglia di spedizione gratuita", 100000),
      promoBannerEnabled: value.promoBannerEnabled === true,
      promoBannerText,
      contactEmail,
      contactPhone,
      seoTitle,
      seoDescription
    };
  }

  function couponInput(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new HttpError(400, "Dati del codice sconto non validi.");
    }
    const code = requireText(value.code, "Codice sconto", 30).toUpperCase();
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new HttpError(400, "Usa 3-30 caratteri: lettere, numeri, trattini o underscore.");
    const discountType = value.discountType;
    if (!["percent", "fixed"].includes(discountType)) throw new HttpError(400, "Tipo di sconto non valido.");
    const discountValue = Number(value.discountValue);
    if (!Number.isFinite(discountValue) || discountValue <= 0 ||
      (discountType === "percent" && (!Number.isInteger(discountValue) || discountValue > 100)) ||
      (discountType === "fixed" && discountValue > 100000)) {
      throw new HttpError(400, "Valore dello sconto non valido.");
    }
    if (discountType === "fixed" && Math.round(discountValue * 100) < 1) throw new HttpError(400, "Lo sconto deve essere almeno 0,01 €.");
    const minimumSubtotal = Number(value.minimumSubtotal || 0);
    const usageLimit = Number(value.usageLimit || 0);
    if (!Number.isFinite(minimumSubtotal) || minimumSubtotal < 0 || minimumSubtotal > 100000 ||
      !Number.isInteger(usageLimit) || usageLimit < 0 || usageLimit > 1000000) {
      throw new HttpError(400, "Soglia minima o limite utilizzi non valido.");
    }
    const expiresAt = value.expiresAt === "" || value.expiresAt === null || value.expiresAt === undefined
      ? ""
      : requireText(value.expiresAt, "Scadenza", 10);
    if (expiresAt && !validDateOnly(expiresAt)) {
      throw new HttpError(400, "La scadenza deve essere nel formato AAAA-MM-GG.");
    }
    return {
      code,
      discountType,
      discountValue: discountType === "fixed" ? Math.round(discountValue * 100) : Math.round(discountValue),
      minimumSubtotalCents: Math.round(minimumSubtotal * 100),
      usageLimit,
      expiresAt,
      active: value.active !== false
    };
  }

  function publicStoreSettings(row) {
    return {
      shippingFee: row.shipping_fee_cents / 100,
      freeShippingThreshold: row.free_shipping_threshold_cents / 100,
      promoBannerEnabled: Boolean(row.promo_banner_enabled),
      promoBannerText: row.promo_banner_text,
      contactEmail: row.contact_email,
      contactPhone: row.contact_phone,
      seoTitle: row.seo_title,
      seoDescription: row.seo_description
    };
  }

  function adminCoupon(row) {
    return {
      id: row.id,
      code: row.code,
      discountType: row.discount_type,
      discountValue: row.discount_type === "fixed" ? row.discount_value / 100 : row.discount_value,
      minimumSubtotal: row.minimum_subtotal_cents / 100,
      usageLimit: row.usage_limit,
      usedCount: row.used_count,
      reservedCount: row.reserved_count,
      expiresAt: row.expires_at,
      active: Boolean(row.active)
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
      const result = db.prepare("INSERT INTO products (name, detail, category, price_cents, tag, image_url, alt_text, stock_quantity, low_stock_threshold) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(product.name, product.detail, product.category, product.priceCents, product.tag, product.image, product.alt, product.stockQuantity, product.lowStockThreshold);
      sendJson(res, 201, { id: Number(result.lastInsertRowid) });
      return;
    }
    const result = db.prepare("UPDATE products SET name = ?, detail = ?, category = ?, price_cents = ?, tag = ?, image_url = ?, alt_text = ?, stock_quantity = ?, low_stock_threshold = ? WHERE id = ?")
      .run(product.name, product.detail, product.category, product.priceCents, product.tag, product.image, product.alt, product.stockQuantity, product.lowStockThreshold, id);
    if (result.changes === 0) throw new HttpError(404, "Prodotto non trovato.");
    sendJson(res, 200, { ok: true });
  }

  function savePost(req, res, id, body) {
    requireAdmin(req);
    const post = postInput(body);
    if (id === null) {
      const result = db.prepare("INSERT INTO posts (title, category, summary, body, image_url, published_at, published, seo_title, seo_description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(post.title, post.category, post.summary, post.body, post.image, post.date, Number(post.published), post.seoTitle, post.seoDescription);
      sendJson(res, 201, { id: Number(result.lastInsertRowid) });
      return;
    }
    const result = db.prepare("UPDATE posts SET title = ?, category = ?, summary = ?, body = ?, image_url = ?, published_at = ?, published = ?, seo_title = ?, seo_description = ? WHERE id = ?")
      .run(post.title, post.category, post.summary, post.body, post.image, post.date, Number(post.published), post.seoTitle, post.seoDescription, id);
    if (result.changes === 0) throw new HttpError(404, "Articolo non trovato.");
    sendJson(res, 200, { ok: true });
  }

  function runTransaction(callback) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = callback();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  async function sendPendingOrderNotification(orderNumber, force = false) {
      if (!sendOrderEmail || sendingOrderNotifications.has(orderNumber)) return;
      const notification = db.prepare("SELECT * FROM order_email_notifications WHERE order_number = ? AND status = 'pending'").get(orderNumber);
      if (!notification || (!force && notification.next_attempt_at > new Date().toISOString())) return;
      const order = db.prepare("SELECT * FROM orders WHERE order_number = ?").get(orderNumber);
      if (!order) return;
      sendingOrderNotifications.add(orderNumber);
      try {
        await sendOrderEmail({
          orderNumber: order.order_number,
          customerName: order.customer_name,
          email: order.email,
          shippingAddress: order.shipping_address,
          items: JSON.parse(order.items_json),
          totalCents: order.subtotal_cents + order.shipping_cents - order.discount_cents
        });
        db.prepare("UPDATE order_email_notifications SET status = 'sent', sent_at = ? WHERE order_number = ? AND status = 'pending'")
          .run(new Date().toISOString(), orderNumber);
      } catch (error) {
        const attempts = notification.attempts + 1;
        const retryDelayMs = Math.min(60_000 * (2 ** Math.min(attempts - 1, 6)), 60 * 60 * 1000);
        const nextAttemptAt = new Date(Date.now() + retryDelayMs).toISOString();
        db.prepare("UPDATE order_email_notifications SET attempts = ?, next_attempt_at = ? WHERE order_number = ? AND status = 'pending'")
          .run(attempts, nextAttemptAt, orderNumber);
        console.error(`Invio notifica email per l'ordine ${orderNumber} fallito:`, error.message);
      } finally {
        sendingOrderNotifications.delete(orderNumber);
      }
    }

  async function retryPendingOrderNotifications() {
    const now = new Date().toISOString();
    if (sendOrderEmail) {
      const pendingOrders = db.prepare("SELECT order_number FROM order_email_notifications WHERE status = 'pending' AND next_attempt_at <= ?")
        .all(now);
      for (const notification of pendingOrders) {
        await sendPendingOrderNotification(notification.order_number);
      }
    }
    if (sendTrackingEmail) {
      const pendingTracking = db.prepare("SELECT id FROM order_tracking_email_notifications WHERE status = 'pending' AND next_attempt_at <= ?")
        .all(now);
      for (const notification of pendingTracking) {
        await sendPendingTrackingNotification(notification.id);
      }
    }
  }

  async function sendPendingTrackingNotification(notificationId, force = false) {
    if (!sendTrackingEmail || sendingTrackingNotifications.has(notificationId)) return;
    const notification = db.prepare("SELECT * FROM order_tracking_email_notifications WHERE id = ? AND status = 'pending'").get(notificationId);
    if (!notification || (!force && notification.next_attempt_at > new Date().toISOString())) return;
    const order = db.prepare("SELECT order_number, customer_name, email FROM orders WHERE id = ?").get(notification.order_id);
    if (!order) return;
    sendingTrackingNotifications.add(notificationId);
    try {
      await sendTrackingEmail({
        orderNumber: order.order_number,
        customerName: order.customer_name,
        email: order.email,
        trackingCarrier: notification.tracking_carrier,
        trackingNumber: notification.tracking_number
      });
      db.prepare("UPDATE order_tracking_email_notifications SET status = 'sent', sent_at = ? WHERE id = ? AND status = 'pending'")
        .run(new Date().toISOString(), notificationId);
    } catch (error) {
      const attempts = notification.attempts + 1;
      const retryDelayMs = Math.min(60_000 * (2 ** Math.min(attempts - 1, 6)), 60 * 60 * 1000);
      const nextAttemptAt = new Date(Date.now() + retryDelayMs).toISOString();
      db.prepare("UPDATE order_tracking_email_notifications SET attempts = ?, next_attempt_at = ? WHERE id = ? AND status = 'pending'")
        .run(attempts, nextAttemptAt, notificationId);
      console.error(`Invio email tracking per l'ordine ${order.order_number} fallito:`, error.message);
    } finally {
      sendingTrackingNotifications.delete(notificationId);
    }
  }

  function releaseReservation(orderNumber) {
    return runTransaction(() => {
      const reservation = db.prepare("SELECT * FROM checkout_reservations WHERE order_number = ? AND status = 'pending'").get(orderNumber);
      if (!reservation) return false;
      for (const item of JSON.parse(reservation.items_json)) {
        db.prepare("UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ? AND stock_quantity >= 0")
          .run(item.quantity, item.id);
      }
      if (reservation.coupon_id !== null) {
        db.prepare("UPDATE coupons SET reserved_count = MAX(0, reserved_count - 1) WHERE id = ?").run(reservation.coupon_id);
      }
      db.prepare("UPDATE checkout_reservations SET status = 'released' WHERE order_number = ?").run(orderNumber);
      return true;
    });
  }

  function releaseExpiredReservations() {
    const expired = db.prepare("SELECT order_number FROM checkout_reservations WHERE status = 'pending' AND expires_at <= ?")
      .all(new Date().toISOString());
    for (const reservation of expired) releaseReservation(reservation.order_number);
  }

  async function ensureStripeCoupon(coupon, secretKey) {
    if (coupon.stripe_coupon_id) return coupon.stripe_coupon_id;
    const stripeCouponId = `esports_${crypto.randomBytes(12).toString("hex")}`;
    const params = new URLSearchParams({ id: stripeCouponId, duration: "once" });
    if (coupon.discount_type === "percent") {
      params.set("percent_off", String(coupon.discount_value));
    } else {
      params.set("amount_off", String(coupon.discount_value));
      params.set("currency", "eur");
    }
    if (coupon.usage_limit > 0) params.set("max_redemptions", String(coupon.usage_limit));
    if (coupon.expires_at) {
      params.set("redeem_by", String(Math.floor(new Date(`${coupon.expires_at}T23:59:59Z`).getTime() / 1000)));
    }
    const response = await fetch(`${STRIPE_API_URL}/coupons`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params
    });
    const result = await response.json();
    if (!response.ok || !result.id) throw new HttpError(502, result.error?.message || "Impossibile creare lo sconto su Stripe.");
    db.prepare("UPDATE coupons SET stripe_coupon_id = ? WHERE id = ? AND stripe_coupon_id IS NULL")
      .run(result.id, coupon.id);
    return db.prepare("SELECT stripe_coupon_id FROM coupons WHERE id = ?").get(coupon.id).stripe_coupon_id;
  }

  async function handleApi(req, res, url) {
    const pathname = url.pathname;
    const method = req.method;

    if (pathname === "/api/public" && method === "GET") {
      const products = db.prepare("SELECT * FROM products ORDER BY id").all().map(publicProduct);
      const posts = db.prepare("SELECT * FROM posts WHERE published = 1 ORDER BY published_at DESC, id DESC").all().map(publicPost);
      const community = db.prepare("SELECT kicker, headline, body, discord_url AS discordUrl FROM community WHERE id = 1").get();
      const settings = publicStoreSettings(db.prepare("SELECT * FROM store_settings WHERE id = 1").get());
      sendJson(res, 200, { products, posts, community, settings });
      return;
    }

    if (pathname === "/api/checkout" && method === "POST") {
      const secretKey = process.env.STRIPE_SECRET_KEY;
      if (!secretKey) throw new HttpError(503, "Pagamenti non configurati sul server.");
      releaseExpiredReservations();
      const body = await readJson(req);
      const name = requireText(body.name, "Nome", 120);
      const email = requireText(body.email, "Email", 254);
      const address = requireText(body.address, "Indirizzo", 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Indirizzo email non valido.");
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) throw new HttpError(400, "Il carrello non contiene articoli validi.");

      const orderItems = [];
      let subtotalCents = 0;
      for (const item of body.items) {
        const id = Number(item.id);
        const quantity = Number(item.quantity);
        if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new HttpError(400, "Quantità prodotto non valida.");
        const product = db.prepare("SELECT id, name, price_cents, stock_quantity FROM products WHERE id = ?").get(id);
        if (!product) throw new HttpError(400, "Un prodotto del carrello non è più disponibile.");
        if (product.stock_quantity >= 0 && product.stock_quantity < quantity) {
          throw new HttpError(409, `Scorte insufficienti per ${product.name}.`);
        }
        orderItems.push({ id: product.id, name: product.name, priceCents: product.price_cents, quantity });
        subtotalCents += product.price_cents * quantity;
      }

      const settings = db.prepare("SELECT shipping_fee_cents, free_shipping_threshold_cents FROM store_settings WHERE id = 1").get();
      const shippingCents = settings.free_shipping_threshold_cents > 0 && subtotalCents >= settings.free_shipping_threshold_cents
        ? 0
        : settings.shipping_fee_cents;
      const totalBeforeDiscount = subtotalCents + shippingCents;
      const couponCode = typeof body.couponCode === "string" ? body.couponCode.trim().toUpperCase() : "";
      let coupon = null;
      let discountCents = 0;
      let stripeCouponId = "";
      if (couponCode) {
        coupon = db.prepare("SELECT * FROM coupons WHERE code = ?").get(couponCode);
        if (!coupon || !coupon.active) throw new HttpError(400, "Codice sconto non valido o non attivo.");
        const todayDate = new Date().toISOString().slice(0, 10);
        if (coupon.expires_at && coupon.expires_at < todayDate) throw new HttpError(400, "Il codice sconto è scaduto.");
        if (subtotalCents < coupon.minimum_subtotal_cents) throw new HttpError(400, "L'ordine non raggiunge la spesa minima per questo codice.");
        if (coupon.usage_limit > 0 && coupon.used_count + coupon.reserved_count >= coupon.usage_limit) {
          throw new HttpError(400, "Il codice sconto ha raggiunto il limite di utilizzi.");
        }
        discountCents = coupon.discount_type === "percent"
          ? Math.floor(totalBeforeDiscount * coupon.discount_value / 100)
          : Math.min(coupon.discount_value, totalBeforeDiscount);
        stripeCouponId = await ensureStripeCoupon(coupon, secretKey);
      }

      const orderNumber = `ES-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const siteUrl = (process.env.SITE_URL || `http://${req.headers.host || "127.0.0.1:8000"}`).replace(/\/$/, "");
      const expiresAt = Math.floor(Date.now() / 1000) + 35 * 60;
      const createdAt = new Date().toISOString();
      runTransaction(() => {
        for (const item of orderItems) {
          const current = db.prepare("SELECT stock_quantity FROM products WHERE id = ?").get(item.id);
          if (!current) throw new HttpError(409, "Un prodotto del carrello non è più disponibile.");
          if (current.stock_quantity >= 0) {
            const reserved = db.prepare("UPDATE products SET stock_quantity = stock_quantity - ? WHERE id = ? AND stock_quantity >= ?")
              .run(item.quantity, item.id, item.quantity);
            if (reserved.changes === 0) throw new HttpError(409, "Scorte insufficienti: aggiorna il carrello e riprova.");
          }
        }
        if (coupon) {
          const reserved = db.prepare("UPDATE coupons SET reserved_count = reserved_count + 1 WHERE id = ? AND active = 1 AND (expires_at = '' OR expires_at >= ?) AND (usage_limit = 0 OR used_count + reserved_count < usage_limit)")
            .run(coupon.id, new Date().toISOString().slice(0, 10));
          if (reserved.changes === 0) throw new HttpError(409, "Il codice sconto non è più disponibile.");
        }
        db.prepare("INSERT INTO checkout_reservations (order_number, items_json, coupon_id, coupon_code, subtotal_cents, shipping_cents, discount_cents, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .run(orderNumber, JSON.stringify(orderItems), coupon ? coupon.id : null, couponCode, subtotalCents, shippingCents, discountCents, new Date(expiresAt * 1000).toISOString(), createdAt);
      });
      const params = new URLSearchParams();
      params.set("mode", "payment");
      params.set("customer_email", email);
      params.set("success_url", `${siteUrl}/?payment=success&session_id={CHECKOUT_SESSION_ID}`);
      params.set("cancel_url", `${siteUrl}/?payment=cancelled`);
      params.set("billing_address_collection", "auto");
      params.set("expires_at", String(expiresAt));
      params.set("metadata[order_number]", orderNumber);
      params.set("metadata[customer_name]", name);
      params.set("metadata[customer_email]", email);
      params.set("metadata[shipping_address]", address);
      params.set("metadata[order_items]", JSON.stringify(orderItems.map(item => ({ id: item.id, quantity: item.quantity }))));
      orderItems.forEach((item, index) => {
        params.set(`line_items[${index}][quantity]`, String(item.quantity));
        params.set(`line_items[${index}][price_data][currency]`, "eur");
        params.set(`line_items[${index}][price_data][unit_amount]`, String(item.priceCents));
        params.set(`line_items[${index}][price_data][product_data][name]`, item.name);
      });

      if (shippingCents > 0) {
        const index = orderItems.length;
        params.set(`line_items[${index}][quantity]`, "1");
        params.set(`line_items[${index}][price_data][currency]`, "eur");
        params.set(`line_items[${index}][price_data][unit_amount]`, String(shippingCents));
        params.set(`line_items[${index}][price_data][product_data][name]`, "Spedizione");
      }
      if (stripeCouponId) params.set("discounts[0][coupon]", stripeCouponId);

      let stripeResponse;
      let session;
      try {
        stripeResponse = await fetch(`${STRIPE_API_URL}/checkout/sessions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${secretKey}`,
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: params
        });
        session = await stripeResponse.json();
      } catch (error) {
        releaseReservation(orderNumber);
        throw error;
      }
      if (!stripeResponse.ok || !session.url || !session.id) {
        releaseReservation(orderNumber);
        throw new HttpError(502, session.error?.message || "Impossibile avviare il pagamento.");
      }
      db.prepare("UPDATE checkout_reservations SET stripe_session_id = ? WHERE order_number = ?")
        .run(session.id, orderNumber);
      sendJson(res, 200, { url: session.url, orderNumber, shipping: shippingCents / 100, discount: discountCents / 100 });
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
        const reservation = db.prepare("SELECT * FROM checkout_reservations WHERE order_number = ? AND status = 'pending'").get(orderNumber);
        if (!existing && reservation) {
          const orderItems = JSON.parse(reservation.items_json);
          const paidAt = new Date().toISOString();
          runTransaction(() => {
            db.prepare("INSERT INTO orders (order_number, customer_name, email, shipping_address, items_json, subtotal_cents, shipping_cents, discount_cents, coupon_code, status, created_at, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pagato', ?, ?)")
              .run(
                orderNumber,
                requireText(metadata.customer_name, "Nome cliente", 120),
                requireText(metadata.customer_email, "Email cliente", 254),
                requireText(metadata.shipping_address, "Indirizzo cliente", 400),
                reservation.items_json,
                reservation.subtotal_cents,
                reservation.shipping_cents,
                reservation.discount_cents,
                reservation.coupon_code,
                reservation.created_at,
                paidAt
              );
            if (reservation.coupon_id !== null) {
              db.prepare("UPDATE coupons SET reserved_count = MAX(0, reserved_count - 1), used_count = used_count + 1 WHERE id = ?")
                .run(reservation.coupon_id);
            }
            db.prepare("UPDATE checkout_reservations SET status = 'paid' WHERE order_number = ?").run(orderNumber);
            db.prepare("INSERT OR IGNORE INTO order_email_notifications (order_number, next_attempt_at) VALUES (?, ?)")
              .run(orderNumber, new Date().toISOString());
          });
        } else if (!existing) {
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
          runTransaction(() => {
            const paidAt = new Date().toISOString();
            db.prepare("INSERT INTO orders (order_number, customer_name, email, shipping_address, items_json, subtotal_cents, status, created_at, paid_at) VALUES (?, ?, ?, ?, ?, ?, 'Pagato', ?, ?)")
              .run(
                orderNumber,
                requireText(metadata.customer_name, "Nome cliente", 120),
                requireText(metadata.customer_email, "Email cliente", 254),
                requireText(metadata.shipping_address, "Indirizzo cliente", 400),
                JSON.stringify(orderItems),
                subtotalCents,
                paidAt,
                paidAt
              );
            db.prepare("INSERT OR IGNORE INTO order_email_notifications (order_number, next_attempt_at) VALUES (?, ?)")
              .run(orderNumber, new Date().toISOString());
          });
        }
        db.prepare("INSERT OR IGNORE INTO order_email_notifications (order_number, next_attempt_at) VALUES (?, ?)")
          .run(orderNumber, new Date().toISOString());
        if (sendOrderEmail) {
          setImmediate(() => sendPendingOrderNotification(orderNumber, true).catch(error => {
            console.error(`Errore nella notifica email per l'ordine ${orderNumber}:`, error.message);
          }));
        } else {
          console.warn(`Notifica email per l'ordine ${orderNumber} in coda: configurazione SMTP assente.`);
        }
      }
      if (event.type === "checkout.session.expired") {
        const session = event.data?.object;
        const orderNumber = session?.metadata?.order_number;
        if (typeof orderNumber === "string") releaseReservation(orderNumber);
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

    if (pathname === "/api/admin/settings" && method === "GET") {
      requireAdmin(req);
      sendJson(res, 200, publicStoreSettings(db.prepare("SELECT * FROM store_settings WHERE id = 1").get()));
      return;
    }
    if (pathname === "/api/admin/settings" && method === "PUT") {
      requireAdmin(req);
      const settings = settingsInput(await readJson(req));
      db.prepare("UPDATE store_settings SET shipping_fee_cents = ?, free_shipping_threshold_cents = ?, promo_banner_enabled = ?, promo_banner_text = ?, contact_email = ?, contact_phone = ?, seo_title = ?, seo_description = ? WHERE id = 1")
        .run(settings.shippingFeeCents, settings.freeShippingThresholdCents, Number(settings.promoBannerEnabled), settings.promoBannerText, settings.contactEmail, settings.contactPhone, settings.seoTitle, settings.seoDescription);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === "/api/admin/coupons" && method === "GET") {
      requireAdmin(req);
      const coupons = db.prepare("SELECT * FROM coupons ORDER BY id DESC").all().map(adminCoupon);
      sendJson(res, 200, coupons);
      return;
    }
    if (pathname === "/api/admin/coupons" && method === "POST") {
      requireAdmin(req);
      const coupon = couponInput(await readJson(req));
      if (db.prepare("SELECT id FROM coupons WHERE code = ?").get(coupon.code)) throw new HttpError(409, "Esiste già un codice con questo nome.");
      const result = db.prepare("INSERT INTO coupons (code, discount_type, discount_value, minimum_subtotal_cents, usage_limit, expires_at, active) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(coupon.code, coupon.discountType, coupon.discountValue, coupon.minimumSubtotalCents, coupon.usageLimit, coupon.expiresAt, Number(coupon.active));
      sendJson(res, 201, { id: Number(result.lastInsertRowid) });
      return;
    }
    const couponRoute = pathname.match(/^\/api\/admin\/coupons\/(\d+)$/);
    if (couponRoute && ["PUT", "DELETE"].includes(method)) {
      requireAdmin(req);
      const id = Number(couponRoute[1]);
      const existing = db.prepare("SELECT * FROM coupons WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Codice sconto non trovato.");
      if (method === "DELETE") {
        if (existing.reserved_count > 0) throw new HttpError(409, "Non puoi eliminare un codice usato in un checkout in corso.");
        db.prepare("DELETE FROM coupons WHERE id = ?").run(id);
        sendJson(res, 200, { ok: true });
        return;
      }
      const coupon = couponInput(await readJson(req));
      if (coupon.code !== existing.code && db.prepare("SELECT id FROM coupons WHERE code = ?").get(coupon.code)) {
        throw new HttpError(409, "Esiste già un codice con questo nome.");
      }
      if (coupon.usageLimit > 0 && coupon.usageLimit < existing.used_count + existing.reserved_count) {
        throw new HttpError(400, "Il limite utilizzi non può essere inferiore agli utilizzi già registrati.");
      }
      db.prepare("UPDATE coupons SET code = ?, discount_type = ?, discount_value = ?, minimum_subtotal_cents = ?, usage_limit = ?, expires_at = ?, active = ?, stripe_coupon_id = NULL WHERE id = ?")
        .run(coupon.code, coupon.discountType, coupon.discountValue, coupon.minimumSubtotalCents, coupon.usageLimit, coupon.expiresAt, Number(coupon.active), id);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === "/api/admin/sales" && method === "GET") {
      requireAdmin(req);
      const allowedDays = [7, 30, 90, 365];
      const days = Number(url.searchParams.get("days") || 30);
      if (!allowedDays.includes(days)) throw new HttpError(400, "Intervallo statistiche non valido.");
      const fromDate = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const paidOrders = db.prepare("SELECT order_number, items_json, subtotal_cents, shipping_cents, discount_cents, paid_at FROM orders WHERE paid_at IS NOT NULL AND substr(paid_at, 1, 10) >= ? AND status IN ('Pagato', 'In preparazione', 'Spedito') ORDER BY paid_at")
        .all(fromDate);
      const dailyTotals = new Map();
      const productTotals = new Map();
      let revenueCents = 0;
      for (const order of paidOrders) {
        const orderTotal = order.subtotal_cents + order.shipping_cents - order.discount_cents;
        const date = order.paid_at.slice(0, 10);
        const daily = dailyTotals.get(date) || { date, orders: 0, revenueCents: 0 };
        daily.orders += 1;
        daily.revenueCents += orderTotal;
        dailyTotals.set(date, daily);
        revenueCents += orderTotal;
        for (const item of JSON.parse(order.items_json)) {
          const product = productTotals.get(item.name) || { name: item.name, quantity: 0, revenueCents: 0 };
          product.quantity += item.quantity;
          product.revenueCents += item.priceCents * item.quantity;
          productTotals.set(item.name, product);
        }
      }
      const daily = Array.from(dailyTotals.values())
        .sort((left, right) => left.date.localeCompare(right.date))
        .map(item => ({ date: item.date, orders: item.orders, revenue: item.revenueCents / 100 }));
      const topProducts = Array.from(productTotals.values())
        .sort((left, right) => right.quantity - left.quantity)
        .slice(0, 10)
        .map(item => ({ name: item.name, quantity: item.quantity, revenue: item.revenueCents / 100 }));
      sendJson(res, 200, {
        days,
        fromDate,
        orderCount: paidOrders.length,
        revenue: revenueCents / 100,
        averageOrder: paidOrders.length ? revenueCents / paidOrders.length / 100 : 0,
        daily,
        topProducts
      });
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
        shipping: order.shipping_cents / 100,
        discount: order.discount_cents / 100,
        couponCode: order.coupon_code,
        status: order.status,
        createdAt: order.created_at,
        paidAt: order.paid_at,
        trackingCarrier: order.tracking_carrier,
        trackingNumber: order.tracking_number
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
      const trackingCarrier = typeof body.trackingCarrier === "string" ? body.trackingCarrier.trim().slice(0, 80) : "";
      const trackingNumber = typeof body.trackingNumber === "string" ? body.trackingNumber.trim().slice(0, 120) : "";
      const orderId = Number(orderRoute[1]);
      const result = db.prepare("UPDATE orders SET status = ?, tracking_carrier = ?, tracking_number = ?, paid_at = CASE WHEN ? IN ('Pagato', 'In preparazione', 'Spedito') THEN COALESCE(paid_at, ?) ELSE paid_at END WHERE id = ?")
        .run(body.status, trackingCarrier, trackingNumber, body.status, new Date().toISOString(), orderId);
      if (result.changes === 0) throw new HttpError(404, "Ordine non trovato.");
      let trackingNotificationId = null;
      if (body.status === "Spedito" && trackingCarrier && trackingNumber) {
        db.prepare("INSERT OR IGNORE INTO order_tracking_email_notifications (order_id, tracking_carrier, tracking_number, next_attempt_at) VALUES (?, ?, ?, ?)")
          .run(orderId, trackingCarrier, trackingNumber, new Date().toISOString());
        const notification = db.prepare("SELECT id, status FROM order_tracking_email_notifications WHERE order_id = ? AND tracking_carrier = ? AND tracking_number = ?")
          .get(orderId, trackingCarrier, trackingNumber);
        if (notification.status === "pending") trackingNotificationId = notification.id;
      }
      sendJson(res, 200, { ok: true, trackingNotificationQueued: trackingNotificationId !== null });
      if (trackingNotificationId !== null) {
        if (sendTrackingEmail) {
          setImmediate(() => sendPendingTrackingNotification(trackingNotificationId, true).catch(error => {
            console.error("Errore nella notifica tracking al cliente:", error.message);
          }));
        } else {
          console.warn(`Email tracking per l'ordine ${orderId} in coda: configurazione SMTP assente.`);
        }
      }
      return;
    }

    throw new HttpError(404, "Risorsa non trovata.");
  }

  function renderArticlePage(req, post) {
    const siteUrl = (process.env.SITE_URL || `http://${req.headers.host || "127.0.0.1:8000"}`).replace(/\/$/, "");
    const articleUrl = `${siteUrl}${publicPost(post).url}`;
    const title = post.seo_title || post.title;
    const description = post.seo_description || post.summary;
    const structuredData = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: title,
      description,
      image: post.image_url,
      datePublished: post.published_at,
      mainEntityOfPage: articleUrl,
      publisher: { "@type": "Organization", name: "ESPORTS SRLS" }
    }).replace(/</g, "\\u003c");
    return `<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(articleUrl)}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${escapeHtml(post.image_url)}">
  <meta property="og:url" content="${escapeHtml(articleUrl)}">
  <script type="application/ld+json">${structuredData}</script>
  <style>
    body { margin: 0; background: #080b10; color: #f2f4f1; font: 16px/1.8 system-ui, sans-serif; }
    main { width: min(760px, calc(100% - 32px)); margin: 48px auto; }
    img { display: block; width: 100%; max-height: 420px; object-fit: cover; border-radius: 12px; }
    h1 { font-size: clamp(30px, 6vw, 52px); line-height: 1.1; }
    .meta, a { color: #ed1c24; }
    .article-body { white-space: pre-line; }
    a { display: inline-block; margin-top: 32px; }
  </style>
</head>
<body>
  <main>
    <p class="meta">${escapeHtml(post.category)} · ${escapeHtml(post.published_at)}</p>
    <h1>${escapeHtml(post.title)}</h1>
    <p>${escapeHtml(post.summary)}</p>
    <img src="${escapeHtml(post.image_url)}" alt="${escapeHtml(post.title)}">
    <div class="article-body">${escapeHtml(post.body)}</div>
    <a href="/#blog">← Torna al blog</a>
  </main>
</body>
</html>`;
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
      const articleRoute = url.pathname.match(/^\/blog\/(\d+)(?:\/([^/]+))?$/);
      if (articleRoute) {
        const post = db.prepare("SELECT * FROM posts WHERE id = ? AND published = 1").get(Number(articleRoute[1]));
        if (!post) throw new HttpError(404, "Articolo non trovato.");
        const articleUrl = publicPost(post).url;
        if (url.pathname !== articleUrl) {
          res.writeHead(301, { Location: articleUrl, "Cache-Control": "no-cache" });
          res.end();
          return;
        }
        const article = renderArticlePage(req, post);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
        res.end(req.method === "HEAD" ? undefined : article);
        return;
      }
      const fileEntry = allowedFiles.get(url.pathname);
      if (!fileEntry) throw new HttpError(404, "Pagina non trovata.");
      const [filename, contentType] = fileEntry;
      const filePath = path.join(ROOT, filename);
      let content = await fs.promises.readFile(filePath);
      if (filename === "index.html") {
        const settings = db.prepare("SELECT seo_title, seo_description FROM store_settings WHERE id = 1").get();
        const html = content.toString("utf8")
          .replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(settings.seo_title)}</title>`)
          .replace(/<meta name="description" content="[^"]*">/i, `<meta name="description" content="${escapeHtml(settings.seo_description)}">`);
        content = Buffer.from(html);
      }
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

  const notificationRetryTimer = setInterval(() => {
    retryPendingOrderNotifications().catch(error => {
      console.error("Errore nel recupero delle notifiche email ordine:", error.message);
    });
  }, 60_000);
  const notificationStartupRetryTimer = setTimeout(() => {
    retryPendingOrderNotifications().catch(error => {
      console.error("Errore nel recupero iniziale delle notifiche email ordine:", error.message);
    });
  }, 0);
  notificationRetryTimer.unref();
  notificationStartupRetryTimer.unref();
  server.on("close", () => {
    clearInterval(notificationRetryTimer);
    clearTimeout(notificationStartupRetryTimer);
    db.close();
  });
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
