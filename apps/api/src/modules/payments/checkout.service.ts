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
  PaymentStatus,
} from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  MercadoPagoService,
  paymentRequestTimeoutMs,
} from '../../integrations/mercado-pago/mercado-pago.service.js';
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
const dispatchReservationMs = paymentRequestTimeoutMs + 5_000;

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
      include: {
        user: { select: { accessExpiresAt: true } },
        payments: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { id: true, status: true },
        },
      },
    });
    if (!order) throw new NotFoundException();

    return {
      ...this.toCheckoutOrder(order),
      accessExpiresAt: order.user.accessExpiresAt?.toISOString() ?? null,
      latestPayment: order.payments[0] ?? null,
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
    submissionId: string,
    input: SubmitCheckoutPayment,
  ): Promise<CheckoutPayment> {
    const { payment, dispatch } = await this.prisma.$transaction(
      async (tx) => {
        // Serialize attempt selection across requests for this order.
        await tx.$queryRaw`
          SELECT id FROM orders WHERE id = ${orderId}::uuid
            AND "userId" = ${userId}::uuid FOR UPDATE
        `;

        const order = await tx.order.findUnique({
          where: { id: orderId, userId },
          include: { user: { select: { email: true } } },
        });
        if (!order) throw new NotFoundException();

        let payment = await tx.payment.findUnique({
          where: { orderId_submissionId: { orderId, submissionId } },
        });
        if (order.status !== OrderStatus.OPEN) {
          if (payment) return { payment, dispatch: null };
          throw new ConflictException();
        }

        if (!payment) {
          const pendingAttempt = await tx.payment.findFirst({
            where: { orderId, status: PaymentStatus.PENDING },
            select: { id: true },
          });
          if (pendingAttempt) throw new ConflictException();

          payment = await tx.payment.create({
            data: {
              orderId: order.id,
              submissionId,
              provider: PaymentProvider.MERCADO_PAGO,
              amount: order.amount,
              currency: order.currency,
            },
          });
        }

        // Start the request deadline before taking the reservation so the
        // budget also covers the time between the reservation and the send.
        const deadline = performance.now() + paymentRequestTimeoutMs;
        const [reservation] = await tx.$queryRaw<{ dispatchExpiresAt: Date }[]>`
          UPDATE "payments"
          SET "dispatchExpiresAt" = clock_timestamp()
            + ${dispatchReservationMs}::integer * interval '1 millisecond'
          WHERE id = ${payment.id}::uuid
            AND status = 'PENDING'
            AND "providerPaymentId" IS NULL
            AND (
              "dispatchExpiresAt" IS NULL
              OR "dispatchExpiresAt" <= clock_timestamp()
            )
          RETURNING "dispatchExpiresAt"
        `;
        if (!reservation) return { payment, dispatch: null };
        this.gateway.getPublicKey();
        return {
          payment,
          dispatch: { ...reservation, deadline, payerEmail: order.user.email },
        };
      },
      { isolationLevel: 'ReadCommitted' },
    );

    if (!dispatch) return { id: payment.id, status: payment.status };

    const reservedAttempt = {
      id: payment.id,
      status: PaymentStatus.PENDING,
      dispatchExpiresAt: dispatch.dispatchExpiresAt,
    };
    let result;
    try {
      result = await this.gateway.createPayment(
        {
          amount: payment.amount.toNumber(),
          orderId: payment.orderId,
          paymentId: payment.id,
          token: input.token,
          paymentMethodId: input.paymentMethodId,
          identification: input.identification,
          payerEmail: dispatch.payerEmail,
        },
        dispatch.deadline,
      );
    } catch (error) {
      await this.prisma.payment.updateMany({
        where: reservedAttempt,
        data: { dispatchExpiresAt: null },
      });
      throw error;
    }

    // A newer reservation or a recorded gateway result takes precedence.
    const select = { id: true, status: true } as const;
    const [recordedPayment] = await this.prisma.payment.updateManyAndReturn({
      where: {
        ...reservedAttempt,
        OR: [{ providerPaymentId: null }, { providerPaymentId: result.id }],
      },
      data: {
        dispatchExpiresAt: null,
        providerPaymentId: result.id,
        ...(result.rejected ? { status: PaymentStatus.REJECTED } : {}),
      },
      select,
    });
    return (
      recordedPayment ??
      this.prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
        select,
      })
    );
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
