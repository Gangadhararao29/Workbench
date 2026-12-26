import { describe, it, expect } from 'vitest';
import {
  inspectJwt,
  buildJwt,
  verifyJwt,
  compareJwts
} from './jwt-engine';

describe('JWT Engine', () => {
  const sampleToken =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwicm9sZSI6ImFkbWluIiwiaWF0IjoxNTE2MjM5MDIyfQ.XbPfbIHMI6arZ3Y922BhjWgQzWXcXNrz0ogtVhfEd2o';

  it('should inspect and decode JWT token header and payload', () => {
    const result = inspectJwt(sampleToken);
    expect(result.header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(result.payload['name']).toBe('John Doe');
    expect(result.payload['role']).toBe('admin');
  });

  it('should build and sign a JWT with HS256 and verify it', async () => {
    const secret = 'my-secret-key-12345';
    const payload = {
      sub: 'user_99',
      role: 'admin',
      iss: 'workbench'
    };

    const token = await buildJwt(payload, secret);
    expect(token).toBeTruthy();
    expect(token.split('.').length).toBe(3);

    // Verify with correct secret
    const verified = await verifyJwt(token, secret);
    expect(verified.valid).toBe(true);
    expect(verified.payload?.['sub']).toBe('user_99');
    expect(verified.payload?.['role']).toBe('admin');

    // Verify with wrong secret
    const wrongVerified = await verifyJwt(token, 'wrong-secret');
    expect(wrongVerified.valid).toBe(false);
    expect(wrongVerified.error).toContain('Invalid signature');
  });

  it('should compare two JWT tokens and identify matches and mismatches', async () => {
    const secret = 'shared-secret';
    const tokenA = await buildJwt({ sub: '1', name: 'Alice', role: 'admin' }, secret);
    const tokenB = await buildJwt({ sub: '1', name: 'Alice', role: 'user', department: 'Engineering' }, secret);

    const comparison = compareJwts(tokenA, tokenB);
    expect(comparison.claims.length).toBe(4);

    const subClaim = comparison.claims.find(c => c.claim === 'sub');
    expect(subClaim?.match).toBe(true);
    expect(subClaim?.status).toBe('match');

    const roleClaim = comparison.claims.find(c => c.claim === 'role');
    expect(roleClaim?.match).toBe(false);
    expect(roleClaim?.status).toBe('mismatch');

    const deptClaim = comparison.claims.find(c => c.claim === 'department');
    expect(deptClaim?.status).toBe('only-b');
  });

  it('compares nested JSON claims without depending on object key order', async () => {
    const secret = 'shared-secret';
    const tokenA = await buildJwt({ profile: { name: 'Alice', level: 3 }, roles: ['reader', 'editor'] }, secret);
    const tokenB = await buildJwt({ profile: { level: 3, name: 'Alice' }, roles: ['reader', 'editor'] }, secret);
    const tokenC = await buildJwt({ profile: { level: 3, name: 'Alice' }, roles: ['editor', 'reader'] }, secret);

    expect(compareJwts(tokenA, tokenB).claims.find((claim) => claim.claim === 'profile')?.match).toBe(true);
    expect(compareJwts(tokenA, tokenC).claims.find((claim) => claim.claim === 'roles')?.match).toBe(false);
  });

  it('should support HS384 and HS512 build and verification', async () => {
    for (const alg of ['HS384', 'HS512'] as const) {
      const token = await buildJwt({ sub: '42' }, 'strong-secret-key', { alg, typ: 'JWT' });
      const inspected = inspectJwt(token);
      expect(inspected.algorithm).toBe(alg);

      const verified = await verifyJwt(token, 'strong-secret-key');
      expect(verified.valid).toBe(true);
      expect(verified.payload?.['sub']).toBe('42');
    }
  });

  it('should report expired, not-yet-valid, and unsecured alg=none warnings accurately', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const expiredToken = await buildJwt({ sub: '1', exp: nowSec - 120 }, 'sec');
    const expiredInfo = inspectJwt(expiredToken, nowSec * 1000);
    expect(expiredInfo.status).toBe('Expired');
    expect(expiredInfo.expired).toBe(true);
    expect(expiredInfo.relativeExpiry).toContain('ago');

    const futureToken = await buildJwt({ sub: '1', nbf: nowSec + 300, exp: nowSec + 600 }, 'sec');
    const futureInfo = inspectJwt(futureToken, nowSec * 1000);
    expect(futureInfo.status).toBe('Not yet valid');
    expect(futureInfo.notYetValid).toBe(true);

    const enc = (obj: unknown) =>
      btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const noneToken = `${enc({ alg: 'none', typ: 'JWT' })}.${enc({ sub: 'anon' })}.`;
    const noneInfo = inspectJwt(noneToken);
    expect(noneInfo.warnings.some((w) => w.includes('alg: "none"'))).toBe(true);

    const noneVerify = await verifyJwt(noneToken, 'sec');
    expect(noneVerify.valid).toBe(false);
    expect(noneVerify.error).toContain('none');

    const rs256Token = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ sub: 'anon' })}.sig`;
    const rsVerify = await verifyJwt(rs256Token, 'sec');
    expect(rsVerify.valid).toBe(false);
    expect(rsVerify.error).toContain('RS256');
  });

  it('reports invalid NumericDate claims instead of displaying an incorrect validity status', async () => {
    const token = await buildJwt({ sub: '1', exp: Number.MAX_VALUE, nbf: 'later', iat: -Number.MAX_VALUE }, 'sec');
    const result = inspectJwt(token, 0);

    expect(result.status).toBe('Invalid expiration claim');
    expect(result.expiry).toBe('Invalid timestamp');
    expect(result.notBefore).toBe('Invalid timestamp');
    expect(result.issuedAt).toBe('Invalid timestamp');
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Invalid "exp" claim'),
        expect.stringContaining('Invalid "nbf" claim'),
        expect.stringContaining('Invalid "iat" claim'),
      ]),
    );
  });
});
