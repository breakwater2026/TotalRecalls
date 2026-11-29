/**
 * TotalRecalls fulfillment worker (live script name: `paddle-webhook`).
 *
 * Chain: Paddle `transaction.completed` → verify HMAC → mint a TR-… key →
 * email it via Resend → record it in D1 → the desktop app validates it at
 * `POST /api/licenses/verify`.
 *
 * Mail delivery goes straight to Resend's API. An earlier revision relayed
 * through Courier (api.courier.com), which needed a per-environment provider
 * integration to be configured in Courier's dashboard before the email
 * channel could route at all; that integration never took, and Courier
 * answered every send with `UNROUTABLE / "None of provider(s) courier is
 * configured for channel email"`. Resend is a single credential with no
 * per-environment plumbing, and was verified delivering end to end.
 *
 * Required secrets:
 *   PADDLE_WEBHOOK_SECRET  notification destination's endpoint_secret_key
 *   RESEND_API_KEY         Resend key (re_…), "sending access"
 *   MAIL_FROM              e.g. "TotalRecalls <licenses@totalrecalls.app>".
 *                          Until the Resend domain is verified, the only
 *                          sender that delivers is onboarding@resend.dev and
 *                          the only recipient is the Resend signup address.
 *   PADDLE_API_KEY         Paddle API key, to resolve the buyer email when the
 *                          webhook payload omits it
 * Bindings: DB (D1 tr-website-db), EMAILS_KV (KV, retained)
 */

const RESEND_SEND_URL = 'https://api.resend.com/emails';
const PADDLE_API = 'https://api.paddle.com';
const MAX_INSTANCES = 3;
const DEFAULT_FROM = 'TotalRecalls <licenses@totalrecalls.app>';

/* ------------------------------------------------------------------ *
 * Entitlement tokens
 *
 * The clients verify these offline (ECDSA P-256, public key pinned in
 * totalrecalls/licensing.py and Services/licensing.ts), so `valid: true` in a
 * response is not the only thing standing between a forger and Pro: the token
 * is the proof, and only this Worker holds the private half.
 *
 * LICENSE_SIGNING_KEY (PEM, PKCS#8) must be set as a secret:
 *   npx wrangler secret put LICENSE_SIGNING_KEY --config paddle-fulfillment-worker/wrangler.toml
 * With it unset the Worker still answers, just without tokens — every client
 * then falls back to the old "server said so" behaviour.
 * ------------------------------------------------------------------ */
const TOKEN_VERSION = 'v1';
const TOKEN_TTL_SECONDS = 400 * 24 * 60 * 60;

/* Verification is unauthenticated by design (the app calls it before it has any
 * credential), so it is also the endpoint most worth strangling. 40 requests
 * per IP per 10 minutes is ~5x what a real activation + re-check needs. */
const RATE_LIMIT_MAX = 40;
const RATE_LIMIT_WINDOW_SECONDS = 600;
let rateTableReady = false;
let signingKeyPromise = null;

function b64url(bytes) {
  let binary = '';
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i++) binary += String.fromCharCode(view[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem) {
  const body = String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const binary = atob(body);
  const der = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) der[i] = binary.charCodeAt(i);
  return der.buffer;
}

function signingKey(env) {
  if (!env.LICENSE_SIGNING_KEY) return Promise.resolve(null);
  if (!signingKeyPromise) {
    signingKeyPromise = crypto.subtle
      .importKey(
        'pkcs8',
        pemToDer(env.LICENSE_SIGNING_KEY),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign'],
      )
      .catch((err) => {
        console.error('LICENSE_SIGNING_KEY unusable:', err.message);
        signingKeyPromise = null;
        return null;
      });
  }
  return signingKeyPromise;
}

/** First 16 hex of SHA-256(value) — binds a token to one machine identity. */
async function digest16(value) {
  const bytes = new TextEncoder().encode(String(value || ''));
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

async function signToken(env, { key, instanceId, product, instanceName }) {
  const signKey = await signingKey(env);
  if (!signKey) return '';
  const payload = {
    k: key,
    i: instanceId,
    p: product === 'sse' ? 'sse' : 'pro',
    e: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  };
  // `n` binds the token to the machine the activation was registered from, so a
  // copied license.json / localStorage blob fails verification elsewhere. Omitted
  // when we do not know the name (clients must accept tokens without it).
  if (instanceName) payload.n = await digest16(instanceName);
  const encoded = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signKey,
    new TextEncoder().encode(encoded),
  );
  return `${TOKEN_VERSION}.${encoded}.${b64url(signature)}`;
}

async function ensureRateTable(env) {
  if (rateTableReady) return;
  await env.DB.batch([
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS verify_rate (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, created_at TEXT NOT NULL)',
    ),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_verify_rate_ip ON verify_rate (ip, created_at)'),
  ]);
  rateTableReady = true;
}

/**
 * Sliding-window limiter. Fails OPEN: a D1 hiccup must never lock buyers out of
 * activation, so an error here costs the limit, not the request.
 */
async function rateLimit(env, ip) {
  // A missing CF-Connecting-IP used to mean "no limit at all". Bucket it instead:
  // a shared bucket is still a limit, and Cloudflare sets the header in practice.
  const bucket = ip || 'unknown';
  try {
    await ensureRateTable(env);
    const since = new Date(Date.now() - RATE_LIMIT_WINDOW_SECONDS * 1000).toISOString();
    // Count first: insert-then-count let request MAX+1 through, because the request
    // under test counted itself.
    const row = await env.DB
      .prepare('SELECT COUNT(*) AS n FROM verify_rate WHERE ip = ? AND created_at >= ?')
      .bind(bucket, since)
      .first();
    const seen = (row && row.n) || 0;
    if (seen >= RATE_LIMIT_MAX) return false;
    await env.DB
      .prepare('INSERT INTO verify_rate (ip, created_at) VALUES (?, ?)')
      .bind(bucket, new Date().toISOString())
      .run();
    if (Math.random() < 0.05) {
      await env.DB.prepare('DELETE FROM verify_rate WHERE created_at < ?').bind(since).run();
    }
    return true;
  } catch (err) {
    console.error('rate limit unavailable:', err.message);
    return true;
  }
}

