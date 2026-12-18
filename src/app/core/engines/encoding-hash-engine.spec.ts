import { describe, it, expect } from 'vitest';
import {
  bytesToHex,
  decodeBase64Utf8,
  decodeUrlText,
  digestBytes,
  encodeBase64Utf8,
  encodeUrlText,
  escapeHtml,
  unescapeHtml,
} from './encoding-hash-engine';

describe('encoding-hash-engine', () => {
  it('encodes and decodes URL strings across component and form modes', () => {
    expect(encodeUrlText('hello world & more=1', 'component')).toBe('hello%20world%20%26%20more%3D1');
    expect(encodeUrlText('hello world', 'form')).toBe('hello+world');
    expect(decodeUrlText('hello+world%21', 'form')).toBe('hello world!');
  });

  it('encodes and decodes UTF-8 Base64 and Base64URL safely', () => {
    const sample = 'Workbench 🚀 café';
    const std = encodeBase64Utf8(sample, false, false);
    const urlSafe = encodeBase64Utf8(sample, true, true);
    expect(urlSafe).not.toContain('+');
    expect(urlSafe).not.toContain('/');
    expect(urlSafe).not.toContain('=');
    expect(decodeBase64Utf8(std)).toBe(sample);
    expect(decodeBase64Utf8(urlSafe)).toBe(sample);
  });

  it('escapes and unescapes HTML named and numeric entities', () => {
    const html = `<div data-x="1 & 2">'hi'</div>`;
    const escaped = escapeHtml(html);
    expect(escaped).toBe('&lt;div data-x=&quot;1 &amp; 2&quot;&gt;&#39;hi&#39;&lt;/div&gt;');
    expect(unescapeHtml(escaped)).toBe(html);
    expect(unescapeHtml('&#65;&#x42;&copy;')).toBe('AB©');
  });

  it('computes accurate RFC 1321 MD5 and Web Crypto SHA-256 digests', async () => {
    const bytes = new TextEncoder().encode('abc');
    const md5 = await digestBytes('MD5', bytes);
    expect(bytesToHex(md5)).toBe('900150983cd24fb0d6963f7d28e17f72');

    const sha256 = await digestBytes('SHA-256', bytes);
    expect(bytesToHex(sha256)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('handles multiline Base64, invalid Base64 errors, extended entities, and safe code points', () => {
    const encoded = encodeBase64Utf8('Line-wrapped Base64 payload test');
    const wrapped = `${encoded.slice(0, 8)}\n${encoded.slice(8)}`;
    expect(decodeBase64Utf8(wrapped)).toBe('Line-wrapped Base64 payload test');
    expect(() => decodeBase64Utf8('@@@bad@@@')).toThrow('Invalid Base64');

    expect(unescapeHtml('&euro;&deg;&ldquo;hi&rdquo;&mdash;&#99999999;')).toBe(
      '€°“hi”—&#99999999;',
    );
  });
});

