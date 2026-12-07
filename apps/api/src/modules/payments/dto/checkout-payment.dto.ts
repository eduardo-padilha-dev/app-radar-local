import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsObject,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PaymentStatus } from '../../../../generated/prisma/enums.js';

const brazilianCardPaymentMethods = [
  'visa',
  'master',
  'amex',
  'hipercard',
  'elo',
  'debcabal',
];

class PayerIdentification {
  @ApiProperty({ type: String, example: 'CPF' })
  @IsString()
  @Matches(/^\S+$/)
  @MaxLength(32)
  type!: string;

  @ApiProperty({ type: String })
  @IsString()
  @Matches(/^\S+$/)
  @MaxLength(32)
  number!: string;
}

export class SubmitCheckoutPayment {
  @ApiProperty({ type: String })
  @IsString()
  @Matches(/^\S+$/)
  @MaxLength(256)
  token!: string;

  @ApiProperty({ enum: brazilianCardPaymentMethods, example: 'visa' })
  @IsIn(brazilianCardPaymentMethods)
  paymentMethodId!: string;

  @ApiProperty({ type: PayerIdentification })
  @IsObject()
  @ValidateNested()
  @Type(() => PayerIdentification)
  identification!: PayerIdentification;
}

export class CheckoutPayment {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: PaymentStatus })
  status!: PaymentStatus;
}

class CheckoutPayer {
  @ApiProperty({ type: String, format: 'email' })
  email!: string;
}

export class CheckoutConfiguration {
  @ApiProperty({ type: String })
  publicKey!: string;

  @ApiProperty({ type: CheckoutPayer })
  payer!: CheckoutPayer;
}