/**
 * Where sale notifications go. Fulfillment used to be completely silent: a sale
 * completed, a key was minted, and the only evidence lived in D1 — which the
 * owner cannot see without API access. The owner's mailbox is also the stated
 * control point over issued keys (Cloudflare Email Routing forwards every
 * @totalrecalls.app prefix there). Override with the NOTIFY_TO secret.
 */
const DEFAULT_NOTIFY_TO = 'totalrecalls.app@gmail.com';
const DOWNLOAD_URL = 'https://totalrecalls.app/download/';
const SSE_DOWNLOAD_URL = 'https://totalrecalls.app/downloads/TotalRecalls-Smart-Search-Engine-1.0.0.zip';
// Sent in every purchase email: a Pro buyer otherwise gets a key and no steps,
// because the guides ride in the SSE ZIP that a Pro-only purchase never receives.
const GUIDE_URL = 'https://totalrecalls.app/guides/pro-quick-start/';

// Resend `last_event` values that decide whether the buyer actually got mail.
const MAIL_FAILURES = ['bounced', 'failed', 'complained', 'rejected', 'blocked', 'suppressed'];
const MAIL_SUCCESS = ['delivered', 'sent', 'opened', 'clicked'];
const MAIL_TERMINAL = [...MAIL_FAILURES, ...MAIL_SUCCESS];

// Entitlement follows the KEY, not the mail: a buyer whose email bounced still
// paid, and locking them out over our delivery problem is worse than a
// support-side resend. Only a key that was never minted fails verification.
const ENTITLED_STATUSES = ['pending', 'fulfilled', 'email_failed'];

const ORDER_EVENT_TYPES = [
  'transaction.completed',
  'transaction.paid',
  'transaction.ready',
  'order.created',
  'order.paid',
  'order.ready',
  'payment_succeeded',
];

// Paddle Billing sends refunds/chargebacks as adjustments. An approved
// refund or chargeback must revoke the key: the website's Refund Policy says
// "License deactivation = refund".
const ADJUSTMENT_EVENT_TYPES = ['adjustment.created', 'adjustment.updated'];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Paddle-Signature, X-Paddle-Signature',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

/**
 * Revoke every key minted for an order (both keys of a bundle).
 *
 * Entitlement follows the key row's `status`, so `revoked` makes
 * `/api/licenses/verify` reject it on the next check (at most one hour for a
 * cached desktop entitlement, immediately for a fresh activation).
 */
async function revokeOrder(env, target, reason = 'manual') {
  const value = String(target || '').trim();
  if (!value) return 0;
  const result = await env.DB
    .prepare(
      "UPDATE license_keys SET status = 'revoked', updated_at = datetime('now') " +
      'WHERE order_id = ? OR order_id = ? OR license_key = ?',
    )
    .bind(value, `${value}:sse`, value)
    .run();
  const changes = result?.meta?.changes || 0;
  console.log('revoke:', value, reason, changes);
  return changes;
}

/**
 * Decide whether a Paddle adjustment is an approved refund/chargeback.
 * Paddle Billing: `data.action` is refund | credit | chargeback and
 * `data.status` is pending | approved | rejected.
 */
function adjustmentDecision(payload) {
  const data = (payload && payload.data) || {};
  const action = String(data.action || '').toLowerCase();
  const status = String(data.status || '').toLowerCase();
  const orderId = String(data.transaction_id || data.order_id || '');
  const isMoneyBack = action === 'refund' || action === 'chargeback';
  return { isMoneyBack, approved: status === 'approved', orderId };
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ------------------------------------------------------------------ *
 * Paddle webhook signature (header: `Paddle-Signature: ts=…;h1=…`)
 * ------------------------------------------------------------------ */
async function verifyPaddleSignature(rawBody, signatureHeader, secret) {
  if (!signatureHeader || !secret) return false;
  let ts = null;
  let h1 = null;
  for (const part of signatureHeader.split(';')) {
    const [key, val] = part.split('=');
    if (!key || val === undefined) continue;
    if (key.trim() === 'ts') ts = val.trim();
    if (key.trim() === 'h1') h1 = val.trim();
  }
  if (!ts || !h1) return false;
  // Reject replays outside a 5-minute window.
  if (Math.abs(Math.floor(Date.now() / 1000) - parseInt(ts, 10)) > 300) return false;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'HMAC', key, new TextEncoder().encode(`${ts}:${rawBody}`),
  );
  const computed = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  // Constant-time comparison.
  if (computed.length !== h1.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ h1.charCodeAt(i);
  }
  return diff === 0;
}

/* ------------------------------------------------------------------ *
 * License keys:
 *   Downloader Pro:       PRO-XXXXXXXX-XXXX-XXXX (legacy TR-… also accepted)
 *   Smart Search Engine:  SSE-XXXXXXXX-XXXX-XXXX
 * Ambiguous glyphs (I, O, 0, 1) excluded so keys survive being retyped.
 * ------------------------------------------------------------------ */
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Live Paddle product & price IDs for tier classification.
const PADDLE_BUNDLE_IDS = new Set([
  'pro_01m6qftvphzpzatfz1661d0px3',
  'pri_01m6qftvt3dyaw13ern1ac4xcb',
  'pri_01m6w18jd6qtnr0e40b5kf7m0b',
]);
const PADDLE_SSE_IDS = new Set([
  'pro_01m6qftveaczq3mzx0wnhnzwdr',
  'pri_01m6qftvhs2yt7c0yrgr0xy5tg',
]);

