import {
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiCookieAuth,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { Role } from '../../../generated/prisma/enums.js';
import {
  RequireRole,
  type AuthenticatedRequest,
} from '../auth/auth-session.guard.js';
import { CheckoutService } from './checkout.service.js';
import { CheckoutOrder } from './dto/checkout-order.dto.js';

@ApiTags('checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(
    @Inject(CheckoutService) private readonly checkout: CheckoutService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  @Post('orders')
  @HttpCode(HttpStatus.OK)
  @RequireRole(Role.DEVELOPER)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Abre ou retoma o pedido da conta' })
  @ApiExtraModels(CheckoutOrder)
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['data'],
      properties: {
        data: { $ref: getSchemaPath(CheckoutOrder) },
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Sessão ausente ou inválida.' })
  @ApiForbiddenResponse({ description: 'Papel ou origem não autorizados.' })
  startOrder(@Req() req: AuthenticatedRequest): Promise<CheckoutOrder> {
    const origin = new URL(this.config.getOrThrow<string>('CORS_ORIGIN'));
    if (req.headers.origin !== origin.origin) throw new ForbiddenException();

    return this.checkout.startOrder(req.authenticatedUser.id);
  }
}
