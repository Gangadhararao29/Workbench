import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InstanceService } from '../../../core/tool/tool-instance';
import {
  TERMINAL_COMMANDS,
  formatCommandTemplate,
  matchesCommandSearch,
} from '../../../core/references/terminal-commands';
import { TerminalTool } from './terminal';
import { describe, expect, it, vi } from 'vitest';

describe('TerminalTool', () => {
  let instanceService: InstanceService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TerminalTool] }).compileComponents();
    instanceService = TestBed.inject(InstanceService);
    await instanceService.ready;
  });

  it('shows single-line descriptions in the list without repeating them on the right, and puts icon copy inside command box', () => {
    const instance = instanceService.open('terminal');
    const fixture: ComponentFixture<TerminalTool> = TestBed.createComponent(TerminalTool);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('.cmd-item-preview').length).toBe(0);
    expect(compiled.querySelectorAll('.cmd-row-actions').length).toBe(0);
    expect(compiled.querySelector('.cmd-summary-desc')).toBeNull();

    const descriptions = compiled.querySelectorAll('.cmd-item-desc');
    expect(descriptions.length).toBeGreaterThan(0);

    const commandBox = compiled.querySelector('.console-command-box');
    expect(commandBox?.querySelector('.console-output')?.textContent).toContain(
      'git clone https://github.com/user/repo.git',
    );
    expect(commandBox?.querySelector('.console-copy-btn')).not.toBeNull();
  });

  it('supports searching across all categories and surfaces cross-category match hint', () => {
    const instance = instanceService.open('terminal');
    const fixture: ComponentFixture<TerminalTool> = TestBed.createComponent(TerminalTool);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component.setCategory('git');
    component.searchQuery.set('port-forward');
    fixture.detectChanges();

    expect(component.filteredCommands()).toEqual([]);
    expect(component.otherCategoryMatchCount()).toBeGreaterThan(0);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.cross-category-hint')?.textContent).toContain('View all');

    component.setCategory('all');
    fixture.detectChanges();
    expect(component.filteredCommands().some((c) => c.id === 'k8s-port-forward')).toBe(true);
  });

  it('toggles starred favorites, filters by starred, and resets parameter overrides', () => {
    const instance = instanceService.open('terminal');
    const fixture: ComponentFixture<TerminalTool> = TestBed.createComponent(TerminalTool);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component.updateParam('repoUrl', 'https://github.com/org/custom.git');
    expect(component.hasCustomParams()).toBe(true);
    expect(component.generatedCommand()).toBe('git clone https://github.com/org/custom.git');

    component.resetParams();
    expect(component.hasCustomParams()).toBe(false);
    expect(component.generatedCommand()).toBe('git clone https://github.com/user/repo.git');

    component.toggleFavorite('git-status');
    component.toggleFavoritesOnly();
    fixture.detectChanges();

    expect(component.filteredCommands().map((c) => c.id)).toEqual(['git-status']);
    expect(instanceService.getState(instance.id)?.options['favorites']).toContain('git-status');
  });

  it('persists customized command arguments and generated commands in local tool state', () => {
    const instance = instanceService.open('terminal');
    const fixture: ComponentFixture<TerminalTool> = TestBed.createComponent(TerminalTool);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component.updateParam('repoUrl', 'https://user:secret@example.com/repo.git');
    fixture.detectChanges();

    expect(component.generatedCommand()).toContain('secret');
    expect(instanceService.getState(instance.id)?.input['paramValues']?.['repoUrl']).toBe(
      'https://user:secret@example.com/repo.git',
    );
    expect(instanceService.getState(instance.id)?.output['command']).toContain('secret');
  });

  it('formats stash syntax and optional blank parameters cleanly', () => {
    const stashApply = TERMINAL_COMMANDS.find((c) => c.id === 'git-stash-apply')!;
    expect(formatCommandTemplate(stashApply, { stashIndex: '2' })).toBe(
      'git stash apply stash@{2}',
    );

    const gitDiff = TERMINAL_COMMANDS.find((c) => c.id === 'git-diff')!;
    expect(formatCommandTemplate(gitDiff, { filePath: '' })).toBe('git diff');

    const portWin = TERMINAL_COMMANDS.find((c) => c.id === 'shell-port-windows')!;
    expect(matchesCommandSearch(portWin, 'powershell port')).toBeGreaterThan(0);
  });

  it('uses current Git syntax and marks destructive commands for review', () => {
    const commandById = new Map(TERMINAL_COMMANDS.map((command) => [command.id, command]));
    expect(commandById.get('git-checkout-branch')?.command).toBe('git switch -c {branchName}');
    expect(commandById.get('git-stash-save')?.command).toBe('git stash push -m "{message}"');
    expect(commandById.get('git-unstage')?.command).toBe('git restore --staged {filePath}');
    expect(commandById.get('npm-audit-fix')?.level).toBe('advanced');

    for (const id of [
      'git-clean',
      'git-reset-hard',
      'git-reset-origin',
      'docker-prune',
      'k8s-delete',
      'npm-audit-fix',
    ]) {
      expect(commandById.get(id)?.dangerous).toBe(true);
    }
  });

  it('announces copy failure instead of claiming the command was copied', async () => {
    const instance = instanceService.open('terminal');
    const fixture: ComponentFixture<TerminalTool> = TestBed.createComponent(TerminalTool);
    fixture.componentRef.setInput('instanceId', instance.id);
    fixture.detectChanges();

    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const execCommandDescriptor = Object.getOwnPropertyDescriptor(document, 'execCommand');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('permission denied')) },
    });
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: vi.fn().mockReturnValue(false),
    });
    vi.useFakeTimers();

    try {
      await expect(fixture.componentInstance.copyCommand()).resolves.toBe(false);
      await vi.advanceTimersByTimeAsync(10);
      expect(fixture.componentInstance.liveAnnouncement()).toContain('Copy failed');
      expect(fixture.componentInstance.copied()).toBe(false);
    } finally {
      if (clipboardDescriptor) {
        Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
      if (execCommandDescriptor) {
        Object.defineProperty(document, 'execCommand', execCommandDescriptor);
      } else {
        Reflect.deleteProperty(document, 'execCommand');
      }
      vi.useRealTimers();
    }
  });
});
