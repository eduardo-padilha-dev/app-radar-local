import { ApiProperty } from '@nestjs/swagger';
import { OrderStatus } from '../../../../generated/prisma/enums.js';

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
