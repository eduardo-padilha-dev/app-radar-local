import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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

const pendingSubmissionStates = ['LOCAL', 'DISPATCHING', 'AT_GATEWAY'] as const;

class PendingCheckoutSubmission {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  id!: string | null;

  @ApiProperty({ enum: pendingSubmissionStates })
  state!: (typeof pendingSubmissionStates)[number];
}

export class CheckoutOrderDetails extends CheckoutOrder {
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  accessExpiresAt!: string | null;

  @ApiProperty({ type: CheckoutPayment, nullable: true })
  latestPayment!: CheckoutPayment | null;

  @ApiPropertyOptional({ type: PendingCheckoutSubmission })
  pendingSubmission?: PendingCheckoutSubmission;
}
