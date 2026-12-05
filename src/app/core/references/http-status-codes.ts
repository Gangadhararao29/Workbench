export interface HttpStatusCodeEntry {
  code: number;
  phrase: string;
  category: '1xx' | '2xx' | '3xx' | '4xx' | '5xx';
  summary: string;
  retryable?: boolean;
  cacheable?: boolean;
}

export const HTTP_STATUS_CODES: HttpStatusCodeEntry[] = [
  { code: 100, phrase: 'Continue', category: '1xx', summary: 'Server received request headers; client may proceed to send body.' },
  { code: 101, phrase: 'Switching Protocols', category: '1xx', summary: 'Server agrees to switch protocols (e.g., HTTP to WebSocket).' },
  { code: 200, phrase: 'OK', category: '2xx', summary: 'Standard success response for GET, PUT, PATCH, or POST.', cacheable: true },
  { code: 201, phrase: 'Created', category: '2xx', summary: 'New resource created; typically includes a Location header.' },
  { code: 202, phrase: 'Accepted', category: '2xx', summary: 'Request accepted for asynchronous processing; outcome not yet known.' },
  { code: 204, phrase: 'No Content', category: '2xx', summary: 'Success with no response body (common for DELETE or PUT).' },
  { code: 206, phrase: 'Partial Content', category: '2xx', summary: 'Range request fulfilled with partial byte range.' },
  { code: 301, phrase: 'Moved Permanently', category: '3xx', summary: 'Resource permanently moved to URI in Location header.', cacheable: true },
  { code: 302, phrase: 'Found', category: '3xx', summary: 'Temporary redirect; clients commonly switch method to GET.' },
  { code: 304, phrase: 'Not Modified', category: '3xx', summary: 'Cached copy is still valid based on ETag / If-Modified-Since.' },
  { code: 307, phrase: 'Temporary Redirect', category: '3xx', summary: 'Temporary redirect preserving original HTTP method and body.' },
  { code: 308, phrase: 'Permanent Redirect', category: '3xx', summary: 'Permanent redirect preserving original HTTP method and body.', cacheable: true },
  { code: 400, phrase: 'Bad Request', category: '4xx', summary: 'Malformed syntax, invalid JSON, or failed request validation.' },
  { code: 401, phrase: 'Unauthorized', category: '4xx', summary: 'Authentication required or credentials/token invalid or expired.' },
  { code: 403, phrase: 'Forbidden', category: '4xx', summary: 'Authenticated caller lacks permission to access this resource.' },
  { code: 404, phrase: 'Not Found', category: '4xx', summary: 'Target resource or route does not exist.' },
  { code: 405, phrase: 'Method Not Allowed', category: '4xx', summary: 'HTTP method not supported on this endpoint (check Allow header).' },
  { code: 409, phrase: 'Conflict', category: '4xx', summary: 'Request conflicts with current resource state (e.g., duplicate key or ETag mismatch).' },
  { code: 410, phrase: 'Gone', category: '4xx', summary: 'Resource permanently removed and will not return.', cacheable: true },
  { code: 413, phrase: 'Content Too Large', category: '4xx', summary: 'Request payload exceeds server limit.' },
  { code: 415, phrase: 'Unsupported Media Type', category: '4xx', summary: 'Content-Type header format is not supported by the server.' },
  { code: 422, phrase: 'Unprocessable Content', category: '4xx', summary: 'Syntactically valid payload failed semantic/domain validation.' },
  { code: 429, phrase: 'Too Many Requests', category: '4xx', summary: 'Rate limit exceeded; honor Retry-After header before retrying.', retryable: true },
  { code: 500, phrase: 'Internal Server Error', category: '5xx', summary: 'Unexpected unhandled server error.' },
  { code: 502, phrase: 'Bad Gateway', category: '5xx', summary: 'Upstream gateway or reverse proxy received an invalid response.', retryable: true },
  { code: 503, phrase: 'Service Unavailable', category: '5xx', summary: 'Server overloaded or in maintenance; check Retry-After.', retryable: true },
  { code: 504, phrase: 'Gateway Timeout', category: '5xx', summary: 'Upstream server did not respond within proxy timeout.', retryable: true },
];

