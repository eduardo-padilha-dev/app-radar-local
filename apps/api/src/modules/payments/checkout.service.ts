import { Inject, Injectable } from '@nestjs/common';
import { OrderStatus } from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { CheckoutOrder } from './dto/checkout-order.dto.js';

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

    return {
      id: order.id,
      amount: order.amount.toFixed(2),
      currency: order.currency,
      status: order.status,
    };
  }
}
