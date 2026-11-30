import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import {
  PaymentProvider,
  PaymentStatus,
} from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import { MercadoPagoService } from '../../integrations/mercado-pago/mercado-pago.service.js';

@Injectable()
export class PaymentWebhookService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MercadoPagoService) private readonly gateway: MercadoPagoService,
  ) {}

  async receive(
    dataId: unknown,
    requestId: unknown,
    signature: unknown,
    type: unknown,
  ): Promise<void> {
    const providerPaymentId = this.gateway.verifyWebhook(
      dataId,
      requestId,
      signature,
    );
    if (type !== 'payment' || !/^[1-9]\d*$/.test(providerPaymentId)) return;

    const result = await this.gateway.lookupPayment(providerPaymentId);
    if (!result) return;

    const payment = await this.prisma.payment.findUnique({
      where: {
        id: result.paymentId,
        orderId: result.orderId,
        provider: PaymentProvider.MERCADO_PAGO,
      },
      include: { order: { select: { amount: true, currency: true } } },
    });
    if (
      !payment ||
      (payment.providerPaymentId !== null &&
        payment.providerPaymentId !== providerPaymentId) ||
      !payment.amount.equals(result.amount) ||
      !payment.order.amount.equals(result.amount) ||
      payment.currency !== result.currency ||
      payment.order.currency !== result.currency
    ) {
      return;
    }

    if (payment.providerPaymentId === providerPaymentId) return;

    try {
      await this.prisma.payment.updateMany({
        where: {
          id: payment.id,
          status: PaymentStatus.PENDING,
          providerPaymentId: null,
        },
        data: { providerPaymentId },
      });
    } catch (error) {
      // A competing association can claim this provider ID on another attempt.
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      ) {
        throw error;
      }
    }
  }
}