function randomBlock(len) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  return out;
}

function generateLicenseKey(prefix = 'TR') {
  return `${prefix}-${randomBlock(8)}-${randomBlock(4)}-${randomBlock(4)}`;
}

/**
 * Classify a Paddle order into 'pro' | 'sse' | 'bundle'.
 */
function classifyOrderTier(order) {
  const ids = [order.product_id, ...(order.price_ids || [])].filter(Boolean);
  if (
    ids.some((id) => PADDLE_BUNDLE_IDS.has(id)) ||
    /bundle/i.test(order.product_name || '') ||
    (/pro/i.test(order.product_name || '') && /sse/i.test(order.product_name || ''))
  ) {
    return 'bundle';
  }
  if (ids.some((id) => PADDLE_SSE_IDS.has(id)) || /smart search|\bsse\b/i.test(order.product_name || '')) {
    return 'sse';
  }
  return 'pro';
}

/* ------------------------------------------------------------------ *
 * Order extraction
 * ------------------------------------------------------------------ */
function extractOrderData(payload) {
  const data = payload.data || {};
  const items = Array.isArray(data.items) ? data.items : [];
  const lineItems = (data.details && Array.isArray(data.details.line_items)) ? data.details.line_items : [];
  const first = items[0] || {};
  const firstPrice = first.price || {};
  const firstLine = lineItems[0] || {};
  const firstLineProduct = firstLine.product || {};

  const product_id = String(
    first.product_id ||
    (first.product && first.product.id) ||
    firstPrice.product_id ||
    firstLineProduct.id ||
    ''
  );

  const product_name = String(
    firstLineProduct.name ||
    (first.product && first.product.name) ||
    firstPrice.name ||
    data.product_name ||
    'TotalRecalls'
  );

  const price_ids = [
    ...items.map((i) => String(i.price_id || (i.price && i.price.id) || '')),
    ...lineItems.map((li) => String(li.price_id || (li.price && li.price.id) || ''))
  ].filter(Boolean);

  return {
    event_type: payload.event_type || payload.alert_name || '',
    order_id: String(data.id || data.order_id || data.transaction_id || ''),
    customer_id: String(data.customer_id || (data.customer && data.customer.id) || ''),
    customer_email: String(
      (data.customer && data.customer.email) || data.customer_email || '',
    ),
    customer_name: String(
      (data.customer && data.customer.name) || data.customer_name || '',
    ),
    product_id,
    product_name,
    price_ids,
    // What the buyer actually paid, for the seller notification. Stored as
    // minor units (e.g. "2400" = USD 24.00); formatting happens at send time.
    total: String((((data.details || {}).totals) || {}).grand_total || ''),
    currency_code: String(data.currency_code || ''),
  };
}

/**
 * A Paddle transaction payload carries `customer_id`, not the buyer's email
 * (the email lives on the customer object). Fall back to the Paddle API so
 * fulfillment never silently no-ops on an empty address.
 */
async function resolveCustomerEmail(order, env) {
  if (order.customer_email) return { email: order.customer_email, source: 'payload' };
  if (!order.customer_id || !env.PADDLE_API_KEY) {
    return { email: '', source: 'unavailable' };
  }
  try {
    const resp = await fetch(`${PADDLE_API}/customers/${order.customer_id}`, {
      headers: { Authorization: `Bearer ${env.PADDLE_API_KEY}` },
    });
    if (!resp.ok) return { email: '', source: `paddle-api-${resp.status}` };
    const body = await resp.json();
    const customer = body.data || {};
    return {
      email: String(customer.email || ''),
      source: 'paddle-api',
      name: String(customer.name || order.customer_name || ''),
    };
  } catch (err) {
    return { email: '', source: `paddle-api-error:${err.message}` };
  }
}

/* ------------------------------------------------------------------ *
 * Resend delivery
 * ------------------------------------------------------------------ */
