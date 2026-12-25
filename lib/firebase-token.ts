import { createVerify } from 'node:crypto';
import firebaseConfig from '../firebase-applet-config.json';

type CertCache = {
  certs: Record<string, string>;
  expiresAt: number;
};

const globalForCerts = globalThis as unknown as {
  googleFirebaseCerts?: CertCache;
};

const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const cached = globalForCerts.googleFirebaseCerts;
  if (cached && Date.now() < cached.expiresAt) {
    return cached.certs;
  }

  const res = await fetch(CERTS_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Failed to fetch Firebase public certificates');
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  globalForCerts.googleFirebaseCerts = {
    certs,
    expiresAt: Date.now() + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

export type VerifiedFirebaseUser = {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string;
};

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const json = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(json) as T;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSig) return null;

  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = decodeBase64UrlJson(encodedHeader);
    payload = decodeBase64UrlJson(encodedPayload);
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || !header.kid) return null;

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) return null;

  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${encodedHeader}.${encodedPayload}`);
  verifier.end();

  const sigBase64 = encodedSig.replace(/-/g, '+').replace(/_/g, '/');
  const isValidSig = verifier.verify(certPem, Buffer.from(sigBase64, 'base64'));
  if (!isValidSig) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const aud = typeof payload.aud === 'string' ? payload.aud : '';
  const iss = typeof payload.iss === 'string' ? payload.iss : '';
  const sub = typeof payload.sub === 'string' ? payload.sub : '';
  const email = typeof payload.email === 'string' ? payload.email : '';
  const emailVerified = payload.email_verified === true;

  if (!sub || sub.length > 128) return null;
  if (aud !== firebaseConfig.projectId) return null;
  if (iss !== `https://securetoken.google.com/${firebaseConfig.projectId}`) return null;
  if (exp <= nowSec || iat > nowSec + 300) return null;
  if (!email || !emailVerified) return null;

  return {
    uid: sub,
    email,
    emailVerified,
    name: typeof payload.name === 'string' ? payload.name : '',
    picture: typeof payload.picture === 'string' ? payload.picture : '',
  };
}
