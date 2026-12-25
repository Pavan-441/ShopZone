import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ModuleAccessGuard } from '../auth/module-access.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequireModule, RequireOperation } from '../common/decorators/require-module.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { assertOperation } from '../common/role-access';
import { PaymentOrderSession, PaymentsService } from '../payments/payments.service';
import {
  CancelOrderDto,
  CreateOrderDto,
  CreatePaymentOrderDto,
  QuoteOrderDto,
  ReviewUpiPaymentDto,
  UpdateOrderStatusDto,
  VerifyPaymentDto,
} from './dto/order.dto';
import { OrderQuote, OrderWithItems, OrdersService } from './orders.service';

@Controller()
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Get('invoices/verify/:hash')
  verifyInvoice(@Param('hash') hash: string) {
    return this.ordersService.verifyInvoiceByHash(hash);
  }

  @Post('orders')
  @UseGuards(JwtAuthGuard, RolesGuard)
  placeOrder(@Body() dto: CreateOrderDto, @CurrentUser() caller: AuthUser) {
    return this.ordersService.createOrder(dto, caller);
  }

  @Get('orders/user/:userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  getOrdersByUser(@Param('userId', ParseIntPipe) userId: number, @CurrentUser() caller: AuthUser) {
    return this.ordersService.findByUser(userId, caller);
  }

  @Get('orders/:orderId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  getOrderById(@Param('orderId', ParseIntPipe) orderId: number, @CurrentUser() caller: AuthUser) {
    return this.ordersService.findOne(orderId, caller);
  }

  @Get('orders')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('onlineStore')
  getAllOrders(@CurrentUser() caller: AuthUser) {
    return this.ordersService.findAll(caller.storeId ?? 1);
  }

  @Put('orders/:orderId/status')
  @RequireOperation('order.update', 'order.delete')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.CASHIER, Role.WAREHOUSE)
  @RequireModule('onlineStore')
  updateOrderStatus(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() caller: AuthUser,
  ) {
    assertOperation(caller, dto.status === 'CANCELLED' ? 'order.delete' : 'order.update');
    return this.ordersService.updateStatus(orderId, dto.status, caller);
  }

  @Post('orders/:orderId/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @HttpCode(HttpStatus.OK)
  cancelOrder(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() dto: CancelOrderDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.ordersService.cancelOrder(orderId, caller, dto?.reason);
  }

  /**
   * Staff decision on a UPI order's payment: `CONFIRMED` once the money is seen in the bank, `REJECTED`
   * (cancels the order) if it never arrived. Admin and Manager only, since it releases goods for shipping.
   */
  @Post('orders/:orderId/payment-review')
  @RequireOperation('orderPayment.authorize')
  @UseGuards(JwtAuthGuard, RolesGuard, ModuleAccessGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  @RequireModule('onlineStore')
  @HttpCode(HttpStatus.OK)
  reviewUpiPayment(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() dto: ReviewUpiPaymentDto,
    @CurrentUser() caller: AuthUser,
  ): Promise<OrderWithItems> {
    return this.ordersService.reviewUpiPayment(orderId, dto.outcome, dto.note, caller);
  }

  /**
   * What an order for the cart would cost right now: coupon, GST, wholesale price breaks and whole-rupee
   * rounding included. The checkout shows this figure and pays exactly this amount.
   */
  @Post('orders/quote')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @HttpCode(HttpStatus.OK)
  quote(@Body() dto: QuoteOrderDto, @CurrentUser() caller: AuthUser): Promise<OrderQuote> {
    return this.ordersService.quote(dto, caller);
  }

  /**
   * Opens a payment session for the caller's own cart. The amount is the server's quote for that cart, never a
   * figure from the request, and the user is always the caller (the id only labels the Razorpay receipt).
   */
  @Post(['orders/create-payment', 'payments/create-order'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @HttpCode(HttpStatus.OK)
  async createPaymentOrder(
    @Body() dto: CreatePaymentOrderDto,
    @CurrentUser() caller: AuthUser,
  ): Promise<PaymentOrderSession> {
    const quote = await this.ordersService.quote(
      { userId: caller.id, couponCode: dto.couponCode, placeOfSupplyStateCode: dto.placeOfSupplyStateCode },
      caller,
    );
    return this.paymentsService.createPaymentOrder(caller.id, quote.totalAmount, dto.currency);
  }

  @Post(['orders/verify-payment', 'payments/verify'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @HttpCode(HttpStatus.OK)
  verifyPayment(@Body() dto: VerifyPaymentDto): { verified: boolean; status: 'PAID' | 'FAILED' } {
    const verified = this.paymentsService.verifyPayment(dto);
    return {
      verified,
      status: verified ? 'PAID' : 'FAILED',
    };
  }
}
