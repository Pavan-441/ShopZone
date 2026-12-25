import { test as base, expect, type Page } from 'playwright/test';
import { env } from '../../config/env';
import { ShopZoneApi } from '../api/ShopZoneApi';

export type Fixtures = {
  api: ShopZoneApi;
  loginAsAdminUi: () => Promise<void>;
  loginAsSuperAdminUi: () => Promise<void>;
  loginAsCustomerUi: (email: string, password: string) => Promise<void>;
};

export const test = base.extend<Fixtures>({
  api: async ({ request }, use) => {
    await use(new ShopZoneApi(request));
  },

  loginAsAdminUi: async ({ page }, use) => {
    await use(async () => {
      // Activate the counter, then use the owner email-and-password sign-in, so no PIN is needed or left behind.
      await page.goto('/pos/login');
      await page.locator('input[type="email"]').fill(env.adminEmail);
      await page.locator('input[type="password"]').fill(env.adminPassword);
      await page.getByRole('button', { name: /activate location|sign in/i }).click();
      await expect(page.getByRole('heading', { name: /enter your pin/i })).toBeVisible();
      await page.getByRole('button', { name: /no pin yet/i }).click();
      await expect(page.getByRole('heading', { name: /owner or manager sign in/i })).toBeVisible();
      await page.locator('input[type="email"]').fill(env.adminEmail);
      await page.locator('input[type="password"]').fill(env.adminPassword);
      await page.getByRole('button', { name: /^sign in$/i }).click();
      await expect(page).toHaveURL(/\/terminal(\/staff)?$/);
    });
  },

  loginAsSuperAdminUi: async ({ page }, use) => {
    await use(async () => {
      await page.goto('/super-admin/login');
      await page.locator('input[type="email"]').fill(env.adminEmail);
      await page.locator('input[type="password"]').fill(env.adminPassword);
      await page.getByRole('button', { name: /sign in/i }).click();
      // The whole path: the sign-in page's own address also starts with /super-admin.
      await expect(page).toHaveURL(/\/super-admin$/);
    });
  },

  loginAsCustomerUi: async ({ page }: { page: Page }, use) => {
    await use(async (email: string, password: string) => {
      await page.goto(`${env.storefrontBaseUrl}/login`);
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole('button', { name: /login|sign in|log in/i }).click();
      await expect(page).not.toHaveURL(/\/login$/);
    });
  },
});

export { expect };
