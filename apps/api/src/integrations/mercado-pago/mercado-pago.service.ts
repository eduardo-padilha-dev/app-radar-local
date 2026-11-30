import {
  BadGatewayException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { readSandboxPaymentCredentials } from '../../config/environment.js';
import { verifyMercadoPagoWebhook } from './mercado-pago-webhook-signature.js';

export const paymentRequestTimeoutMs = 10_000;
const paymentsUrl = 'https://api.mercadopago.com/v1/payments';
const accountUrl = 'https://api.mercadolibre.com/users/me';

type PaymentRequest = {
  amount: number;
  orderId: string;
  paymentId: string;
  token: string;
  paymentMethodId: string;
  identification: { type: string; number: string };
  payerEmail: string;
};

type PaymentDetails = {
  orderId: string;
  paymentId: string;
  amount: string;
  currency: string;
};

export type PaymentResult = {
  providerPaymentId: string;
  status: 'PENDING' | 'REJECTED' | 'APPROVED';
  details?: PaymentDetails;
};

type VerifiedPayment = PaymentResult & { details: PaymentDetails };

@Injectable()
export class MercadoPagoService {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  getPublicKey(): string {
    return this.getCredentials().publicKey;
  }

  async createPayment(
    payment: PaymentRequest,
    deadline: number,
  ): Promise<PaymentResult> {
    const { accessToken } = this.getCredentials();
    const body = await this.fetchJson(
      paymentsUrl,
      {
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
      },
      deadline,
    );

    const providerPaymentId = normalizeId(body.id);
    if (!providerPaymentId) throw new BadGatewayException();
    const status = normalizeStatus(body.status);
    if (status !== 'APPROVED') return { providerPaymentId, status };

    const details = await this.verifyPaymentDetails(
      body,
      accessToken,
      deadline,
    );
    if (!details) throw new BadGatewayException();
    return { providerPaymentId, status, details };
  }

  verifyWebhook(
    dataId: unknown,
    requestId: unknown,
    signature: unknown,
  ): string {
    const secret = this.config.get<unknown>('PAGAMENTO_WEBHOOK_SECRET');
    if (typeof secret !== 'string' || !secret.trim()) {
      throw new ServiceUnavailableException();
    }

    const verifiedId = verifyMercadoPagoWebhook(
      dataId,
      requestId,
      signature,
      secret,
    );
    if (!verifiedId) throw new UnauthorizedException();
    return verifiedId;
  }

  async lookupPayment(
    providerPaymentId: string,
  ): Promise<VerifiedPayment | null> {
    const { accessToken } = this.getCredentials();
    const deadline = performance.now() + paymentRequestTimeoutMs;
    const body = await this.fetchJson(
      `${paymentsUrl}/${providerPaymentId}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      deadline,
    );
    if (normalizeId(body.id) !== providerPaymentId) return null;
    const details = await this.verifyPaymentDetails(
      body,
      accessToken,
      deadline,
    );
    if (!details) return null;
    return {
      providerPaymentId,
      status: normalizeStatus(body.status),
      details,
    };
  }

  private async verifyPaymentDetails(
    body: Record<string, unknown>,
    accessToken: string,
    deadline: number,
  ): Promise<PaymentDetails | null> {
    const orderId = body.external_reference;
    const paymentId = isRecord(body.metadata)
      ? body.metadata.payment_id
      : undefined;
    const amount = normalizeAmount(body.transaction_amount);
    const currency = body.currency_id;
    const collectorId = normalizeId(body.collector_id);

    if (
      typeof orderId !== 'string' ||
      !isUUID(orderId) ||
      typeof paymentId !== 'string' ||
      !isUUID(paymentId) ||
      amount === null ||
      typeof currency !== 'string' ||
      !collectorId
    ) {
      return null;
    }

    const account = await this.fetchJson(
      accountUrl,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      deadline,
    );
    const accountId = normalizeId(account.id);
    if (!accountId) throw new BadGatewayException();
    if (collectorId !== accountId) return null;

    return { orderId, paymentId, amount, currency };
  }

  private async fetchJson(
    url: string,
    options: RequestInit,
    deadline: number,
  ): Promise<Record<string, unknown>> {
    try {
      const remainingMs = Math.ceil(deadline - performance.now());
      if (remainingMs <= 0) throw new BadGatewayException();
      const response = await fetch(url, {
        ...options,
        redirect: 'error',
        signal: AbortSignal.timeout(remainingMs),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new BadGatewayException();
      }
      const body: unknown = await response.json();
      if (!isRecord(body)) throw new BadGatewayException();
      return body;
    } catch {
      throw new BadGatewayException();
    }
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeId(value: unknown): string | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) ? value : null;
}

function normalizeAmount(value: unknown): string | null {
  const amount = typeof value === 'number' ? String(value) : value;
  return typeof amount === 'string' && /^\d+(?:\.\d+)?$/.test(amount)
    ? amount
    : null;
}

function normalizeStatus(status: unknown): PaymentResult['status'] {
  if (status === 'approved') return 'APPROVED';
  if (status === 'rejected') return 'REJECTED';
  return 'PENDING';
}
