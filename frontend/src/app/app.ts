import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Footer } from './layout/footer';
import { Header } from './layout/header';
import { Toasts } from './layout/toasts';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Header, Footer, Toasts],
  template: `
    @if (!isAdmin()) {
      <sz-header ngSkipHydration />
    }
    <main id="main">
      <router-outlet />
    </main>
    @if (!isAdmin()) {
      <sz-footer ngSkipHydration />
    }
    <sz-toasts />
  `
})
export class App {
  private router = inject(Router);
  protected isAdmin = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(e => e.urlAfterRedirects.startsWith('/admin'))
    ),
    { initialValue: this.router.url.startsWith('/admin') }
  );
}
