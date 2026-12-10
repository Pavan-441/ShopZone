import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { PaymentsService, WebhookAck } from './payments.service';

/**
 * Razorpay's server-to-server webhook. It is public (Razorpay has no login), so trust comes only from the
 * `x-razorpay-signature` header, verified against the raw request body in `PaymentsService`.
 * The customer-facing payment endpoints (`/orders/create-payment`, `/orders/verify-payment` and their
 * `/payments/*` aliases) live in `OrdersController` because they require a logged-in user.
 *
 * Configure in the Razorpay dashboard: URL `https://<api-host>/payments/razorpay-webhook`, events
 * `payment.captured` and `order.paid`, and put the secret you choose in `RAZORPAY_WEBHOOK_SECRET`.
 */
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('razorpay-webhook')
  @HttpCode(HttpStatus.OK)
  handleRazorpayWebhook(
    @Body() body: unknown,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Req() req: Request & { rawBody?: Buffer },
  ): Promise<WebhookAck> {
    // `rawBody` is captured for this route only, in the JSON parser set up in main.ts.
    return this.paymentsService.handleRazorpayWebhook(
      body,
      signature,
      req.rawBody,
    );
  }
}
