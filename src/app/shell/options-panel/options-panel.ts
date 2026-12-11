import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { InstanceService, ToolInstance } from '../../core/tool/tool-instance';
import { supportsMultipleTabs } from '../../core/tool/tool-registry';
import { ToolState } from '../../core/tool/tool-state';
import { HTTP_STATUS_CODES, type HttpStatusCodeEntry } from '../../core/references/http-status-codes';

@Component({
  selector: 'app-options-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, MatSelectModule, MatSlideToggleModule, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './options-panel.html',
  styleUrls: ['./options-panel.css']
})
export class OptionsPanel {
  private currentInstance!: ToolInstance;
  @Input({ required: true })
  set instance(instance: ToolInstance) {
    const changed = this.currentInstance?.id !== instance.id;
    this.currentInstance = instance;
    if (changed) {
      this.editingName = false;
    }
    if (!this.editingName) this.nameDraft = instance.label;
    this.toolState = this.usesToolState(instance)
      ? new ToolState(this.instanceService, instance.id)
      : null;
  }

  get canRenameTab(): boolean {
    return supportsMultipleTabs(this.instance.toolType);
  }
  get instance(): ToolInstance {
    if (!this.currentInstance || !this.toolState) return this.currentInstance;
    return {
      ...this.currentInstance,
      config: this.toolState.state().options,
    };
  }
  editingName = false;
  nameDraft = '';
  regexFilter = '';
  jsonPathFilter = '';
  statusCodeFilter = '';
  readonly httpStatusCodes: HttpStatusCodeEntry[] = HTTP_STATUS_CODES;
  private toolState: ToolState | null = null;

  constructor(private instanceService: InstanceService) {}

  filterRow(token: string, desc: string): boolean {
    return this.matchesFilter(this.regexFilter, token, desc);
  }

  filterJsonPathRow(token: string, desc: string): boolean {
    return this.matchesFilter(this.jsonPathFilter, token, desc);
  }

  private matchesFilter(filter: string, token: string, desc: string): boolean {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return token.toLowerCase().includes(q) || desc.toLowerCase().includes(q);
  }

  filterStatusCode(entry: HttpStatusCodeEntry): boolean {
    const q = this.statusCodeFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      String(entry.code).includes(q) ||
      entry.phrase.toLowerCase().includes(q) ||
      entry.summary.toLowerCase().includes(q)
    );
  }

  private usesToolState(instance: ToolInstance): boolean {
    return (
      ['json', 'dotnet', 'sql', 'ef'].includes(instance.groupId) ||
      instance.toolType === 'url-builder' ||
      instance.toolType === 'regex-tester' ||
      instance.toolType === 'api-generator'
    );
  }

  startEditingName() {
    this.nameDraft = this.instance.label;
    this.editingName = true;
  }

  saveName() {
    const label = this.nameDraft.trim();
    if (!label) return;
    this.instanceService.updateLabel(this.instance.id, label);
    this.editingName = false;
  }

  cancelNameEdit() {
    this.nameDraft = this.instance.label;
    this.editingName = false;
  }

  update(key: string, value: any) {
    if (this.toolState) {
      this.toolState?.updateOptions({ [key]: value });
    } else {
      this.instanceService.updateConfig(this.instance.id, { [key]: value });
    }
  }
}