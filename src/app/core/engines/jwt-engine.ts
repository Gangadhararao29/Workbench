import { jwtDecode } from 'jwt-decode';

export interface JwtInspection {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  status: string;
  expiry: string;
  algorithm: string;
  issuedAt: string;
  notBefore: string;
  relativeExpiry: string;
  expired: boolean;
  notYetValid: boolean;
  warnings: string[];
}

export interface JwtVerificationResult {
  valid: boolean;
  header?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  warnings?: string[];
  error?: string;
}

export interface JwtClaimComparison {
  claim: string;
  valueA: unknown;
  valueB: unknown;
  match: boolean;
  status: 'match' | 'mismatch' | 'only-a' | 'only-b';
}

const HMAC_HASH_BY_ALG: Record<string, 'SHA-256' | 'SHA-384' | 'SHA-512'> = {
  HS256: 'SHA-256',
  HS384: 'SHA-384',
  HS512: 'SHA-512',
};

function formatRelativeDelta(targetMs: number, nowMs: number): string {
  const diffSec = Math.round((targetMs - nowMs) / 1000);
  const absSec = Math.abs(diffSec);
  const suffix = diffSec >= 0 ? 'from now' : 'ago';
  const prefix = diffSec >= 0 ? 'in ' : '';
  if (absSec < 60) return diffSec >= 0 ? `${prefix}${absSec}s` : `${absSec}s ${suffix}`;
  const mins = Math.round(absSec / 60);
  if (mins < 60) return diffSec >= 0 ? `${prefix}${mins}m` : `${mins}m ${suffix}`;
  const hours = Math.round(absSec / 3600);
  if (hours < 48) return diffSec >= 0 ? `${prefix}${hours}h` : `${hours}h ${suffix}`;
  const days = Math.round(absSec / 86400);
  return diffSec >= 0 ? `${prefix}${days}d` : `${days}d ${suffix}`;
}

function toNumericDate(value: number | null): Date | null {
  if (value === null) return null;
  const date = new Date(value * 1000);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function inspectJwt(token: string, nowMs: number = Date.now()): JwtInspection {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new Error('JWT token is empty.');
  }
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    throw new Error('JWT token must contain header, payload, and signature segments (3 parts).');
  }

  const header = jwtDecode<Record<string, unknown>>(trimmed, { header: true });
  const payload = jwtDecode<Record<string, unknown>>(trimmed);
  if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object') {
    throw new Error('JWT header and payload must decode to JSON objects.');
  }

  const alg = typeof header['alg'] === 'string' && header['alg'] ? header['alg'] : 'unknown';
  const hasExp = Object.prototype.hasOwnProperty.call(payload, 'exp');
  const hasNbf = Object.prototype.hasOwnProperty.call(payload, 'nbf');
  const hasIat = Object.prototype.hasOwnProperty.call(payload, 'iat');
  const expNum = typeof payload['exp'] === 'number' && Number.isFinite(payload['exp']) ? payload['exp'] : null;
  const nbfNum = typeof payload['nbf'] === 'number' && Number.isFinite(payload['nbf']) ? payload['nbf'] : null;
  const iatNum = typeof payload['iat'] === 'number' && Number.isFinite(payload['iat']) ? payload['iat'] : null;

  const expiresAt = toNumericDate(expNum);
  const notBeforeDate = toNumericDate(nbfNum);
  const issuedAtDate = toNumericDate(iatNum);
  const invalidExp = hasExp && expiresAt === null;
  const invalidNbf = hasNbf && notBeforeDate === null;
  const invalidIat = hasIat && issuedAtDate === null;

  const expired = expiresAt ? expiresAt.getTime() <= nowMs : false;
  const notYetValid = notBeforeDate ? notBeforeDate.getTime() > nowMs : false;

  const warnings: string[] = [];
  if (alg.toLowerCase() === 'none') {
    warnings.push('Unsecured JWT (alg: "none"): signature is absent and cannot be trusted.');
  }
  if (invalidExp) warnings.push('Invalid "exp" claim: expected a NumericDate within the supported date range.');
  if (invalidNbf) warnings.push('Invalid "nbf" claim: expected a NumericDate within the supported date range.');
  if (invalidIat) warnings.push('Invalid "iat" claim: expected a NumericDate within the supported date range.');
  if (!parts[2] && alg.toLowerCase() !== 'none') {
    warnings.push('Signature segment is empty.');
  }
  if (notYetValid && notBeforeDate) {
    warnings.push(`Token is not valid before ${notBeforeDate.toLocaleString()} (nbf).`);
  }
  if (expired && expiresAt) {
    warnings.push(`Token expired ${formatRelativeDelta(expiresAt.getTime(), nowMs)}.`);
  }

  let status = invalidExp ? 'Invalid expiration claim' : 'No expiration claim';
  if (notYetValid) {
    status = 'Not yet valid';
  } else if (expiresAt) {
    status = expired ? 'Expired' : 'Not expired';
  }

  return {
    header,
    payload,
    status,
    expiry: invalidExp ? 'Invalid timestamp' : expiresAt ? expiresAt.toLocaleString() : 'Not provided',
    algorithm: alg,
    issuedAt: invalidIat ? 'Invalid timestamp' : issuedAtDate ? issuedAtDate.toLocaleString() : 'Not provided',
    notBefore: invalidNbf ? 'Invalid timestamp' : notBeforeDate ? notBeforeDate.toLocaleString() : 'Not provided',
    relativeExpiry: expiresAt ? formatRelativeDelta(expiresAt.getTime(), nowMs) : '',
    expired,
    notYetValid,
    warnings,
  };
}

function areJsonValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;

  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value, index) => areJsonValuesEqual(value, b[index]))
    );
  }

  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    return (
      keysA.length === keysB.length &&
      keysA.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(b, key) &&
          areJsonValuesEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
      )
    );
  }

  return false;
}

function base64UrlEncode(bufferOrStr: ArrayBuffer | string): string {
  const bytes =
    typeof bufferOrStr === 'string'
      ? new TextEncoder().encode(bufferOrStr)
      : new Uint8Array(bufferOrStr);
  const chunks: string[] = [];
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += CHUNK) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)));
  }
  return btoa(chunks.join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecodeToUint8Array(base64Url: string): Uint8Array {
  let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getHmacKey(
  secret: string,
  usages: KeyUsage[],
  hashName: 'SHA-256' | 'SHA-384' | 'SHA-512' = 'SHA-256'
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: { name: hashName } },
    false,
    usages
  );
}

export async function buildJwt(
  payload: Record<string, unknown> | string,
  secret: string,
  customHeader: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' }
): Promise<string> {
  if (!secret) {
    throw new Error('Secret key is required to sign JWT.');
  }

  const headerObj = { alg: 'HS256', typ: 'JWT', ...customHeader };
  const alg = String(headerObj.alg ?? 'HS256').toUpperCase();
  const hashName = HMAC_HASH_BY_ALG[alg];
  if (!hashName) {
    throw new Error(`Unsupported signing algorithm "${alg}". Supported algorithms: HS256, HS384, HS512.`);
  }
  headerObj.alg = alg;

  let payloadObj: unknown;
  if (typeof payload === 'string') {
    try {
      payloadObj = JSON.parse(payload);
    } catch (err) {
      throw new Error(`Invalid payload JSON: ${(err as Error).message}`);
    }
  } else {
    payloadObj = payload;
  }

  if (!payloadObj || typeof payloadObj !== 'object' || Array.isArray(payloadObj)) {
    throw new Error('JWT payload must be a JSON object.');
  }

  const encodedHeader = base64UrlEncode(JSON.stringify(headerObj));
  const encodedPayload = base64UrlEncode(JSON.stringify(payloadObj));
  const dataToSign = `${encodedHeader}.${encodedPayload}`;

  const key = await getHmacKey(secret, ['sign'], hashName);
  const signatureBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(dataToSign) as unknown as BufferSource
  );
  const encodedSignature = base64UrlEncode(signatureBuffer);

  return `${dataToSign}.${encodedSignature}`;
}

