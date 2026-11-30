import { createCipheriv, createHash, randomBytes } from 'node:crypto';

const KEY_CONTEXT = 'ChannelFlow QuickPin v1';
export const DEFAULT_QUICK_PIN_SERVER = 'https://channelflow.duckdns.org';

export type QuickPinPayload = {
  m3u: string;
  xmltv: string;
  m3uPublic: string;
  xmltvPublic: string;
  m3uLocal: string;
  xmltvLocal: string;
};

export function normalizeQuickPin(pin: string): string {
  return pin.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidQuickPin(pin: string): boolean {
  return normalizeQuickPin(pin).length === 8;
}

function deriveKey(pin: string): Buffer {
  return createHash('sha256')
    .update(KEY_CONTEXT + normalizeQuickPin(pin), 'ascii')
    .digest();
}

export function encryptQuickPinPayload(pin: string, plaintext: Uint8Array): string {
  const key = deriveKey(pin);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([nonce, ciphertext, tag]).toString('base64');
}

export function appendApiKey(url: string, apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length === 0) {
    return url;
  }
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}api_key=${encodeURIComponent(trimmed)}`;
}

function trimBaseUrl(url: string | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.replace(/\/+$/, '');
}

export function buildQuickPinPayload(opts: {
  localBaseUrl?: string;
  publicBaseUrl?: string;
  primaryLocal: boolean;
  apiKey?: string;
}): QuickPinPayload {
  const local = trimBaseUrl(opts.localBaseUrl);
  const pub = trimBaseUrl(opts.publicBaseUrl);
  const apiKey = opts.apiKey ?? '';

  const localM3u = local ? appendApiKey(`${local}/api/channels.m3u`, apiKey) : '';
  const localXmltv = local ? appendApiKey(`${local}/api/xmltv.xml`, apiKey) : '';
  const publicM3u = pub ? appendApiKey(`${pub}/api/channels.m3u`, apiKey) : '';
  const publicXmltv = pub ? appendApiKey(`${pub}/api/xmltv.xml`, apiKey) : '';

  const primaryLocal = opts.primaryLocal;
  const m3u = primaryLocal ? localM3u || publicM3u : publicM3u || localM3u;
  const xmltv = primaryLocal ? localXmltv || publicXmltv : publicXmltv || localXmltv;

  return {
    m3u,
    xmltv,
    m3uPublic: publicM3u,
    xmltvPublic: publicXmltv,
    m3uLocal: localM3u,
    xmltvLocal: localXmltv,
  };
}

export function isPrimaryLocalRequest(opts: {
  requestHost?: string;
  localBaseUrl?: string;
}): boolean {
  const host = opts.requestHost?.split('://').pop()?.split('/')[0]?.split(':')[0]?.toLowerCase() ?? '';
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') {
    return true;
  }
  const localHost = trimBaseUrl(opts.localBaseUrl)
    ?.split('://')
    .pop()
    ?.split('/')[0]
    ?.split(':')[0]
    ?.toLowerCase();
  return localHost === host;
}

export async function deliverQuickPin(opts: {
  server: string;
  pin: string;
  ciphertext: string;
}): Promise<boolean> {
  const origin = opts.server.trim().replace(/\/+$/, '');
  if (!origin) {
    throw new Error('no pin server is configured');
  }
  const pin = normalizeQuickPin(opts.pin);
  const url = `${origin}/v1/pins/${pin}/deliver`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ciphertext: opts.ciphertext }),
  });
  return response.status === 204;
}
