import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Order } from '../../../generated/prisma/client.js';
import {
  OrderStatus,
  PaymentProvider,
} from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import { MercadoPagoService } from '../../integrations/mercado-pago/mercado-pago.service.js';
import type {
  CheckoutOrder,
  CheckoutOrderDetails,
} from './dto/checkout-order.dto.js';
import type {
  CheckoutConfiguration,
  CheckoutPayment,
  SubmitCheckoutPayment,
} from './dto/checkout-payment.dto.js';

const sandboxPlanAmount = '9.90';
const sandboxPlanCurrency = 'BRL';

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MercadoPagoService) private readonly gateway: MercadoPagoService,
  ) {}

  async startOrder(userId: string): Promise<CheckoutOrder> {
    const order = await this.prisma.$transaction(
      async (tx) => {
        // Serialize lookup and creation across requests for the same account.
        await tx.$queryRaw`
          SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE
        `;

        const openOrder = await tx.order.findFirst({
          where: { userId, status: OrderStatus.OPEN },
        });
        return (
          openOrder ??
          tx.order.create({
            data: {
              userId,
              amount: sandboxPlanAmount,
              currency: sandboxPlanCurrency,
            },
          })
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );

    return this.toCheckoutOrder(order);
  }

  async getOwnedOrder(
    id: string,
    userId: string,
  ): Promise<CheckoutOrderDetails> {
    const order = await this.prisma.order.findUnique({
      where: { id, userId },
      include: { user: { select: { accessExpiresAt: true } } },
    });
    if (!order) throw new NotFoundException();

    return {
      ...this.toCheckoutOrder(order),
      accessExpiresAt: order.user.accessExpiresAt?.toISOString() ?? null,
    };
  }

  async getConfiguration(userId: string): Promise<CheckoutConfiguration> {
    const publicKey = this.gateway.getPublicKey();
    const payer = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });

    return { publicKey, payer };
  }

  async submitPayment(
    orderId: string,
    userId: string,
    input: SubmitCheckoutPayment,
  ): Promise<CheckoutPayment> {
    const { payment, payerEmail } = await this.prisma.$transaction(
      async (tx) => {
        // Keep the order payable while recording the attempt.
        await tx.$queryRaw`
        SELECT id FROM orders WHERE id = ${orderId}::uuid
          AND "userId" = ${userId}::uuid FOR UPDATE
      `;

        const order = await tx.order.findUnique({
          where: { id: orderId, userId },
          include: { user: { select: { email: true } } },
        });
        if (!order) throw new NotFoundException();
        if (order.status !== OrderStatus.OPEN) throw new ConflictException();
        this.gateway.getPublicKey();

        const payment = await tx.payment.create({
          data: {
            orderId: order.id,
            provider: PaymentProvider.MERCADO_PAGO,
            amount: order.amount,
            currency: order.currency,
          },
        });
        return { payment, payerEmail: order.user.email };
      },
    );

    const providerPaymentId = await this.gateway.createPayment({
      amount: payment.amount.toNumber(),
      orderId: payment.orderId,
      paymentId: payment.id,
      token: input.token,
      paymentMethodId: input.paymentMethodId,
      identification: input.identification,
      payerEmail,
    });

    return this.prisma.payment.update({
      where: { id: payment.id },
      data: { providerPaymentId },
      select: { id: true, status: true },
    });
  }

  private toCheckoutOrder(order: Order) {
    return {
      id: order.id,
      amount: order.amount.toFixed(2),
      currency: order.currency,
      status: order.status,
    };
  }
}
