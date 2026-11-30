import { Inject, Injectable } from '@nestjs/common';
import { MercadoPagoService } from '../../integrations/mercado-pago/mercado-pago.service.js';
import { PaymentResultService } from './payment-result.service.js';

@Injectable()
export class PaymentWebhookService {
  constructor(
    @Inject(PaymentResultService)
    private readonly paymentResults: PaymentResultService,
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

    await this.paymentResults.record(
      result.details.orderId,
      result.details.paymentId,
      result,
    );
  }
}
