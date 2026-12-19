const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const nodemailer = require("nodemailer");
const PDFDocument = require("pdfkit");

const ROOT = __dirname;
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_PRODUCT_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_PRODUCT_IMAGE_BODY_BYTES = 6 * 1024 * 1024;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const STRIPE_API_URL = "https://api.stripe.com/v1";
const adminRoleSections = {
  admin: ["overview", "posts", "products", "community", "orders", "sales", "coupons", "settings", "monitoring", "accounting", "users", "site-copy"],
  orders: ["orders"],
  content: ["posts", "products", "community", "site-copy"]
};
const adminRoleLabels = { admin: "Amministratore", orders: "Ordini", content: "Contenuti" };

const initialProducts = [
  ["Phantom X Pro", "Mouse wireless · 26K DPI", "Mouse", 8900, "Scelto dai player", "https://images.unsplash.com/photo-1527814050087-3793815479db?auto=format&fit=crop&w=900&q=80", "Mouse da gaming nero", "Mouse wireless pensato per chi cerca controllo e precisione durante il gioco. Il sensore arriva fino a 26.000 DPI: una periferica versatile da inserire nel proprio setup competitivo."],
  ["Strike 75", "Tastiera meccanica · RGB", "Tastiere", 12900, "Hot swap", "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80", "Tastiera meccanica da gaming", "Tastiera meccanica RGB pensata per accompagnare sessioni di gioco e uso quotidiano. Il design hot swap consente di personalizzare l'esperienza scegliendo switch compatibili con le proprie preferenze."],
  ["Pulse H7", "Headset wireless · 7.1", "Audio", 11900, "", "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80", "Cuffie over-ear nere", "Headset wireless over-ear con audio surround 7.1, adatto a partite, comunicazione in squadra e ascolto quotidiano. Un look essenziale per completare la postazione."],
  ["ESPORTS SRLS Team Jersey", "Jersey performance · Black", "Apparel", 5900, "Nuovo drop", "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80", "Maglia sportiva nera", "Jersey ESPORTS SRLS nera dal taglio sportivo, pensata per rappresentare il team durante gli eventi e nella vita di tutti i giorni."],
  ["Control XL", "Mousepad speed · 900×400 mm", "Mouse", 3900, "", "https://images.unsplash.com/photo-1612287230202-1ff1d85d1bdf?auto=format&fit=crop&w=900&q=80", "Mousepad nero per gaming", "Mousepad formato XL da 900 × 400 mm, con superficie pensata per lasciare spazio ai movimenti del mouse e organizzare meglio la postazione."],
  ["Trigger Pro", "Controller wireless · PC", "Controller", 7900, "Bestseller", "https://images.unsplash.com/photo-1606144042614-b2417e99c4e3?auto=format&fit=crop&w=900&q=80", "Controller da gaming", "Controller wireless per PC, pensato per giocare con la libertà di movimento di un setup senza cavi."],
  ["Strike 60", "Tastiera compatta · RGB", "Tastiere", 9900, "", "https://images.unsplash.com/photo-1595225476474-87563907a212?auto=format&fit=crop&w=900&q=80", "Tastiera compatta da gaming", "Tastiera compatta RGB che libera spazio sulla scrivania mantenendo una postazione ordinata per gioco e lavoro."],
  ["ESPORTS SRLS Oversized", "Felpa premium · Carbon", "Apparel", 7400, "Limited", "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=80", "Felpa nera con cappuccio", "Felpa nera oversize ESPORTS SRLS dal look essenziale, pensata per portare i colori del team anche fuori dalla postazione."]
];

const initialPosts = [
  ["Costruisci il setup competitivo: da dove iniziare", "Setup", "Le priorità per scegliere le periferiche giuste senza sprecare il budget.", "Parti da ciò che usi ogni match: mouse, tastiera e audio. Scegli un mouse comodo per la tua presa, una tastiera affidabile e un headset che ti permetta di comunicare con il team. Aggiorna il resto del setup un pezzo alla volta.", "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1000&q=80", "2026-11-18", 1],
  ["Switch meccanici: quale scegliere per il tuo stile", "Gear guide", "Lineari, tattili o clicky? Ecco cosa cambia nella pratica e in partita.", "Gli switch lineari hanno una corsa fluida, quelli tattili offrono un riscontro sotto il dito e i clicky aggiungono un feedback sonoro. Non esiste una scelta universale: prova diverse sensazioni e considera anche il rumore nel tuo spazio di gioco.", "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=1000&q=80", "2026-11-05", 1],
  ["Routine pre-match: prepara setup e concentrazione", "Performance", "Piccoli controlli prima della queue per entrare in partita con la testa giusta.", "Regola sedia e monitor, controlla sensibilità e audio, libera la scrivania e fai qualche minuto di riscaldamento. Una routine breve e ripetibile aiuta a concentrarsi, senza trasformare la preparazione in un'altra fonte di stress.", "https://images.unsplash.com/photo-1593305841991-05c297ba4575?auto=format&fit=crop&w=1000&q=80", "2026-10-22", 1]
];

const initialSiteCopy = {
  heroKicker: "Il tuo game. Il tuo setup.",
  heroTitle: "Gioca.\nConquista.",
  heroDescription: "Periferiche, apparel e accessori e-sports scelti per chi entra in partita per fare la differenza.",
  heroCta: "Scopri il gear",
  setupPerk: "Gear per ogni playstyle",
  returnsPerk: "Reso semplice entro 30 giorni",
  shopKicker: "ESPORTS GEAR",
  shopTitle: "Setup da pro.",
  shopDescription: "Mouse, tastiere, audio e apparel: trova il gear giusto per il tuo prossimo livello.",
  communityCta: "Unisciti su Discord",
  blogKicker: "ESPORTS GEAR / INSIGHTS",
  blogTitle: "Dentro il game.",
  blogDescription: "Guide, setup e storie dalla scena e-sports: idee pratiche per giocare al tuo meglio.",
  newsletterKicker: "Drop, novità e community",
  newsletterTitle: "Entra nel team.",
  newsletterDescription: "Ricevi aggiornamenti sui nuovi drop e sulle novità ESPORTS GEAR.",
  newsletterEmailPlaceholder: "La tua email",
  newsletterButton: "Iscriviti ↗",
  newsletterSuccess: "GG! Iscrizione simulata in questa demo.",
  footerNote: "Il tuo setup. Il tuo game."
};

