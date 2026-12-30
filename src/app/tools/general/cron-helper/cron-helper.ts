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
    <div class="wb-tool-shell">
      <div class="cron-banner-strip">
        <app-browser-limitation-banner
          title="Supported Cron Formats"
          summary="Switch explicitly between 5-field Standard UNIX cron (min hour dom month dow) and 6-field NCrontab/Quartz/Hangfire (sec min hour dom month dow). Vendor macros like @daily or Quartz L/W/# are not evaluated."
        />
      </div>

      <div class="wb-tool-bar">
        <div class="wb-bar-group">
          <div class="wb-seg seg-group">
            <button
              type="button"
              class="wb-seg-btn seg-btn"
              [class.active]="format() === 'unix5'"
              [attr.aria-pressed]="format() === 'unix5'"
              (click)="setFormat('unix5')"
            >
              5-Field UNIX
            </button>
            <button
              type="button"
              class="wb-seg-btn seg-btn"
              [class.active]="format() === 'quartz6'"
              [attr.aria-pressed]="format() === 'quartz6'"
              (click)="setFormat('quartz6')"
            >
              6-Field NCrontab / Quartz
            </button>
          </div>
        </div>

        <div class="wb-bar-group">
          <select
            class="wb-control-select"
            [ngModel]="timeZone()"
            (ngModelChange)="timeZone.set($event)"
            aria-label="Timezone"
          >
            @for (tz of timeZones; track tz) {
              <option [value]="tz">{{ tz }}</option>
            }
          </select>
        </div>
      </div>

      <div class="cron-expr-strip">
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
          <button
            type="button"
            class="wb-ghost-btn wb-ghost-btn--bordered"
            [class.copied]="copied()"
            (click)="copyExpr()"
          >
            <mat-icon aria-hidden="true">{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
            <span>{{ copied() ? 'Copied' : 'Copy' }}</span>
          </button>
        </div>

        <div class="preset-row">
          <span class="preset-lbl">Presets:</span>
          @for (p of activePresets(); track p.label) {
            <button
              type="button"
              class="wb-ghost-btn wb-ghost-btn--sm"
              (click)="expression.set(p.expr)"
            >
              {{ p.label }}
            </button>
          }
        </div>
      </div>

      @if (!evaluation().valid) {
        <div class="wb-inline-alert" role="alert">{{ evaluation().error }}</div>
      } @else {
        <div class="wb-split cron-split">
          <section class="wb-pane">
            <div class="wb-pane-header">
              <span class="wb-pane-title">Field Breakdown</span>
              <span class="wb-stat">{{ evaluation().fields.length }} fields</span>
            </div>
            <div class="wb-pane-body wb-pane-body--scroll">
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
          </section>

          <section class="wb-pane">
            <div class="wb-pane-header">
              <span class="wb-pane-title">Next Scheduled Runs</span>
              <span class="wb-stat">{{ timeZone() }}</span>
            </div>
            <div class="wb-pane-body wb-pane-body--scroll">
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
          </section>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      flex: 1 1 0;
      min-height: 0;
      height: 100%;
    }
    .cron-banner-strip {
      padding: 8px 14px;
      border-bottom: 1px solid var(--wb-border-subtle);
      flex-shrink: 0;
    }
    .cron-expr-strip {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 14px;
      border-bottom: 1px solid var(--wb-border-subtle);
      background: var(--mat-sys-surface);
      flex-shrink: 0;
    }
    .expr-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .expr-input {
      flex: 1;
      min-width: 0;
      height: 38px;
      padding: 0 12px;
      border-radius: 6px;
      border: 1px solid var(--wb-border-subtle);
      background: var(--mat-sys-surface-container-low);
      color: var(--mat-sys-on-surface);
      font-family: var(--font-mono);
      font-size: 1rem;
      font-weight: 600;
      box-sizing: border-box;
      outline: none;
      transition: border-color 0.15s;
    }
    .expr-input:focus {
      border-color: var(--mat-sys-primary);
    }
    .preset-row {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }
    .preset-lbl {
      font-size: 0.76rem;
      color: var(--mat-sys-on-surface-variant);
      margin-right: 4px;
    }
    .field-list {
      display: flex;
      flex-direction: column;
    }
    .field-item {
      display: grid;
      grid-template-columns: 120px 88px minmax(0, 1fr);
      gap: 10px;
      align-items: center;
      padding: 10px 14px;
      border-bottom: 1px solid var(--wb-border-subtle);
      font-size: 0.82rem;
    }
    .field-name {
      font-weight: 600;
      color: var(--mat-sys-on-surface);
    }
    .field-raw {
      font-family: var(--font-mono);
      color: var(--mat-sys-primary);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .field-exp {
      color: var(--mat-sys-on-surface-variant);
    }
    .runs-list {
      margin: 0;
      padding: 0;
      list-style-position: inside;
      display: flex;
      flex-direction: column;
    }
    .runs-list li {
      padding: 9px 14px;
      border-bottom: 1px solid var(--wb-border-subtle);
      font-family: var(--font-mono);
      font-size: 0.82rem;
      font-variant-numeric: tabular-nums;
      color: var(--mat-sys-on-surface);
    }
    .empty-msg {
      margin: 0;
      padding: 16px 14px;
      font-size: 0.82rem;
      color: var(--mat-sys-on-surface-variant);
    }
    @media (forced-colors: active) {
      .expr-input:focus-visible { outline: 2px solid Highlight; }
    }
    @media (max-width: 820px) {
      .cron-split { grid-template-columns: 1fr; }
      .field-item { grid-template-columns: 100px 64px minmax(0, 1fr); }
    }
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

