import { Component, Injector, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { copyWithSignal } from '../../../shared/browser-utils';
import { evaluateCronExpression, type CronFormat } from '../../../core/engines/cron-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';

@Component({
  selector: 'app-cron-helper',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, BrowserLimitationBanner],
  template: `
    <div class="tool-surface-inner">
      <app-browser-limitation-banner
        title="Supported Cron Formats"
        summary="Switch explicitly between 5-field Standard UNIX cron (min hour dom month dow) and 6-field NCrontab/Quartz/Hangfire (sec min hour dom month dow). Vendor macros like @daily or Quartz L/W/# are not evaluated."
      />

      <div class="cron-card">
        <div class="cron-top">
          <div class="seg-group">
            <button type="button" class="seg-btn" [class.active]="format() === 'unix5'"
              [attr.aria-pressed]="format() === 'unix5'" (click)="setFormat('unix5')">
              5-Field UNIX (min hour dom mon dow)
            </button>
            <button type="button" class="seg-btn" [class.active]="format() === 'quartz6'"
              [attr.aria-pressed]="format() === 'quartz6'" (click)="setFormat('quartz6')">
              6-Field NCrontab / Quartz (+ seconds)
            </button>
          </div>

          <select [ngModel]="timeZone()" (ngModelChange)="timeZone.set($event)" aria-label="Timezone">
            @for (tz of timeZones; track tz) {
              <option [value]="tz">{{ tz }}</option>
            }
          </select>
        </div>

        <div class="expr-row">
          <input
            type="text"
            class="expr-input"
            [ngModel]="expression()"
            (ngModelChange)="expression.set($event)"
            placeholder="*/15 * * * *"
            aria-label="Cron expression"
            spellcheck="false"
          />
          <button type="button" matButton="outlined" class="btn-copy btn-copy--lg" [class.copied]="copied()" (click)="copyExpr()">
            <mat-icon aria-hidden="true">{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
            <span>{{ copied() ? 'Copied' : 'Copy' }}</span>
          </button>
        </div>

        <div class="preset-chips">
          <span class="chip-lbl">Presets:</span>
          @for (p of activePresets(); track p.label) {
            <button type="button" class="chip-btn" (click)="expression.set(p.expr)">{{ p.label }}</button>
          }
        </div>
      </div>

      @if (!evaluation().valid) {
        <div class="err-box" role="alert">{{ evaluation().error }}</div>
      } @else {
        <div class="cron-grid">
          <div class="cron-card">
            <strong>Field Breakdown</strong>
            <div class="field-list">
              @for (f of evaluation().fields; track f.label) {
                <div class="field-item">
                  <span class="field-name">{{ f.label }}</span>
                  <code class="field-raw">{{ f.raw }}</code>
                  <span class="field-exp">{{ f.explanation }}</span>
                </div>
              }
            </div>
          </div>

          <div class="cron-card">
            <strong>Next Scheduled Runs ({{ timeZone() }})</strong>
            @if (evaluation().nextRuns.length === 0) {
              <p class="empty-msg">No upcoming executions found within the preview scan window.</p>
            } @else {
              <ol class="runs-list">
                @for (run of evaluation().nextRuns; track run) {
                  <li><code>{{ run }}</code></li>
                }
              </ol>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; flex: 1; }
    .cron-card { padding: 12px; border-radius: 10px; background: var(--mat-sys-surface-container); border: 1px solid var(--mat-sys-outline-variant); display: flex; flex-direction: column; gap: 10px; }
    .cron-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .seg-group { display: inline-flex; border: 1px solid var(--mat-sys-outline-variant); border-radius: 6px; overflow: hidden; }
    .seg-btn { border: none; background: transparent; color: var(--mat-sys-on-surface-variant); padding: 6px 12px; font-size: 0.78rem; font-weight: 600; cursor: pointer; }
    .seg-btn:focus-visible { outline: 2px solid var(--mat-sys-primary); outline-offset: -2px; }
    .seg-btn.active { background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); }
    .expr-row { display: flex; gap: 8px; }
    .expr-input { flex: 1; min-width: 0; height: 38px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); font-family: 'Roboto Mono', monospace; font-size: 1rem; font-weight: 600; box-sizing: border-box; outline: none; transition: border-color 0.2s, box-shadow 0.2s; }
    .expr-input:focus { border-color: var(--mat-sys-primary); box-shadow: 0 0 0 1px var(--mat-sys-primary); }
    .preset-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .chip-lbl { font-size: 0.78rem; font-weight: 600; color: var(--mat-sys-on-surface-variant); }
    .chip-btn { border: 1px solid var(--mat-sys-outline-variant); background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); border-radius: 999px; padding: 3px 10px; font-size: 0.76rem; cursor: pointer; outline: none; transition: border-color 0.15s, color 0.15s, box-shadow 0.15s; }
    .chip-btn:hover { border-color: var(--mat-sys-primary); color: var(--mat-sys-primary); }
    .chip-btn:focus-visible { border-color: var(--mat-sys-primary); box-shadow: 0 0 0 1px var(--mat-sys-primary); }
    @media (forced-colors: active) { .expr-input:focus-visible, .chip-btn:focus-visible { outline: 2px solid Highlight; } }
    .cron-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .field-list { display: flex; flex-direction: column; gap: 6px; }
    .field-item { display: grid; grid-template-columns: 110px 80px 1fr; gap: 8px; align-items: center; padding: 6px 8px; border-radius: 6px; background: var(--mat-sys-surface); font-size: 0.8rem; }
    .field-name { font-weight: 600; }
    .field-raw { font-family: 'Roboto Mono', monospace; color: var(--mat-sys-primary); font-weight: 700; }
    .runs-list { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; font-size: 0.84rem; }
    .err-box { padding: 10px 12px; border-radius: 8px; background: color-mix(in srgb, var(--mat-sys-error) 14%, transparent); color: var(--mat-sys-error); font-size: 0.84rem; }
    .empty-msg { font-size: 0.82rem; color: var(--mat-sys-on-surface-variant); }
    @media (max-width: 820px) { .cron-grid { grid-template-columns: 1fr; } }
  `],
})
export class CronHelper implements OnInit {
  @Input({ required: true }) instanceId!: string;
  private readonly instanceService = inject(InstanceService);
  private readonly injector = inject(Injector);
  private toolState: ToolState | null = null;

