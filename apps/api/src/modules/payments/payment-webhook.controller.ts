import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { PublicRoute } from '../auth/auth-session.guard.js';
import { PaymentWebhookService } from './payment-webhook.service.js';

@ApiTags('webhooks')
@Controller('webhooks')
export class PaymentWebhookController {
  constructor(
    @Inject(PaymentWebhookService)
    private readonly webhook: PaymentWebhookService,
  ) {}

  @Post('mercadopago')
  @PublicRoute()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Recebe um aviso assinado do Mercado Pago' })
  @ApiHeader({ name: 'x-signature', required: true })
  @ApiHeader({ name: 'x-request-id', required: true })
  @ApiQuery({ name: 'data.id', required: true, type: String })
  @ApiQuery({ name: 'type', required: false, type: String })
  @ApiOkResponse({ description: 'Aviso recebido.' })
  @ApiUnauthorizedResponse({ description: 'Assinatura inválida.' })
  @ApiBadGatewayResponse({
    description: 'Consulta ao Mercado Pago indisponível.',
  })
  @ApiServiceUnavailableResponse({ description: 'Integração indisponível.' })
  async receive(
    @Headers('x-signature') signature: unknown,
    @Headers('x-request-id') requestId: unknown,
    @Query('data.id') dataId: unknown,
    @Query('type') queryType: unknown,
    @Body('type') bodyType: unknown,
  ): Promise<void> {
    await this.webhook.receive(
      dataId,
      requestId,
      signature,
      queryType ?? bodyType,
    );
  }
}
