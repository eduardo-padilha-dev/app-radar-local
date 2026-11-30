import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [CheckoutController],
  providers: [CheckoutService],
})
export class PaymentsModule {}
