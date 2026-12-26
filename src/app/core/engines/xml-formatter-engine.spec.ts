import { describe, it, expect } from 'vitest';
import { formatXml, validateXml } from './xml-formatter-engine';

describe('xml-formatter-engine', () => {
  it('formats nested XML while keeping inline text elements compact', () => {
    const raw = '<?xml version="1.0"?><orders><order id="1"><total>42.50</total><tag /></order></orders>';
    const formatted = formatXml(raw, { indent: 2 });

    expect(formatted).toBe([
      '<?xml version="1.0"?>',
      '<orders>',
      '  <order id="1">',
      '    <total>42.50</total>',
      '    <tag />',
      '  </order>',
      '</orders>',
    ].join('\n'));
  });

  it('minifies XML cleanly and detects mismatched tags', () => {
    const raw = '<root>\n  <child>hello</child>\n</root>';
    expect(formatXml(raw, { compact: true })).toBe('<root><child>hello</child></root>');

    const bad = validateXml('<root><open></wrong></root>');
    expect(bad.valid).toBe(false);
    expect(bad.error).toMatch(/close tag|Mismatched/i);
  });

  it('supports a doctype internal subset and preserves mixed-content whitespace', () => {
    const raw =
      '<!DOCTYPE root [<!ELEMENT root (#PCDATA|em)*>]><root>  before <em>bold</em> after  </root>';
    const formatted = formatXml(raw);

    expect(validateXml(raw).valid).toBe(true);
    expect(formatted).toBe(
      '<!DOCTYPE root [<!ELEMENT root (#PCDATA|em)*>]>\n<root>  before <em>bold</em> after  </root>',
    );
  });

  it('distinguishes a user parsererror element from a parser failure', () => {
    expect(validateXml('<root><parsererror>application data</parsererror></root>').valid).toBe(true);
    expect(validateXml('<root attr=unquoted/>').valid).toBe(false);
  });
});
