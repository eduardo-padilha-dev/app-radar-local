import {
  BadGatewayException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Order, Prisma } from '../../../generated/prisma/client.js';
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
import { PaymentResultService } from './payment-result.service.js';

const sandboxPlanAmount = '9.90';
const sandboxPlanCurrency = 'BRL';
const dispatchReservationMs = paymentRequestTimeoutMs + 5_000;
const latestPaymentFirst: Prisma.PaymentOrderByWithRelationInput[] = [
  { createdAt: 'desc' },
  { id: 'desc' },
];

@Injectable()
export class CheckoutService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MercadoPagoService) private readonly gateway: MercadoPagoService,
    @Inject(PaymentResultService)
    private readonly paymentResults: PaymentResultService,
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
    const order = await this.findOwnedOrder(userId, id);
    if (!order) throw new NotFoundException();
    return order;
  }

  getLatestOwnedOrder(userId: string): Promise<CheckoutOrderDetails | null> {
    return this.findOwnedOrder(userId);
  }

  private async findOwnedOrder(
    userId: string,
    id?: string,
  ): Promise<CheckoutOrderDetails | null> {
    // Read the order, attempt and expiry from the same database snapshot.
    const [order, [clock]] = await this.prisma.$transaction(
      [
        this.prisma.order.findFirst({
          where: id === undefined ? { userId } : { id, userId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          include: {
            user: { select: { accessExpiresAt: true } },
            payments: {
              orderBy: latestPaymentFirst,
              take: 1,
              select: {
                id: true,
                status: true,
                submissionId: true,
                providerPaymentId: true,
                dispatchExpiresAt: true,
              },
            },
          },
        }),
        this.prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`,
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    if (!order) return null;

    const payment = order.payments[0];
    const details: CheckoutOrderDetails = {
      ...this.toCheckoutOrder(order),
      accessExpiresAt: order.user.accessExpiresAt?.toISOString() ?? null,
      latestPayment: payment
        ? { id: payment.id, status: payment.status }
        : null,
    };

    if (
      order.status === OrderStatus.OPEN &&
      payment?.status === PaymentStatus.PENDING
    ) {
      let state: NonNullable<
        CheckoutOrderDetails['pendingSubmission']
      >['state'] = 'LOCAL';
      if (payment.providerPaymentId !== null) {
        state = 'AT_GATEWAY';
      } else if (
        payment.dispatchExpiresAt &&
        payment.dispatchExpiresAt > clock.now
      ) {
        state = 'DISPATCHING';
      }
      details.pendingSubmission = { id: payment.submissionId, state };
    }

    return details;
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
    resumeAfter?: string | null,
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
          if (resumeAfter !== undefined) {
            // A replay may create the missing attempt only if no other attempt intervened.
            const latest = await tx.payment.findFirst({
              where: { orderId },
              orderBy: latestPaymentFirst,
              select: { id: true },
            });
            if ((latest?.id ?? null) !== resumeAfter)
              throw new ConflictException();
          }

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

    try {
      const result = await this.gateway.createPayment(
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
      const recorded = await this.paymentResults.record(
        payment.orderId,
        payment.id,
        result,
        dispatch.dispatchExpiresAt,
      );
      if (!recorded) throw new BadGatewayException();
      return recorded;
    } catch (error) {
      await this.prisma.payment.updateMany({
        where: {
          id: payment.id,
          dispatchExpiresAt: dispatch.dispatchExpiresAt,
        },
        data: { dispatchExpiresAt: null },
      });
      throw error;
    }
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
