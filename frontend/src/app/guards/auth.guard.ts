import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn, Router, UrlTree } from '@angular/router';

export const authGuard: CanActivateFn = (route, state): boolean | UrlTree => {
  const router = inject(Router);
  const platformId = inject(PLATFORM_ID);

  // SSR / Prerender: allow server execution without referencing browser storage
  if (!isPlatformBrowser(platformId) || typeof window === 'undefined') {
    return true;
  }

  try {
    if (typeof localStorage === 'undefined') {
      return router.createUrlTree(['/login']);
    }

    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';

    if (isLoggedIn) {
      return true;
    }

    return router.createUrlTree(['/login']);
  } catch {
    return router.createUrlTree(['/login']);
  }
};