  readonly timeZones = ['UTC', 'America/New_York', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Tokyo'];

  format = signal<CronFormat>('unix5');
  expression = signal('*/15 * * * *');
  timeZone = signal('UTC');
  copied = signal(false);

  activePresets = computed(() =>
    this.format() === 'quartz6'
      ? [
          { label: 'Every 30s', expr: '0/30 * * * * *' },
          { label: 'Every 5m', expr: '0 */5 * * * *' },
          { label: 'Weekdays 9:00 AM', expr: '0 0 9 * * 1-5' },
          { label: 'Midnight Daily', expr: '0 0 0 * * *' },
        ]
      : [
          { label: 'Every 15m', expr: '*/15 * * * *' },
          { label: 'Hourly', expr: '0 * * * *' },
          { label: 'Weekdays 9:00 AM', expr: '0 9 * * 1-5' },
          { label: 'Midnight Daily', expr: '0 0 * * *' },
        ],
  );

  evaluation = computed(() =>
    evaluateCronExpression(this.expression(), this.format(), this.timeZone(), 10),
  );

  ngOnInit(): void {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'cron-helper');
    this.toolState.connect(() => this.readState(), (s) => this.restoreState(s), this.injector);
  }

  private readState(): ToolStateSnapshot {
    return {
      input: { expression: this.expression() },
      output: {},
      options: { format: this.format(), timeZone: this.timeZone() },
    };
  }

  private restoreState(s: ToolStateSnapshot): void {
    this.expression.set(
      typeof s.input['expression'] === 'string' ? s.input['expression'] : '*/15 * * * *',
    );
    this.format.set(s.options['format'] === 'quartz6' ? 'quartz6' : 'unix5');
    const timeZone = s.options['timeZone'];
    this.timeZone.set(this.timeZones.includes(timeZone) ? timeZone : 'UTC');
  }

  setFormat(fmt: CronFormat): void {
    this.format.set(fmt);
    const parts = this.expression().trim().split(/\s+/);
    if (fmt === 'quartz6' && parts.length === 5) {
      this.expression.set(`0 ${parts.join(' ')}`);
    } else if (fmt === 'unix5' && parts.length === 6) {
      this.expression.set(parts.slice(1).join(' '));
    }
  }

  copyExpr(): void {
    copyWithSignal(this.expression(), this.copied, 1500);
  }
}

