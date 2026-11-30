import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { isUUID } from 'class-validator';
import { Role } from '../../../generated/prisma/enums.js';
import {
  RequireRole,
  type AuthenticatedRequest,
} from '../auth/auth-session.guard.js';
import { CheckoutService } from './checkout.service.js';
import {
  CheckoutOrder,
  CheckoutOrderDetails,
} from './dto/checkout-order.dto.js';
import {
  CheckoutConfiguration,
  CheckoutPayment,
  SubmitCheckoutPayment,
} from './dto/checkout-payment.dto.js';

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
    this.assertWebOrigin(req);
    return this.checkout.startOrder(req.authenticatedUser.id);
  }

  @Get('orders/latest')
  @RequireRole(Role.DEVELOPER)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Consulta o pedido mais recente da própria conta' })
  @ApiExtraModels(CheckoutOrderDetails, CheckoutPayment)
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['data'],
      properties: {
        data: {
          anyOf: [
            { $ref: getSchemaPath(CheckoutOrderDetails) },
            { type: 'object', nullable: true, enum: [null] },
          ],
        },
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Sessão ausente ou inválida.' })
  @ApiForbiddenResponse({ description: 'Papel não autorizado.' })
  latestOrder(
    @Req() req: AuthenticatedRequest,
  ): Promise<CheckoutOrderDetails | null> {
    return this.checkout.getLatestOwnedOrder(req.authenticatedUser.id);
  }

  @Get('orders/:id')
  @RequireRole(Role.DEVELOPER)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Consulta um pedido da própria conta' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiExtraModels(CheckoutOrderDetails, CheckoutPayment)
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['data'],
      properties: {
        data: { $ref: getSchemaPath(CheckoutOrderDetails) },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'UUID de pedido inválido.' })
  @ApiUnauthorizedResponse({ description: 'Sessão ausente ou inválida.' })
  @ApiForbiddenResponse({ description: 'Papel não autorizado.' })
  @ApiNotFoundResponse({ description: 'Pedido não encontrado.' })
  orderDetails(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<CheckoutOrderDetails> {
    return this.checkout.getOwnedOrder(id, req.authenticatedUser.id);
  }

  @Get('configuration')
  @RequireRole(Role.DEVELOPER)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Obtém a chave pública e o e-mail do pagador' })
  @ApiExtraModels(CheckoutConfiguration)
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['data'],
      properties: {
        data: { $ref: getSchemaPath(CheckoutConfiguration) },
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Sessão ausente ou inválida.' })
  @ApiForbiddenResponse({ description: 'Papel não autorizado.' })
  @ApiServiceUnavailableResponse({ description: 'Checkout indisponível.' })
  configuration(
    @Req() req: AuthenticatedRequest,
  ): Promise<CheckoutConfiguration> {
    return this.checkout.getConfiguration(req.authenticatedUser.id);
  }

  @Post('orders/:id/payments')
  @RequireRole(Role.DEVELOPER)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Registra ou retoma uma tentativa de pagamento' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    schema: { type: 'string', format: 'uuid' },
    description: 'UUID v4 gerado pelo cliente e reutilizado no mesmo envio.',
  })
  @ApiQuery({
    name: 'resumeAfter',
    required: false,
    type: String,
    description:
      'Última tentativa conhecida antes do envio original, ou none se não havia tentativa.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiExtraModels(CheckoutPayment)
  @ApiCreatedResponse({
    schema: {
      type: 'object',
      required: ['data'],
      properties: {
        data: { $ref: getSchemaPath(CheckoutPayment) },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'UUID de pedido, chave de envio ou dados de pagamento inválidos.',
  })
  @ApiUnauthorizedResponse({ description: 'Sessão ausente ou inválida.' })
  @ApiForbiddenResponse({ description: 'Papel ou origem não autorizados.' })
  @ApiNotFoundResponse({ description: 'Pedido não encontrado.' })
  @ApiConflictResponse({
    description:
      'Pedido não aceita um novo pagamento ou tem uma tentativa pendente.',
  })
  @ApiBadGatewayResponse({ description: 'Resposta de pagamento indisponível.' })
  @ApiServiceUnavailableResponse({ description: 'Checkout indisponível.' })
  payOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() input: SubmitCheckoutPayment,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Query('resumeAfter') resumeAfter: string | undefined,
  ): Promise<CheckoutPayment> {
    this.assertWebOrigin(req);
    if (!idempotencyKey || !isUUID(idempotencyKey, '4')) {
      throw new BadRequestException('Idempotency-Key deve ser um UUID v4.');
    }
    if (
      resumeAfter !== undefined &&
      resumeAfter !== 'none' &&
      !isUUID(resumeAfter)
    ) {
      throw new BadRequestException('resumeAfter deve ser um UUID ou none.');
    }
    return this.checkout.submitPayment(
      id,
      req.authenticatedUser.id,
      idempotencyKey,
      input,
      resumeAfter === 'none' ? null : resumeAfter?.toLowerCase(),
    );
  }

  private assertWebOrigin(req: AuthenticatedRequest): void {
    const origin = new URL(this.config.getOrThrow<string>('CORS_ORIGIN'));
    if (req.headers.origin !== origin.origin) throw new ForbiddenException();
  }
}
