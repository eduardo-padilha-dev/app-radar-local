import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
} from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { PaymentResult } from '../../integrations/mercado-pago/mercado-pago.service.js';
import type { CheckoutPayment } from './dto/checkout-payment.dto.js';

const planDurationMs = 30 * 24 * 60 * 60 * 1000;
const checkoutPaymentFields = { id: true, status: true } as const;

@Injectable()
export class PaymentResultService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async record(
    orderId: string,
    paymentId: string,
    result: PaymentResult,
    reservation?: Date,
  ): Promise<CheckoutPayment | null> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Lock the account before the order to serialize access extensions
          // with other confirmations and the opening of a new order.
          await tx.$queryRaw`
            SELECT users.id FROM users JOIN orders ON orders."userId" = users.id
            WHERE orders.id = ${orderId}::uuid FOR NO KEY UPDATE OF users
          `;
          await tx.$queryRaw`
            SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE
          `;

          const payment = await tx.payment.findUnique({
            where: {
              id: paymentId,
              orderId,
              provider: PaymentProvider.MERCADO_PAGO,
            },
            include: {
              order: {
                select: {
                  amount: true,
                  currency: true,
                  user: { select: { id: true, accessExpiresAt: true } },
                },
              },
            },
          });
          if (!payment) return null;

          const current = { id: payment.id, status: payment.status };
          // An approval can reach this transaction after another dispatch
          // takes the reservation. Its association is checked below.
          if (
            payment.status === PaymentStatus.APPROVED ||
            (result.status !== PaymentStatus.APPROVED &&
              reservation &&
              payment.dispatchExpiresAt?.getTime() !== reservation.getTime())
          ) {
            return current;
          }

          const { details, providerPaymentId } = result;
          if (
            (result.status === PaymentStatus.APPROVED && !details) ||
            (details &&
              (details.orderId !== orderId ||
                details.paymentId !== paymentId ||
                !payment.amount.equals(details.amount) ||
                !payment.order.amount.equals(details.amount) ||
                details.currency !== payment.currency ||
                details.currency !== payment.order.currency)) ||
            (payment.providerPaymentId !== null &&
              payment.providerPaymentId !== providerPaymentId)
          ) {
            return null;
          }

          const status =
            result.status === PaymentStatus.PENDING
              ? payment.status
              : result.status;
          if (
            !reservation &&
            payment.providerPaymentId === providerPaymentId &&
            payment.status === status
          ) {
            return current;
          }

          const confirmedAt =
            status === PaymentStatus.APPROVED ? new Date() : null;
          const recorded = await tx.payment.update({
            where: { id: payment.id },
            data: {
              providerPaymentId,
              status,
              ...(confirmedAt ? { confirmedAt } : {}),
              ...(reservation || confirmedAt
                ? { dispatchExpiresAt: null }
                : {}),
            },
            select: checkoutPaymentFields,
          });
          if (!confirmedAt) return recorded;

          const grant = await tx.order.updateMany({
            where: {
              id: orderId,
              status: OrderStatus.OPEN,
              accessGrantedAt: null,
            },
            data: { status: OrderStatus.PAID, accessGrantedAt: confirmedAt },
          });
          if (grant.count === 1) {
            const { user } = payment.order;
            const base = Math.max(
              user.accessExpiresAt?.getTime() ?? 0,
              confirmedAt.getTime(),
            );
            await tx.user.update({
              where: { id: user.id },
              data: { accessExpiresAt: new Date(base + planDurationMs) },
            });
          }

          return recorded;
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (error) {
      // The provider ID may already belong to a different attempt.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return null;
      }
      throw error;
    }
  }
}
