/**
 * Smart Search Engine (SSE) licensing & entitlement service.
 *
 * Mirrors the Downloader's `totalrecalls/licensing.py` contract:
 * - Downloader Pro keys use prefix `PRO-XXXXXXXX-XXXX-XXXX` (legacy `TR-…` also accepted by Downloader).
 * - Smart Search Engine (SSE) keys use prefix `SSE-XXXXXXXX-XXXX-XXXX`.
 * - Verification calls `POST https://totalrecalls.app/api/licenses/verify` with
 *   `{ license_key, instance_name, product: "sse" }`.
 * - Entitlement is stored locally (`tr-sse-license`) so the app works offline
 *   after one-time activation; periodic best-effort re-validation only revokes
 *   on an explicit `valid: false` from the server.
 */

import { p256 } from '@noble/curves/p256';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

export const LICENSE_VERIFY_ENDPOINT = 'https://totalrecalls.app/api/licenses/verify';
const STORAGE_KEY = 'tr-sse-license';
const MACHINE_ID_KEY = 'tr-sse-machine-id';
const REVALIDATE_INTERVAL_SEC = 3600;
/**
 * How long an activation may survive an unreachable server. Bounded, because an
 * unbounded offline grace is indistinguishable from "a forged localStorage entry
 * is entitled forever" — blocking the endpoint is not a hard attack.
 */
const OFFLINE_GRACE_SECONDS = 14 * 24 * 60 * 60;

/**
 * Server signature over the cached entitlement.
 *
 * `localStorage` is editable from DevTools, so `{sse: true, key: "SSE-…"}` on its
 * own proves nothing. The endpoint returns a token signed over
 * {key, instance, product, expiry} with the Worker's private key; the public half
 * is pinned here, so a token cannot be minted on the customer's machine even
 * though this file is on GitHub.
 *
 * Prefix `v1` and ECDSA P-256/SHA-256 match `totalrecalls/licensing.py`.
 */
const TOKEN_VERSION = 'v1';
const TOKEN_PUBKEY_HEX =
  '043c45756556f9ee9eb72b5b4b5ed011f7fe1472931ec5f45abffd5acd9e499bc62ac03efa0a71b7413c5ea73106c7bebc651f0391338f0dcbb75e6c4247860e1c';

export const SSE_KEY_RE = /^SSE-[A-Z0-9]{8}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
export const PRO_KEY_RE = /^(?:PRO|TR)-[A-Z0-9]{8}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export interface SseLicenseState {
  sse: boolean;
  key: string;
  instance_id?: string;
  activated_at: number;
  last_validated_at: number;
  token?: string;
  token_expires_at?: number;
  /** Set the first time we are asked to trust the state without a valid token. */
  grace_started_at?: number;
}

export interface VerifyResponse {
  valid: boolean;
  instance_id?: string;
  error?: string;
  token?: string;
  /** HTTP status was 2xx. Absent on older callers; treat undefined as ok. */
  _ok?: boolean;
}

interface TokenPayload {
  k: string;
  i?: string;
  p: string;
  e: number;
  /** Digest of the machine identity the Worker registered (from 2026-11-29). */
  n?: string;
}

function fromB64url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

/** Payload of a genuine, signed token — or null. Signature only. */
function verifyToken(token: string): TokenPayload | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return null;
  try {
    const signature = fromB64url(parts[2]);
    if (signature.length !== 64) return null;
    const message = new TextEncoder().encode(parts[1]);
    if (!p256.verify(toHex(signature), message, TOKEN_PUBKEY_HEX, { prehash: true })) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(parts[1]))) as TokenPayload;
    return payload && typeof payload === 'object' ? payload : null;
  } catch {
    return null;
  }
}

/** Digest of this machine's identity — must match the Worker's `n` claim. */
function machineFingerprint(): string {
  return bytesToHex(sha256(new TextEncoder().encode(machineIdentity()))).slice(0, 16);
}

