import fs from 'fs';
import path from 'path';

function loadApiEnv(): Record<string, string> {
  const envPath = path.resolve(__dirname, '../../shopzone-api/.env');
  const out: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  }
  return out;
}

const apiEnv = loadApiEnv();

export const env = {
  apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:8080',
  webBaseUrl: process.env.WEB_BASE_URL || 'http://localhost:5173',
  storefrontBaseUrl: process.env.STOREFRONT_BASE_URL || 'http://localhost:5174',
  adminEmail: process.env.ADMIN_EMAIL || apiEnv.ADMIN_EMAIL || 'admin@shopzone.com',
  adminPassword: process.env.ADMIN_PASSWORD || apiEnv.ADMIN_PASSWORD || 'admin',
  webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || apiEnv.RAZORPAY_WEBHOOK_SECRET || 'test_webhook_secret',
};
