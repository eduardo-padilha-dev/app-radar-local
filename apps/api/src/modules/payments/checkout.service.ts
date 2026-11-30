import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Order } from '../../../generated/prisma/client.js';
import { OrderStatus } from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import type {
  CheckoutOrder,
  CheckoutOrderDetails,
} from './dto/checkout-order.dto.js';

const sandboxPlanAmount = '9.90';
const sandboxPlanCurrency = 'BRL';

@Injectable()
export class CheckoutService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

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

  private toCheckoutOrder(order: Order) {
    return {
      id: order.id,
      amount: order.amount.toFixed(2),
      currency: order.currency,
      status: order.status,
    };
  }
}
