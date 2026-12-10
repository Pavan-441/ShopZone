import { Body, Controller, Headers, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('razorpay-webhook')
  @HttpCode(HttpStatus.OK)
  handleRazorpayWebhook(
    @Body() body: any,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Req() req: Request & { rawBody?: Buffer },
  ) {
    return this.paymentsService.handleRazorpayWebhook(body, signature, req.rawBody);
  }
}
