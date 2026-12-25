const sendMail = jest.fn();
const createTransport = jest.fn((options: unknown) => ({
  options,
  sendMail,
  close: jest.fn(),
}));
jest.mock('nodemailer', () => ({ createTransport }));

import type { ConfigService } from '@nestjs/config';
import type { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { decryptMailSecret, encryptMailSecret } from './mail-secret';
import { MailService } from './mail.service';

describe('mail secrets', () => {
  it('round-trips and never stores the password in clear', () => {
    const stored = encryptMailSecret('abcd efgh ijkl mnop', 'key-1');
    expect(stored).not.toContain('abcd');
    expect(decryptMailSecret(stored, 'key-1')).toBe('abcd efgh ijkl mnop');
  });

  it('cannot be read with another key or after tampering', () => {
    const stored = encryptMailSecret('secret', 'key-1');
    expect(decryptMailSecret(stored, 'key-2')).toBeNull();
    const parts = stored.split(':');
    parts[3] = Buffer.from('changed').toString('base64');
    expect(decryptMailSecret(parts.join(':'), 'key-1')).toBeNull();
  });
});

describe('MailService', () => {
  const mail = { to: 'cust@example.com', subject: 'Code', text: 'Your code' };

  const makeService = (
    store: Record<string, unknown> | null,
    env: Record<string, string> = {},
  ) => {
    const config = {
      get: (key: string, def?: string) =>
        env[key] ?? (key === 'JWT_SECRET' ? 'jwt' : def),
    } as unknown as ConfigService;
    const prisma = {
      storeSettings: { findUnique: jest.fn().mockResolvedValue(store) },
    } as unknown as PlatformPrismaService;
    return new MailService(prisma, config);
  };

  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue({});
    createTransport.mockClear();
  });

  it("sends from the store's own mailbox when one is saved", async () => {
    const service = makeService(null);
    const enc = service.encryptPassword('app-pass');
    const withMailbox = makeService({
      storeName: 'Banu Stores',
      locationEmail: 'pos@banu.in',
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpPasswordEnc: enc,
    });
    expect(await withMailbox.sendForStore(3, mail)).toBe('store-mailbox');
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.gmail.com',
        auth: { user: 'pos@banu.in', pass: 'app-pass' },
      }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: { name: 'Banu Stores', address: 'pos@banu.in' },
        to: 'cust@example.com',
      }),
    );
  });

  it('falls back to the platform account, with replies going to the location email', async () => {
    const service = makeService(
      {
        storeName: 'Banu Stores',
        locationEmail: 'pos@banu.in',
        smtpHost: null,
        smtpPort: null,
        smtpPasswordEnc: null,
      },
      {
        SMTP_HOST: 'smtp.brevo.com',
        SMTP_USER: 'platform@shop.in',
        SMTP_PASS: 'x',
        MAIL_FROM: 'noreply@shop.in',
      },
    );
    expect(await service.sendForStore(3, mail)).toBe('platform');
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: { name: 'Banu Stores', address: 'noreply@shop.in' },
        replyTo: 'pos@banu.in',
      }),
    );
  });

  it('reports when nothing is configured, and when the server refuses', async () => {
    const none = makeService({
      storeName: 'S',
      locationEmail: null,
      smtpHost: null,
      smtpPort: null,
      smtpPasswordEnc: null,
    });
    expect(await none.sendForStore(3, mail)).toBe('not-configured');

    sendMail.mockRejectedValue(new Error('535 bad credentials'));
    const failing = makeService(
      {
        storeName: 'S',
        locationEmail: null,
        smtpHost: null,
        smtpPort: null,
        smtpPasswordEnc: null,
      },
      { SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p' },
    );
    expect(await failing.sendForStore(3, mail)).toBe('failed');
  });
});
