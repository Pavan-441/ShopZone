import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'cart',
    renderMode: RenderMode.Client
  },
  {
    path: 'admin-home',
    renderMode: RenderMode.Client
  },
  {
    path: 'admin-products',
    renderMode: RenderMode.Client
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];
