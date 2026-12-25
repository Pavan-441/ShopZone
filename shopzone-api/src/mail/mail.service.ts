import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import { jwtSecret } from '../common/security/jwt-secret';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { decryptMailSecret, encryptMailSecret } from './mail-secret';

export interface OutgoingMail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/** How a message was (or was not) sent, for logs and the Super Admin's test button. */
export type MailRoute =
  'store-mailbox' | 'platform' | 'not-configured' | 'failed';

/**
 * Sends a store's emails.
 *
 * 1. The store's own mailbox: when its location email has an SMTP host and app password saved, mail goes out from the
 *    location email itself.
 * 2. Otherwise the platform's SMTP account (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`), shown with the store's
 *    name and with replies going to the location email.
 * 3. Otherwise nothing is sent and the caller decides what to do (see `MailRoute`).
 *
 * Sending never throws; failures are logged without the message body.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    // Mail is sent for a store named explicitly (often before any request store is set, e.g. password resets).
    private readonly prisma: PlatformPrismaService,
    private readonly config: ConfigService,
  ) {}

  /** The key that encrypts store mailbox passwords. */
  private secret(): string {
    return (
      this.config.get<string>('MAIL_SECRET_KEY')?.trim() ||
      jwtSecret(this.config)
    );
  }

  encryptPassword(plain: string): string {
    return encryptMailSecret(plain, this.secret());
  }

  async sendForStore(storeId: number, mail: OutgoingMail): Promise<MailRoute> {
    const store = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(storeId) },
      select: {
        storeName: true,
        locationEmail: true,
        smtpHost: true,
        smtpPort: true,
        smtpPasswordEnc: true,
      },
    });
    const storeName = store?.storeName ?? 'ShopZone';

    if (store?.locationEmail && store.smtpHost && store.smtpPasswordEnc) {
      const password = decryptMailSecret(store.smtpPasswordEnc, this.secret());
      if (password) {
        const port = store.smtpPort ?? 465;
        const transport = createTransport({
          host: store.smtpHost,
          port,
          secure: port === 465,
          auth: { user: store.locationEmail, pass: password },
        });
        return this.deliver(transport, 'store-mailbox', storeId, {
          from: { name: storeName, address: store.locationEmail },
          ...mail,
        });
      }
      this.logger.warn(
        `Store ${storeId}'s mailbox password cannot be read (key changed?); using the platform account`,
      );
    }

    const platform = this.platformTransport();
    if (!platform) return 'not-configured';
    return this.deliver(platform.transport, 'platform', storeId, {
      from: { name: storeName, address: platform.from },
      ...(store?.locationEmail ? { replyTo: store.locationEmail } : {}),
      ...mail,
    });
  }

  private platformTransport(): { transport: Transporter; from: string } | null {
    const host = this.config.get<string>('SMTP_HOST')?.trim();
    const user = this.config.get<string>('SMTP_USER')?.trim();
    const pass = this.config.get<string>('SMTP_PASS');
    if (!host || !user || !pass) return null;
    const port = Number(this.config.get<string>('SMTP_PORT') ?? 465);
    return {
      transport: createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      }),
      from: this.config.get<string>('MAIL_FROM')?.trim() || user,
    };
  }

  private async deliver(
    transport: Transporter,
    route: MailRoute,
    storeId: number,
    message: Parameters<Transporter['sendMail']>[0],
  ): Promise<MailRoute> {
    try {
      await transport.sendMail(message);
      return route;
    } catch (err) {
      this.logger.warn(
        `Email for store ${storeId} via ${route} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return 'failed';
    } finally {
      transport.close();
    }
  }
}
