import { Component, inject } from '@angular/core';
import { AppDataService } from '../../core/app-data.service';

@Component({
  selector: 'app-seasonal-brand-accent',
  standalone: true,
  template: `
    @if (appData.seasonalEffectsEnabled()) {
      @switch (appData.activeSeasonalTheme().id) {
        @case ('new-year') {
          <span class="brand-accent brand-new-year" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <defs>
                <radialGradient id="wb-ny-glow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stop-color="#fff2c2" stop-opacity="0.95" />
                  <stop offset="55%" stop-color="#f5d076" stop-opacity="0.4" />
                  <stop offset="100%" stop-color="#f5d076" stop-opacity="0" />
                </radialGradient>
              </defs>
              <circle cx="12" cy="12" r="9.5" fill="url(#wb-ny-glow)" />
              <!-- Primary 4-point starburst -->
              <path
                d="M12 2.2 L13.8 10.2 L21.8 12 L13.8 13.8 L12 21.8 L10.2 13.8 L2.2 12 L10.2 10.2 Z"
                fill="#f5d076"
                stroke="#b4841c"
                stroke-width="0.45"
                stroke-linejoin="round"
              />
              <!-- Diagonal delicate champagne rays -->
              <path
                d="M6.4 6.4 L10 10 M17.6 6.4 L14 10 M17.6 17.6 L14 14 M6.4 17.6 L10 14"
                stroke="#fff7d6"
                stroke-width="1.15"
                stroke-linecap="round"
              />
              <!-- Accent sparkle dots -->
              <circle cx="18.6" cy="5.4" r="1.2" fill="#2dd4bf" />
              <circle cx="5.2" cy="18.4" r="1" fill="#fb7185" />
              <circle cx="12" cy="12" r="1.6" fill="#ffffff" />
            </svg>
          </span>
        }
        @case ('sankranti') {
          <span class="brand-accent brand-kite" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <defs>
                <linearGradient id="wb-kite-left" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#f59e0b" />
                  <stop offset="100%" stop-color="#d97706" />
                </linearGradient>
                <linearGradient id="wb-kite-right" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#ef4444" />
                  <stop offset="100%" stop-color="#b91c1c" />
                </linearGradient>
              </defs>
              <!-- Tail string -->
              <path
                d="M11 16.5 C9.5 19, 12.8 20.5, 10.6 23"
                fill="none"
                stroke="#f59e0b"
                stroke-width="0.85"
                stroke-linecap="round"
                opacity="0.85"
              />
              <!-- Diamond body rotated gently -->
              <g transform="rotate(14 12 10)">
                <polygon points="12,1.8 18.8,9 12,9" fill="url(#wb-kite-right)" />
                <polygon points="12,1.8 5.2,9 12,9" fill="url(#wb-kite-left)" />
                <polygon points="5.2,9 12,9 12,16.5" fill="#0d9488" />
                <polygon points="18.8,9 12,9 12,16.5" fill="#fbbf24" />
                <polygon points="12,6.4 14.3,9 12,11.6 9.7,9" fill="#fef3c7" opacity="0.92" />
                <path
                  d="M12 1.8 V16.5 M5.2 9 Q12 6.8 18.8 9"
                  fill="none"
                  stroke="rgba(92, 42, 16, 0.48)"
                  stroke-width="0.7"
                />
                <polygon points="12,16.2 9.8,19.1 14.2,19.1" fill="#e11d48" />
              </g>
            </svg>
          </span>
        }
        @case ('christmas') {
          <span class="brand-accent brand-gift" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <defs>
                <linearGradient id="wb-gift-box-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#e04f5f" />
                  <stop offset="100%" stop-color="#b42d3b" />
                </linearGradient>
                <linearGradient id="wb-gift-lid-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#ee6070" />
                  <stop offset="100%" stop-color="#c93847" />
                </linearGradient>
                <linearGradient id="wb-gift-ribbon-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#ffe07d" />
                  <stop offset="100%" stop-color="#e4a938" />
                </linearGradient>
              </defs>
              <!-- Bow loops -->
              <path
                d="M12 7.5 C9.4 7.5 6.8 6.4 6.6 4.4 C6.4 2.8 8.2 2.2 9.8 3.6 C10.8 4.4 11.6 6 12 7.5 Z"
                class="gift-bow-loop"
              />
              <path
                d="M12 7.5 C14.6 7.5 17.2 6.4 17.4 4.4 C17.6 2.8 15.8 2.2 14.2 3.6 C13.2 4.4 12.4 6 12 7.5 Z"
                class="gift-bow-loop"
              />
              <!-- Box body -->
              <rect x="4" y="11" width="16" height="10" rx="1.6" fill="url(#wb-gift-box-grad)" />
              <!-- Soft lid shadow -->
              <rect x="4" y="11" width="16" height="2" fill="rgba(72, 16, 24, 0.28)" />
              <!-- Ribbons on box -->
              <rect x="10.4" y="11" width="3.2" height="10" fill="url(#wb-gift-ribbon-grad)" />
              <rect x="4" y="15" width="16" height="2.2" fill="url(#wb-gift-ribbon-grad)" opacity="0.92" />
              <!-- Overhanging lid -->
              <rect x="2.8" y="7.2" width="18.4" height="4.2" rx="1.2" fill="url(#wb-gift-lid-grad)" />
              <!-- Ribbon on lid -->
              <rect x="10.4" y="7.2" width="3.2" height="4.2" fill="url(#wb-gift-ribbon-grad)" />
              <!-- Bow knot -->
              <circle cx="12" cy="7.2" r="1.5" fill="#f7cb4f" stroke="#d19222" stroke-width="0.5" />
              <!-- Subtle highlight glint -->
              <path
                d="M5.6 8.3 H9"
                stroke="rgba(255,255,255,0.45)"
                stroke-width="0.9"
                stroke-linecap="round"
              />
            </svg>
          </span>
        }
        @case ('ugadi') {
          <span class="brand-accent brand-ugadi" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <path d="M12 10 Q5 4 3 10 M12 10 Q19 4 21 10 M12 9 Q9 2 12 2 Q15 2 12 9" fill="none" stroke="#15803d" stroke-width="1.6" stroke-linecap="round" />
              <circle cx="12" cy="10.5" r="3.4" fill="#78350f" />
              <ellipse cx="12" cy="17.5" rx="6" ry="5" fill="#d97706" stroke="#92400e" stroke-width="0.6" />
              <rect x="8.5" y="12.5" width="7" height="2" rx="0.8" fill="#facc15" />
            </svg>
          </span>
        }
        @case ('holi') {
          <span class="brand-accent brand-holi" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <circle cx="9" cy="10" r="5" fill="#ec4899" opacity="0.85" />
              <circle cx="15" cy="9.5" r="4.5" fill="#06b6d4" opacity="0.85" />
              <circle cx="12" cy="15" r="5" fill="#f59e0b" opacity="0.85" />
              <circle cx="12" cy="11.5" r="2.6" fill="#fef08a" opacity="0.9" />
            </svg>
          </span>
        }
        @case ('ganesh-chaturthi') {
          <span class="brand-accent brand-ganesh" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <path d="M12 3 Q19 11 19 16 Q19 20.5 12 20.5 Q5 20.5 5 16 Q5 11 12 3 Z" fill="#fef3c7" stroke="#d97706" stroke-width="1.1" />
              <path d="M12 4.5 Q15.5 11.5 15 19.5 M12 4.5 Q8.5 11.5 9 19.5" fill="none" stroke="#f59e0b" stroke-width="0.8" />
              <circle cx="12" cy="19.5" r="1.4" fill="#f97316" />
            </svg>
          </span>
        }
        @case ('navratri') {
          <span class="brand-accent brand-navratri" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <line x1="5" y1="20" x2="19" y2="5" stroke="#e11d48" stroke-width="2.4" stroke-linecap="round" />
              <line x1="19" y1="20" x2="5" y2="5" stroke="#8b5cf6" stroke-width="2.4" stroke-linecap="round" />
              <circle cx="19" cy="5" r="1.8" fill="#facc15" />
              <circle cx="5" cy="5" r="1.8" fill="#06b6d4" />
            </svg>
          </span>
        }
        @case ('diwali') {
          <span class="brand-accent brand-diwali" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <circle cx="12" cy="8" r="5" fill="rgba(250,204,21,0.35)" />
              <path d="M12 3.2 Q15.2 8 12 12.2 Q8.8 8 12 3.2 Z" fill="#facc15" stroke="#f59e0b" stroke-width="0.5" />
              <path d="M3.5 13 H20.5 Q18 20 12 20 Q6 20 3.5 13 Z" fill="#b45309" stroke="#78350f" stroke-width="0.7" />
              <path d="M6 14.8 H18" stroke="#facc15" stroke-width="0.9" />
            </svg>
          </span>
        }
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .brand-accent {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 19px;
      height: 19px;
      margin-left: 4px;
      align-self: center;
      pointer-events: none;
      filter: drop-shadow(0 1px 1.5px rgba(38, 22, 26, 0.24));
    }

    .brand-accent svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }

    .gift-bow-loop {
      fill: none;
      stroke: #f6c945;
      stroke-width: 1.7;
      stroke-linejoin: round;
    }
  `,
})
export class SeasonalBrandAccent {
  readonly appData = inject(AppDataService);
}
