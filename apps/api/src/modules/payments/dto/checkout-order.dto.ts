import { ApiProperty } from '@nestjs/swagger';
import { OrderStatus } from '../../../../generated/prisma/enums.js';
import { CheckoutPayment } from './checkout-payment.dto.js';

export class CheckoutOrder {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, example: '9.90' })
  amount!: string;

  @ApiProperty({ type: String, example: 'BRL' })
  currency!: string;

  @ApiProperty({ enum: OrderStatus })
  status!: OrderStatus;
}

export class CheckoutOrderDetails extends CheckoutOrder {
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  accessExpiresAt!: string | null;

  @ApiProperty({ type: CheckoutPayment, nullable: true })
  latestPayment!: CheckoutPayment | null;
}
