import {
  Component,
  Injector,
  Input,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { copyWithSignal } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import { redactSensitiveEntries, redactSensitiveUrl } from '../../../core/tool/sensitive-state';

export interface UrlQueryParam {
  key: string;
  value: string;
  enabled: boolean;
}

@Component({
  selector: 'app-url-builder',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './url-builder.html',
  styleUrls: ['./url-builder.css'],
})
export class UrlBuilder implements OnInit {
  @Input({ required: true }) instanceId!: string;

  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;
  private lastParamsSource: UrlQueryParam[] | undefined;
  private lastRedactedParams: UrlQueryParam[] | undefined;

  rawUrl = signal('https://api.example.com:8443/v1/orders?status=open&page=2&sort=desc#summary');
  protocol = signal('https');
  username = signal('');
  password = signal('');
  host = signal('api.example.com');
  port = signal('8443');
  pathname = signal('/v1/orders');
  hash = signal('summary');
  params = signal<UrlQueryParam[]>([
    { key: 'status', value: 'open', enabled: true },
    { key: 'page', value: '2', enabled: true },
    { key: 'sort', value: 'desc', enabled: true },
  ]);

  parseError = signal('');
  copied = signal(false);

  options = computed(() => this.toolState?.state().options ?? {});

  builtUrl = computed(() => {
    const rawProto = this.protocol().trim().replace(/:\/?\/?$/, '');
    const proto = /^[a-zA-Z][a-zA-Z0-9+.-]*$/.test(rawProto) ? rawProto : 'https';
    const rawHost = this.host().trim();
    if (!rawHost) return '';
    const hostVal = rawHost.includes(':') && !rawHost.startsWith('[') ? `[${rawHost}]` : rawHost;

    const auth = this.username().trim()
      ? `${encodeURIComponent(this.username().trim())}${this.password() ? ':' + encodeURIComponent(this.password()) : ''}@`
      : '';
    const cleanPort = this.port().trim().replace(/\D/g, '');
    const portPart = cleanPort ? `:${cleanPort}` : '';

    let path = this.pathname().trim();
    if (path && !path.startsWith('/')) path = '/' + path;

    const trailingMode = this.options()['trailingSlash'] ?? 'preserve';
    if (trailingMode === 'add' && path && !path.endsWith('/')) {
      path += '/';
    } else if (trailingMode === 'strip' && path.length > 1 && path.endsWith('/')) {
      path = path.slice(0, -1);
    }

    let activeParams = this.params().filter((p) => p.enabled && p.key.trim());
    if (this.options()['sortParams']) {
      activeParams = [...activeParams].sort((a, b) => a.key.localeCompare(b.key));
    }

    const encodingMode = this.options()['encodingMode'] ?? 'rfc3986';
    const encodeVal = (v: string) => {
      if (encodingMode === 'raw') return v;
      if (encodingMode === 'form') return encodeURIComponent(v).replace(/%20/g, '+');
      return encodeURIComponent(v);
    };

    const queryStr = activeParams
      .map((p) => `${encodeVal(p.key.trim())}=${encodeVal(p.value)}`)
      .join('&');

    const cleanHash = this.hash().trim().replace(/^#/, '');
    const hashPart = cleanHash ? `#${cleanHash}` : '';

    return `${proto}://${auth}${hostVal}${portPart}${path}${queryStr ? '?' + queryStr : ''}${hashPart}`;
  });

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'url-builder');
    this.toolState.connect(
      () => this.readState(),
      (s) => this.restoreState(s),
      this.injector,
    );
  }

  private readState(): ToolStateSnapshot {
    return {
      input: {
        rawUrl: redactSensitiveUrl(this.rawUrl()),
        protocol: this.protocol(),
        username: '',
        password: '',
        host: this.host(),
        port: this.port(),
        pathname: this.pathname(),
        hash: this.hash(),
        params: this.paramsForPersistence(),
      },
      output: { builtUrl: '' },
      options: this.options(),
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    const rawUrl = typeof s.input['rawUrl'] === 'string' ? s.input['rawUrl'] : '';
    this.rawUrl.set(redactSensitiveUrl(rawUrl));
    this.protocol.set(s.input['protocol'] ?? 'https');
    this.username.set('');
    this.password.set('');
    this.host.set(s.input['host'] ?? '');
    this.port.set(s.input['port'] ?? '');
    this.pathname.set(s.input['pathname'] ?? '');
    this.hash.set(s.input['hash'] ?? '');
    this.params.set(redactSensitiveEntries<UrlQueryParam>(s.input['params']));
  }

  private paramsForPersistence(): UrlQueryParam[] {
    const params = this.params();
    if (params === this.lastParamsSource && this.lastRedactedParams) {
      return this.lastRedactedParams;
    }
    this.lastParamsSource = params;
    this.lastRedactedParams = redactSensitiveEntries<UrlQueryParam>(params);
    return this.lastRedactedParams;
  }

  parseFromRawUrl(value: string): void {
    this.rawUrl.set(value);
    const trimmed = value.trim();
    if (!trimmed) {
      this.parseError.set('');
      return;
    }

    try {
      const normalized = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      const u = new URL(normalized);
      this.protocol.set(u.protocol.replace(/:$/, ''));
      this.username.set(decodeURIComponent(u.username));
      this.password.set(decodeURIComponent(u.password));
      this.host.set(u.hostname);
      this.port.set(u.port);
      this.pathname.set(u.pathname);
      this.hash.set(u.hash.replace(/^#/, ''));

      const parsedParams: UrlQueryParam[] = [];
      u.searchParams.forEach((v, k) => {
        parsedParams.push({ key: k, value: v, enabled: true });
      });
      this.params.set(parsedParams);
      this.parseError.set('');
    } catch {
      this.parseError.set('Enter a valid URL (e.g. https://api.example.com/v1/users?active=true).');
    }
  }

  addParam(): void {
    this.params.update((list) => [...list, { key: '', value: '', enabled: true }]);
  }

  removeParam(index: number): void {
    this.params.update((list) => list.filter((_, i) => i !== index));
  }

  updateParam(index: number, patch: Partial<UrlQueryParam>): void {
    this.params.update((list) =>
      list.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }

  syncRawFromBuilt(): void {
    const built = this.builtUrl();
    if (built) {
      this.rawUrl.set(built);
      this.parseError.set('');
    }
  }

  copyBuiltUrl(): Promise<boolean> {
    return copyWithSignal(this.builtUrl(), this.copied, 1500);
  }
}
