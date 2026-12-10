import { test as base, expect, type Page } from 'playwright/test';
import { env } from '../../config/env';
import { ShopZoneApi } from '../api/ShopZoneApi';

export type Fixtures = {
  api: ShopZoneApi;
  loginAsAdminUi: () => Promise<void>;
  loginAsCustomerUi: (email: string, password: string) => Promise<void>;
};

export const test = base.extend<Fixtures>({
  api: async ({ request }, use) => {
    await use(new ShopZoneApi(request));
  },

  loginAsAdminUi: async ({ page }, use) => {
    await use(async () => {
      await page.goto('/admin/login');
      await page.locator('input[type="email"]').fill(env.adminEmail);
      await page.locator('input[type="password"]').fill(env.adminPassword);
      await page.getByRole('button', { name: /sign in/i }).click();
      await expect(page).toHaveURL(/\/admin$/);
    });
  },

  loginAsCustomerUi: async ({ page }: { page: Page }, use) => {
    await use(async (email: string, password: string) => {
      await page.goto('/login');
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole('button', { name: /login|sign in|log in/i }).click();
      await expect(page).not.toHaveURL(/\/login$/);
    });
  },
});

export { expect };