function licenseEmailHtml({ tier, licenseKey, sseLicenseKey, productName, timestamp }) {
  const key = escapeHtml(licenseKey);
  const sseKey = escapeHtml(sseLicenseKey || '');
  const boxStyle = "font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:20px;font-weight:600;letter-spacing:0.5px;background:#f4f4f5;border:1px solid #e4e4e7;border-radius:8px;padding:16px;margin:0 0 20px;text-align:center";

  if (tier === 'bundle') {
    return `<!doctype html><html><body style="margin:0;padding:0;background:#fafafa">
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px 24px;color:#18181b">
  <h1 style="font-size:20px;line-height:1.3;margin:0 0 16px">Your TotalRecalls Pro + Smart Search Engine license keys</h1>
  <p style="font-size:15px;line-height:1.55;margin:0 0 18px">Thanks for buying the TotalRecalls Bundle. Each module uses its own license key:</p>
  <p style="font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:#52525b;margin:0 0 6px">1. Downloader Pro Key</p>
  <p style="${boxStyle}">${key}</p>
  <p style="font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:#52525b;margin:0 0 6px">2. Smart Search Engine (SSE) Key</p>
  <p style="${boxStyle}">${sseKey}</p>
  <p style="font-size:15px;line-height:1.55;margin:0 0 10px"><strong>How to download and activate your software:</strong></p>
  <ol style="font-size:14px;line-height:1.6;margin:0 0 22px;padding-left:20px;color:#3f3f46">
    <li style="margin-bottom:8px"><strong>Downloader Pro:</strong> Install TotalRecalls from the Microsoft Store with the button below, then open it. In the top-right corner of the app, click the <strong>Pro</strong> badge (or <strong>Activate</strong>), paste key #1, and click Activate. If you want the steps written out, the <a href="${GUIDE_URL}" style="color:#a16a14">Pro quick-start guide</a> covers it.</li>
    <li style="margin-bottom:8px"><strong>Smart Search Engine:</strong> Download the SSE ZIP below. Extract it to any folder on your PC, double-click <strong>run-smart-search.bat</strong>, click <strong>Activate SSE Key</strong>, and paste key #2.</li>
  </ol>
  <div style="margin:0 0 24px;display:flex;flex-wrap:wrap;gap:12px">
    <p style="margin:0 0 10px"><a href="${DOWNLOAD_URL}" style="background:#c88a2b;color:#111315;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:700;font-size:14px">1. Install TotalRecalls (Microsoft Store) &rarr;</a></p>
    <p style="margin:0"><a href="${SSE_DOWNLOAD_URL}" style="background:#18181b;color:#f4f4f5;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:700;font-size:14px">2. Download Smart Search Engine (ZIP) &rarr;</a></p>
  </div>
  <hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0">
  <p style="font-size:13px;line-height:1.6;color:#71717a;margin:0">
    Product: ${escapeHtml(productName)}<br>Purchased: ${escapeHtml(timestamp)}
  </p>
  <p style="font-size:12px;line-height:1.6;color:#a1a1aa;margin:16px 0 0">
    Keep these keys — each key unlocks its module on up to 3 devices.
  </p>
</div></body></html>`;
  }

  if (tier === 'sse') {
    return `<!doctype html><html><body style="margin:0;padding:0;background:#fafafa">
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px 24px;color:#18181b">
  <h1 style="font-size:20px;line-height:1.3;margin:0 0 16px">Your TotalRecalls Smart Search Engine license key</h1>
  <p style="font-size:15px;line-height:1.55;margin:0 0 18px">Thanks for buying the TotalRecalls Smart Search Engine (SSE) add-on. Here is your license key:</p>
  <p style="${boxStyle}">${key}</p>
  <p style="font-size:15px;line-height:1.55;margin:0 0 10px"><strong>How to download and activate:</strong></p>
  <ol style="font-size:14px;line-height:1.6;margin:0 0 22px;padding-left:20px;color:#3f3f46">
    <li style="margin-bottom:6px">Download the Smart Search Engine ZIP below.</li>
    <li style="margin-bottom:6px">Extract the archive to any folder on your PC.</li>
    <li style="margin-bottom:6px">Double-click <strong>run-smart-search.bat</strong> to open the interface in your browser.</li>
    <li>Click <strong>Activate SSE Key</strong> in the top-right corner, paste the key above, and click Activate.</li>
  </ol>
  <p style="margin:0 0 24px"><a href="${SSE_DOWNLOAD_URL}" style="background:#c88a2b;color:#111315;text-decoration:none;padding:12px 24px;border-radius:8px;display:inline-block;font-weight:700;font-size:15px">Download Smart Search Engine (ZIP) &rarr;</a></p>
  <hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0">
  <p style="font-size:13px;line-height:1.6;color:#71717a;margin:0">
    Product: ${escapeHtml(productName)}<br>Purchased: ${escapeHtml(timestamp)}
  </p>
  <p style="font-size:12px;line-height:1.6;color:#a1a1aa;margin:16px 0 0">
    Keep this key — it unlocks the Smart Search Engine add-on on up to 3 devices.
  </p>
</div></body></html>`;
  }

  return `<!doctype html><html><body style="margin:0;padding:0;background:#fafafa">
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px 24px;color:#18181b">
  <h1 style="font-size:20px;line-height:1.3;margin:0 0 16px">Your TotalRecalls Pro license key</h1>
  <p style="font-size:15px;line-height:1.55;margin:0 0 18px">Thanks for buying TotalRecalls Downloader Pro. Here is your license key:</p>
  <p style="${boxStyle}">${key}</p>
  <p style="font-size:15px;line-height:1.55;margin:0 0 22px">To activate: install TotalRecalls from the Microsoft Store using the button below, open it, click <strong>Activate</strong>, and paste the key exactly as shown.</p>
  <p style="margin:0 0 24px"><a href="${DOWNLOAD_URL}" style="background:#c88a2b;color:#111315;text-decoration:none;padding:12px 22px;border-radius:8px;display:inline-block;font-weight:600;font-size:15px">Install TotalRecalls (Microsoft Store)</a></p>
  <p style="font-size:14px;line-height:1.6;margin:0 0 24px;color:#3f3f46">Then follow the <a href="${GUIDE_URL}" style="color:#a16a14">Pro quick-start guide</a> — install, activation, where your files go, and what to do if a provider or the licence check misbehaves.</p>
  <hr style="border:none;border-top:1px solid #e4e4e7;margin:24px 0">
  <p style="font-size:13px;line-height:1.6;color:#71717a;margin:0">
    Product: ${escapeHtml(productName)}<br>Purchased: ${escapeHtml(timestamp)}
  </p>
  <p style="font-size:12px;line-height:1.6;color:#a1a1aa;margin:16px 0 0">
    Keep this key — it unlocks all 8 providers and unlimited downloads on up to 3 devices.
  </p>
</div></body></html>`;
}

