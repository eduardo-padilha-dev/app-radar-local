import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module.js';
import { MercadoPagoModule } from '../../integrations/mercado-pago/mercado-pago.module.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';
import { PaymentResultService } from './payment-result.service.js';
import { PaymentWebhookController } from './payment-webhook.controller.js';
import { PaymentWebhookService } from './payment-webhook.service.js';

@Module({
  imports: [PrismaModule, MercadoPagoModule],
  controllers: [CheckoutController, PaymentWebhookController],
  providers: [CheckoutService, PaymentWebhookService, PaymentResultService],
})
export class PaymentsModule {}
