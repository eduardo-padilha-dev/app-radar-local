import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { PasswordHasher } from '../src/modules/auth/password-hasher.js';
import { requireTestDatabaseUrl } from './setup-database.js';

const { accessToken, webhookSecret } = vi.hoisted(() => {
  const accessToken = 'TEST-webhook-access-token';
  const webhookSecret = 'test-webhook-signing-secret';
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'Radar Local <hello@example.com>';
  process.env.WEB_URL = 'https://web.example';
  process.env.CORS_ORIGIN = 'https://web.example';
  process.env.PAGAMENTO_ACCESS_TOKEN = accessToken;
  process.env.PAGAMENTO_PUBLIC_KEY = 'TEST-webhook-public-key';
  process.env.PAGAMENTO_WEBHOOK_SECRET = webhookSecret;
  return { accessToken, webhookSecret };
});

const collectorId = 987654321;
const paymentsUrl = 'https://api.mercadopago.com/v1/payments';
const collectorUrl = 'https://api.mercadolibre.com/users/me';
const origin = 'https://web.example';
const password = 'webhook test password';
const accessExpiresAt = new Date('2030-12-01T00:00:00Z');

describe('Mercado Pago payment webhook (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let passwordHash: string;
  let paymentId: string;
  const userIds: string[] = [];
  const gateway = vi.fn<typeof fetch>();

  beforeAll(async () => {
    requireTestDatabaseUrl(process.env.DATABASE_URL);
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    passwordHash = await app.get(PasswordHasher).hash(password);
  });

  beforeEach(() => {
    paymentId = String(randomInt(100000000, 999999999));
    gateway.mockReset();
    gateway.mockRejectedValue(new Error('Unexpected gateway call'));
    vi.stubGlobal('fetch', gateway);
  });

  afterEach(() => vi.unstubAllGlobals());

  afterAll(async () => {
    try {
      requireTestDatabaseUrl(process.env.DATABASE_URL);
      await prisma?.payment.deleteMany({
        where: { order: { userId: { in: userIds } } },
      });
      await prisma?.order.deleteMany({ where: { userId: { in: userIds } } });
      await prisma?.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await app?.close();
    }
  });

  async function createOrder() {
    const { id, email } = await prisma.user.create({
      data: {
        name: 'Webhook account',
        email: `webhook-${randomUUID()}@example.com`,
        passwordHash,
        emailVerifiedAt: new Date(),
        accessExpiresAt,
        role: 'DEVELOPER',
      },
    });
    userIds.push(id);
    const order = await prisma.order.create({
      data: { userId: id, amount: '9.90', currency: 'BRL' },
    });
    return { ...order, email };
  }

  async function createAttempt(
    orderId: string,
    providerPaymentId: string | null = null,
  ) {
    return prisma.payment.create({
      data: {
        orderId,
        provider: 'MERCADO_PAGO',
        providerPaymentId,
        amount: '9.90',
        currency: 'BRL',
      },
    });
  }

  async function storedOrder(id: string) {
    return prisma.order.findUniqueOrThrow({
      where: { id },
      include: {
        payments: { orderBy: { id: 'asc' } },
        user: { select: { accessExpiresAt: true } },
      },
    });
  }

  function webhook({
    query = (id: string) => `data.id=${id}&type=payment`,
    signedId = paymentId,
    secret = webhookSecret,
    decorateSignature = (signature: string) => signature,
  } = {}) {
    const requestId = randomUUID();
    const ts = Math.floor(Date.now() / 1000);
    const digest = createHmac('sha256', secret)
      .update(`id:${signedId};request-id:${requestId};ts:${ts};`)
      .digest('hex');
    return request(app.getHttpServer())
      .post(`/webhooks/mercadopago?${query(paymentId)}`)
      .set('x-request-id', requestId)
      .set('x-signature', decorateSignature(`ts=${ts},v1=${digest}`))
      .send({
        id: 987,
        type: 'payment',
        action: 'payment.updated',
        data: { id: '880022' },
        status: 'approved',
        transaction_amount: 0.01,
        currency_id: 'USD',
        collector_id: 42,
        external_reference: randomUUID(),
        metadata: { payment_id: randomUUID() },
      });
  }

  function paymentDetails(orderId: string, attemptId: string) {
    return {
      id: Number(paymentId),
      external_reference: orderId,
      metadata: { payment_id: attemptId },
      transaction_amount: '9.90',
      currency_id: 'BRL',
      collector_id: collectorId,
      status: 'pending',
    };
  }

  function stubLookup(payment: object) {
    gateway.mockImplementation(async (url, options) => {
      expect(options?.method).toBe('GET');
      expect(new Headers(options?.headers).get('authorization')).toBe(
        `Bearer ${accessToken}`,
      );
      if (url === `${paymentsUrl}/${paymentId}`) return Response.json(payment);
      if (url === collectorUrl)
        return Response.json({ id: String(collectorId) });
      throw new Error('Unexpected gateway URL');
    });
  }

  it.each([
    ['wrong digest', { secret: 'wrong-secret' }],
    ['signed ID differs from query', { signedId: '9898' }],
    [
      'duplicate ID',
      { query: (id: string) => `data.id=${id}&data.id=400&type=payment` },
    ],
    [
      'duplicate digest',
      {
        decorateSignature: (signature: string) =>
          `${signature},${signature.split(',')[1]}`,
      },
    ],
    ['invalid hex digest', { decorateSignature: () => 'ts=1704908010,v1=xyz' }],
  ])(
    'rejects an invalid signature (%s) before calling the gateway or mutating records',
    async (_label, options) => {
      const order = await createOrder();
      await createAttempt(order.id);
      const before = await storedOrder(order.id);

      const response = await webhook(options);
      expect(response.status).toBe(401);
      expect(gateway).not.toHaveBeenCalled();
      expect(await storedOrder(order.id)).toEqual(before);
    },
  );

  it('uses the signed payment ID and bearer credentials without a session', async () => {
    const order = await createOrder();
    const attempt = await createAttempt(order.id, paymentId);
    stubLookup(paymentDetails(order.id, attempt.id));
    const before = await storedOrder(order.id);

    await webhook({ query: (id) => `data.id=${id}` }).expect(200);

    expect(gateway).toHaveBeenCalledWith(
      `${paymentsUrl}/${paymentId}`,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(gateway).toHaveBeenCalledWith(
      collectorUrl,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(await storedOrder(order.id)).toEqual(before);
  });

  it.each([
    'order reference',
    'attempt',
    'amount',
    'currency',
    'collector',
    'response ID',
    'recorded ID',
    'ID taken by another attempt',
  ] as const)(
    'preserves the database when the authenticated %s differs',
    async (field) => {
      const order = await createOrder();
      const attempt = await createAttempt(
        order.id,
        field === 'recorded ID' ? '775588' : null,
      );
      const otherOrder = await createOrder();
      const otherAttempt = await createAttempt(
        otherOrder.id,
        field === 'ID taken by another attempt' ? paymentId : null,
      );
      const deviations = {
        'order reference': { external_reference: otherOrder.id },
        attempt: { metadata: { payment_id: otherAttempt.id } },
        amount: { transaction_amount: 9.89 },
        currency: { currency_id: 'USD' },
        collector: { collector_id: 42 },
        'response ID': { id: 334455 },
        'recorded ID': {},
        'ID taken by another attempt': {},
      };
      stubLookup({
        ...paymentDetails(order.id, attempt.id),
        ...deviations[field],
        status: 'approved',
      });
      const before = await storedOrder(order.id);
      const otherBefore = await storedOrder(otherOrder.id);

      await webhook().expect(200);

      expect(gateway).toHaveBeenCalledWith(
        `${paymentsUrl}/${paymentId}`,
        expect.objectContaining({ method: 'GET' }),
      );
      expect(await storedOrder(order.id)).toEqual(before);
      expect(await storedOrder(otherOrder.id)).toEqual(otherBefore);
    },
  );

  it('does not acknowledge an unavailable gateway and preserves the database', async () => {
    const order = await createOrder();
    await createAttempt(order.id);
    const before = await storedOrder(order.id);
    gateway.mockResolvedValueOnce(new Response(null, { status: 503 }));

    await webhook().expect(502);

    expect(await storedOrder(order.id)).toEqual(before);
  });

  it('associates an early webhook with the in-flight charge using authenticated metadata', async () => {
    const order = await createOrder();
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Origin', origin)
      .send({ email: order.email, password })
      .expect(200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const entered = deferred<string>();
    const releaseCharge = deferred<void>();
    gateway.mockImplementationOnce(async (url, options) => {
      expect(url).toBe(paymentsUrl);
      expect(options?.method).toBe('POST');
      if (typeof options?.body !== 'string')
        throw new Error('Missing charge body');
      const body = JSON.parse(options.body) as {
        metadata: { payment_id: string };
      };
      entered.resolve(body.metadata.payment_id);
      await releaseCharge.promise;
      return Response.json({ id: Number(paymentId), status: 'rejected' });
    });

    const charge = request(app.getHttpServer())
      .post(`/checkout/orders/${order.id}/payments`)
      .set('Cookie', cookie)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        token: 'webhook-test-card-token',
        paymentMethodId: 'visa',
        identification: { type: 'CPF', number: '12345678909' },
      })
      .then((response) => response);

    try {
      const attemptId = await Promise.race([
        entered.promise,
        charge.then((response) => {
          throw new Error(
            `Charge ended before contacting the gateway: ${response.status}`,
          );
        }),
      ]);
      const before = await storedOrder(order.id);
      expect(before.payments).toEqual([
        expect.objectContaining({ id: attemptId, providerPaymentId: null }),
      ]);
      stubLookup(paymentDetails(order.id, attemptId));

      await webhook().expect(200);

      expect(await storedOrder(order.id)).toEqual({
        ...before,
        payments: [
          {
            ...before.payments[0],
            providerPaymentId: paymentId,
          },
        ],
      });
    } finally {
      releaseCharge.resolve();
      await charge;
    }
    expect((await charge).status).toBe(201);
    expect((await storedOrder(order.id)).payments).toEqual([
      expect.objectContaining({
        providerPaymentId: paymentId,
        status: 'REJECTED',
        dispatchExpiresAt: null,
      }),
    ]);
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}