function licenseEmailText({ tier, licenseKey, sseLicenseKey, productName, timestamp }) {
  if (tier === 'bundle') {
    return [
      'Thanks for buying the TotalRecalls Pro + Smart Search Engine Bundle.',
      '',
      `1. Downloader Pro license key: ${licenseKey}`,
      `2. Smart Search Engine (SSE) license key: ${sseLicenseKey}`,
      '',
      'To activate Downloader Pro: launch TotalRecalls, click Pro/Activate, and paste key #1.',
      `Install TotalRecalls (Microsoft Store): ${DOWNLOAD_URL}`,
      `Step-by-step Pro quick-start: ${GUIDE_URL}`,
      '',
      'To activate Smart Search Engine: unzip the SSE archive, run run-smart-search.bat, click Activate SSE, and paste key #2. Its guides are in the archive\'s "User Guides" folder.',
      `Download Smart Search Engine: ${SSE_DOWNLOAD_URL}`,
      '',
      `Product: ${productName}`,
      `Purchased: ${timestamp}`,
      '',
      'Keep these keys — each key unlocks its module on up to 3 devices.',
    ].join('\n');
  }
  return [
    `Thanks for buying ${productName}.`,
    '',
    `License key: ${licenseKey}`,
    '',
    tier === 'sse'
      ? `To activate: unzip the SSE archive, run run-smart-search.bat, click Activate SSE, and paste the key. Its guides are in the archive's "User Guides" folder.\nDownload: ${SSE_DOWNLOAD_URL}`
      : `To activate: install TotalRecalls from the Microsoft Store, open it, click Activate, and paste the key exactly as shown.\nInstall: ${DOWNLOAD_URL}\nStep-by-step guide: ${GUIDE_URL}`,
    '',
    `Product: ${productName}`,
    `Purchased: ${timestamp}`,
    '',
    tier === 'sse'
      ? 'Keep this key — it unlocks the Smart Search Engine add-on on up to 3 devices.'
      : 'Keep this key — it unlocks all 8 providers and unlimited downloads on up to 3 devices.',
  ].join('\n');
}

async function sendLicenseEmail({ email, tier, licenseKey, sseLicenseKey, productName }, env) {
  if (!env.RESEND_API_KEY) {
    return { ok: false, status: 0, body: 'RESEND_API_KEY not set', emailId: '' };
  }
  const from = env.MAIL_FROM || DEFAULT_FROM;
  const timestamp = new Date().toISOString();
  const subject = tier === 'bundle'
    ? 'Your TotalRecalls Pro + Smart Search Engine license keys'
    : tier === 'sse'
      ? 'Your TotalRecalls Smart Search Engine license key'
      : 'Your TotalRecalls Pro license key';
  const resp = await fetch(RESEND_SEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      // One send per key: Paddle redeliveries must not duplicate mail.
      'Idempotency-Key': `totalrecalls-license-${licenseKey}`,
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject,
      html: licenseEmailHtml({ tier, licenseKey, sseLicenseKey, productName, timestamp }),
      text: licenseEmailText({ tier, licenseKey, sseLicenseKey, productName, timestamp }),
    }),
  });
  const raw = await resp.text();
  let emailId = '';
  try {
    emailId = (JSON.parse(raw) || {}).id || '';
  } catch { /* non-JSON error body */ }
  return { ok: resp.ok, status: resp.status, body: raw.slice(0, 400), emailId };
}

/**
 * Tell the seller that a sale completed and a key was issued.
 *
 * Deliberately fired only for `transaction.completed`: all five event types for
 * a purchase run through fulfillment, so notifying on each would send five
 * notices per sale. The Idempotency-Key makes Paddle's redeliveries safe too.
 */
async function sendSellerNotice(env, order, result) {
  const to = env.NOTIFY_TO || DEFAULT_NOTIFY_TO;
  if (!env.RESEND_API_KEY || !to) return null;

  const amount = order.total
    ? `${(Number(order.total) / 100).toFixed(2)} ${order.currency_code || ''}`.trim()
    : 'unknown';
  const keyDisplay = result.sse_license_key
    ? `${result.license_key} (PRO) + ${result.sse_license_key} (SSE)`
    : (result.license_key || '(already issued)');
  const rows = [
    ['Order', order.order_id],
    ['Buyer', order.customer_email || '(none)'],
    ['Amount', amount],
    ['Product', order.product_name],
    ['License key(s)', keyDisplay],
    ['Buyer email', result.mail_status === 200
      ? 'sent' : `FAILED (${result.mail_error || result.mail_status})`],
    ['When', new Date().toISOString()],
  ];

  const html = '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:14px;line-height:1.6">'
    + '<h2 style="margin:0 0 12px">TotalRecalls &mdash; sale completed</h2>'
    + '<p style="margin:0 0 16px">A license key was issued for this order.</p>'
    + '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse">'
    + rows.map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#666">${escapeHtml(String(k))}</td>`
      + `<td style="padding:4px 0"><strong>${escapeHtml(String(v))}</strong></td></tr>`).join('')
    + '</table></div>';
  const text = 'TotalRecalls — sale completed\n\n'
    + rows.map(([k, v]) => `${k}: ${v}`).join('\n');

  const resp = await fetch(RESEND_SEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `totalrecalls-sale-${order.order_id}`,
    },
    body: JSON.stringify({
      from: env.MAIL_FROM || DEFAULT_FROM,
      to: [to],
      subject: `Sale: ${order.product_name} — ${amount} — ${order.customer_email || 'no email'}`,
      html,
      text,
    }),
  });
  const body = await resp.text();
  console.log('seller notice:', order.order_id, resp.status, body.slice(0, 200));
  return resp.status;
}

/**
 * Resend accepts the send, but acceptance is not delivery — the outcome
 * arrives as `last_event`. Poll briefly in the background and record it, so a
 * broken sender shows up in D1 instead of looking like success.
 */
