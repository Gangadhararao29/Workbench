export interface XmlFormatOptions {
  indent?: number;
  compact?: boolean;
}

export interface XmlValidationResult {
  valid: boolean;
  error?: string;
}

interface XmlToken {
  type: 'decl' | 'comment' | 'cdata' | 'open' | 'close' | 'self' | 'text';
  raw: string;
  tagName?: string;
}

function tokenizeXml(xml: string): XmlToken[] {
  const tokens: XmlToken[] = [];
  let i = 0;
  const len = xml.length;

  while (i < len) {
    if (xml[i] === '<') {
      if (xml.startsWith('<!DOCTYPE', i)) {
        let end = i + '<!DOCTYPE'.length;
        let quote: string | null = null;
        let subsetDepth = 0;
        while (end < len) {
          const ch = xml[end];
          if (quote) {
            if (ch === quote) quote = null;
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (ch === '[') {
            subsetDepth++;
          } else if (ch === ']') {
            subsetDepth = Math.max(0, subsetDepth - 1);
          } else if (ch === '>' && subsetDepth === 0) {
            break;
          }
          end++;
        }

        const raw = end < len ? xml.slice(i, end + 1) : xml.slice(i);
        tokens.push({ type: 'decl', raw });
        i = end < len ? end + 1 : len;
        continue;
      }

      if (xml.startsWith('<!--', i)) {
        const end = xml.indexOf('-->', i + 4);
        const raw = end !== -1 ? xml.slice(i, end + 3) : xml.slice(i);
        tokens.push({ type: 'comment', raw });
        i = end !== -1 ? end + 3 : len;
        continue;
      }
      if (xml.startsWith('<![CDATA[', i)) {
        const end = xml.indexOf(']]>', i + 9);
        const raw = end !== -1 ? xml.slice(i, end + 3) : xml.slice(i);
        tokens.push({ type: 'cdata', raw });
        i = end !== -1 ? end + 3 : len;
        continue;
      }
      if (xml.startsWith('<?', i)) {
        const end = xml.indexOf('?>', i + 2);
        const raw = end !== -1 ? xml.slice(i, end + 2) : xml.slice(i);
        tokens.push({ type: 'decl', raw });
        i = end !== -1 ? end + 2 : len;
        continue;
      }

      // Tag: respect quoted attributes
      let j = i + 1;
      let quote: string | null = null;
      while (j < len) {
        const ch = xml[j];
        if (quote) {
          if (ch === quote) quote = null;
        } else {
          if (ch === '"' || ch === "'") quote = ch;
          else if (ch === '>') break;
        }
        j++;
      }

      const raw = j < len ? xml.slice(i, j + 1) : xml.slice(i);
      const trimmed = raw.trim();
      if (trimmed.startsWith('</')) {
        const tagName = trimmed.slice(2, -1).trim();
        tokens.push({ type: 'close', raw: trimmed, tagName });
      } else if (trimmed.endsWith('/>')) {
        const tagName = trimmed.slice(1, -2).trim().split(/\s+/)[0];
        tokens.push({ type: 'self', raw: trimmed, tagName });
      } else {
        const tagName = trimmed.slice(1, -1).trim().split(/\s+/)[0];
        tokens.push({ type: 'open', raw: trimmed, tagName });
      }
      i = j < len ? j + 1 : len;
    } else {
      const nextTag = xml.indexOf('<', i);
      const raw = nextTag !== -1 ? xml.slice(i, nextTag) : xml.slice(i);
      if (raw.trim().length > 0) {
        tokens.push({ type: 'text', raw });
      }
      i = nextTag !== -1 ? nextTag : len;
    }
  }

  return tokens;
}

export function validateXml(xml: string): XmlValidationResult {
  const trimmed = xml.trim();
  if (!trimmed) {
    return { valid: false, error: 'XML input is empty.' };
  }

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, 'application/xml');
    const root = doc.documentElement;
    const parseErr =
      root?.localName === 'parsererror' &&
      root.namespaceURI === 'http://www.mozilla.org/newlayout/xml/parsererror.xml'
        ? root
        : null;
    if (parseErr) {
      const msg = (parseErr.textContent || 'Invalid XML').replace(/\s+/g, ' ').trim();
      return { valid: false, error: msg };
    }
  }

  // Balanced tag check (catches structural mismatches consistently across environments)
  const tokens = tokenizeXml(trimmed);
  const stack: string[] = [];
  for (const tok of tokens) {
    if (tok.type === 'open' && tok.tagName) {
      stack.push(tok.tagName);
    } else if (tok.type === 'close' && tok.tagName) {
      const top = stack.pop();
      if (top !== tok.tagName) {
        return {
          valid: false,
          error: top
            ? `Mismatched closing tag </${tok.tagName}> (expected </${top}>).`
            : `Unexpected closing tag </${tok.tagName}>.`,
        };
      }
    }
  }

  if (stack.length > 0) {
    return { valid: false, error: `Unclosed XML element <${stack[stack.length - 1]}>.` };
  }

  return { valid: true };
}

export function formatXml(xml: string, options: XmlFormatOptions = {}): string {
  const validation = validateXml(xml);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid XML.');
  }

  const tokens = tokenizeXml(xml.trim());
  if (options.compact) {
    return tokens.map((t) => t.raw).join('');
  }

  const indentStr = ' '.repeat(options.indent ?? 2);
  const lines: string[] = [];
  let depth = 0;
  const inlineRanges = new Map<number, number>();
  const elementStack: Array<{ start: number; hasText: boolean }> = [];

  for (let idx = 0; idx < tokens.length; idx++) {
    const token = tokens[idx];
    if (token.type === 'open') {
      elementStack.push({ start: idx, hasText: false });
    } else if ((token.type === 'text' || token.type === 'cdata') && token.raw.trim()) {
      const parent = elementStack[elementStack.length - 1];
      if (parent) parent.hasText = true;
    } else if (token.type === 'close') {
      const element = elementStack.pop();
      if (element?.hasText) inlineRanges.set(element.start, idx);
    }
  }

  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    const inlineEnd = inlineRanges.get(idx);
    if (inlineEnd !== undefined) {
      lines.push(`${indentStr.repeat(depth)}${tokens.slice(idx, inlineEnd + 1).map((t) => t.raw).join('')}`);
      idx = inlineEnd;
      continue;
    }

    const next = tokens[idx + 1];
    const next2 = tokens[idx + 2];

    if (tok.type === 'open' && next?.type === 'text' && next2?.type === 'close' && tok.tagName === next2.tagName) {
      lines.push(`${indentStr.repeat(depth)}${tok.raw}${next.raw}${next2.raw}`);
      idx += 2;
      continue;
    }

    if (tok.type === 'open' && next?.type === 'close' && tok.tagName === next.tagName) {
      lines.push(`${indentStr.repeat(depth)}${tok.raw}${next.raw}`);
      idx += 1;
      continue;
    }

    if (tok.type === 'close') {
      depth = Math.max(0, depth - 1);
      lines.push(`${indentStr.repeat(depth)}${tok.raw}`);
      continue;
    }

    lines.push(`${indentStr.repeat(depth)}${tok.raw}`);
    if (tok.type === 'open') {
      depth++;
    }
  }

  return lines.join('\n');
}

