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
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Role } from '../common/enums/role.enum';
import { PaymentsService } from '../payments/payments.service';
import {
  CancelOrderDto,
  CreateOrderDto,
  CreatePaymentOrderDto,
  UpdateOrderStatusDto,
  VerifyPaymentDto,
} from './dto/order.dto';
import { OrdersService } from './orders.service';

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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  getAllOrders() {
    return this.ordersService.findAll();
  }

  @Put('orders/:orderId/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  updateOrderStatus(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateStatus(orderId, dto.status);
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

  @Post(['orders/create-payment', 'payments/create-order'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @HttpCode(HttpStatus.OK)
  createPaymentOrder(@Body() dto: CreatePaymentOrderDto, @CurrentUser() caller: AuthUser) {
    return this.paymentsService.createPaymentOrder(dto.userId ?? caller.id, dto.amount, dto.currency);
  }

  @Post(['orders/verify-payment', 'payments/verify'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @HttpCode(HttpStatus.OK)
  verifyPayment(@Body() dto: VerifyPaymentDto) {
    const verified = this.paymentsService.verifyPayment(dto);
    return {
      verified,
      status: verified ? 'PAID' : 'FAILED',
    };
  }
}