async function trackDelivery(emailId, env, licenseUuid) {
  if (!emailId) return;
  let last = '';
  for (let i = 0; i < 4; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    try {
      const resp = await fetch(`https://api.resend.com/emails/${emailId}`, {
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
      });
      if (!resp.ok) continue;
      const body = await resp.json();
      last = String(body.last_event || '');
      // 'delivery_delayed' is not final; keep waiting on it.
      if (last && last !== 'delivery_delayed' && MAIL_TERMINAL.includes(last)) break;
    } catch { /* keep polling */ }
  }
  if (!last) return;
  const failed = MAIL_FAILURES.includes(last);
  try {
    await env.DB
      .prepare('UPDATE license_keys SET email_status = ?, status = ?, updated_at = datetime(?) WHERE id = ?')
      .bind(last, failed ? 'email_failed' : 'fulfilled', new Date().toISOString(), licenseUuid)
      .run();
  } catch (err) {
    console.error('Could not record delivery status:', err.message);
  }
}

/* ------------------------------------------------------------------ *
 * Fulfillment
 * ------------------------------------------------------------------ */
async function upsertLicenseRow(env, { existing, orderId, email, customerName, productName, licenseKey, rawBody }) {
  const licenseUuid = existing ? existing.id : crypto.randomUUID();
  if (existing) {
    await env.DB
      .prepare('UPDATE license_keys SET license_key = ?, customer_email = ?, customer_name = ?, status = ?, updated_at = datetime(?) WHERE id = ?')
      .bind(licenseKey, email, customerName, 'pending', new Date().toISOString(), licenseUuid)
      .run();
  } else {
    await env.DB
      .prepare('INSERT INTO license_keys (id, order_id, customer_email, customer_name, product_name, license_key, status, raw_event) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(licenseUuid, orderId, email, customerName, productName, licenseKey, 'pending', rawBody)
      .run();
  }
  return licenseUuid;
}

async function fulfillOrder(order, env, rawBody) {
  const { email, source, name } = await resolveCustomerEmail(order, env);
  if (!email) {
    return { status: 'no_customer_email', email_source: source, license_key: '' };
  }
  const customerName = name || order.customer_name || '';
  const tier = classifyOrderTier(order);

  const existing = await env.DB
    .prepare('SELECT id, license_key, status FROM license_keys WHERE order_id = ?')
    .bind(order.order_id).first();

  if (existing && existing.license_key) {
    let existingSseKey;
    if (tier === 'bundle') {
      const existingSse = await env.DB
        .prepare('SELECT license_key FROM license_keys WHERE order_id = ?')
        .bind(`${order.order_id}:sse`).first();
      existingSseKey = existingSse && existingSse.license_key;
    }
    return {
      status: 'already_fulfilled',
      tier,
      license_key: existing.license_key,
      sse_license_key: existingSseKey,
      email_source: source,
    };
  }

  const primaryPrefix = tier === 'sse' ? 'SSE' : 'TR';
  const licenseKey = generateLicenseKey(primaryPrefix);
  const licenseUuid = await upsertLicenseRow(env, {
    existing,
    orderId: order.order_id,
    email,
    customerName,
    productName: tier === 'bundle' ? 'TotalRecalls Downloader Pro (Bundle)' : order.product_name,
    licenseKey,
    rawBody,
  });

  let sseLicenseKey = '';
  let sseLicenseUuid = '';
  if (tier === 'bundle') {
    const existingSse = await env.DB
      .prepare('SELECT id, license_key, status FROM license_keys WHERE order_id = ?')
      .bind(`${order.order_id}:sse`).first();
    sseLicenseKey = (existingSse && existingSse.license_key) || generateLicenseKey('SSE');
    sseLicenseUuid = await upsertLicenseRow(env, {
      existing: existingSse,
      orderId: `${order.order_id}:sse`,
      email,
      customerName,
      productName: 'TotalRecalls Smart Search Engine (Bundle)',
      licenseKey: sseLicenseKey,
      rawBody,
    });
  }

  const send = await sendLicenseEmail(
    { email, tier, licenseKey, sseLicenseKey, productName: order.product_name }, env,
  );

  // The key is stored either way: a mail failure stays retryable instead of
  // losing the buyer's key.
  const finalStatus = send.ok ? 'fulfilled' : 'email_failed';
  const nowIso = new Date().toISOString();
  await env.DB
    .prepare('UPDATE license_keys SET status = ?, courier_request_id = ?, email_status = ?, updated_at = datetime(?) WHERE id = ?')
    .bind(finalStatus, send.emailId || null, send.ok ? 'accepted' : 'send_failed', nowIso, licenseUuid)
    .run();
  if (sseLicenseUuid) {
    await env.DB
      .prepare('UPDATE license_keys SET status = ?, courier_request_id = ?, email_status = ?, updated_at = datetime(?) WHERE id = ?')
      .bind(finalStatus, send.emailId || null, send.ok ? 'accepted' : 'send_failed', nowIso, sseLicenseUuid)
      .run();
  }

  return {
    status: finalStatus,
    tier,
    license_key: licenseKey,
    sse_license_key: sseLicenseKey || undefined,
    license_id: licenseUuid,
    sse_license_id: sseLicenseUuid || undefined,
    email_source: source,
    mail_status: send.status,
    mail_id: send.emailId,
    mail_error: send.ok ? undefined : send.body,
  };
}

/* ------------------------------------------------------------------ *
 * License verification (app contract: {license_key, instance_name|
 * instance_id, action} → {valid, instance_id})
 * ------------------------------------------------------------------ */
/**
 * Record every verification attempt. Without this, a client that never reaches
 * us is indistinguishable from one whose key we rejected — and that ambiguity
 * cost a debugging session (the app hung on activation with nothing in its own
 * log, and no way to tell whether the request had arrived).
 */
async function logAttempt(env, fields) {
  try {
    await env.DB
      .prepare('INSERT INTO verify_attempts (id, license_key, instance_name, instance_id, action, result, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), fields.key || '', fields.instanceName || '',
            fields.instanceId || '', fields.action || '', JSON.stringify(fields.result),
            fields.userAgent || '', new Date().toISOString())
      .run();
  } catch (err) {
    console.error('verify attempt log failed:', err.message);
  }
}

/**
 * Support lookups return license keys AND buyer email addresses, so they are
 * admin-only. They shipped reachable by anyone (found 2026-09-26): an open
 * `/api/licenses/<email>` let a stranger harvest paid keys for any address and
 * enumerate customers. Guarded by the ADMIN_KEY secret, sent as `X-Admin-Key`.
 * Fails CLOSED: with no secret bound, lookups are refused rather than exposed.
 */
async function adminOk(request, env) {
  const expected = env.ADMIN_KEY;
  if (!expected) return false;
  const given = request.headers.get('X-Admin-Key') || '';
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) {
    diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

async function handleVerify(request, env) {
  const userAgent = request.headers.get('User-Agent') || '';
  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (!(await rateLimit(env, ip))) {
    return json({ valid: false, instance_id: '', error: 'rate_limited' }, 429);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    const verdict = { valid: false, instance_id: '', error: 'invalid_json' };
    await logAttempt(env, { result: verdict, userAgent });
    return json(verdict, 400);
  }
  const key = String(body.license_key || '').trim().toUpperCase();
  const instanceName = String(body.instance_name || '').trim();
  const instanceId = String(body.instance_id || '').trim();
  const action = String(body.action || '').trim();
  const product = String(body.product || 'pro').trim().toLowerCase();

  const verdict = await decideVerify(env, { key, instanceName, instanceId, action, product });
  // Attach the proof. Signed over key + instance + product, so a token lifted
  // from someone else's machine does not validate against a different key.
  if (verdict.valid && verdict.instance_id && action !== 'deactivate') {
    const token = await signToken(env, {
      key,
      instanceId: verdict.instance_id,
      product,
      instanceName: verdict.instance_name,
    });
    if (token) verdict.token = token;
  }
  // Internal bookkeeping, not part of the documented response.
  delete verdict.instance_name;
  await logAttempt(env, { key, instanceName, instanceId, action, result: verdict, userAgent });
  return json(verdict);
}

async function decideVerify(env, { key, instanceName, instanceId, action, product = 'pro' }) {
  if (!key) return { valid: false, instance_id: '' };

  // Enforce module separation: SSE keys (SSE-…) only unlock SSE; Downloader
  // keys (PRO-… or legacy TR-…) only unlock Downloader Pro.
  const isSseKey = key.startsWith('SSE-');
  const wantsSse = product === 'sse';
  if (isSseKey !== wantsSse) {
    return { valid: false, instance_id: '', error: 'wrong_product' };
  }

  const row = await env.DB
    .prepare('SELECT id, license_key, status FROM license_keys WHERE license_key = ?')
    .bind(key).first();
  if (!row || !row.license_key || !ENTITLED_STATUSES.includes(row.status)) {
    return { valid: false, instance_id: '' };
  }

  if (action === 'deactivate') {
    if (instanceId) {
      await env.DB
        .prepare('UPDATE license_instances SET active = 0, deactivated_at = ? WHERE id = ? AND license_key = ?')
        .bind(new Date().toISOString(), instanceId, key)
        .run();
    }
    return { valid: true, instance_id: '' };
  }

  // Re-validation of an already-registered machine.
  if (instanceId) {
    const inst = await env.DB
      .prepare('SELECT id, active, instance_name FROM license_instances WHERE id = ? AND license_key = ?')
      .bind(instanceId, key).first();
    if (inst && inst.active) {
      return { valid: true, instance_id: inst.id, instance_name: inst.instance_name };
    }
    return { valid: false, instance_id: '' };
  }

  // Activation needs a name: the cap only means something if every activation is
  // attributable, and a blank one used to be stored silently.
  if (!instanceName) {
    return { valid: false, instance_id: '', error: 'instance_name_required' };
  }

  // Idempotent re-entry from the same registered machine never consumes a slot.
  const same = await env.DB
    .prepare('SELECT id FROM license_instances WHERE license_key = ? AND instance_name = ? AND active = 1')
    .bind(key, instanceName).first();
  if (same) return { valid: true, instance_id: same.id, instance_name: instanceName };

  // Count and insert in ONE statement. Two concurrent activations at the limit used
  // to both read used = MAX-1 and both insert, exceeding the cap.
  const newId = crypto.randomUUID();
  const inserted = await env.DB
    .prepare(`INSERT INTO license_instances (id, license_key, instance_name, created_at, active)
              SELECT ?, ?, ?, ?, 1
              WHERE (SELECT COUNT(*) FROM license_instances WHERE license_key = ? AND active = 1) < ?`)
    .bind(newId, key, instanceName, new Date().toISOString(), key, MAX_INSTANCES)
    .run();
  if (!inserted || !inserted.meta || !inserted.meta.changes) {
    return { valid: false, instance_id: '', error: 'activation_limit_reached' };
  }
  return { valid: true, instance_id: newId, instance_name: instanceName };
}

/* ------------------------------------------------------------------ *
 * Router
 * ------------------------------------------------------------------ */
export { revokeOrder, adjustmentDecision, decideVerify, classifyOrderTier, signToken, rateLimit };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === '/health') {
      return json({
        status: 'ok',
        time: new Date().toISOString(),
        mail: {
          provider: 'resend',
          resend_api_key: Boolean(env.RESEND_API_KEY),
          from: env.MAIL_FROM || DEFAULT_FROM,
        },
        secrets: {
          paddle_webhook_secret: Boolean(env.PADDLE_WEBHOOK_SECRET),
          paddle_api_key: Boolean(env.PADDLE_API_KEY),
          license_signing_key: Boolean(env.LICENSE_SIGNING_KEY),
        },
      });
    }

    /* License verification — the desktop app's activation/re-check path. */
    if (url.pathname === '/api/licenses/verify' && request.method === 'POST') {
      return handleVerify(request, env);
    }

    /* License revocation — ADMIN ONLY (refund/chargeback or manual) */
    if (url.pathname === '/api/licenses/revoke' && request.method === 'POST') {
      if (!(await adminOk(request, env))) return json({ error: 'unauthorized' }, 401);
      let body = {};
      try {
        body = await request.json();
      } catch { /* empty body */ }
      const target = body.order_id || body.license_key || '';
      if (!target) return json({ error: 'order_id or license_key required' }, 400);
      const revoked = await revokeOrder(env, target, body.reason || 'manual');
      return json({ ok: true, revoked });
    }

    /* Paddle webhook */
    if (url.pathname === '/webhook/paddle' && request.method === 'POST') {
      const rawBody = await request.text();
      const signature = request.headers.get('Paddle-Signature')
        || request.headers.get('X-Paddle-Signature');

      // Verification is mandatory: never fulfill an unauthenticated request.
      if (!env.PADDLE_WEBHOOK_SECRET) {
        return json({ error: 'PADDLE_WEBHOOK_SECRET not configured' }, 503);
      }
      if (!(await verifyPaddleSignature(rawBody, signature, env.PADDLE_WEBHOOK_SECRET))) {
        return json({ error: 'Invalid signature' }, 401);
      }

      let payload;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }

      const eventType = payload.event_type || payload.alert_name || 'unknown';
      const eventId = payload.event_id || crypto.randomUUID();
      const eventUuid = crypto.randomUUID();
      try {
        await env.DB
          .prepare('INSERT INTO webhook_events (id, event_type, event_id, raw_body, processed) VALUES (?, ?, ?, ?, 0)')
          .bind(eventUuid, eventType, eventId, rawBody)
          .run();
      } catch (err) {
        console.error('Failed to store webhook event:', err.message);
      }

      if (ADJUSTMENT_EVENT_TYPES.includes(eventType)) {
        const { isMoneyBack, approved, orderId } = adjustmentDecision(payload);
        if (isMoneyBack && approved && orderId) {
          const revoked = await revokeOrder(env, orderId, eventType);
          await env.DB
            .prepare('UPDATE webhook_events SET processed = 1 WHERE id = ?')
            .bind(eventUuid)
            .run();
          return json({ status: 'revoked', order_id: orderId, revoked });
        }
        await env.DB
          .prepare('UPDATE webhook_events SET processed = 1 WHERE id = ?')
          .bind(eventUuid)
          .run();
        return json({ status: 'ignored', event_type: eventType });
      }

      if (ORDER_EVENT_TYPES.includes(eventType)) {
        const order = extractOrderData(payload);
        if (order.order_id) {
          try {
            const result = await fulfillOrder(order, env, rawBody);
            await env.DB
              .prepare('UPDATE webhook_events SET processed = 1 WHERE id = ?')
              .bind(eventUuid)
              .run();
            // Tell the seller, once per sale, without delaying Paddle's response.
            if (eventType === 'transaction.completed') {
              const notice = sendSellerNotice(env, order, result).catch((err) => {
                console.error('seller notice failed:', err.message);
              });
              if (ctx) ctx.waitUntil(notice); else await notice;
            }
            // Answer Paddle immediately; confirm real delivery in the
            // background so a failed send can't masquerade as success.
            if (result.mail_id && ctx) {
              ctx.waitUntil(trackDelivery(result.mail_id, env, result.license_id));
              if (result.sse_license_id) {
                ctx.waitUntil(trackDelivery(result.mail_id, env, result.sse_license_id));
              }
            }
            return json({
              status: result.status,
              tier: result.tier,
              order_id: order.order_id,
              license_key: result.license_key || undefined,
              sse_license_key: result.sse_license_key || undefined,
              email_source: result.email_source,
              mail_status: result.mail_status,
              mail_error: result.mail_error,
            });
          } catch (err) {
            console.error('Fulfillment failed:', err.message);
            return json({ status: 'error', order_id: order.order_id, error: err.message });
          }
        }
      }

      await env.DB
        .prepare('UPDATE webhook_events SET processed = 1 WHERE id = ?')
        .bind(eventUuid)
        .run();
      return json({ status: 'acknowledged', event_type: eventType });
    }

    /* Lookup by order id — ADMIN ONLY (returns the key + buyer email) */
    if (url.pathname.startsWith('/api/licenses/order/') && request.method === 'GET') {
      if (!(await adminOk(request, env))) return json({ error: 'unauthorized' }, 401);
      const orderId = decodeURIComponent(url.pathname.split('/api/licenses/order/')[1]);
      const row = await env.DB
        .prepare('SELECT id, order_id, customer_email, customer_name, product_name, license_key, status, email_status, created_at, updated_at FROM license_keys WHERE order_id = ?')
        .bind(orderId).first();
      return json({ license: row || null });
    }

    /* Lookup by email — ADMIN ONLY (returns every key for an address) */
    if (url.pathname.startsWith('/api/licenses/') && request.method === 'GET') {
      if (!(await adminOk(request, env))) return json({ error: 'unauthorized' }, 401);
      const email = decodeURIComponent(url.pathname.split('/api/licenses/')[1]);
      const rows = await env.DB
        .prepare('SELECT id, order_id, customer_email, customer_name, product_name, license_key, status, email_status, created_at, updated_at FROM license_keys WHERE customer_email = ? ORDER BY created_at DESC')
        .bind(email).all();
      return json({ licenses: rows.results || [] });
    }

    return json({ error: 'Not found' }, 404);
  },
};