/** True when *state* carries a genuine, unexpired, SSE-bound token for this machine. */
function stateIsEntitled(state: SseLicenseState | null): boolean {
  if (!state || !state.token) return false;
  const payload = verifyToken(state.token);
  if (!payload) return false;
  if (payload.p !== 'sse') return false;
  if (payload.k !== state.key) return false;
  // Instance binding: `i` catches a token spliced onto another activation, `n`
  // catches a whole `tr-sse-license` blob copied from another machine. Old tokens
  // carry no `n`, so they still verify on `i` alone.
  if (payload.i && state.instance_id && payload.i !== state.instance_id) return false;
  if (payload.n && payload.n !== machineFingerprint()) return false;
  return payload.e >= Math.floor(Date.now() / 1000);
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadSseLicenseState(): SseLicenseState | null {
  const store = getStorage();
  if (!store) return null;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SseLicenseState;
  } catch {
    return null;
  }
}

function saveSseLicenseState(state: SseLicenseState): void {
  const store = getStorage();
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore quota errors */
  }
}

function clearSseLicenseState(): void {
  const store = getStorage();
  if (!store) return;
  try {
    store.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function machineIdentity(): string {
  const store = getStorage();
  if (store) {
    const existing = store.getItem(MACHINE_ID_KEY);
    if (existing && /^SSE-[A-F0-9]{16}$/.test(existing)) {
      return existing;
    }
  }
  const alphabet = '0123456789ABCDEF';
  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  const id = `SSE-${hex}`;
  if (store) {
    try {
      store.setItem(MACHINE_ID_KEY, id);
    } catch {
      /* ignore */
    }
  }
  return id;
}

export function validateSseKeyFormat(key: string): boolean {
  return SSE_KEY_RE.test((key || '').trim());
}

export function validateProKeyFormat(key: string): boolean {
  return PRO_KEY_RE.test((key || '').trim());
}

export function isSseActivated(): boolean {
  const state = loadSseLicenseState();
  if (!state || !state.sse || !state.key) return false;
  // A state carrying a token must prove it. A state *without* one predates
  // tokens, so it is allowed provisionally and converted by the next re-check —
  // which is why checkSseEntitlement no longer trusts last_validated_at alone.
  if (state.token) return stateIsEntitled(state);
  return true;
}

export function sseLicenseKey(): string {
  const state = loadSseLicenseState();
  return (state && state.key) || '';
}

async function verifyPost(payload: Record<string, string>): Promise<VerifyResponse> {
  const resp = await fetch(LICENSE_VERIFY_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  let body: VerifyResponse = { valid: false };
  try {
    body = (await resp.json()) as VerifyResponse;
  } catch {
    body = { valid: false, error: 'unparseable_response' };
  }
  // The status has to survive: a 429 body is `{valid:false, error:'rate_limited'}`,
  // and reading that as a refusal used to delete a paying customer's licence.
  return { ...body, _ok: resp.ok };
}

/** Bounded grace for an activation we cannot currently prove with the server. */
function graceVerdict(state: SseLicenseState): boolean {
  const now = Math.floor(Date.now() / 1000);
  const started = Number(state.grace_started_at || 0);
  if (!started || started > now) {
    saveSseLicenseState({ ...state, grace_started_at: now });
    return true;
  }
  return now - started <= OFFLINE_GRACE_SECONDS;
}

export async function activateSseLicense(
  rawKey: string,
  customVerifier?: (key: string) => Promise<VerifyResponse> | VerifyResponse,
): Promise<{ ok: boolean; message: string }> {
  const key = (rawKey || '').trim().toUpperCase();
  if (!key) {
    return { ok: false, message: 'Enter an SSE license key (SSE-XXXXXXXX-XXXX-XXXX).' };
  }
  if (validateProKeyFormat(key)) {
    return {
      ok: false,
      message: 'That is a Downloader Pro key (PRO-…). Paste your Smart Search Engine key (SSE-…).',
    };
  }
  if (!validateSseKeyFormat(key)) {
    return {
      ok: false,
      message: 'That license key is not a valid Smart Search Engine key (expected SSE-XXXXXXXX-XXXX-XXXX).',
    };
  }

  let resp: VerifyResponse;
  try {
    if (customVerifier) {
      resp = await customVerifier(key);
    } else {
      resp = await verifyPost({
        license_key: key,
        instance_name: machineIdentity(),
        product: 'sse',
      });
    }
  } catch {
    return {
      ok: false,
      message: 'Could not reach the license server. Check your internet connection and try again.',
    };
  }

  if (!resp || !resp.valid) {
    if (resp?.error === 'activation_limit_reached') {
      return {
        ok: false,
        message: 'This key has reached its 3-device activation limit. Deactivate an old device first.',
      };
    }
    return { ok: false, message: 'That license key could not be verified.' };
  }

  const now = Math.floor(Date.now() / 1000);
  const state: SseLicenseState = {
    sse: true,
    key,
    instance_id: resp.instance_id || '',
    activated_at: now,
    last_validated_at: now,
  };
  if (resp.token) {
    const payload = verifyToken(resp.token);
    if (payload) {
      state.token = resp.token;
      state.token_expires_at = payload.e;
    }
  }
  saveSseLicenseState(state);

  return {
    ok: true,
    message: 'Smart Search Engine activated — semantic search, RAG SQL, and vault features unlocked.',
  };
}

export async function checkSseEntitlement(): Promise<boolean> {
  const state = loadSseLicenseState();
  if (!state || !state.sse || !state.key) return false;

  const now = Math.floor(Date.now() / 1000);
  const proven = stateIsEntitled(state);
  // Only a proven (signed, unexpired) state may skip the network. A forged
  // `{sse: true, key: "SSE-…"}` with a far-future timestamp used to sail through
  // here forever; now it gets caught on the first check.
  if (proven && now - (state.last_validated_at || 0) < REVALIDATE_INTERVAL_SEC) {
    return true;
  }

  let resp: VerifyResponse;
  try {
    const payload: Record<string, string> = {
      license_key: state.key,
      product: 'sse',
    };
    if (state.instance_id) {
      payload.instance_id = state.instance_id;
    }
    resp = await verifyPost(payload);
  } catch {
    // Transport failure (offline, DNS, TLS): no answer is not a yes.
    return graceVerdict(state);
  }

  // A 429 or any non-2xx is "no answer" too. This is the bug that used to delete
  // a paying buyer's licence: the rate-limit body is {valid:false, error:'rate_limited'}.
  if (resp._ok === false || resp.error === 'rate_limited') {
    return graceVerdict(state);
  }

  if (resp.valid === false) {
    // Definitive refusal for this key: the endpoint is the source of truth.
    clearSseLicenseState();
    return false;
  }

  const next: SseLicenseState = { ...state, last_validated_at: now };
  delete next.grace_started_at; // a proven answer ends the grace window
  if (resp.token) {
    const fresh = verifyToken(resp.token);
    if (fresh) {
      next.token = resp.token;
      next.token_expires_at = fresh.e;
    }
  }
  saveSseLicenseState(next);
  return true;
}

export async function deactivateSseLicense(): Promise<{ ok: boolean; message: string }> {
  const state = loadSseLicenseState();
  let slotResult: 'freed' | 'offline' | 'unknown' = 'unknown';

  if (state?.key && state?.instance_id) {
    try {
      await verifyPost({
        license_key: state.key,
        instance_id: state.instance_id,
        action: 'deactivate',
        product: 'sse',
      });
      slotResult = 'freed';
    } catch {
      slotResult = 'offline';
    }
  }

  clearSseLicenseState();
  if (slotResult === 'freed') {
    return { ok: true, message: 'SSE license removed. This machine’s activation slot is freed.' };
  }
  if (slotResult === 'offline') {
    return {
      ok: true,
      message: 'SSE license removed on this device. Could not reach the license server to free the slot.',
    };
  }
  return { ok: true, message: 'SSE license removed.' };
}
