import { Component, inject } from '@angular/core';
import { ToastService } from '../core/toast.service';

@Component({
  selector: 'sz-toasts',
  template: `
    <div class="stack-wrap" aria-live="polite" aria-atomic="false">
      @for (t of toasts.toasts(); track t.id) {
        <div class="toast" [class]="'toast ' + t.kind" role="status">
          <i [class]="t.kind === 'success' ? 'fas fa-circle-check' : t.kind === 'error' ? 'fas fa-circle-exclamation' : 'fas fa-circle-info'"></i>
          <span class="grow">{{ t.text }}</span>
          @if (t.action; as action) {
            <button type="button" class="act" (click)="action.run(); toasts.dismiss(t.id)">{{ action.label }}</button>
          }
          <button type="button" class="x" (click)="toasts.dismiss(t.id)" aria-label="Dismiss"><i class="fas fa-xmark"></i></button>
        </div>
      }
    </div>
  `,
  styles: `
    .stack-wrap { position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); z-index: 300; display: flex; flex-direction: column; gap: 8px; width: min(440px, calc(100vw - 24px)); }
    .toast {
      display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: var(--radius);
      background: var(--navy-900); color: #fff; box-shadow: var(--shadow-lg); font-size: 0.9rem;
      animation: rise 0.2s ease-out;
    }
    .toast.success > i { color: #4ade80; }
    .toast.error { background: #7f1d1d; }
    .toast.info > i { color: #93c5fd; }
    .act { background: none; border: 0; color: var(--orange-500); font-weight: 700; cursor: pointer; text-transform: uppercase; font-size: 0.8rem; }
    .x { background: none; border: 0; color: #aab4cc; cursor: pointer; padding: 2px 4px; }
    @keyframes rise { from { transform: translateY(12px); opacity: 0; } to { transform: none; opacity: 1; } }
  `
})
export class Toasts {
  protected toasts = inject(ToastService);
}
