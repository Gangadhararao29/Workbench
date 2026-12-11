import { describe, it, expect } from 'vitest';
import {
  parseCurlCommand,
  formatCurlCommand,
  convertCurl,
  splitArguments,
  CURL_PRESETS,
  TECHNOLOGIES,
} from './curl-engine';

describe('Curl Engine', () => {
  describe('splitArguments', () => {
    it('should split simple space-separated arguments', () => {
      const args = splitArguments('curl -X GET https://api.example.com');
      expect(args).toEqual(['curl', '-X', 'GET', 'https://api.example.com']);
    });

    it('should handle single-quoted and double-quoted strings with spaces', () => {
      const args = splitArguments(`curl "https://api.example.com" -H 'Authorization: Bearer my-token' -d "{\\"key\\": \\"val\\"}"`);
      expect(args).toContain('https://api.example.com');
      expect(args).toContain('Authorization: Bearer my-token');
      expect(args).toContain('{"key": "val"}');
    });

    it('should handle Unix backslash, Windows caret, and PowerShell backtick line continuations', () => {
      const unixCmd = `curl -X POST \\\n  https://api.example.com \\\n  -d "test"`;
      expect(splitArguments(unixCmd)).toEqual(['curl', '-X', 'POST', 'https://api.example.com', '-d', 'test']);

      const winCmd = `curl -X POST ^\r\n  https://api.example.com ^\r\n  -d "test"`;
      expect(splitArguments(winCmd)).toEqual(['curl', '-X', 'POST', 'https://api.example.com', '-d', 'test']);

      const psCmd = `curl -X POST \`\n  https://api.example.com \`\n  -d "test"`;
      expect(splitArguments(psCmd)).toEqual(['curl', '-X', 'POST', 'https://api.example.com', '-d', 'test']);
    });
  });

  describe('parseCurlCommand', () => {
    it('should parse basic GET request', () => {
      const req = parseCurlCommand('curl https://api.example.com/users');
      expect(req.method).toBe('GET');
      expect(req.url).toBe('https://api.example.com/users');
      expect(req.host).toBe('api.example.com');
      expect(req.pathname).toBe('/users');
    });

    it('should parse request headers, user-agent, referer, and cookie flags', () => {
      const cmd = `curl -X POST https://api.example.com/login \\
        -H "Accept: application/json" \\
        -A "MyApp/1.0" \\
        -e "https://google.com" \\
        -b "session_id=xyz123"`;

      const req = parseCurlCommand(cmd);
      expect(req.method).toBe('POST');
      expect(req.headers.some(h => h.name === 'Accept' && h.value === 'application/json')).toBe(true);
      expect(req.headers.some(h => h.name === 'User-Agent' && h.value === 'MyApp/1.0')).toBe(true);
      expect(req.headers.some(h => h.name === 'Referer' && h.value === 'https://google.com')).toBe(true);
      expect(req.headers.some(h => h.name === 'Cookie' && h.value === 'session_id=xyz123')).toBe(true);
    });

    it('should parse basic authentication flag -u', () => {
      const cmd = 'curl -u "admin:secretPass" https://api.example.com/admin';
      const req = parseCurlCommand(cmd);
      expect(req.basicAuth?.username).toBe('admin');
      expect(req.basicAuth?.password).toBe('secretPass');
      expect(req.headers.some(h => h.name === 'Authorization' && h.value.startsWith('Basic '))).toBe(true);
    });

    it('should concatenate multiple -d / --data arguments with &', () => {
      const cmd = 'curl -X POST https://api.example.com/search -d "query=phone" -d "limit=20" --data-urlencode "sort=desc"';
      const req = parseCurlCommand(cmd);
      expect(req.body).toBe('query=phone&limit=20&sort=desc');
      expect(req.bodyType).toBe('form-urlencoded');
    });

    it('should recognize JSON payload and format', () => {
      const cmd = `curl -X POST https://api.example.com/items -H "Content-Type: application/json" -d '{"id": 1, "name": "Item"}'`;
      const req = parseCurlCommand(cmd);
      expect(req.bodyType).toBe('json');
      expect(req.method).toBe('POST');
    });

    it('should parse multipart form data -F', () => {
      const cmd = `curl -X POST https://api.example.com/upload -F "title=Photo" -F "file=@avatar.png"`;
      const req = parseCurlCommand(cmd);
      expect(req.formData.length).toBe(2);
      expect(req.formData[0]).toEqual({ key: 'title', value: 'Photo', isFile: false });
      expect(req.formData[1]).toEqual({ key: 'file', value: '@avatar.png', isFile: true });
      expect(req.bodyType).toBe('multipart');
    });

    it('should append -d data to query parameters when -G / --get flag is present', () => {
      const cmd = 'curl -G https://api.example.com/items -d "category=books" -d "page=2"';
      const req = parseCurlCommand(cmd);
      expect(req.method).toBe('GET');
      expect(req.url).toBe('https://api.example.com/items?category=books&page=2');
      expect(req.queryParams.length).toBe(2);
      expect(req.queryParams[0]).toEqual({ key: 'category', value: 'books' });
    });

    it('should throw error when command is empty, has unclosed quotes, or has no URL', () => {
      expect(() => parseCurlCommand('')).toThrow();
      expect(() => parseCurlCommand('curl "https://api.example.com')).toThrow('Unclosed double quote');
      expect(() => parseCurlCommand('curl -X POST')).toThrow('No target URL found');
    });

    it('should parse --json flag with automatic JSON headers', () => {
      const req = parseCurlCommand(`curl --json '{"ok":true}' https://api.example.com/ping`);
      expect(req.method).toBe('POST');
      expect(req.bodyType).toBe('json');
      expect(req.headers.some((h) => h.name === 'Content-Type' && h.value === 'application/json')).toBe(true);
    });
  });

  describe('formatCurlCommand', () => {
    it('should format a parsed curl request into a clean multiline curl string', () => {
      const parsed = parseCurlCommand('curl https://api.example.com/users -H "Authorization: Bearer token" -d "{\\"name\\":\\"John\\"}"');
      const formatted = formatCurlCommand(parsed);
      expect(formatted).toContain('curl -X POST "https://api.example.com/users"');
      expect(formatted).toContain('-H "Authorization: Bearer token"');
      expect(formatted).toContain('-d \'');
    });
  });

  describe('convertCurl target generators', () => {
    const samplePostJson = `curl -X POST "https://api.example.com/v1/users" \\
      -H "Content-Type: application/json" \\
      -H "Authorization: Bearer token123" \\
      -d '{"name": "Alice", "role": "Dev"}'`;

    it('should generate C# HttpClient code', () => {
      const csharp = convertCurl(samplePostJson, 'csharp');
      expect(csharp).toContain('using System.Net.Http;');
      expect(csharp).toContain('new HttpRequestMessage(HttpMethod.Post, "https://api.example.com/v1/users")');
      expect(csharp).toContain('TryAddWithoutValidation("Authorization", "Bearer token123")');
      expect(csharp).toContain('StringContent');
    });

    it('should generate JavaScript Fetch code', () => {
      const fetchCode = convertCurl(samplePostJson, 'vanilla-js', 'fetch');
      expect(fetchCode).toContain("fetch('https://api.example.com/v1/users'");
      expect(fetchCode).toContain("method: 'POST'");
      expect(fetchCode).toContain('Authorization');
      expect(fetchCode).toContain('body: JSON.stringify');
    });

    it('should generate Axios code', () => {
      const axiosCode = convertCurl(samplePostJson, 'vanilla-js', 'axios');
      expect(axiosCode).toContain("import axios from 'axios'");
      expect(axiosCode).toContain("axios.post('https://api.example.com/v1/users'");
    });

    it('should generate React Axios code', () => {
      const reactCode = convertCurl(samplePostJson, 'react');
      expect(reactCode).toContain("export function ApiComponent");
      expect(reactCode).toContain("axios.post('https://api.example.com/v1/users'");
    });

    it('should generate Vue Axios code', () => {
      const vueCode = convertCurl(samplePostJson, 'vue');
      expect(vueCode).toContain("<script setup>");
      expect(vueCode).toContain("axios.post('https://api.example.com/v1/users'");
    });

    it('should generate React TanStack Query code', () => {
      const reactQueryGet = convertCurl('curl https://api.example.com/v1/users', 'react', 'tanstack-query');
      expect(reactQueryGet).toContain("@tanstack/react-query");
      expect(reactQueryGet).toContain("useGetUsers");
      expect(reactQueryGet).toContain("useQuery");

      const reactQueryPost = convertCurl(samplePostJson, 'react', 'tanstack-query');
      expect(reactQueryPost).toContain("@tanstack/react-query");
      expect(reactQueryPost).toContain("useUsersMutation");
      expect(reactQueryPost).toContain("useMutation");
    });

    it('should generate Vue Pinia code', () => {
      const piniaGet = convertCurl('curl https://api.example.com/v1/users', 'vue', 'pinia');
      expect(piniaGet).toContain("defineStore('users'");
      expect(piniaGet).toContain("fetchUsers");

      const piniaPost = convertCurl(samplePostJson, 'vue', 'pinia');
      expect(piniaPost).toContain("defineStore('users'");
      expect(piniaPost).toContain("executeUsers");
    });

    it('should generate Angular HttpClient code', () => {
      const angularCode = convertCurl(samplePostJson, 'angular');
      expect(angularCode).toContain('@angular/common/http');
      expect(angularCode).toContain("http.post<any>('https://api.example.com/v1/users'");
    });

    it('should generate Python Requests code', () => {
      const pyCode = convertCurl(samplePostJson, 'python');
      expect(pyCode).toContain('import requests');
      expect(pyCode).toContain("response = requests.post(");
      expect(pyCode).toContain('json=payload');
    });

    it('should generate Java code', () => {
      const javaCode = convertCurl(samplePostJson, 'java');
      expect(javaCode).toContain('import java.net.http.HttpClient;');
      expect(javaCode).toContain('HttpRequest.newBuilder()');
    });
  });

  describe('Presets and Technologies', () => {
    it('should have predefined presets that parse and convert cleanly', () => {
      expect(CURL_PRESETS.length).toBeGreaterThan(0);
      for (const preset of CURL_PRESETS) {
        const parsed = parseCurlCommand(preset.curl);
        expect(parsed.url).toBeTruthy();
        const output = convertCurl(preset.curl, 'csharp');
        expect(output).toBeTruthy();
      }
    });

    it('should have valid technologies metadata', () => {
      expect(TECHNOLOGIES.length).toBe(7);
      for (const tech of TECHNOLOGIES) {
        expect(tech.id).toBeTruthy();
        expect(tech.name).toBeTruthy();
        expect(tech.types.length).toBeGreaterThan(0);
      }
    });

    it('should safely escape special characters and support multipart formData in Angular and C#', () => {
      const trickyCurl = `curl -X POST "https://example.com/it's?a=1" -H "X-Quote: a\\"b" -F "note=hello'world" -F "file=@/tmp/avatar.png;type=image/png"`;
      const fetchCode = convertCurl(trickyCurl, 'vanilla-js', 'fetch');
      expect(fetchCode).toContain("https://example.com/it\\'s?a=1");
      expect(fetchCode).toContain("formData.append('note', 'hello\\'world')");

      const angularCode = convertCurl(trickyCurl, 'angular');
      expect(angularCode).toContain('new FormData()');
      expect(angularCode).toContain("fileBlob, 'avatar.png'");

      const csharpCode = convertCurl(trickyCurl, 'csharp');
      expect(csharpCode).toContain('"avatar.png"');
      expect(csharpCode).toContain('TryAddWithoutValidation("X-Quote", "a\\"b")');
    });
  });
});