const siteCopyFields = [
  ["heroKicker", "hero_kicker", "Sottotitolo hero", 120],
  ["heroTitle", "hero_title", "Titolo hero", 120],
  ["heroDescription", "hero_description", "Descrizione hero", 500],
  ["heroCta", "hero_cta", "Pulsante hero", 80],
  ["setupPerk", "setup_perk", "Vantaggio setup", 80],
  ["returnsPerk", "returns_perk", "Vantaggio resi", 80],
  ["shopKicker", "shop_kicker", "Sottotitolo catalogo", 120],
  ["shopTitle", "shop_title", "Titolo catalogo", 120],
  ["shopDescription", "shop_description", "Descrizione catalogo", 500],
  ["communityCta", "community_cta", "Pulsante community", 80],
  ["blogKicker", "blog_kicker", "Sottotitolo blog", 120],
  ["blogTitle", "blog_title", "Titolo blog", 120],
  ["blogDescription", "blog_description", "Descrizione blog", 500],
  ["newsletterKicker", "newsletter_kicker", "Sottotitolo newsletter", 120],
  ["newsletterTitle", "newsletter_title", "Titolo newsletter", 120],
  ["newsletterDescription", "newsletter_description", "Descrizione newsletter", 300],
  ["newsletterEmailPlaceholder", "newsletter_email_placeholder", "Placeholder email newsletter", 80],
  ["newsletterButton", "newsletter_button", "Pulsante newsletter", 80],
  ["newsletterSuccess", "newsletter_success", "Conferma newsletter", 180],
  ["footerNote", "footer_note", "Testo footer", 120]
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
      alt_text TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      images_json TEXT NOT NULL DEFAULT '[]'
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
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'orders', 'content')),
      active INTEGER NOT NULL DEFAULT 1,
      is_bootstrap INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS monitoring (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      columns_json TEXT NOT NULL,
      rows_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER,
      product_name TEXT NOT NULL,
      movement_type TEXT NOT NULL CHECK(movement_type IN ('carico', 'scarico', 'rettifica')),
      quantity INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS accounting_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_date TEXT NOT NULL,
      entry_type TEXT NOT NULL CHECK(entry_type IN ('ricavo', 'costo')),
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
      vat_cents INTEGER NOT NULL DEFAULT 0,
      supplier TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      invoice_date TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      customer_address TEXT NOT NULL DEFAULT '',
      customer_vat TEXT NOT NULL DEFAULT '',
      customer_tax_code TEXT NOT NULL DEFAULT '',
      subtotal_cents INTEGER NOT NULL,
      vat_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      items_json TEXT NOT NULL,
      order_number TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Emessa',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS store_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      shipping_fee_cents INTEGER NOT NULL DEFAULT 0,
      free_shipping_threshold_cents INTEGER NOT NULL DEFAULT 0,
      promo_banner_enabled INTEGER NOT NULL DEFAULT 0,
      promo_banner_text TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      seo_title TEXT NOT NULL DEFAULT 'ESPORTS GEAR — Il tuo setup. Il tuo game.',
      seo_description TEXT NOT NULL DEFAULT 'Gear e abbigliamento e-sports per portare il tuo game al livello successivo.'
    );
    CREATE TABLE IF NOT EXISTS site_copy (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      hero_kicker TEXT NOT NULL,
      hero_title TEXT NOT NULL,
      hero_description TEXT NOT NULL,
      hero_cta TEXT NOT NULL,
      setup_perk TEXT NOT NULL,
      returns_perk TEXT NOT NULL,
      shop_kicker TEXT NOT NULL,
      shop_title TEXT NOT NULL,
      shop_description TEXT NOT NULL,
      community_cta TEXT NOT NULL,
      blog_kicker TEXT NOT NULL,
      blog_title TEXT NOT NULL,
      blog_description TEXT NOT NULL,
      newsletter_kicker TEXT NOT NULL,
      newsletter_title TEXT NOT NULL,
      newsletter_description TEXT NOT NULL,
      newsletter_email_placeholder TEXT NOT NULL,
      newsletter_button TEXT NOT NULL,
      newsletter_success TEXT NOT NULL,
      footer_note TEXT NOT NULL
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
  ensureColumn("products", "description", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("products", "images_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn("posts", "seo_title", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("posts", "seo_description", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("orders", "shipping_cents", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("orders", "discount_cents", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("orders", "coupon_code", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("orders", "tracking_carrier", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("orders", "tracking_number", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("orders", "paid_at", "TEXT");
  ensureColumn("community", "banner_image_url", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("community", "banner_headline", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("community", "banner_body", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("community", "banner_button_text", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("community", "banner_button_url", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("community", "banner_enabled", "INTEGER NOT NULL DEFAULT 0");
  db.prepare("UPDATE orders SET paid_at = created_at WHERE paid_at IS NULL AND status IN ('Pagato', 'In preparazione', 'Spedito')").run();
  db.prepare("INSERT OR IGNORE INTO store_settings (id, free_shipping_threshold_cents, promo_banner_enabled, promo_banner_text) VALUES (1, 9900, 1, ?)")
    .run("Spedizione gratuita da 99€ · Gear pronto per il prossimo match");
  db.prepare("UPDATE store_settings SET seo_title = ? WHERE id = 1 AND seo_title = ?")
    .run("ESPORTS GEAR — Il tuo setup. Il tuo game.", "ESPORTS SRLS — Gear da competizione");
  const siteCopyColumns = siteCopyFields.map(([, column]) => column);
  db.prepare(`INSERT OR IGNORE INTO site_copy (id, ${siteCopyColumns.join(", ")}) VALUES (1, ${siteCopyFields.map(() => "?").join(", ")})`)
    .run(...siteCopyFields.map(([key]) => initialSiteCopy[key]));
  db.prepare("UPDATE site_copy SET shop_kicker = ? WHERE id = 1 AND shop_kicker = ?")
    .run("ESPORTS GEAR", "ESPORTS SRLS gear shop");
  db.prepare("UPDATE site_copy SET blog_kicker = ? WHERE id = 1 AND blog_kicker = ?")
    .run("ESPORTS GEAR / INSIGHTS", "ESPORTS SRLS / INSIGHTS");
  db.prepare("UPDATE site_copy SET newsletter_description = ? WHERE id = 1 AND newsletter_description = ?")
    .run("Ricevi aggiornamenti sui nuovi drop e sulle novità ESPORTS GEAR.", "Ricevi aggiornamenti sui nuovi drop e sulle novità ESPORTS SRLS.");
  db.prepare("UPDATE site_copy SET footer_note = ? WHERE id = 1 AND footer_note = ?")
    .run("Il tuo setup. Il tuo game.", "Gear up. Play your game.");

  if (db.prepare("SELECT COUNT(*) AS count FROM products").get().count === 0) {
    const insert = db.prepare("INSERT INTO products (name, detail, category, price_cents, tag, image_url, alt_text, description, images_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const [name, detail, category, price, tag, image, alt, description] of initialProducts) {
      insert.run(name, detail, category, price, tag, image, alt, description, JSON.stringify([image]));
    }
  } else {
    const updateDescription = db.prepare("UPDATE products SET description = ? WHERE name = ? AND description = ''");
    const updateImages = db.prepare("UPDATE products SET images_json = ? WHERE name = ? AND images_json = '[]'");
    const updateExisting = db.prepare("SELECT name, image_url FROM products WHERE description = '' OR images_json = '[]'").all();
    const descriptions = new Map(initialProducts.map(([name, , , , , , , description]) => [name, description]));
    for (const product of updateExisting) {
      const description = descriptions.get(product.name);
      if (description) updateDescription.run(description, product.name);
      updateImages.run(JSON.stringify([product.image_url]), product.name);
    }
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
  const savedImages = JSON.parse(row.images_json || "[]");
  const images = Array.isArray(savedImages) && savedImages.length ? savedImages : [row.image_url];
  return {
    id: row.id,
    name: row.name,
    detail: row.detail,
    description: row.description || row.detail,
    category: row.category,
    price: row.price_cents / 100,
    tag: row.tag,
    image: row.image_url,
    images,
    alt: row.alt_text,
    stockQuantity: row.stock_quantity >= 0 ? row.stock_quantity : null,
    lowStockThreshold: row.low_stock_threshold,
    url: `/prodotti/${row.id}/${slugify(row.name)}`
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

function validProductImage(value) {
  return validImageUrl(value) || (
    typeof value === "string" &&
    /^\/uploads\/products\/[a-f0-9]{32}\.(?:jpg|png|webp)$/.test(value)
  );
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

function adminUsernameInput(value) {
  const username = requireText(value, "Nome utente", 32).toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new HttpError(400, "Il nome utente deve contenere 3-32 lettere, numeri, punti, trattini o underscore.");
  }
  return username;
}

function adminPasswordInput(value) {
  if (typeof value !== "string" || value.length < 12 || value.length > 128) {
    throw new HttpError(400, "La password deve contenere da 12 a 128 caratteri.");
  }
  return value;
}

function adminRoleInput(value) {
  if (!Object.hasOwn(adminRoleSections, value)) throw new HttpError(400, "Ruolo amministratore non valido.");
  return value;
}

function createPasswordHash(password) {
  const salt = crypto.randomBytes(16);
  return {
    salt: salt.toString("hex"),
    hash: crypto.scryptSync(password, salt, 64).toString("hex")
  };
}

function adminUserSummary(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    roleLabel: adminRoleLabels[user.role],
    active: Boolean(user.active),
    isBootstrap: Boolean(user.is_bootstrap),
    sections: adminRoleSections[user.role]
  };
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
  const dbPath = options.dbPath || process.env.ESPORTS_DB_PATH || path.join(ROOT, "esports.db");
  const productImageDir = options.productImageDir || process.env.PRODUCT_IMAGE_DIR || path.join(path.dirname(dbPath), "product-images");
  const db = createDatabase(dbPath);
  const adminPassword = options.adminPassword || process.env.ESPORTS_ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 12) {
    db.close();
    throw new Error("Imposta ESPORTS_ADMIN_PASSWORD con almeno 12 caratteri prima di avviare il server.");
  }
  const bootstrapHash = createPasswordHash(adminPassword);
  const bootstrapUser = db.prepare("SELECT id FROM admin_users WHERE is_bootstrap = 1").get();
  if (bootstrapUser) {
    db.prepare("UPDATE admin_users SET username = 'admin', password_salt = ?, password_hash = ?, role = 'admin', active = 1 WHERE id = ?")
      .run(bootstrapHash.salt, bootstrapHash.hash, bootstrapUser.id);
  } else {
    db.prepare("INSERT INTO admin_users (username, password_salt, password_hash, role, active, is_bootstrap, created_at) VALUES ('admin', ?, ?, 'admin', 1, 1, ?)")
      .run(bootstrapHash.salt, bootstrapHash.hash, new Date().toISOString());
  }
  const sessions = new Map();
  const dummyPasswordSalt = crypto.randomBytes(16);
  const dummyPasswordHash = crypto.scryptSync("invalid-admin-login", dummyPasswordSalt, 64);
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
    res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' https: http: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'");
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
    const user = db.prepare("SELECT id, username, role, active FROM admin_users WHERE id = ?").get(session.userId);
    if (!user || !user.active) {
      sessions.delete(token);
      return null;
    }
    session.username = user.username;
    session.role = user.role;
    session.expiresAt = Date.now() + SESSION_TTL_MS;
    return session;
  }

  function requireAdmin(req, permission = "admin") {
    const session = sessionFor(req);
    if (!session) throw new HttpError(401, "Accesso amministratore richiesto.");
    if (!["GET", "HEAD"].includes(req.method) && req.headers["x-csrf-token"] !== session.csrfToken) {
      throw new HttpError(403, "Token di sicurezza non valido. Ricarica il pannello.");
    }
    if (permission && !adminRoleSections[session.role].includes(permission)) {
      throw new HttpError(403, "Il tuo account non è autorizzato a questa operazione.");
    }
    return session;
  }

  async function readJson(req, maxBytes = MAX_BODY_BYTES) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBytes) throw new HttpError(413, "Richiesta troppo grande.");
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
    const images = Array.isArray(value.images)
      ? value.images.map(image => typeof image === "string" ? image.trim() : image)
      : [value.image];
    if (images.length < 1 || images.length > 15 || images.some(image => !validProductImage(image))) {
      throw new HttpError(400, "Inserisci da 1 a 15 URL immagine http/https o immagini caricate valide.");
    }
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
      description: typeof value.description === "string" && value.description.trim()
        ? requireText(value.description, "Descrizione prodotto", 10000)
        : requireText(value.detail, "Descrizione prodotto", 200),
      category: requireText(value.category, "Categoria", 60),
      priceCents: Math.round(price * 100),
      tag: typeof value.tag === "string" ? value.tag.trim().slice(0, 60) : "",
      image: images[0],
      images,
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

  function siteCopyInput(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new HttpError(400, "Testi del sito non validi.");
    }
    return Object.fromEntries(siteCopyFields.map(([key, , label, maxLength]) => [
      key,
      requireText(value[key], label, maxLength)
    ]));
  }

  function publicSiteCopy(row) {
    return Object.fromEntries(siteCopyFields.map(([key, column]) => [key, row[column]]));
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

  function accountingEntryInput(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Dati contabili non validi.");
    const entryDate = typeof value.entryDate === "string" ? value.entryDate : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) throw new HttpError(400, "Data movimento non valida.");
    if (!["ricavo", "costo"].includes(value.entryType)) throw new HttpError(400, "Tipo movimento non valido.");
    const category = requireText(value.category, "Categoria", 80);
    const description = requireText(value.description, "Descrizione", 500);
    const amount = Number(value.amount);
    const vat = Number(value.vat ?? 0);
    if (!Number.isFinite(amount) || amount < 0 || amount > 100000000) throw new HttpError(400, "Importo non valido.");
    if (!Number.isFinite(vat) || vat < 0 || vat > amount) throw new HttpError(400, "IVA non valida.");
    const supplier = typeof value.supplier === "string" ? value.supplier.trim().slice(0, 120) : "";
    return {
      entryDate,
      entryType: value.entryType,
      category,
      description,
      amountCents: Math.round(amount * 100),
      vatCents: Math.round(vat * 100),
      supplier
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

  async function createMonitoringPdf(state) {
    return await new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36, bufferPages: true });
      const chunks = [];
      doc.on("data", chunk => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const pageWidth = doc.page.width - 72;
      const numberWidth = 28;
      const columnWidth = state.columns.length
        ? (pageWidth - numberWidth) / state.columns.length
        : pageWidth - numberWidth;

      const drawHeader = () => {
        doc.font("Helvetica-Bold").fontSize(16).fillColor("#111111")
          .text("Monitoraggio ESPORTS SRLS", 36, doc.y, { width: pageWidth });
        doc.moveDown(0.35);
        doc.font("Helvetica").fontSize(8).fillColor("#666666")
          .text(`Generato il ${new Date().toLocaleString("it-IT")}`, 36, doc.y, { width: pageWidth });
        doc.moveDown(0.8);

        const headerY = doc.y;
        let x = 36;
        doc.rect(x, headerY, numberWidth, 34).fillAndStroke("#ededed", "#777777");
        doc.fillColor("#111111").font("Helvetica-Bold").fontSize(8).text("#", x + 4, headerY + 12, { width: numberWidth - 8, align: "center" });
        x += numberWidth;
        for (const column of state.columns) {
          doc.rect(x, headerY, columnWidth, 34).fillAndStroke("#ededed", "#777777");
          doc.fillColor("#111111").font("Helvetica-Bold").fontSize(8)
            .text(column.name, x + 4, headerY + 5, { width: columnWidth - 8, height: 24, ellipsis: true });
          x += columnWidth;
        }
        doc.y = headerY + 34;
      };

      drawHeader();
      doc.font("Helvetica").fontSize(7).fillColor("#111111");

      state.rows.forEach((row, index) => {
        const rowValues = state.columns.map(column => row.cells[column.id] || "");
        const rowHeight = Math.max(
          26,
          ...rowValues.map(value => doc.heightOfString(value, { width: columnWidth - 8 }))
            .concat(18)
        ) + 10;
        if (doc.y + rowHeight > doc.page.height - 36) {
          doc.addPage();
          drawHeader();
          doc.font("Helvetica").fontSize(7).fillColor("#111111");
        }

        const rowY = doc.y;
        let x = 36;
        doc.rect(x, rowY, numberWidth, rowHeight).fillAndStroke("#ffffff", "#777777");
        doc.fillColor("#111111").font("Helvetica").fontSize(7).text(String(index + 1), x + 4, rowY + 7, { width: numberWidth - 8, align: "center" });
        x += numberWidth;

        state.columns.forEach((column, columnIndex) => {
          doc.rect(x, rowY, columnWidth, rowHeight).fillAndStroke("#ffffff", "#777777");
          doc.fillColor("#111111").font("Helvetica").fontSize(7)
            .text(rowValues[columnIndex], x + 4, rowY + 5, { width: columnWidth - 8, height: rowHeight - 10, ellipsis: true });
          x += columnWidth;
        });
        doc.y = rowY + rowHeight;
      });

      doc.end();
    });
  }

  async function createInvoicePdf(invoice) {
    return await new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: "A4", margin: 42 });
      const chunks = [];
      doc.on("data", chunk => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const euro = cents => new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
      doc.font("Helvetica-Bold").fontSize(20).text("ESPORTS SRLS", 42, 42);
      doc.font("Helvetica").fontSize(9).fillColor("#444444")
        .text("Localita' Radicosa, 16", 42, 68)
        .text("P. IVA / C.F.: 03345070605", 42, 82)
        .text("REA: FR-336939", 42, 96)
        .text("PEC: esportsrls@legalmail.it", 42, 110);

      doc.font("Helvetica-Bold").fontSize(14).fillColor("#111111").text(`FATTURA ${invoice.invoice_number}`, 350, 42);
      doc.font("Helvetica").fontSize(9).text(`Data: ${invoice.invoice_date}`, 350, 68);
      doc.moveDown(3);

      doc.font("Helvetica-Bold").fontSize(10).text("Cliente", 42, 150);
      doc.font("Helvetica").fontSize(9).text(invoice.customer_name, 42, 166);
      if (invoice.customer_address) doc.text(invoice.customer_address, 42, 180);
      if (invoice.customer_vat) doc.text(`P. IVA: ${invoice.customer_vat}`, 42, 194);
      if (invoice.customer_tax_code) doc.text(`C.F.: ${invoice.customer_tax_code}`, 42, 208);
      if (invoice.customer_email) doc.text(invoice.customer_email, 42, 222);

      const tableTop = 260;
      const widths = [42, 250, 62, 96, 106];
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#111111");
      doc.text("N.", widths[0], tableTop);
      doc.text("Descrizione", widths[1], tableTop);
      doc.text("Qta.", widths[2], tableTop);
      doc.text("Prezzo", widths[3], tableTop);
      doc.text("Totale", widths[4], tableTop);
      doc.moveTo(42, tableTop + 16).lineTo(553, tableTop + 16).stroke();

      let y = tableTop + 25;
      const items = JSON.parse(invoice.items_json);
      items.forEach((item, index) => {
        doc.font("Helvetica").fontSize(9).fillColor("#111111");
        doc.text(String(index + 1), widths[0], y);
        doc.text(item.description, widths[1], y, { width: 160 });
        doc.text(String(item.quantity), widths[2], y);
        doc.text(euro(item.unitPriceCents), widths[3], y);
        doc.text(euro(item.quantity * item.unitPriceCents), widths[4], y);
        y += 28;
      });

      doc.moveTo(42, y + 5).lineTo(553, y + 5).stroke();
      y += 25;
      doc.font("Helvetica").fontSize(10);
      doc.text("Totale imponibile", 360, y);
      doc.text(euro(invoice.subtotal_cents), 470, y);
      doc.text("IVA 22%", 360, y + 20);
      doc.text(euro(invoice.vat_cents), 470, y + 20);
      doc.font("Helvetica-Bold").text("Totale fattura", 360, y + 45);
      doc.text(euro(invoice.total_cents), 470, y + 45);
      doc.font("Helvetica").fontSize(8).fillColor("#777777")
        .text("Documento emesso dal registro amministrativo ESPORTS SRLS.", 42, 770, { width: 511, align: "center" });
      doc.end();
    });
  }

  function getAdminCollection(req, res, table, permission) {
    requireAdmin(req, permission);
    const rows = table === "products"
      ? db.prepare("SELECT * FROM products ORDER BY id DESC").all().map(publicProduct)
      : db.prepare("SELECT * FROM posts ORDER BY published_at DESC, id DESC").all().map(publicPost);
    sendJson(res, 200, rows);
  }

  function saveProduct(req, res, id, body) {
    requireAdmin(req, "products");
    const product = productInput(body);
    if (id === null) {
      const result = db.prepare("INSERT INTO products (name, detail, category, price_cents, tag, image_url, alt_text, stock_quantity, low_stock_threshold, description, images_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(product.name, product.detail, product.category, product.priceCents, product.tag, product.image, product.alt, product.stockQuantity, product.lowStockThreshold, product.description, JSON.stringify(product.images));
      sendJson(res, 201, { id: Number(result.lastInsertRowid) });
      return;
    }
    const result = db.prepare("UPDATE products SET name = ?, detail = ?, category = ?, price_cents = ?, tag = ?, image_url = ?, alt_text = ?, stock_quantity = ?, low_stock_threshold = ?, description = ?, images_json = ? WHERE id = ?")
      .run(product.name, product.detail, product.category, product.priceCents, product.tag, product.image, product.alt, product.stockQuantity, product.lowStockThreshold, product.description, JSON.stringify(product.images), id);
    if (result.changes === 0) throw new HttpError(404, "Prodotto non trovato.");
    sendJson(res, 200, { ok: true });
  }

  function savePost(req, res, id, body) {
    requireAdmin(req, "posts");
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

    if (pathname === "/api/admin/product-images" && method === "POST") {
      requireAdmin(req, "products");
      const body = await readJson(req, MAX_PRODUCT_IMAGE_BODY_BYTES);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new HttpError(400, "Dati immagine non validi.");
      }
      const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
      const extension = extensions[body.mimeType];
      if (!extension || typeof body.data !== "string" || body.data.length > MAX_PRODUCT_IMAGE_BODY_BYTES) {
        throw new HttpError(400, "Formato o dimensione immagine non validi.");
      }
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data) || body.data.length % 4 !== 0) {
        throw new HttpError(400, "Contenuto immagine non valido.");
      }
      const imageData = Buffer.from(body.data, "base64");
      if (!imageData.length || imageData.length > MAX_PRODUCT_IMAGE_BYTES || imageData.toString("base64") !== body.data) {
        throw new HttpError(400, "L'immagine deve pesare al massimo 4 MB.");
      }
      const isJpeg = extension === "jpg" && imageData.length >= 3 && imageData[0] === 0xff && imageData[1] === 0xd8 && imageData[2] === 0xff;
      const isPng = extension === "png" && imageData.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const isWebp = extension === "webp" && imageData.length >= 12 && imageData.toString("ascii", 0, 4) === "RIFF" && imageData.toString("ascii", 8, 12) === "WEBP";
      if (!isJpeg && !isPng && !isWebp) throw new HttpError(400, "Il file non corrisponde a un'immagine JPG, PNG o WebP valida.");

      await fs.promises.mkdir(productImageDir, { recursive: true });
      const filename = `${crypto.randomBytes(16).toString("hex")}.${extension}`;
      await fs.promises.writeFile(path.join(productImageDir, filename), imageData, { flag: "wx" });
      sendJson(res, 201, { url: `/uploads/products/${filename}` });
      return;
    }

    if (pathname === "/api/public" && method === "GET") {
      const products = db.prepare("SELECT * FROM products ORDER BY id").all().map(publicProduct);
      const posts = db.prepare("SELECT * FROM posts WHERE published = 1 ORDER BY published_at DESC, id DESC").all().map(publicPost);
      const community = db.prepare("SELECT kicker, headline, body, discord_url AS discordUrl, banner_image_url AS bannerImageUrl, banner_headline AS bannerHeadline, banner_body AS bannerBody, banner_button_text AS bannerButtonText, banner_button_url AS bannerButtonUrl, banner_enabled AS bannerEnabled FROM community WHERE id = 1").get();
      community.bannerEnabled = Boolean(community.bannerEnabled);
      const settings = publicStoreSettings(db.prepare("SELECT * FROM store_settings WHERE id = 1").get());
      const siteCopy = publicSiteCopy(db.prepare("SELECT * FROM site_copy WHERE id = 1").get());
      sendJson(res, 200, { products, posts, community, settings, siteCopy });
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
      requireAdmin(req, "overview");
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
      const user = session
        ? db.prepare("SELECT id, username, role, active, is_bootstrap FROM admin_users WHERE id = ?").get(session.userId)
        : null;
      sendJson(res, 200, session
        ? { authenticated: true, csrfToken: session.csrfToken, user: adminUserSummary(user) }
        : { authenticated: false });
      return;
    }

    if (pathname === "/api/admin/login" && method === "POST") {
      const body = await readJson(req);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Credenziali non valide.");
      const suppliedPassword = typeof body.password === "string" ? body.password : "";
      let username = "";
      try {
        username = adminUsernameInput(body.username);
      } catch {
        username = "";
      }
      const user = username
        ? db.prepare("SELECT * FROM admin_users WHERE username = ? COLLATE NOCASE").get(username)
        : null;
      const salt = user ? Buffer.from(user.password_salt, "hex") : dummyPasswordSalt;
      const expectedHash = user ? Buffer.from(user.password_hash, "hex") : dummyPasswordHash;
      const suppliedHash = crypto.scryptSync(suppliedPassword, salt, 64);
      if (!user || !user.active || !crypto.timingSafeEqual(expectedHash, suppliedHash)) {
        throw new HttpError(401, "Nome utente o password non corretti.");
      }
      const token = crypto.randomBytes(32).toString("base64url");
      const csrfToken = crypto.randomBytes(32).toString("base64url");
      sessions.set(token, { userId: user.id, username: user.username, role: user.role, csrfToken, expiresAt: Date.now() + SESSION_TTL_MS });
      const cookie = `esports_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${cookieSecure ? "; Secure" : ""}`;
      sendJson(res, 200, { authenticated: true, csrfToken, user: adminUserSummary(user) }, { "Set-Cookie": cookie });
      return;
    }

    if (pathname === "/api/admin/logout" && method === "POST") {
      requireAdmin(req, null);
      const cookieHeader = req.headers.cookie || "";
      const cookie = cookieHeader.split(";").map(item => item.trim()).find(item => item.startsWith("esports_session="));
      if (cookie) sessions.delete(decodeURIComponent(cookie.slice("esports_session=".length)));
      sendJson(res, 200, { ok: true }, { "Set-Cookie": "esports_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
      return;
    }

    if (pathname === "/api/admin/users" && method === "GET") {
      requireAdmin(req, "users");
      const users = db.prepare("SELECT id, username, role, active, is_bootstrap FROM admin_users ORDER BY is_bootstrap DESC, username COLLATE NOCASE")
        .all().map(adminUserSummary);
      sendJson(res, 200, users);
      return;
    }
    if (pathname === "/api/admin/users" && method === "POST") {
      requireAdmin(req, "users");
      const body = await readJson(req);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Dati account non validi.");
      const username = adminUsernameInput(body.username);
      const password = adminPasswordInput(body.password);
      const role = adminRoleInput(body.role);
      if (db.prepare("SELECT id FROM admin_users WHERE username = ? COLLATE NOCASE").get(username)) {
        throw new HttpError(409, "Esiste già un account con questo nome utente.");
      }
      const passwordHash = createPasswordHash(password);
      const result = db.prepare("INSERT INTO admin_users (username, password_salt, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)")
        .run(username, passwordHash.salt, passwordHash.hash, role, new Date().toISOString());
      const user = db.prepare("SELECT id, username, role, active, is_bootstrap FROM admin_users WHERE id = ?").get(Number(result.lastInsertRowid));
      sendJson(res, 201, adminUserSummary(user));
      return;
    }
    const adminUserRoute = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
    if (adminUserRoute && method === "PUT") {
      const currentSession = requireAdmin(req, "users");
      const body = await readJson(req);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Dati account non validi.");
      const id = Number(adminUserRoute[1]);
      const existing = db.prepare("SELECT * FROM admin_users WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Account non trovato.");
      if (existing.is_bootstrap) throw new HttpError(409, "L'account principale si gestisce con ESPORTS_ADMIN_PASSWORD.");
      const role = adminRoleInput(body.role);
      if (typeof body.active !== "boolean") throw new HttpError(400, "Stato account non valido.");
      const password = body.password === undefined || body.password === "" ? null : adminPasswordInput(body.password);
      if (currentSession.userId === id && (role !== "admin" || !body.active)) {
        throw new HttpError(409, "Non puoi rimuovere i permessi o disattivare il tuo account attivo.");
      }
      if (existing.role === "admin" && existing.active && (role !== "admin" || !body.active)) {
        const activeAdmins = db.prepare("SELECT COUNT(*) AS count FROM admin_users WHERE role = 'admin' AND active = 1").get().count;
        if (activeAdmins <= 1) throw new HttpError(409, "Deve rimanere almeno un amministratore attivo.");
      }
      if (password) {
        const passwordHash = createPasswordHash(password);
        db.prepare("UPDATE admin_users SET role = ?, active = ?, password_salt = ?, password_hash = ? WHERE id = ?")
          .run(role, Number(body.active), passwordHash.salt, passwordHash.hash, id);
        for (const [token, session] of sessions) {
          if (session.userId === id && session.csrfToken !== currentSession.csrfToken) sessions.delete(token);
        }
      } else {
        db.prepare("UPDATE admin_users SET role = ?, active = ? WHERE id = ?").run(role, Number(body.active), id);
      }
      const updatedUser = db.prepare("SELECT id, username, role, active, is_bootstrap FROM admin_users WHERE id = ?").get(id);
      sendJson(res, 200, adminUserSummary(updatedUser));
      return;
    }

    if (pathname === "/api/admin/products" && method === "GET") {
      getAdminCollection(req, res, "products", "products");
      return;
    }
    if (pathname === "/api/admin/posts" && method === "GET") {
      getAdminCollection(req, res, "posts", "posts");
      return;
    }

    const collectionRoute = pathname.match(/^\/api\/admin\/(products|posts)(?:\/(\d+))?$/);
    if (collectionRoute && ["POST", "PUT", "DELETE"].includes(method)) {
      const collection = collectionRoute[1];
      requireAdmin(req, collection);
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
      requireAdmin(req, "community");
      const community = db.prepare("SELECT kicker, headline, body, discord_url AS discordUrl, banner_image_url AS bannerImageUrl, banner_headline AS bannerHeadline, banner_body AS bannerBody, banner_button_text AS bannerButtonText, banner_button_url AS bannerButtonUrl, banner_enabled AS bannerEnabled FROM community WHERE id = 1").get();
      community.bannerEnabled = Boolean(community.bannerEnabled);
      sendJson(res, 200, community);
      return;
    }
    if (pathname === "/api/admin/community" && method === "PUT") {
      requireAdmin(req, "community");
      const body = await readJson(req);
      const kicker = requireText(body.kicker, "Sottotitolo", 120);
      const headline = requireText(body.headline, "Titolo community", 180);
      const text = requireText(body.body, "Descrizione community", 1200);
      const discordUrl = requireText(body.discordUrl, "Link Discord", 300);
      const bannerImageUrl = typeof body.bannerImageUrl === "string" ? body.bannerImageUrl.trim() : "";
      const bannerHeadline = typeof body.bannerHeadline === "string" ? body.bannerHeadline.trim() : "";
      const bannerBody = typeof body.bannerBody === "string" ? body.bannerBody.trim() : "";
      const bannerButtonText = typeof body.bannerButtonText === "string" ? body.bannerButtonText.trim() : "";
      const bannerButtonUrl = typeof body.bannerButtonUrl === "string" ? body.bannerButtonUrl.trim() : "";
      const bannerEnabled = Boolean(body.bannerEnabled);
      if (bannerImageUrl && !(validImageUrl(bannerImageUrl) || /^\/uploads\/[a-zA-Z0-9._/-]+$/.test(bannerImageUrl))) {
        throw new HttpError(400, "Immagine del banner non valida: usa un URL HTTP/HTTPS o un percorso /uploads.");
      }
      if (bannerEnabled) {
        if (!bannerImageUrl) throw new HttpError(400, "Inserisci l'immagine del secondo banner.");
        requireText(bannerHeadline, "Titolo secondo banner", 180);
        requireText(bannerBody, "Testo secondo banner", 1200);
        requireText(bannerButtonText, "Testo pulsante secondo banner", 80);
        if (!((bannerButtonUrl.startsWith("/") && !bannerButtonUrl.startsWith("//")) || bannerButtonUrl.startsWith("#"))) {
          let parsedBannerUrl;
          try { parsedBannerUrl = new URL(bannerButtonUrl); }
          catch { throw new HttpError(400, "Link del secondo banner non valido."); }
          if (parsedBannerUrl.protocol !== "https:") throw new HttpError(400, "Il link del secondo banner deve usare HTTPS.");
        }
      }
      let parsedDiscord;
      try {
        parsedDiscord = new URL(discordUrl);
      } catch {
        throw new HttpError(400, "Link Discord non valido.");
      }
      if (parsedDiscord.protocol !== "https:" || !["discord.gg", "discord.com"].includes(parsedDiscord.hostname)) {
        throw new HttpError(400, "Il link deve puntare a discord.gg o discord.com.");
      }
      db.prepare("UPDATE community SET kicker = ?, headline = ?, body = ?, discord_url = ?, banner_image_url = ?, banner_headline = ?, banner_body = ?, banner_button_text = ?, banner_button_url = ?, banner_enabled = ? WHERE id = 1")
        .run(kicker, headline, text, discordUrl, bannerImageUrl, bannerHeadline, bannerBody, bannerButtonText, bannerButtonUrl, Number(bannerEnabled));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === "/api/admin/monitoring" && method === "GET") {
      requireAdmin(req, "monitoring");
      const state = db.prepare("SELECT columns_json AS columns, rows_json AS rows, updated_at AS updatedAt FROM monitoring WHERE id = 1").get();
      sendJson(res, 200, {
        columns: JSON.parse(state.columns),
        rows: JSON.parse(state.rows),
        updatedAt: state.updatedAt
      });
      return;
    }
    if (pathname === "/api/admin/monitoring" && method === "PUT") {
      requireAdmin(req, "monitoring");
      const state = monitoringInput(await readJson(req));
      const updatedAt = new Date().toISOString();
      db.prepare("UPDATE monitoring SET columns_json = ?, rows_json = ?, updated_at = ? WHERE id = 1")
        .run(JSON.stringify(state.columns), JSON.stringify(state.rows), updatedAt);
      sendJson(res, 200, { ok: true, updatedAt });
      return;
    }
    if (pathname === "/api/admin/monitoring/pdf" && method === "POST") {
      requireAdmin(req, "monitoring");
      const state = monitoringInput(await readJson(req));
      const pdf = await createMonitoringPdf(state);
      res.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="monitoraggio-esports.pdf"',
        "Content-Length": pdf.length,
        "Cache-Control": "no-store"
      });
      res.end(pdf);
      return;
    }

    if (pathname === "/api/admin/accounting" && method === "GET") {
      requireAdmin(req, "accounting");
      const entries = db.prepare("SELECT * FROM accounting_entries ORDER BY entry_date DESC, id DESC").all();
      const movements = db.prepare("SELECT * FROM inventory_movements ORDER BY created_at DESC, id DESC").all();
      const summary = entries.reduce((result, entry) => {
        if (entry.entry_type === "ricavo") result.revenueCents += entry.amount_cents;
        else result.costCents += entry.amount_cents;
        return result;
      }, { revenueCents: 0, costCents: 0 });
      sendJson(res, 200, {
        entries: entries.map(entry => ({
          id: entry.id,
          entryDate: entry.entry_date,
          entryType: entry.entry_type,
          category: entry.category,
          description: entry.description,
          amount: entry.amount_cents / 100,
          vat: entry.vat_cents / 100,
          supplier: entry.supplier
        })),
        movements: movements.map(movement => ({
          id: movement.id,
          productId: movement.product_id,
          productName: movement.product_name,
          movementType: movement.movement_type,
          quantity: movement.quantity,
          reason: movement.reason,
          createdAt: movement.created_at
        })),
        summary: { revenue: summary.revenueCents / 100, costs: summary.costCents / 100, profit: (summary.revenueCents - summary.costCents) / 100 }
      });
      return;
    }
    if (pathname === "/api/admin/accounting" && method === "POST") {
      requireAdmin(req, "accounting");
      const entry = accountingEntryInput(await readJson(req));
      const result = db.prepare("INSERT INTO accounting_entries (entry_date, entry_type, category, description, amount_cents, vat_cents, supplier, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(entry.entryDate, entry.entryType, entry.category, entry.description, entry.amountCents, entry.vatCents, entry.supplier, new Date().toISOString());
      sendJson(res, 201, { id: Number(result.lastInsertRowid) });
      return;
    }
    const accountingRoute = pathname.match(/^\/api\/admin\/accounting\/(\d+)$/);
    if (accountingRoute && method === "DELETE") {
      requireAdmin(req, "accounting");
      const result = db.prepare("DELETE FROM accounting_entries WHERE id = ?").run(Number(accountingRoute[1]));
      if (result.changes === 0) throw new HttpError(404, "Movimento contabile non trovato.");
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === "/api/admin/inventory/movement" && method === "POST") {
      requireAdmin(req, "accounting");
      const body = await readJson(req);
      const productId = Number(body.productId);
      const quantity = Number(body.quantity);
      const movementType = body.movementType;
      const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
      if (!Number.isInteger(productId) || productId < 1) throw new HttpError(400, "Prodotto non valido.");
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) throw new HttpError(400, "Quantità non valida.");
      if (!["carico", "scarico", "rettifica"].includes(movementType)) throw new HttpError(400, "Tipo movimento non valido.");
      if (!reason) throw new HttpError(400, "La motivazione è obbligatoria.");
      const product = db.prepare("SELECT id, name, stock_quantity FROM products WHERE id = ?").get(productId);
      if (!product) throw new HttpError(404, "Prodotto non trovato.");
      runTransaction(() => {
        if (movementType === "carico") {
          db.prepare("UPDATE products SET stock_quantity = CASE WHEN stock_quantity >= 0 THEN stock_quantity + ? ELSE ? END WHERE id = ?")
            .run(quantity, quantity, productId);
        } else if (movementType === "scarico") {
          if (product.stock_quantity >= 0 && product.stock_quantity < quantity) throw new HttpError(409, "Quantità superiore alle giacenze disponibili.");
          db.prepare("UPDATE products SET stock_quantity = CASE WHEN stock_quantity >= 0 THEN stock_quantity - ? ELSE stock_quantity END WHERE id = ?")
            .run(quantity, productId);
        }
        db.prepare("INSERT INTO inventory_movements (product_id, product_name, movement_type, quantity, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)")
          .run(productId, product.name, movementType, quantity, reason, new Date().toISOString());
      });
      sendJson(res, 201, { ok: true });
      return;
    }

    if (pathname === "/api/admin/invoices" && method === "GET") {
      requireAdmin(req, "accounting");
      const invoices = db.prepare("SELECT * FROM invoices ORDER BY invoice_date DESC, id DESC").all();
      sendJson(res, 200, invoices.map(invoice => ({
        id: invoice.id,
        invoiceNumber: invoice.invoice_number,
        invoiceDate: invoice.invoice_date,
        customerName: invoice.customer_name,
        customerEmail: invoice.customer_email,
        customerAddress: invoice.customer_address,
        customerVat: invoice.customer_vat,
        customerTaxCode: invoice.customer_tax_code,
        subtotal: invoice.subtotal_cents / 100,
        vat: invoice.vat_cents / 100,
        total: invoice.total_cents / 100,
        items: JSON.parse(invoice.items_json),
        orderNumber: invoice.order_number,
        status: invoice.status
      })));
      return;
    }
    if (pathname === "/api/admin/invoices" && method === "POST") {
      requireAdmin(req, "accounting");
      const body = await readJson(req);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Dati fattura non validi.");
      const invoiceDate = typeof body.invoiceDate === "string" ? body.invoiceDate : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) throw new HttpError(400, "Data fattura non valida.");
      const customerName = requireText(body.customerName, "Cliente", 120);
      const customerEmail = typeof body.customerEmail === "string" ? body.customerEmail.trim().slice(0, 254) : "";
      const customerAddress = typeof body.customerAddress === "string" ? body.customerAddress.trim().slice(0, 400) : "";
      const customerVat = typeof body.customerVat === "string" ? body.customerVat.trim().slice(0, 40) : "";
      const customerTaxCode = typeof body.customerTaxCode === "string" ? body.customerTaxCode.trim().slice(0, 40) : "";
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 200) throw new HttpError(400, "La fattura deve contenere da 1 a 200 righe.");
      const items = body.items.map(item => {
        if (!item || typeof item.description !== "string" || !item.description.trim()) throw new HttpError(400, "Descrizione riga fattura mancante.");
        const quantity = Number(item.quantity);
        const unitPrice = Number(item.unitPrice);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) throw new HttpError(400, "Quantità fattura non valida.");
        if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1000000) throw new HttpError(400, "Prezzo fattura non valido.");
        return { description: item.description.trim().slice(0, 500), quantity, unitPriceCents: Math.round(unitPrice * 100) };
      });
      const subtotalCents = items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);
      const vatCents = Math.round(subtotalCents * 22 / 100);
      const totalCents = subtotalCents + vatCents;
      const datePart = invoiceDate.replaceAll("-", "");
      const count = db.prepare("SELECT COUNT(*) AS count FROM invoices").get().count;
      const invoiceNumber = `${datePart.slice(0, 4)}-${String(count + 1).padStart(4, "0")}`;
      const result = db.prepare("INSERT INTO invoices (invoice_number, invoice_date, customer_name, customer_email, customer_address, customer_vat, customer_tax_code, subtotal_cents, vat_cents, total_cents, items_json, order_number, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(invoiceNumber, invoiceDate, customerName, customerEmail, customerAddress, customerVat, customerTaxCode, subtotalCents, vatCents, totalCents, JSON.stringify(items), typeof body.orderNumber === "string" ? body.orderNumber.slice(0, 80) : "", new Date().toISOString());
      sendJson(res, 201, { id: Number(result.lastInsertRowid), invoiceNumber });
      return;
    }
    const invoicePdfRoute = pathname.match(/^\/api\/admin\/invoices\/(\d+)\/pdf$/);
    if (invoicePdfRoute && method === "GET") {
      requireAdmin(req, "accounting");
      const invoice = db.prepare("SELECT * FROM invoices WHERE id = ?").get(Number(invoicePdfRoute[1]));
      if (!invoice) throw new HttpError(404, "Fattura non trovata.");
      const pdf = await createInvoicePdf(invoice);
      res.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="fattura-${invoice.invoice_number}.pdf"`,
        "Content-Length": pdf.length,
        "Cache-Control": "no-store"
      });
      res.end(pdf);
      return;
    }

    if (pathname === "/api/admin/settings" && method === "GET") {
      requireAdmin(req, "settings");
      sendJson(res, 200, publicStoreSettings(db.prepare("SELECT * FROM store_settings WHERE id = 1").get()));
      return;
    }
    if (pathname === "/api/admin/settings" && method === "PUT") {
      requireAdmin(req, "settings");
      const settings = settingsInput(await readJson(req));
      db.prepare("UPDATE store_settings SET shipping_fee_cents = ?, free_shipping_threshold_cents = ?, promo_banner_enabled = ?, promo_banner_text = ?, contact_email = ?, contact_phone = ?, seo_title = ?, seo_description = ? WHERE id = 1")
        .run(settings.shippingFeeCents, settings.freeShippingThresholdCents, Number(settings.promoBannerEnabled), settings.promoBannerText, settings.contactEmail, settings.contactPhone, settings.seoTitle, settings.seoDescription);
      sendJson(res, 200, { ok: true });
      return;
    }
    if (pathname === "/api/admin/site-copy" && method === "GET") {
      requireAdmin(req, "site-copy");
      sendJson(res, 200, publicSiteCopy(db.prepare("SELECT * FROM site_copy WHERE id = 1").get()));
      return;
    }
    if (pathname === "/api/admin/site-copy" && method === "PUT") {
      requireAdmin(req, "site-copy");
      const siteCopy = siteCopyInput(await readJson(req));
      const columns = siteCopyFields.map(([, column]) => column);
      db.prepare(`UPDATE site_copy SET ${columns.map(column => `${column} = ?`).join(", ")} WHERE id = 1`)
        .run(...siteCopyFields.map(([key]) => siteCopy[key]));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === "/api/admin/coupons" && method === "GET") {
      requireAdmin(req, "coupons");
      const coupons = db.prepare("SELECT * FROM coupons ORDER BY id DESC").all().map(adminCoupon);
      sendJson(res, 200, coupons);
      return;
    }
    if (pathname === "/api/admin/coupons" && method === "POST") {
      requireAdmin(req, "coupons");
      const coupon = couponInput(await readJson(req));
      if (db.prepare("SELECT id FROM coupons WHERE code = ?").get(coupon.code)) throw new HttpError(409, "Esiste già un codice con questo nome.");
      const result = db.prepare("INSERT INTO coupons (code, discount_type, discount_value, minimum_subtotal_cents, usage_limit, expires_at, active) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(coupon.code, coupon.discountType, coupon.discountValue, coupon.minimumSubtotalCents, coupon.usageLimit, coupon.expiresAt, Number(coupon.active));
      sendJson(res, 201, { id: Number(result.lastInsertRowid) });
      return;
    }
    const couponRoute = pathname.match(/^\/api\/admin\/coupons\/(\d+)$/);
    if (couponRoute && ["PUT", "DELETE"].includes(method)) {
      requireAdmin(req, "coupons");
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
      requireAdmin(req, "sales");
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
      requireAdmin(req, "orders");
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
      requireAdmin(req, "orders");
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

  function renderProductPage(req, row) {
    const product = publicProduct(row);
    const siteUrl = (process.env.SITE_URL || `http://${req.headers.host || "127.0.0.1:8000"}`).replace(/\/$/, "");
    const productUrl = `${siteUrl}${product.url}`;
    const availability = product.stockQuantity === 0 ? "https://schema.org/OutOfStock" : "https://schema.org/InStock";
    const structuredData = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description: product.description,
      image: product.images,
      category: product.category,
      offers: {
        "@type": "Offer",
        url: productUrl,
        priceCurrency: "EUR",
        price: product.price.toFixed(2),
        availability
      }
    }).replace(/</g, "\\u003c");
    const thumbnails = product.images.map((image, index) => `
      <button class="thumbnail${index === 0 ? " is-active" : ""}" type="button" data-gallery-image data-src="${escapeHtml(image)}" data-alt="${escapeHtml(`${product.alt} — immagine ${index + 1}`)}" aria-label="Mostra immagine ${index + 1} di ${product.name}" aria-pressed="${index === 0}">
        <img src="${escapeHtml(image)}" alt="" loading="lazy">
      </button>`).join("");
    const stockText = product.stockQuantity === 0
      ? "Al momento non disponibile"
      : Number.isInteger(product.stockQuantity)
        ? `Disponibili: ${product.stockQuantity}`
        : "Disponibile";
    return `<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(product.name)} | ESPORTS GEAR</title>
  <meta name="description" content="${escapeHtml(product.description.slice(0, 160))}">
  <link rel="canonical" href="${escapeHtml(productUrl)}">
  <meta property="og:type" content="product">
  <meta property="og:title" content="${escapeHtml(product.name)}">
  <meta property="og:description" content="${escapeHtml(product.description.slice(0, 160))}">
  <meta property="og:image" content="${escapeHtml(product.image)}">
  <meta property="og:url" content="${escapeHtml(productUrl)}">
  <script type="application/ld+json">${structuredData}</script>
  <style>
    :root { color-scheme: dark; font-family: system-ui, sans-serif; background: #080b10; color: #f2f4f1; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; }
    a { color: inherit; }
    .page { width: min(1180px, calc(100% - 40px)); margin: 0 auto; padding: 28px 0 64px; }
    .topbar { display: flex; justify-content: space-between; align-items: center; padding-bottom: 24px; border-bottom: 1px solid #252b33; }
    .brand { font-weight: 900; letter-spacing: .08em; text-decoration: none; }
    .back { color: #c2c7cc; font-size: 13px; text-decoration: none; }
    .back:hover, .brand:hover { color: #ed1c24; }
    .product { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(320px, .9fr); gap: clamp(32px, 7vw, 88px); align-items: start; padding-top: 48px; }
    .gallery-main { width: 100%; aspect-ratio: 1 / 1; background: #141920; object-fit: cover; }
    .thumbnails { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 10px; padding-top: 12px; }
    .thumbnail { padding: 0; border: 1px solid #303741; background: #141920; cursor: pointer; }
    .thumbnail.is-active, .thumbnail:focus-visible { border-color: #ed1c24; outline: 1px solid #ed1c24; }
    .thumbnail img { display: block; width: 100%; aspect-ratio: 1 / 1; object-fit: cover; }
    .product-info { position: sticky; top: 24px; }
    .eyebrow { color: #ed1c24; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; }
    h1 { margin: 12px 0; font-size: clamp(32px, 5vw, 54px); line-height: 1.08; }
    .detail { color: #a7adb5; font-size: 14px; }
    .price { margin: 26px 0 8px; font-size: 28px; font-weight: 750; }
    .stock { color: #b6bdc5; font-size: 13px; }
    .description { margin-top: 30px; color: #d4d7da; line-height: 1.8; white-space: pre-line; }
    .add { width: 100%; margin-top: 28px; padding: 17px 20px; border: 0; background: #ed1c24; color: #fff; font-weight: 750; letter-spacing: .06em; text-transform: uppercase; cursor: pointer; }
    .add:hover:not(:disabled) { background: #c9141b; }
    .add:disabled { background: #474c53; cursor: not-allowed; }
    .status { min-height: 24px; color: #d4d7da; font-size: 13px; }
    @media (max-width: 760px) {
      .page { width: min(100% - 28px, 560px); padding-top: 18px; }
      .product { grid-template-columns: 1fr; gap: 28px; padding-top: 28px; }
      .product-info { position: static; }
    }
  </style>
</head>
<body>
  <main class="page">
    <header class="topbar">
      <a class="brand" href="/">ESPORTS GEAR</a>
      <a class="back" href="/#collezione">← Torna ai prodotti</a>
    </header>
    <article class="product">
      <section aria-label="Galleria immagini prodotto">
        <img class="gallery-main" id="gallery-main" src="${escapeHtml(product.image)}" alt="${escapeHtml(product.alt)}">
        ${product.images.length > 1 ? `<div class="thumbnails" aria-label="Seleziona un'immagine">${thumbnails}</div>` : ""}
      </section>
      <section class="product-info">
        <p class="eyebrow">${escapeHtml(product.category)}${product.tag ? ` · ${escapeHtml(product.tag)}` : ""}</p>
        <h1>${escapeHtml(product.name)}</h1>
        <p class="detail">${escapeHtml(product.detail)}</p>
        <p class="price">${new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(product.price)}</p>
        <p class="stock">${escapeHtml(stockText)}</p>
        <div class="description">${escapeHtml(product.description)}</div>
        <button class="add" id="add-to-cart" type="button" data-product-id="${product.id}" data-stock="${product.stockQuantity ?? ""}" ${product.stockQuantity === 0 ? "disabled" : ""}>${product.stockQuantity === 0 ? "Non disponibile" : "Aggiungi al carrello"}</button>
        <p class="status" id="cart-status" role="status" aria-live="polite"></p>
      </section>
    </article>
  </main>
  <script>
    document.querySelectorAll("[data-gallery-image]").forEach(button => {
      button.addEventListener("click", () => {
        const mainImage = document.getElementById("gallery-main");
        mainImage.src = button.dataset.src;
        mainImage.alt = button.dataset.alt;
        document.querySelectorAll("[data-gallery-image]").forEach(item => {
          const active = item === button;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-pressed", String(active));
        });
      });
    });
    document.getElementById("add-to-cart").addEventListener("click", event => {
      const button = event.currentTarget;
      const status = document.getElementById("cart-status");
      try {
        const saved = JSON.parse(localStorage.getItem("nexus-cart") || "{}");
        if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new Error("Carrello non valido.");
        const id = button.dataset.productId;
        const quantity = Number(saved[id]) || 0;
        const stock = button.dataset.stock === "" ? 99 : Math.min(99, Number(button.dataset.stock));
        if (quantity >= stock) {
          status.textContent = "Hai già aggiunto al carrello tutte le unità disponibili.";
          return;
        }
        saved[id] = quantity + 1;
        localStorage.setItem("nexus-cart", JSON.stringify(saved));
        status.textContent = "Prodotto aggiunto al carrello. Il carrello si aggiornerà tornando al negozio.";
      } catch {
        status.textContent = "Non è stato possibile aggiornare il carrello. Riprova dal negozio.";
      }
    });
  </script>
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
      const productRoute = url.pathname.match(/^\/prodotti\/(\d+)(?:\/([^/]+))?$/);
      if (productRoute) {
        const product = db.prepare("SELECT * FROM products WHERE id = ?").get(Number(productRoute[1]));
        if (!product) throw new HttpError(404, "Prodotto non trovato.");
        const productUrl = publicProduct(product).url;
        if (url.pathname !== productUrl) {
          res.writeHead(301, { Location: productUrl, "Cache-Control": "no-cache" });
          res.end();
          return;
        }
        const html = renderProductPage(req, product);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
        res.end(req.method === "HEAD" ? undefined : html);
        return;
      }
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
      const uploadedImageRoute = url.pathname.match(/^\/uploads\/products\/([a-f0-9]{32}\.(?:jpg|png|webp))$/);
      if (uploadedImageRoute) {
        const extension = path.extname(uploadedImageRoute[1]);
        const contentType = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" }[extension];
        let image;
        try {
          image = await fs.promises.readFile(path.join(productImageDir, uploadedImageRoute[1]));
        } catch (error) {
          if (error.code === "ENOENT") throw new HttpError(404, "Immagine non trovata.");
          throw error;
        }
        res.writeHead(200, {
          "Content-Type": contentType,
          "Content-Length": image.length,
          "Cache-Control": "public, max-age=31536000, immutable"
        });
        res.end(req.method === "HEAD" ? undefined : image);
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
