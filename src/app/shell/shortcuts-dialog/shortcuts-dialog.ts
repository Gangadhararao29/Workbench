import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import {
  GLOBAL_SHORTCUTS,
  type GlobalShortcutDefinition,
  formatShortcutParts,
  isMacPlatform,
} from '../keyboard-shortcuts';

interface ShortcutSection {
  title: GlobalShortcutDefinition['section'];
  items: { def: GlobalShortcutDefinition; keys: string[] }[];
}

@Component({
  selector: 'app-shortcuts-dialog',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  templateUrl: './shortcuts-dialog.html',
  styleUrls: ['./shortcuts-dialog.css'],
})
export class ShortcutsDialog implements OnChanges {
  @Input() open = false;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('dialogEl') dialogEl?: ElementRef<HTMLElement>;
  @ViewChild('closeBtn') closeBtn?: ElementRef<HTMLButtonElement>;

  readonly isMac = isMacPlatform();
  readonly sections: readonly ShortcutSection[] = this.buildSections();
  private previousFocus: HTMLElement | null = null;

  private buildSections(): ShortcutSection[] {
    const order: GlobalShortcutDefinition['section'][] = [
      'Navigation',
      'Panels',
      'Appearance',
      'Help',
    ];
    const grouped = new Map<GlobalShortcutDefinition['section'], ShortcutSection['items']>();
    for (const def of GLOBAL_SHORTCUTS) {
      const list = grouped.get(def.section) ?? [];
      list.push({ def, keys: formatShortcutParts(def.id, this.isMac) });
      grouped.set(def.section, list);
    }
    return order
      .map((title) => ({ title, items: grouped.get(title) ?? [] }))
      .filter((section) => section.items.length > 0);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open']) {
      if (this.open) {
        this.previousFocus =
          typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
        setTimeout(() => this.closeBtn?.nativeElement?.focus(), 0);
      } else if (this.previousFocus && typeof this.previousFocus.focus === 'function') {
        const el = this.previousFocus;
        this.previousFocus = null;
        setTimeout(() => el.focus(), 0);
      }
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.open) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }

    if (event.key === 'Tab') {
      this.trapFocus(event);
    }
  }

  private trapFocus(event: KeyboardEvent): void {
    const dialog = this.dialogEl?.nativeElement;
    if (!dialog) return;

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => {
      if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
      return !style || (style.display !== 'none' && style.visibility !== 'hidden');
    });

    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (!active || !dialog.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }

  close(): void {
    this.closed.emit();
  }
}
