import type { APIRequestContext } from 'playwright/test';
import { env } from '../../config/env';

export class ShopZoneApi {
  constructor(private readonly request: APIRequestContext) {}

  async post(path: string, data?: unknown, token?: string, headers: Record<string, string> = {}) {
    return this.request.post(`${env.apiBaseUrl}${path}`, {
      data,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  }

  async get(path: string, token?: string, headers: Record<string, string> = {}) {
    return this.request.get(`${env.apiBaseUrl}${path}`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  }

  async put(path: string, data?: unknown, token?: string, headers: Record<string, string> = {}) {
    return this.request.put(`${env.apiBaseUrl}${path}`, {
      data,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  }

  async delete(path: string, token?: string, headers: Record<string, string> = {}) {
    return this.request.delete(`${env.apiBaseUrl}${path}`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  }

  /** The platform's own admin (from the API's .env) can only sign in through the Super Admin route. */
  async loginAdmin(email = env.adminEmail, password = env.adminPassword) {
    const route = email === env.adminEmail ? '/auth/super-admin/login' : '/auth/admin/login';
    const res = await this.post(route, { email, password });
    const body = await res.json();
    return { res, body, token: body.accessToken as string };
  }

  async registerCustomer(name: string, email: string, password = 'Password@123') {
    const res = await this.post('/auth/register', { name, email, password });
    const body = await res.json();
    return { res, body, token: body.accessToken as string, userId: Number(body.id) };
  }
}
