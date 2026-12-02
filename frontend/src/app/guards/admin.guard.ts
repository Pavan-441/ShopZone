import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn, Router, UrlTree } from '@angular/router';

export const adminGuard: CanActivateFn = (route, state): boolean | UrlTree => {
  const router = inject(Router);
  const platformId = inject(PLATFORM_ID);

  // SSR / Prerender: allow server execution without referencing browser storage
  if (!isPlatformBrowser(platformId) || typeof window === 'undefined') {
    return true;
  }

  try {
    if (typeof localStorage === 'undefined') {
      return router.createUrlTree(['/admin']);
    }

    const isAdminLoggedIn = localStorage.getItem('isAdminLoggedIn') === 'true';

    if (isAdminLoggedIn) {
      return true;
    }

    return router.createUrlTree(['/admin']);
  } catch {
    return router.createUrlTree(['/admin']);
  }
};
