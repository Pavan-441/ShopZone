import { Injectable, signal } from '@angular/core';

export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
  action?: { label: string; run: () => void };
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private nextId = 1;

  show(text: string, kind: ToastKind = 'success', action?: Toast['action'], ms = 3500): void {
    const toast: Toast = { id: this.nextId++, text, kind, action };
    this.toasts.update(list => [...list.slice(-2), toast]);
    if (typeof window !== 'undefined') setTimeout(() => this.dismiss(toast.id), ms);
  }

  success(text: string, action?: Toast['action']): void {
    this.show(text, 'success', action);
  }

  error(text: string): void {
    this.show(text, 'error', undefined, 5000);
  }

  info(text: string): void {
    this.show(text, 'info');
  }

  dismiss(id: number): void {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }
}

export function errorMessage(err: unknown, fallback: string): string {
  const e = err as { error?: unknown; status?: number };
  if (e?.status === 0) return 'Cannot reach the server. Please check your connection and try again.';
  if (typeof e?.error === 'string' && e.error.trim() && e.error.length < 200) return e.error;
  const msg = (e?.error as { message?: string } | undefined)?.message;
  return msg || fallback;
}
