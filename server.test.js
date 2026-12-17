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

function adminOptions(method, body) {
  return {
    method,
    headers: {
      Cookie: sessionCookie,
      "X-CSRF-Token": csrfToken,
      ...(body === undefined ? {} : { "Content-Type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  };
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
  assert.match(await adminPage.text(), /id="monitoring-panel"/);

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

  const wrongPassword = await jsonRequest("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "password-errata" })
  });
  assert.equal(wrongPassword.response.status, 401);

  const login = await jsonRequest("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "TestPassword-2026!" })
  });
  assert.equal(login.response.status, 200);
  sessionCookie = login.response.headers.get("set-cookie").split(";")[0];
  csrfToken = login.body.csrfToken;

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
    category: "Mouse",
    price: 39.9,
    tag: "",
    image: "https://example.com/product.jpg",
    alt: "Immagine prodotto",
    stockQuantity: 3,
    lowStockThreshold: 2
  }));
  assert.equal(createdProduct.response.status, 201);
  const productList = await jsonRequest("/api/admin/products", adminOptions("GET"));
  const savedProduct = productList.body.find(product => product.id === createdProduct.body.id);
  assert.equal(savedProduct.stockQuantity, 3);
  assert.equal(savedProduct.lowStockThreshold, 2);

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
  const homePage = await fetch(`${baseUrl}/`);
  assert.match(await homePage.text(), /<title>Negozio test<\/title>/);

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
    discordUrl: "https://discord.gg/Nt8kT285P3"
  }));
  assert.equal(communityUpdate.response.status, 200);
  const updatedPublicData = await jsonRequest("/api/public");
  assert.equal(updatedPublicData.body.community.kicker, "Community aggiornata");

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
});
