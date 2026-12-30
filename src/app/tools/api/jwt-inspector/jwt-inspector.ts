import { Component, Injector, Input, OnInit, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CodeEditor } from '../../../shared/code-editor/code-editor';
import { HighlightedCode } from '../../../shared/highlighted-code/highlighted-code';
import { copyWithKeySignal } from '../../../shared/browser-utils';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import {
  inspectJwt,
  buildJwt,
  verifyJwt,
  compareJwts,
  JwtInspection,
  JwtVerificationResult,
  JwtClaimComparison,
} from '../../../core/engines/jwt-engine';

@Component({
  selector: 'app-jwt-inspector',
  standalone: true,
  imports: [
    JsonPipe,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    CodeEditor,
    HighlightedCode,
  ],
  templateUrl: './jwt-inspector.html',
  styleUrls: ['./jwt-inspector.css'],
})
export class JwtInspector implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private toolState: ToolState | null = null;

  activeTab = signal<'inspect' | 'build' | 'verify' | 'compare'>('inspect');

  // --- TAB 1: INSPECTOR ---
  inspectInput = signal('');
  inspection = signal<JwtInspection | null>(null);
  inspectError = signal('');

  // --- TAB 2: BUILDER ---
  buildAlgorithm = signal('HS256');
  buildSecret = signal('');
  private readonly defaultBuildPayload = `{
  "sub": "1234567890",
  "name": "Jane Developer",
  "email": "jane@example.com",
  "role": "admin",
  "iat": ${Math.floor(Date.now() / 1000)},
  "exp": ${Math.floor(Date.now() / 1000) + 3600}
}`;
  buildPayload = signal(this.defaultBuildPayload);
  builtToken = signal('');
  buildError = signal('');
  isBuilding = signal(false);

  // --- TAB 3: VERIFY ---
  verifyTokenInput = signal('');
  verifySecretInput = signal('');
  verificationResult = signal<JwtVerificationResult | null>(null);
  isVerifying = signal(false);

  // --- TAB 4: COMPARE ---
  compareTokenA = signal('');
  compareTokenB = signal('');
  comparisonResult = signal<{
    claims: JwtClaimComparison[];
    headerA?: Record<string, unknown>;
    headerB?: Record<string, unknown>;
    errorA?: string;
    errorB?: string;
  } | null>(null);

  constructor(private instanceService: InstanceService, private injector: Injector) {}

  ngOnInit() {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'jwt-inspector');
    this.toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
    this.inspect();
    if (this.compareTokenA().trim() || this.compareTokenB().trim()) {
      this.compare();
    }
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: {
        inspectToken: this.inspectInput(),
        buildAlgorithm: this.buildAlgorithm(),
        buildSecret: this.buildSecret(),
        buildPayload: this.buildPayload(),
        verifyTokenInput: this.verifyTokenInput(),
        verifySecretInput: this.verifySecretInput(),
        compareTokenA: this.compareTokenA(),
        compareTokenB: this.compareTokenB(),
      },
      output: { builtToken: this.builtToken() },
      options: { activeTab: this.activeTab() },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    this.inspectInput.set(state.input['inspectToken'] ?? '');
    this.buildAlgorithm.set(state.input['buildAlgorithm'] || 'HS256');
    this.buildSecret.set(state.input['buildSecret'] ?? '');
    this.buildPayload.set(state.input['buildPayload'] || this.defaultBuildPayload);
    this.verifyTokenInput.set(state.input['verifyTokenInput'] ?? '');
    this.verifySecretInput.set(state.input['verifySecretInput'] ?? '');
    this.compareTokenA.set(state.input['compareTokenA'] ?? '');
    this.compareTokenB.set(state.input['compareTokenB'] ?? '');
    this.builtToken.set(state.output['builtToken'] ?? '');
    this.activeTab.set(state.options['activeTab'] || 'inspect');
  }

  setTab(tab: 'inspect' | 'build' | 'verify' | 'compare') {
    this.activeTab.set(tab);
  }

  // --- INSPECTOR METHODS ---
  loadExample() {
    // Non-sensitive demo JWT (HS256, header + sample payload + demo signature)
    this.inspectInput.set(
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkphbmUgRGV2ZWxvcGVyIiwiZW1haWwiOiJqYW5lQGV4YW1wbGUuY29tIiwicm9sZSI6ImFkbWluIiwiaWF0IjoxNzM1NTYwMDAwLCJleHAiOjE5MjQ5OTIwMDB9.sample-demo-signature-not-verified',
    );
    this.inspect();
  }

  inspect() {
    this.inspectError.set('');
    this.inspection.set(null);
    const token = this.inspectInput().trim();
    if (!token) return;

    try {
      this.inspection.set(inspectJwt(token));
    } catch (err) {
      this.inspectError.set((err as Error).message || 'The token contains an invalid header or payload.');
    }
  }

  // --- BUILDER METHODS ---
  async build() {
    this.buildError.set('');
    this.isBuilding.set(true);
    try {
      const token = await buildJwt(this.buildPayload(), this.buildSecret().trim(), {
        alg: this.buildAlgorithm(),
        typ: 'JWT',
      });
      this.builtToken.set(token);
    } catch (err) {
      this.buildError.set((err as Error).message);
    } finally {
      this.isBuilding.set(false);
    }
  }

  copiedKey = signal<string | null>(null);

  copyText(text: string, key: string) {
    copyWithKeySignal(text, key, this.copiedKey, 1500);
  }

  copyJson(obj: unknown, key: string) {
    if (!obj) return;
    try {
      const json = JSON.stringify(obj, null, 2);
      this.copyText(json, key);
    } catch {
      // ignore
    }
  }

  copyBuiltToken() {
    this.copyText(this.builtToken(), 'builtToken');
  }

  // --- VERIFY METHODS ---
  async verify() {
    this.isVerifying.set(true);
    try {
      const res = await verifyJwt(this.verifyTokenInput(), this.verifySecretInput().trim());
      this.verificationResult.set(res);
    } catch (err) {
      this.verificationResult.set({
        valid: false,
        error: (err as Error).message,
      });
    } finally {
      this.isVerifying.set(false);
    }
  }

  // --- COMPARE METHODS ---
  compare() {
    const res = compareJwts(this.compareTokenA(), this.compareTokenB());
    this.comparisonResult.set(res);
  }

  formatValue(val: unknown): string {
    if (val === undefined) return '—';
    if (typeof val === 'object' && val !== null) return JSON.stringify(val);
    return String(val);
  }
}