export async function verifyJwt(token: string, secret: string): Promise<JwtVerificationResult> {
  const trimmed = token.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a JWT token.' };
  }
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return { valid: false, error: 'JWT token must contain header, payload, and signature segments separated by dots.' };
  }

  let inspection: JwtInspection;
  try {
    inspection = inspectJwt(trimmed);
  } catch (err) {
    return {
      valid: false,
      error: (err as Error).message || 'Unable to decode JWT header or payload.',
    };
  }

  const alg = inspection.algorithm.toUpperCase();
  if (alg === 'NONE') {
    return {
      valid: false,
      header: inspection.header,
      payload: inspection.payload,
      error: 'Unsecured JWT (alg: "none") has no signature and cannot be verified.',
    };
  }

  const hashName = HMAC_HASH_BY_ALG[alg];
  if (!hashName) {
    return {
      valid: false,
      header: inspection.header,
      payload: inspection.payload,
      error: `Algorithm "${inspection.algorithm}" is not supported for shared-secret HMAC verification. Supported algorithms: HS256, HS384, HS512.`,
    };
  }

  if (!secret) {
    return { valid: false, error: 'Secret key is required for verification.' };
  }

  const [headerPart, payloadPart, signaturePart] = parts;
  if (!signaturePart) {
    return { valid: false, error: 'JWT signature segment is empty.' };
  }
  const dataToVerify = `${headerPart}.${payloadPart}`;

  try {
    const key = await getHmacKey(secret, ['verify'], hashName);
    const signatureBytes = base64UrlDecodeToUint8Array(signaturePart);
    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBytes as unknown as BufferSource,
      new TextEncoder().encode(dataToVerify) as unknown as BufferSource
    );

    if (!isValid) {
      return { valid: false, error: 'Invalid signature: The secret key does not match or the payload has been tampered with.' };
    }

    return {
      valid: true,
      header: inspection.header,
      payload: inspection.payload,
      warnings: inspection.warnings,
    };
  } catch (err) {
    return {
      valid: false,
      error: (err as Error).message || 'Verification failed.'
    };
  }
}

export function compareJwts(
  tokenA: string,
  tokenB: string
): {
  claims: JwtClaimComparison[];
  headerA?: Record<string, unknown>;
  headerB?: Record<string, unknown>;
  errorA?: string;
  errorB?: string;
} {
  let inspA: JwtInspection | null = null;
  let inspB: JwtInspection | null = null;
  let errorA: string | undefined;
  let errorB: string | undefined;

  try {
    inspA = inspectJwt(tokenA.trim());
  } catch (err) {
    errorA = (err as Error).message;
  }

  try {
    inspB = inspectJwt(tokenB.trim());
  } catch (err) {
    errorB = (err as Error).message;
  }

  if (!inspA && !inspB) {
    return { claims: [], errorA, errorB };
  }

  const payloadA = inspA?.payload || {};
  const payloadB = inspB?.payload || {};

  const allKeys = Array.from(new Set([...Object.keys(payloadA), ...Object.keys(payloadB)]));

  const comparisons: JwtClaimComparison[] = allKeys.map(key => {
    const hasA = Object.prototype.hasOwnProperty.call(payloadA, key);
    const hasB = Object.prototype.hasOwnProperty.call(payloadB, key);
    const valA = hasA ? payloadA[key] : undefined;
    const valB = hasB ? payloadB[key] : undefined;

    let status: 'match' | 'mismatch' | 'only-a' | 'only-b';
    let match = false;

    if (hasA && !hasB) {
      status = 'only-a';
    } else if (!hasA && hasB) {
      status = 'only-b';
    } else {
      match = areJsonValuesEqual(valA, valB);
      status = match ? 'match' : 'mismatch';
    }

    return {
      claim: key,
      valueA: valA,
      valueB: valB,
      match,
      status
    };
  });

  return {
    claims: comparisons,
    headerA: inspA?.header,
    headerB: inspB?.header,
    errorA,
    errorB
  };
}
