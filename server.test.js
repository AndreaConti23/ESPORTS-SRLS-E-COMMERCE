const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { createAppServer } = require("./server");

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "esports-admin-test-"));
const sentOrderEmails = [];
const sentTrackingEmails = [];
let resolveOrderEmail;
const orderEmailSent = new Promise(resolve => {
  resolveOrderEmail = resolve;
});
let resolveTrackingEmail;
const trackingEmailSent = new Promise(resolve => {
  resolveTrackingEmail = resolve;
});
const server = createAppServer({
  dbPath: path.join(tempDir, "test.db"),
  adminPassword: "TestPassword-2026!",
  sendOrderEmail: async order => {
    sentOrderEmails.push(order);
    resolveOrderEmail(order);
  },
  sendTrackingEmail: async order => {
    sentTrackingEmails.push(order);
    resolveTrackingEmail(order);
  }
});
let baseUrl;
let sessionCookie;
let csrfToken;

before(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function jsonRequest(url, options = {}) {
  const response = await fetch(`${baseUrl}${url}`, options);
  return { response, body: await response.json() };
}

function sessionOptions(cookie, token, method, body) {
  return {
    method,
    headers: {
      Cookie: cookie,
      "X-CSRF-Token": token,
      ...(body === undefined ? {} : { "Content-Type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  };
}

function adminOptions(method, body) {
  return sessionOptions(sessionCookie, csrfToken, method, body);
}

test("the server can start with SMTP host configured before credentials are added", async () => {
  const savedSmtpEnv = {
    host: process.env.SMTP_HOST,
    user: process.env.SMTP_USER,
    password: process.env.SMTP_PASSWORD
  };
  process.env.SMTP_HOST = "sendm.cert.legalmail.it";
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASSWORD;
  let smtpServer;
  try {
    smtpServer = createAppServer({
      dbPath: path.join(tempDir, "smtp-unconfigured.db"),
      adminPassword: "TestPassword-2026!"
    });
    await new Promise(resolve => smtpServer.listen(0, "127.0.0.1", resolve));
  } finally {
    if (smtpServer?.listening) await new Promise(resolve => smtpServer.close(resolve));
    if (savedSmtpEnv.host === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = savedSmtpEnv.host;
    if (savedSmtpEnv.user === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = savedSmtpEnv.user;
    if (savedSmtpEnv.password === undefined) delete process.env.SMTP_PASSWORD;
    else process.env.SMTP_PASSWORD = savedSmtpEnv.password;
  }
});

test("admin login, CRUD contenuti, community e registrazione ordini", async () => {
  const adminPage = await fetch(`${baseUrl}/admin`);
  assert.equal(adminPage.status, 200);
  const adminHtml = await adminPage.text();
  assert.match(adminHtml, /id="monitoring-panel"/);
  assert.match(adminHtml, /id="monitoring-export-pdf"/);
  assert.match(adminHtml, /async function exportMonitoringPdf\(\)/);
  assert.match(adminHtml, /"X-CSRF-Token": csrfToken/);
  assert.match(adminHtml, /id="product-image-files" type="file"[^>]*multiple/);
  assert.match(adminHtml, /id="product-image-preview"/);
  assert.match(adminHtml, /id="site-copy-form"/);
  assert.match(adminHtml, /id="admin-user-form"/);
  assert.match(adminHtml, /id="admin-username"/);
  assert.match(adminHtml, /id="community-banner-enabled"/);
  assert.match(adminHtml, /id="community-banner-image"/);
  const unauthenticatedUpload = await jsonRequest("/api/admin/product-images", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mimeType: "image/png", data: "AA==" })
  });
  assert.equal(unauthenticatedUpload.response.status, 401);

  const checkoutWithoutStripe = await jsonRequest("/api/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Cliente Test",
      email: "cliente@example.com",
      address: "Via di test 1",
      items: [{ id: 1, quantity: 1 }]
    })
  });
  assert.equal(checkoutWithoutStripe.response.status, 503);

  const originalFetch = global.fetch;
  const originalStripeKey = process.env.STRIPE_SECRET_KEY;
  let stripeCheckoutParams;
  process.env.STRIPE_SECRET_KEY = "sk_test_placeholder_for_test";
  global.fetch = async (input, options) => {
    if (String(input) === "https://api.stripe.com/v1/checkout/sessions") {
      stripeCheckoutParams = new URLSearchParams(options.body);
      return new Response(JSON.stringify({
        id: "cs_test_checkout",
        url: "https://checkout.stripe.com/c/pay/test",
        expires_at: Math.floor(Date.now() / 1000) + 35 * 60
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return originalFetch(input, options);
  };
  let stripeCheckout;
  try {
    stripeCheckout = await jsonRequest("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Cliente Test",
        email: "cliente@example.com",
        address: "Via di test 1",
        items: [{ id: 1, quantity: 1 }]
      })
    });
  } finally {
    global.fetch = originalFetch;
    if (originalStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = originalStripeKey;
  }
  assert.equal(stripeCheckout.response.status, 200);
  assert.equal(stripeCheckout.body.url, "https://checkout.stripe.com/c/pay/test");
  assert.equal(stripeCheckoutParams.get("line_items[0][price_data][currency]"), "eur");
  assert.equal(stripeCheckoutParams.get("line_items[0][price_data][unit_amount]"), "8900");
  assert.equal(stripeCheckoutParams.get("line_items[0][price_data][product_data][name]"), "Phantom X Pro");
  assert.equal(stripeCheckoutParams.has("line_items[0][product_data][name]"), false);

  const originalWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const webhookSecret = "whsec_test_notification_secret";
  process.env.STRIPE_WEBHOOK_SECRET = webhookSecret;
  const paidEvent = {
    id: "evt_test_paid_order",
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        object: "checkout.session",
        payment_status: "paid",
        metadata: {
          order_number: stripeCheckout.body.orderNumber,
          customer_name: "Cliente Test",
          customer_email: "cliente@example.com",
          shipping_address: "Via di test 1",
          order_items: stripeCheckoutParams.get("metadata[order_items]")
        }
      }
    }
  };
  const webhookBody = JSON.stringify(paidEvent);
  const webhookTimestamp = Math.floor(Date.now() / 1000);
  const webhookSignature = crypto.createHmac("sha256", webhookSecret)
    .update(`${webhookTimestamp}.${webhookBody}`)
    .digest("hex");
  const deliverWebhook = () => fetch(`${baseUrl}/api/stripe/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Stripe-Signature": `t=${webhookTimestamp},v1=${webhookSignature}`
    },
    body: webhookBody
  });
  try {
    const paidWebhook = await deliverWebhook();
    assert.equal(paidWebhook.status, 200);
    await orderEmailSent;
    assert.equal(sentOrderEmails.length, 1);
    assert.equal(sentOrderEmails[0].orderNumber, stripeCheckout.body.orderNumber);
    assert.equal(sentOrderEmails[0].customerName, "Cliente Test");

    const duplicateWebhook = await deliverWebhook();
    assert.equal(duplicateWebhook.status, 200);
    await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(sentOrderEmails.length, 1);
  } finally {
    if (originalWebhookSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = originalWebhookSecret;
  }

  const unauthenticated = await jsonRequest("/api/admin/posts");
  assert.equal(unauthenticated.response.status, 401);
  const unauthenticatedMonitoring = await jsonRequest("/api/admin/monitoring");
  assert.equal(unauthenticatedMonitoring.response.status, 401);
  const unauthenticatedMonitoringPdf = await jsonRequest("/api/admin/monitoring/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ columns: [{ id: "column-test", name: "Test" }], rows: [] })
  });
  assert.equal(unauthenticatedMonitoringPdf.response.status, 401);
  const unauthenticatedAccounting = await jsonRequest("/api/admin/accounting");
  assert.equal(unauthenticatedAccounting.response.status, 401);
  const unauthenticatedInvoices = await jsonRequest("/api/admin/invoices");
  assert.equal(unauthenticatedInvoices.response.status, 401);
  const unauthenticatedSiteCopy = await jsonRequest("/api/admin/site-copy");
  assert.equal(unauthenticatedSiteCopy.response.status, 401);
  const unauthenticatedUsers = await jsonRequest("/api/admin/users");
  assert.equal(unauthenticatedUsers.response.status, 401);

  const wrongPassword = await jsonRequest("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "password-errata" })
  });
  assert.equal(wrongPassword.response.status, 401);

  const login = await jsonRequest("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "TestPassword-2026!" })
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.body.user.username, "admin");
  assert.equal(login.body.user.role, "admin");
  sessionCookie = login.response.headers.get("set-cookie").split(";")[0];
  csrfToken = login.body.csrfToken;

  const bootstrapUser = await jsonRequest("/api/admin/users", adminOptions("GET"));
  assert.equal(bootstrapUser.response.status, 200);
  assert.equal(bootstrapUser.body.length, 1);
  assert.equal(bootstrapUser.body[0].isBootstrap, true);

  const contentUser = await jsonRequest("/api/admin/users", adminOptions("POST", {
    username: "editor",
    password: "EditorPassword-2026!",
    role: "content"
  }));
  assert.equal(contentUser.response.status, 201);
  assert.equal(contentUser.body.role, "content");
  const duplicateUser = await jsonRequest("/api/admin/users", adminOptions("POST", {
    username: "EDITOR",
    password: "AnotherPassword-2026!",
    role: "orders"
  }));
  assert.equal(duplicateUser.response.status, 409);

  const ordersUser = await jsonRequest("/api/admin/users", adminOptions("POST", {
    username: "warehouse",
    password: "OrdersPassword-2026!",
    role: "orders"
  }));
  assert.equal(ordersUser.response.status, 201);
  const ordersLogin = await jsonRequest("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "warehouse", password: "OrdersPassword-2026!" })
  });
  assert.equal(ordersLogin.response.status, 200);
  const ordersCookie = ordersLogin.response.headers.get("set-cookie").split(";")[0];
  const ordersOptions = (method, body) => sessionOptions(ordersCookie, ordersLogin.body.csrfToken, method, body);
  assert.equal((await jsonRequest("/api/admin/orders", ordersOptions("GET"))).response.status, 200);
  assert.equal((await jsonRequest("/api/admin/products", ordersOptions("GET"))).response.status, 403);
  assert.equal((await jsonRequest("/api/admin/users", ordersOptions("GET"))).response.status, 403);

  const editorLogin = await jsonRequest("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "editor", password: "EditorPassword-2026!" })
  });
  assert.equal(editorLogin.response.status, 200);
  const editorCookie = editorLogin.response.headers.get("set-cookie").split(";")[0];
  const editorOptions = (method, body) => sessionOptions(editorCookie, editorLogin.body.csrfToken, method, body);
  assert.equal((await jsonRequest("/api/admin/products", editorOptions("GET"))).response.status, 200);
  assert.equal((await jsonRequest("/api/admin/site-copy", editorOptions("GET"))).response.status, 200);
  assert.equal((await jsonRequest("/api/admin/orders", editorOptions("GET"))).response.status, 403);
  assert.equal((await jsonRequest("/api/admin/settings", editorOptions("GET"))).response.status, 403);

  const disabledEditor = await jsonRequest(`/api/admin/users/${contentUser.body.id}`, adminOptions("PUT", {
    role: "content",
    active: false,
    password: ""
  }));
  assert.equal(disabledEditor.response.status, 200);
  assert.equal((await jsonRequest("/api/admin/session", editorOptions("GET"))).body.authenticated, false);

  const pngData = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/sQAAAAASUVORK5CYII=";
  const uploadedImage = await jsonRequest("/api/admin/product-images", adminOptions("POST", {
    mimeType: "image/png",
    data: pngData
  }));
  assert.equal(uploadedImage.response.status, 201);
  assert.match(uploadedImage.body.url, /^\/uploads\/products\/[a-f0-9]{32}\.png$/);
  const storedImage = await fetch(`${baseUrl}${uploadedImage.body.url}`);
  assert.equal(storedImage.status, 200);
  assert.equal(storedImage.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await storedImage.arrayBuffer()), Buffer.from(pngData, "base64"));

  const invalidUploadedImage = await jsonRequest("/api/admin/product-images", adminOptions("POST", {
    mimeType: "image/png",
    data: Buffer.from("not an image").toString("base64")
  }));
  assert.equal(invalidUploadedImage.response.status, 400);

  const initialMonitoring = await jsonRequest("/api/admin/monitoring", adminOptions("GET"));
  assert.equal(initialMonitoring.response.status, 200);
  assert.equal(initialMonitoring.body.columns.length, 5);
  assert.deepEqual(initialMonitoring.body.rows, []);
  const stripeOrders = await jsonRequest("/api/admin/orders", adminOptions("GET"));
  assert.ok(stripeOrders.body.some(item => item.orderNumber === stripeCheckout.body.orderNumber));

  const visitorId = "123e4567-e89b-42d3-a456-426614174000";
  const visit = await jsonRequest("/api/visits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visitorId, pageView: true })
  });
  assert.equal(visit.response.status, 202);
  const analytics = await jsonRequest("/api/admin/analytics", adminOptions("GET"));
  assert.equal(analytics.response.status, 200);
  assert.equal(analytics.body.totalPageViews, 1);
  assert.equal(analytics.body.activeSessions, 1);

  const leave = await jsonRequest("/api/visits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visitorId, event: "leave" })
  });
  assert.equal(leave.response.status, 202);
  const inactiveAnalytics = await jsonRequest("/api/admin/analytics", adminOptions("GET"));
  assert.equal(inactiveAnalytics.body.activeSessions, 0);

  const createdPost = await jsonRequest("/api/admin/posts", adminOptions("POST", {
    title: "Notizia di test",
    category: "Community",
    summary: "Sommario di test.",
    body: "Testo completo della notizia.",
    image: "https://example.com/news.jpg",
    date: "2026-12-12",
    published: true
  }));
  assert.equal(createdPost.response.status, 201);

  const updatedPost = await jsonRequest(`/api/admin/posts/${createdPost.body.id}`, adminOptions("PUT", {
    title: "Notizia aggiornata",
    category: "Community",
    summary: "Sommario aggiornato.",
    body: "Testo aggiornato.",
    image: "https://example.com/news.jpg",
    date: "2026-12-12",
    published: true,
    seoTitle: "Titolo SEO aggiornato",
    seoDescription: "Descrizione SEO aggiornata."
  }));
  assert.equal(updatedPost.response.status, 200);

  const publicData = await jsonRequest("/api/public");
  assert.ok(publicData.body.posts.some(post => post.title === "Notizia aggiornata"));
  const articlePage = await fetch(`${baseUrl}${publicData.body.posts.find(post => post.title === "Notizia aggiornata").url}`);
  assert.equal(articlePage.status, 200);
  const articleHtml = await articlePage.text();
  assert.match(articleHtml, /<title>Titolo SEO aggiornato<\/title>/);
  assert.match(articleHtml, /name="description" content="Descrizione SEO aggiornata\."/);

  const createdProduct = await jsonRequest("/api/admin/products", adminOptions("POST", {
    name: "Prodotto di test",
    detail: "Dettaglio",
    description: "Descrizione completa del prodotto di test.",
    category: "Mouse",
    price: 39.9,
    tag: "",
    images: [
      uploadedImage.body.url,
      ...Array.from({ length: 14 }, (_, index) => `https://example.com/product-${index + 2}.jpg`)
    ],
    alt: "Immagine prodotto",
    stockQuantity: 3,
    lowStockThreshold: 2
  }));
  assert.equal(createdProduct.response.status, 201);
  const productList = await jsonRequest("/api/admin/products", adminOptions("GET"));
  const savedProduct = productList.body.find(product => product.id === createdProduct.body.id);
  assert.equal(savedProduct.stockQuantity, 3);
  assert.equal(savedProduct.lowStockThreshold, 2);
  assert.equal(savedProduct.description, "Descrizione completa del prodotto di test.");
  assert.equal(savedProduct.images.length, 15);
  assert.equal(savedProduct.image, uploadedImage.body.url);
  assert.match(savedProduct.url, /^\/prodotti\/\d+\/prodotto-di-test$/);

  const productPage = await fetch(`${baseUrl}${savedProduct.url}`);
  assert.equal(productPage.status, 200);
  const productHtml = await productPage.text();
  assert.match(productHtml, /<title>Prodotto di test \| ESPORTS GEAR<\/title>/);
  assert.match(productHtml, /class="brand" href="\/">ESPORTS GEAR/);
  assert.match(productHtml, /Descrizione completa del prodotto di test\./);
  assert.match(productHtml, /39,90\u00a0€/);
  assert.equal((productHtml.match(/aria-label="Mostra immagine/g) || []).length, 15);

  const invalidImageCount = await jsonRequest("/api/admin/products", adminOptions("POST", {
    name: "Prodotto troppe immagini",
    detail: "Test limite galleria",
    description: "Test limite galleria immagini.",
    category: "Mouse",
    price: 39.9,
    images: Array.from({ length: 16 }, (_, index) => `https://example.com/product-${index}.jpg`),
    alt: "Immagine prodotto"
  }));
  assert.equal(invalidImageCount.response.status, 400);

  const invalidStock = await jsonRequest(`/api/admin/products/${createdProduct.body.id}`, adminOptions("PUT", {
    name: "Prodotto di test",
    detail: "Dettaglio",
    category: "Mouse",
    price: 39.9,
    tag: "",
    image: "https://example.com/product.jpg",
    alt: "Immagine prodotto",
    stockQuantity: -2,
    lowStockThreshold: 2
  }));
  assert.equal(invalidStock.response.status, 400);

  const initialStoreSettings = await jsonRequest("/api/admin/settings", adminOptions("GET"));
  assert.equal(initialStoreSettings.body.seoTitle, "ESPORTS GEAR — Il tuo setup. Il tuo game.");
  const settingsUpdate = await jsonRequest("/api/admin/settings", adminOptions("PUT", {
    shippingFee: 4.9,
    freeShippingThreshold: 100,
    promoBannerEnabled: false,
    promoBannerText: "Promozione di test",
    contactEmail: "negozio@example.com",
    contactPhone: "+39 123 456",
    seoTitle: "Negozio test",
    seoDescription: "Descrizione negozio test."
  }));
  assert.equal(settingsUpdate.response.status, 200);
  const settingsResponse = await jsonRequest("/api/admin/settings", adminOptions("GET"));
  assert.equal(settingsResponse.body.shippingFee, 4.9);
  assert.equal(settingsResponse.body.freeShippingThreshold, 100);
  assert.equal(settingsResponse.body.contactEmail, "negozio@example.com");
  const publicSettings = await jsonRequest("/api/public");
  assert.equal(publicSettings.body.settings.promoBannerEnabled, false);
  assert.equal(publicSettings.body.siteCopy.heroTitle, "Gioca.\nConquista.");
  const adminSiteCopy = await jsonRequest("/api/admin/site-copy", adminOptions("GET"));
  const siteCopyUpdate = await jsonRequest("/api/admin/site-copy", adminOptions("PUT", {
    ...adminSiteCopy.body,
    heroTitle: "Gioca.\nConquista il match.",
    newsletterSuccess: "Iscrizione completata."
  }));
  assert.equal(siteCopyUpdate.response.status, 200);
  const updatedSiteCopy = await jsonRequest("/api/public");
  assert.equal(updatedSiteCopy.body.siteCopy.heroTitle, "Gioca.\nConquista il match.");
  assert.equal(updatedSiteCopy.body.siteCopy.newsletterSuccess, "Iscrizione completata.");
  const invalidSiteCopy = await jsonRequest("/api/admin/site-copy", adminOptions("PUT", {
    ...adminSiteCopy.body,
    heroTitle: ""
  }));
  assert.equal(invalidSiteCopy.response.status, 400);
  const homePage = await fetch(`${baseUrl}/`);
  const homeHtml = await homePage.text();
  assert.match(homeHtml, /<title>Negozio test<\/title>/);
  assert.match(homeHtml, /id="hero-kicker"/);
  assert.match(homeHtml, /class="cart-icon"/);
  assert.match(homeHtml, /class="wordmark" href="#" aria-label="ESPORTS GEAR/);
  assert.match(homeHtml, /class="footer-brand" href="#">ESPORTS GEAR/);
  assert.match(homeHtml, /Il tuo setup\. Il tuo game\./);
  assert.match(homeHtml, /id="language-toggle"/);
  assert.match(homeHtml, /data-language="fr"/);
  assert.match(homeHtml, /data-language="pt"/);
  assert.match(homeHtml, /class="footer-company"/);
  assert.match(homeHtml, /P\. IVA \/ C\.F\.: 03345070605/);
  assert.doesNotMatch(homeHtml, /href="\/admin"/);

  const createdCoupon = await jsonRequest("/api/admin/coupons", adminOptions("POST", {
    code: "TEST10",
    discountType: "percent",
    discountValue: 10,
    minimumSubtotal: 20,
    usageLimit: 5,
    expiresAt: "",
    active: true
  }));
  assert.equal(createdCoupon.response.status, 201);
  const coupons = await jsonRequest("/api/admin/coupons", adminOptions("GET"));
  assert.equal(coupons.body[0].code, "TEST10");
  assert.equal(coupons.body[0].discountValue, 10);
  const duplicateCoupon = await jsonRequest("/api/admin/coupons", adminOptions("POST", {
    code: "test10",
    discountType: "percent",
    discountValue: 10,
    minimumSubtotal: 0,
    usageLimit: 0,
    expiresAt: "",
    active: true
  }));
  assert.equal(duplicateCoupon.response.status, 409);
  const invalidCoupon = await jsonRequest("/api/admin/coupons", adminOptions("POST", {
    code: "BAD!",
    discountType: "percent",
    discountValue: 101,
    minimumSubtotal: 0,
    usageLimit: 0,
    expiresAt: "",
    active: true
  }));
  assert.equal(invalidCoupon.response.status, 400);
  const updatedCoupon = await jsonRequest(`/api/admin/coupons/${createdCoupon.body.id}`, adminOptions("PUT", {
    code: "TEST10",
    discountType: "fixed",
    discountValue: 5,
    minimumSubtotal: 20,
    usageLimit: 5,
    expiresAt: "",
    active: false
  }));
  assert.equal(updatedCoupon.response.status, 200);
  const deletedCoupon = await jsonRequest(`/api/admin/coupons/${createdCoupon.body.id}`, adminOptions("DELETE"));
  assert.equal(deletedCoupon.response.status, 200);

  const order = await jsonRequest("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Cliente Test",
      email: "cliente@example.com",
      address: "Via di test 1",
      items: [{ id: createdProduct.body.id, quantity: 2 }]
    })
  });
  assert.equal(order.response.status, 201);
  assert.equal(order.body.subtotal, 79.8);

  const orders = await jsonRequest("/api/admin/orders", adminOptions("GET"));
  assert.equal(orders.response.status, 200);
  assert.equal(orders.body[0].orderNumber, order.body.orderNumber);

  const orderStatus = await jsonRequest(`/api/admin/orders/${orders.body[0].id}`, adminOptions("PATCH", { status: "In preparazione" }));
  assert.equal(orderStatus.response.status, 200);
  const trackedOrder = await jsonRequest(`/api/admin/orders/${orders.body[0].id}`, adminOptions("PATCH", {
    status: "Spedito",
    trackingCarrier: "Corriere test",
    trackingNumber: "TRACK-123"
  }));
  assert.equal(trackedOrder.response.status, 200);
  assert.equal(trackedOrder.body.trackingNotificationQueued, true);
  await trackingEmailSent;
  assert.equal(sentTrackingEmails.length, 1);
  assert.equal(sentTrackingEmails[0].email, "cliente@example.com");
  assert.equal(sentTrackingEmails[0].trackingCarrier, "Corriere test");
  assert.equal(sentTrackingEmails[0].trackingNumber, "TRACK-123");
  const repeatedTrackingSave = await jsonRequest(`/api/admin/orders/${orders.body[0].id}`, adminOptions("PATCH", {
    status: "Spedito",
    trackingCarrier: "Corriere test",
    trackingNumber: "TRACK-123"
  }));
  assert.equal(repeatedTrackingSave.body.trackingNotificationQueued, false);
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(sentTrackingEmails.length, 1);
  const savedOrder = await jsonRequest("/api/admin/orders", adminOptions("GET"));
  assert.equal(savedOrder.body[0].trackingCarrier, "Corriere test");
  assert.equal(savedOrder.body[0].trackingNumber, "TRACK-123");
  const sales = await jsonRequest("/api/admin/sales?days=30", adminOptions("GET"));
  assert.equal(sales.response.status, 200);
  assert.equal(sales.body.orderCount, 2);
  assert.equal(sales.body.revenue, 168.8);
  assert.equal(sales.body.topProducts[0].name, "Prodotto di test");
  const invalidSalesRange = await jsonRequest("/api/admin/sales?days=10", adminOptions("GET"));
  assert.equal(invalidSalesRange.response.status, 400);

  const community = await jsonRequest("/api/admin/community", adminOptions("GET"));
  assert.equal(community.response.status, 200);
  assert.equal(community.body.discordUrl, "https://discord.gg/Nt8kT285P3");

  const communityUpdate = await jsonRequest("/api/admin/community", adminOptions("PUT", {
    kicker: "Community aggiornata",
    headline: "Nuovo titolo",
    body: "Nuova descrizione.",
    discordUrl: "https://discord.gg/Nt8kT285P3",
    bannerEnabled: true,
    bannerImageUrl: "https://example.com/community-banner.jpg",
    bannerHeadline: "Secondo banner",
    bannerBody: "Testo banner modificabile.",
    bannerButtonText: "Scopri di più",
    bannerButtonUrl: "https://example.com/community"
  }));
  assert.equal(communityUpdate.response.status, 200);
  const updatedPublicData = await jsonRequest("/api/public");
  assert.equal(updatedPublicData.body.community.kicker, "Community aggiornata");
  assert.equal(updatedPublicData.body.community.bannerEnabled, true);
  assert.equal(updatedPublicData.body.community.bannerHeadline, "Secondo banner");
  assert.equal(updatedPublicData.body.community.bannerButtonUrl, "https://example.com/community");

  const invalidCommunityBanner = await jsonRequest("/api/admin/community", adminOptions("PUT", {
    kicker: "Community aggiornata",
    headline: "Nuovo titolo",
    body: "Nuova descrizione.",
    discordUrl: "https://discord.gg/Nt8kT285P3",
    bannerEnabled: true,
    bannerImageUrl: "javascript:alert(1)",
    bannerHeadline: "Secondo banner",
    bannerBody: "Testo banner.",
    bannerButtonText: "Apri",
    bannerButtonUrl: "javascript:alert(1)"
  }));
  assert.equal(invalidCommunityBanner.response.status, 400);

  const monitoringData = {
    columns: [{ id: "column-date", name: "Data" }, { id: "column-notes", name: "Note" }],
    rows: [{ id: "row-first", cells: { "column-date": "2026-10-12", "column-notes": "Scrim settimanale" } }]
  };
  const monitoringUpdate = await jsonRequest("/api/admin/monitoring", adminOptions("PUT", monitoringData));
  assert.equal(monitoringUpdate.response.status, 200);
  const savedMonitoring = await jsonRequest("/api/admin/monitoring", adminOptions("GET"));
  assert.deepEqual(savedMonitoring.body.columns, monitoringData.columns);
  assert.deepEqual(savedMonitoring.body.rows, monitoringData.rows);
  assert.ok(savedMonitoring.body.updatedAt);
  const monitoringPdf = await fetch(`${baseUrl}/api/admin/monitoring/pdf`, adminOptions("POST", monitoringData));
  assert.equal(monitoringPdf.status, 200);
  assert.equal(monitoringPdf.headers.get("content-type"), "application/pdf");
  assert.match(monitoringPdf.headers.get("content-disposition"), /monitoraggio-esports\.pdf/);
  const pdfBytes = Buffer.from(await monitoringPdf.arrayBuffer());
  assert.ok(pdfBytes.length > 100);
  assert.equal(pdfBytes.subarray(0, 4).toString("ascii"), "%PDF");

  const invalidMonitoring = await jsonRequest("/api/admin/monitoring", adminOptions("PUT", {
    columns: [{ id: "duplicate", name: "Una" }, { id: "duplicate", name: "Due" }],
    rows: []
  }));
  assert.equal(invalidMonitoring.response.status, 400);

  const missingMonitoring = await jsonRequest("/api/admin/monitoring", adminOptions("PUT", null));
  assert.equal(missingMonitoring.response.status, 400);
  const oversizedCell = await jsonRequest("/api/admin/monitoring", adminOptions("PUT", {
    columns: [{ id: "column-text", name: "Testo" }],
    rows: [{ id: "row-long", cells: { "column-text": "x".repeat(5001) } }]
  }));
  assert.equal(oversizedCell.response.status, 400);

  const accountingEntry = await jsonRequest("/api/admin/accounting", adminOptions("POST", {
    entryDate: "2026-12-19",
    entryType: "costo",
    category: "Forniture",
    description: "Acquisto materiali",
    supplier: "Fornitore test",
    amount: 100,
    vat: 22
  }));
  assert.equal(accountingEntry.response.status, 201);
  const accountingList = await jsonRequest("/api/admin/accounting", adminOptions("GET"));
  assert.equal(accountingList.response.status, 200);
  assert.equal(accountingList.body.entries[0].description, "Acquisto materiali");

  const invoiceCreate = await jsonRequest("/api/admin/invoices", adminOptions("POST", {
    invoiceDate: "2026-12-19",
    customerName: "Cliente Test",
    customerEmail: "cliente@example.com",
    customerAddress: "Via Test 1",
    customerVat: "12345678901",
    customerTaxCode: "RSSMRA80A01H501U",
    items: [{ description: "Prodotto test", quantity: 2, unitPrice: 50 }]
  }));
  assert.equal(invoiceCreate.response.status, 201);
  assert.ok(invoiceCreate.body.invoiceNumber);
  const invoicePdf = await fetch(`${baseUrl}/api/admin/invoices/${invoiceCreate.body.id}/pdf`, adminOptions("GET"));
  assert.equal(invoicePdf.status, 200);
  assert.equal(invoicePdf.headers.get("content-type"), "application/pdf");
});
