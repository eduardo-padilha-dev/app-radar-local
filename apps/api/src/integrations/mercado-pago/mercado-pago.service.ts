import {
  BadGatewayException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readSandboxPaymentCredentials } from '../../config/environment.js';

export const paymentRequestTimeoutMs = 10_000;

type PaymentRequest = {
  amount: number;
  orderId: string;
  paymentId: string;
  token: string;
  paymentMethodId: string;
  identification: { type: string; number: string };
  payerEmail: string;
};

@Injectable()
export class MercadoPagoService {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  getPublicKey(): string {
    return this.getCredentials().publicKey;
  }

  async createPayment(
    payment: PaymentRequest,
    deadline: number,
  ): Promise<{ id: string; rejected: boolean }> {
    const { accessToken } = this.getCredentials();
    let body: unknown;
    try {
      const remainingMs = Math.ceil(deadline - performance.now());
      if (remainingMs <= 0) throw new BadGatewayException();
      const response = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': payment.paymentId,
        },
        body: JSON.stringify({
          token: payment.token,
          payment_method_id: payment.paymentMethodId,
          installments: 1,
          transaction_amount: payment.amount,
          external_reference: payment.orderId,
          metadata: { payment_id: payment.paymentId },
          payer: {
            email: payment.payerEmail,
            identification: {
              type: payment.identification.type,
              number: payment.identification.number,
            },
          },
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(remainingMs),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new BadGatewayException();
      }
      body = await response.json();
    } catch {
      throw new BadGatewayException();
    }

    if (!body || typeof body !== 'object' || !('id' in body)) {
      throw new BadGatewayException();
    }
    const { id } = body;
    const rejected = 'status' in body && body.status === 'rejected';
    if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) {
      return { id: String(id), rejected };
    }
    if (typeof id === 'string' && /^[1-9]\d*$/.test(id)) {
      return { id, rejected };
    }
    throw new BadGatewayException();
  }

  private getCredentials() {
    const credentials = readSandboxPaymentCredentials(
      this.config.get('PAGAMENTO_ACCESS_TOKEN'),
      this.config.get('PAGAMENTO_PUBLIC_KEY'),
    );
    if (!credentials) throw new ServiceUnavailableException();

    return credentials;
  }
}
