import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { SESSION_COOKIE } from '../src/modules/auth/auth-session.guard.js';
import { PasswordHasher } from '../src/modules/auth/password-hasher.js';
import { PaymentResultService } from '../src/modules/payments/payment-result.service.js';
import { requireTestDatabaseUrl } from './setup-database.js';

const { accessToken, publicKey } = vi.hoisted(() => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'Radar Local <hello@example.com>';
  process.env.WEB_URL = 'https://web.example';
  process.env.CORS_ORIGIN = 'https://web.example';
  const accessToken = 'TEST-checkout-access-token';
  const publicKey = 'TEST-checkout-public-key';
  process.env.PAGAMENTO_ACCESS_TOKEN = accessToken;
  process.env.PAGAMENTO_PUBLIC_KEY = publicKey;
  return { accessToken, publicKey };
});

const planDurationMs = 30 * 24 * 60 * 60 * 1000;
const origin = 'https://web.example';
const password = 'checkout test password';

const cardPayment = {
  token: 'checkout-test-card-token',
  paymentMethodId: 'visa',
  identification: { type: 'CPF', number: '12345678909' },
};

type StoredPayment = {
  id: string;
  orderId: string;
  provider: string;
  providerPaymentId: string | null;
  amount: string;
  currency: string;
  status: string;
};

type StoredOrder = {
  id: string;
  amount: string;
  amountType: string;
  currency: string;
  status: string;
};

describe('checkout orders (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let passwordHash: string;
  const userIds: string[] = [];
  const gateway = vi.fn<typeof fetch>();

  beforeEach(() => {
    gateway.mockReset();
    gateway.mockRejectedValue(new Error('Unexpected gateway call'));
    vi.stubGlobal('fetch', gateway);
  });

  afterEach(() => vi.unstubAllGlobals());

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

  async function login(role: 'DEVELOPER' | 'ADMIN' = 'DEVELOPER') {
    const { id, email } = await prisma.user.create({
      data: {
        name: 'Checkout account',
        email: `checkout-${randomUUID()}@example.com`,
        passwordHash,
        emailVerifiedAt: new Date(),
        role,
      },
    });
    userIds.push(id);
    return { id, email, cookie: await signIn(email) };
  }

  async function signIn(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Origin', origin)
      .send({ email, password })
      .expect(200);
    return response.headers['set-cookie'][0].split(';')[0];
  }

  function getOrder(id: string, cookie?: string) {
    const query = request(app.getHttpServer()).get(`/checkout/orders/${id}`);
    return cookie ? query.set('Cookie', cookie) : query;
  }

  function startOrder(cookie: string, requestOrigin = origin) {
    return request(app.getHttpServer())
      .post('/checkout/orders')
      .set('Cookie', cookie)
      .set('Origin', requestOrigin);
  }

  function storedOrders(userId: string) {
    return prisma.$queryRaw<StoredOrder[]>`
      SELECT "id", "amount"::text, pg_typeof("amount")::text AS "amountType",
        "currency", "status"::text
      FROM "orders" WHERE "userId" = ${userId}::uuid
      ORDER BY "createdAt", "id"
    `;
  }

  it('opens an order priced by the server and resumes it for the same account', async () => {
    const account = await login();
    const response = await startOrder(account.cookie)
      .send({ amount: '0.01', currency: 'USD' })
      .expect(200);
    const [order] = await storedOrders(account.id);

    expect(order).toStrictEqual({
      id: expect.any(String),
      amount: '9.90',
      amountType: 'numeric',
      currency: 'BRL',
      status: 'OPEN',
    });
    expect(response.body).toStrictEqual({
      data: { id: order.id, amount: '9.90', currency: 'BRL', status: 'OPEN' },
    });

    await startOrder(account.cookie).expect(200, response.body);
    expect(await storedOrders(account.id)).toStrictEqual([order]);

    const otherAccount = await login();
    const otherOrder = await startOrder(otherAccount.cookie).expect(200);
    expect(otherOrder.body.data.id).not.toBe(order.id);
  });

  it('returns one open order for concurrent starts and enforces this in PostgreSQL', async () => {
    const account = await login();
    const [first, second] = await Promise.all([
      startOrder(account.cookie).expect(200),
      startOrder(account.cookie).expect(200),
    ]);

    expect(first.body).toStrictEqual(second.body);
    const orders = await storedOrders(account.id);
    expect(orders).toHaveLength(1);
    expect(first.body.data.id).toBe(orders[0].id);

    const inserted = await prisma.$executeRaw`
      INSERT INTO "orders" ("id", "userId", "amount", "currency", "status", "createdAt")
      VALUES (${randomUUID()}::uuid, ${account.id}::uuid, 9.90, 'BRL', 'OPEN', now())
      ON CONFLICT DO NOTHING
    `;
    expect(inserted).toBe(0);
  });

  it('preserves the paid order and opens a new one for renewal', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const firstId: string = opened.body.data.id;
    const paidOrder = await prisma.order.update({
      where: { id: firstId },
      data: { status: 'PAID', accessGrantedAt: new Date() },
    });

    const renewed = await startOrder(account.cookie).expect(200);
    expect(renewed.body.data.id).not.toBe(firstId);
    expect(await prisma.order.findUnique({ where: { id: firstId } })).toEqual(
      paidOrder,
    );
    const orders = await storedOrders(account.id);
    expect(orders).toHaveLength(2);
    expect(orders).toContainEqual({
      id: renewed.body.data.id,
      amount: '9.90',
      amountType: 'numeric',
      currency: 'BRL',
      status: 'OPEN',
    });
  });

  it('requires a developer session and the configured web origin', async () => {
    const developer = await login();
    const admin = await login('ADMIN');

    await request(app.getHttpServer())
      .post('/checkout/orders')
      .set('Origin', origin)
      .expect(401);
    await startOrder(admin.cookie).expect(403);
    await startOrder(developer.cookie, 'https://other.example').expect(403);
    expect(await storedOrders(developer.id)).toStrictEqual([]);
    expect(await storedOrders(admin.id)).toStrictEqual([]);
  });

  it('returns the recorded order and the account validity to its owner', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;

    await getOrder(id, account.cookie).expect(200, {
      data: { ...opened.body.data, accessExpiresAt: null, latestPayment: null },
    });
  });

  it('requires a developer session to read an order and validates its ID', async () => {
    const account = await login();
    const admin = await login('ADMIN');
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;

    await getOrder(id).expect(401);
    await getOrder(id, admin.cookie).expect(403);
    await getOrder('invalid-id', account.cookie).expect(400);
  });

  it('returns the same response for an order owned by another account and an unknown order', async () => {
    const account = await login();
    const otherAccount = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;

    const missing = await getOrder(randomUUID(), otherAccount.cookie).expect(
      404,
    );
    const otherOrder = await getOrder(id, otherAccount.cookie).expect(404);
    expect(otherOrder.body).toStrictEqual(missing.body);
    expect(otherOrder.body).not.toHaveProperty('data');
  });

  it('preserves the order and validity after the session expires', async () => {
    const account = await login();
    const accessExpiresAt = new Date('2040-06-15T12:00:00.000Z');
    await prisma.user.update({
      where: { id: account.id },
      data: { accessExpiresAt },
    });
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    const beforeExpiry = await prisma.order.findUniqueOrThrow({
      where: { id },
    });
    const token = account.cookie.slice(SESSION_COOKIE.length + 1);
    const { sid } = app.get(JwtService).decode<{ sid: string }>(token);

    await prisma.authSession.update({
      where: { id: sid },
      data: { expiresAt: new Date(0) },
    });
    await getOrder(id, account.cookie).expect(401);

    const newCookie = await signIn(account.email);
    expect(newCookie).not.toBe(account.cookie);
    await getOrder(id, newCookie).expect(200, {
      data: {
        ...opened.body.data,
        accessExpiresAt: accessExpiresAt.toISOString(),
        latestPayment: null,
      },
    });
    expect(
      await prisma.order.findMany({ where: { userId: account.id } }),
    ).toEqual([beforeExpiry]);
    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: account.id },
      select: { accessExpiresAt: true },
    });
    expect(owner.accessExpiresAt).toEqual(accessExpiresAt);
  });

  function payOrder(id: string, cookie?: string, requestOrigin = origin) {
    const query = request(app.getHttpServer())
      .post(`/checkout/orders/${id}/payments`)
      .set('Origin', requestOrigin)
      .set('Idempotency-Key', randomUUID());
    return cookie ? query.set('Cookie', cookie) : query;
  }

  function storedPayments(orderId: string) {
    return prisma.$queryRaw<StoredPayment[]>`
      SELECT "id", "orderId", "provider"::text, "providerPaymentId",
        "amount"::text, "currency", "status"::text
      FROM "payments" WHERE "orderId" = ${orderId}::uuid
    `;
  }

  it('publishes the sandbox public key and payer email to the authenticated developer', async () => {
    const account = await login();
    const admin = await login('ADMIN');

    await request(app.getHttpServer())
      .get('/checkout/configuration')
      .set('Cookie', account.cookie)
      .expect('Cache-Control', 'no-store')
      .expect(200, { data: { publicKey, payer: { email: account.email } } });
    await request(app.getHttpServer())
      .get('/checkout/configuration')
      .expect(401);
    await request(app.getHttpServer())
      .get('/checkout/configuration')
      .set('Cookie', admin.cookie)
      .expect(403);
    expect(gateway).not.toHaveBeenCalled();
  });

  it('records an attempt before charging the stored amount in one installment', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    await prisma.order.update({ where: { id }, data: { amount: '11.47' } });
    const providerPaymentId = '927160513';
    let attempt: StoredPayment | undefined;

    gateway.mockImplementationOnce(async (url, init) => {
      expect(url).toBe('https://api.mercadopago.com/v1/payments');
      const payments = await storedPayments(id);
      expect(payments).toHaveLength(1);
      [attempt] = payments;
      expect(attempt).toStrictEqual({
        id: expect.any(String),
        orderId: id,
        provider: 'MERCADO_PAGO',
        providerPaymentId: null,
        amount: '11.47',
        currency: 'BRL',
        status: 'PENDING',
      });
      expect(init?.method).toBe('POST');
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe(`Bearer ${accessToken}`);
      expect(headers.get('Content-Type')).toBe('application/json');
      expect(headers.get('X-Idempotency-Key')).toBe(attempt.id);
      expect(await new Response(init?.body).json()).toStrictEqual({
        token: cardPayment.token,
        payment_method_id: cardPayment.paymentMethodId,
        installments: 1,
        transaction_amount: 11.47,
        external_reference: id,
        metadata: { payment_id: attempt.id },
        payer: {
          email: account.email,
          identification: cardPayment.identification,
        },
      });

      return Response.json({
        id: Number(providerPaymentId),
        status: 'in_process',
      });
    });

    const submissionId = randomUUID();
    const response = await payOrder(id, account.cookie)
      .set('Idempotency-Key', submissionId)
      .query({ resumeAfter: 'none' })
      .send(cardPayment)
      .expect(201);

    expect(gateway).toHaveBeenCalledTimes(1);
    expect(await storedPayments(id)).toStrictEqual([
      { ...attempt, providerPaymentId },
    ]);
    expect(response.body).toStrictEqual({
      data: { id: attempt?.id, status: 'PENDING' },
    });
    await getOrder(id, account.cookie).expect(200, {
      data: {
        ...opened.body.data,
        amount: '11.47',
        accessExpiresAt: null,
        latestPayment: response.body.data,
        pendingSubmission: { id: submissionId, state: 'AT_GATEWAY' },
      },
    });
  });

  function stubApprovedCharge(overrides: Record<string, unknown> = {}) {
    const gatewayId = String(randomInt(100000000, 999999999));
    gateway.mockImplementation(async (url, options) => {
      expect(new Headers(options?.headers).get('Authorization')).toBe(
        `Bearer ${accessToken}`,
      );
      if (options?.method === 'GET') {
        expect(url).toBe('https://api.mercadolibre.com/users/me');
        return Response.json({ id: 123456 });
      }
      expect(url).toBe('https://api.mercadopago.com/v1/payments');
      expect(options?.method).toBe('POST');
      const submitted = await new Response(options?.body).json();
      return Response.json({
        id: gatewayId,
        status: 'approved',
        external_reference: submitted.external_reference,
        metadata: submitted.metadata,
        transaction_amount: submitted.transaction_amount,
        currency_id: 'BRL',
        collector_id: 123456,
        ...overrides,
      });
    });
    return gatewayId;
  }

  it('recovers the latest paid order and updated validity only for its owner after sign-in', async () => {
    const account = await login();
    const otherAccount = await login();
    const admin = await login('ADMIN');
    const previousExpiry = new Date('2040-06-15T12:00:00.000Z');
    await prisma.user.update({
      where: { id: account.id },
      data: { accessExpiresAt: previousExpiry },
    });
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    stubApprovedCharge();
    const paid = await payOrder(id, account.cookie)
      .send(cardPayment)
      .expect(201);
    const updatedExpiry = new Date(previousExpiry.getTime() + planDurationMs);
    const token = account.cookie.slice(SESSION_COOKIE.length + 1);
    const { sid } = app.get(JwtService).decode<{ sid: string }>(token);
    await prisma.authSession.update({
      where: { id: sid },
      data: { expiresAt: new Date(0) },
    });
    const newCookie = await signIn(account.email);
    gateway.mockClear();

    await getOrder('latest').expect(401);
    await getOrder('latest', account.cookie).expect(401);
    await getOrder('latest', admin.cookie).expect(403);
    await getOrder('latest', otherAccount.cookie).expect(200, { data: null });
    await getOrder('latest', newCookie)
      .expect('Cache-Control', 'no-store')
      .expect(200, {
        data: {
          ...opened.body.data,
          status: 'PAID',
          accessExpiresAt: updatedExpiry.toISOString(),
          latestPayment: paid.body.data,
        },
      });

    expect(await storedOrders(account.id)).toHaveLength(1);
    expect(await storedOrders(otherAccount.id)).toHaveLength(0);
    expect(await storedPayments(id)).toHaveLength(1);
    expect(gateway).not.toHaveBeenCalled();

    const renewed = await startOrder(newCookie).expect(200);
    await getOrder('latest', newCookie).expect(200, {
      data: {
        ...renewed.body.data,
        accessExpiresAt: updatedExpiry.toISOString(),
        latestPayment: null,
      },
    });
    const original = await getOrder(id, newCookie).expect(200);
    expect(original.body.data.status).toBe('PAID');
  });

  it.each([
    ['first purchase', null],
    ['renewal of an expired plan', new Date('2000-01-01T00:00:00Z')],
  ])(
    'confirms a %s from the charge response',
    async (_plan, previousExpiry) => {
      const account = await login();
      await prisma.user.update({
        where: { id: account.id },
        data: { accessExpiresAt: previousExpiry },
      });
      const { body } = await startOrder(account.cookie).expect(200);
      const orderId: string = body.data.id;
      const providerPaymentId = stubApprovedCharge();
      const submissionId = randomUUID();
      const startedAt = Date.now();

      const charge = await payOrder(orderId, account.cookie)
        .set('Idempotency-Key', submissionId)
        .send(cardPayment)
        .expect(201);

      const order = await prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          payments: true,
          user: { select: { accessExpiresAt: true } },
        },
      });
      expect(order).toMatchObject({
        status: 'PAID',
        accessGrantedAt: expect.any(Date),
        payments: [
          {
            providerPaymentId,
            status: 'APPROVED',
            confirmedAt: order.accessGrantedAt,
            dispatchExpiresAt: null,
          },
        ],
      });
      const grantedAt = order.accessGrantedAt!;
      expect(grantedAt.getTime()).toBeGreaterThanOrEqual(startedAt);
      expect(grantedAt.getTime()).toBeLessThanOrEqual(Date.now());
      const expiresAt = new Date(grantedAt.getTime() + planDurationMs);
      expect(order.user.accessExpiresAt).toEqual(expiresAt);
      const payment = { id: order.payments[0].id, status: 'APPROVED' };
      expect(charge.body).toEqual({ data: payment });
      expect(gateway).toHaveBeenCalledTimes(2);

      await getOrder(orderId, account.cookie).expect(200, {
        data: {
          ...body.data,
          status: 'PAID',
          accessExpiresAt: expiresAt.toISOString(),
          latestPayment: payment,
        },
      });
      await payOrder(orderId, account.cookie)
        .set('Idempotency-Key', submissionId)
        .send(cardPayment)
        .expect(201, charge.body);
      expect(gateway).toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    ['order reference', { external_reference: randomUUID() }],
    ['attempt', { metadata: { payment_id: randomUUID() } }],
    ['amount', { transaction_amount: '9.9001' }],
    ['currency', { currency_id: 'USD' }],
    ['collector', { collector_id: 987654 }],
  ])(
    'leaves the purchase unconfirmed when the charge response has a mismatched %s',
    async (_field, override) => {
      const account = await login();
      const { body } = await startOrder(account.cookie).expect(200);
      const orderId: string = body.data.id;
      stubApprovedCharge(override);

      await payOrder(orderId, account.cookie).send(cardPayment).expect(502);

      const order = await prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          payments: true,
          user: { select: { accessExpiresAt: true } },
        },
      });
      expect(order).toMatchObject({
        status: 'OPEN',
        accessGrantedAt: null,
        payments: [
          {
            providerPaymentId: null,
            status: 'PENDING',
            confirmedAt: null,
            dispatchExpiresAt: null,
          },
        ],
        user: { accessExpiresAt: null },
      });
    },
  );

  it('rolls back the payment and order when updating access fails', async () => {
    const account = await login();
    const { body } = await startOrder(account.cookie).expect(200);
    const orderId: string = body.data.id;
    await prisma.user.update({
      where: { id: account.id },
      data: { email: `checkout-rollback-${randomUUID()}@example.com` },
    });
    const gatewayId = stubApprovedCharge();
    const submissionId = randomUUID();
    await prisma.$executeRaw`
      ALTER TABLE "users" ADD CONSTRAINT "checkout_test_reject_access_grant"
      CHECK ("accessExpiresAt" IS NULL OR "email" NOT LIKE 'checkout-rollback-%')
      NOT VALID
    `;
    try {
      await payOrder(orderId, account.cookie)
        .set('Idempotency-Key', submissionId)
        .send(cardPayment)
        .expect(500);

      const order = await prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          payments: true,
          user: { select: { accessExpiresAt: true } },
        },
      });
      expect(order).toMatchObject({
        status: 'OPEN',
        accessGrantedAt: null,
        payments: [
          {
            providerPaymentId: null,
            status: 'PENDING',
            confirmedAt: null,
            dispatchExpiresAt: null,
          },
        ],
        user: { accessExpiresAt: null },
      });
    } finally {
      await prisma.$executeRaw`
        ALTER TABLE "users" DROP CONSTRAINT "checkout_test_reject_access_grant"
      `;
    }

    await payOrder(orderId, account.cookie)
      .set('Idempotency-Key', submissionId)
      .send(cardPayment)
      .expect(201);
    expect(await storedPayments(orderId)).toEqual([
      expect.objectContaining({
        providerPaymentId: gatewayId,
        status: 'APPROVED',
      }),
    ]);
  });

  it('reuses the in-flight attempt across concurrent submissions and after a timeout', async () => {
    const account = await login();
    const accessExpiresAt = new Date('2040-06-15T12:00:00.000Z');
    await prisma.user.update({
      where: { id: account.id },
      data: { accessExpiresAt },
    });
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    const submissionId = randomUUID();
    const gatewayEntered = deferred<RequestInit | undefined>();
    const gatewayTimeout = deferred<void>();

    gateway.mockImplementationOnce(async (_url, init) => {
      gatewayEntered.resolve(init);
      await gatewayTimeout.promise;
      throw new DOMException('Gateway timed out', 'TimeoutError');
    });

    const first = payOrder(id, account.cookie)
      .set('Idempotency-Key', submissionId)
      .send(cardPayment)
      .then((response) => response);
    try {
      const init = await Promise.race([
        gatewayEntered.promise,
        first.then((response) => {
          throw new Error(
            `First submission returned HTTP ${response.status} before entering the gateway`,
          );
        }),
      ]);
      const [attempt] = await storedPayments(id);
      expect(new Headers(init?.headers).get('X-Idempotency-Key')).toBe(
        attempt.id,
      );

      await payOrder(id, account.cookie)
        .set('Idempotency-Key', submissionId)
        .send(cardPayment)
        .expect(201, {
          data: { id: attempt.id, status: 'PENDING' },
        });
      await payOrder(id, account.cookie).send(cardPayment).expect(409);
      await getOrder(id, account.cookie).expect(200, {
        data: {
          ...opened.body.data,
          accessExpiresAt: accessExpiresAt.toISOString(),
          latestPayment: { id: attempt.id, status: 'PENDING' },
          pendingSubmission: { id: submissionId, state: 'DISPATCHING' },
        },
      });
    } finally {
      gatewayTimeout.resolve();
      await first;
    }
    expect((await first).status).toBe(502);

    const [attempt] = await storedPayments(id);
    expect(attempt).toMatchObject({
      status: 'PENDING',
      providerPaymentId: null,
    });
    await payOrder(id, account.cookie).send(cardPayment).expect(409);
    await getOrder(id, account.cookie).expect(200, {
      data: {
        ...opened.body.data,
        accessExpiresAt: accessExpiresAt.toISOString(),
        latestPayment: { id: attempt.id, status: 'PENDING' },
        pendingSubmission: { id: submissionId, state: 'LOCAL' },
      },
    });

    const replayEntered = deferred<RequestInit | undefined>();
    const replayResult = deferred<void>();
    const providerPaymentId = '927160609';
    gateway.mockImplementationOnce(async (_url, init) => {
      replayEntered.resolve(init);
      await replayResult.promise;
      return Response.json({
        id: Number(providerPaymentId),
        status: 'in_process',
      });
    });

    const replay = payOrder(id, account.cookie)
      .set('Idempotency-Key', submissionId)
      .send(cardPayment)
      .then((response) => response);
    const expectedPayment = { data: { id: attempt.id, status: 'PENDING' } };
    try {
      const init = await Promise.race([
        replayEntered.promise,
        replay.then((response) => {
          throw new Error(
            `Replay returned HTTP ${response.status} without resending the attempt to the gateway`,
          );
        }),
      ]);
      expect(new Headers(init?.headers).get('X-Idempotency-Key')).toBe(
        attempt.id,
      );
      expect(init?.body).toBe(gateway.mock.calls[0][1]?.body);

      await payOrder(id, account.cookie)
        .set('Idempotency-Key', submissionId)
        .send(cardPayment)
        .expect(201, expectedPayment);
      await payOrder(id, account.cookie).send(cardPayment).expect(409);
      expect(await storedPayments(id)).toStrictEqual([attempt]);
    } finally {
      replayResult.resolve();
      await replay;
    }
    expect(await replay).toMatchObject({ status: 201, body: expectedPayment });

    await payOrder(id, account.cookie)
      .set('Idempotency-Key', submissionId)
      .send(cardPayment)
      .expect(201, expectedPayment);
    expect(gateway).toHaveBeenCalledTimes(2);
    expect(await storedPayments(id)).toStrictEqual([
      { ...attempt, providerPaymentId },
    ]);
    await getOrder(id, account.cookie).expect(200, {
      data: {
        ...opened.body.data,
        accessExpiresAt: accessExpiresAt.toISOString(),
        latestPayment: expectedPayment.data,
        pendingSubmission: { id: submissionId, state: 'AT_GATEWAY' },
      },
    });
  });

  it('rejects re-entry when another client advanced the order', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    const interruptedSubmissionId = randomUUID();

    gateway.mockResolvedValueOnce(
      Response.json({ id: 927160612, status: 'rejected' }),
    );
    const competing = await payOrder(id, account.cookie)
      .send(cardPayment)
      .expect(201);
    expect(competing.body.data.status).toBe('REJECTED');

    await payOrder(id, account.cookie)
      .query({ resumeAfter: 'none' })
      .set('Idempotency-Key', interruptedSubmissionId)
      .send(cardPayment)
      .expect(409);

    expect(await storedPayments(id)).toEqual([
      expect.objectContaining({
        id: competing.body.data.id,
        status: 'REJECTED',
      }),
    ]);
    expect(gateway).toHaveBeenCalledTimes(1);
  });

  it('resends an unresolved attempt persisted before the gateway call', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    const submissionId = randomUUID();
    const attempt = await prisma.payment.create({
      data: {
        orderId: id,
        submissionId,
        provider: 'MERCADO_PAGO',
        amount: '9.90',
        currency: 'BRL',
      },
    });
    await getOrder(id, account.cookie).expect(200, {
      data: {
        ...opened.body.data,
        accessExpiresAt: null,
        latestPayment: { id: attempt.id, status: 'PENDING' },
        pendingSubmission: { id: submissionId, state: 'LOCAL' },
      },
    });
    gateway.mockResolvedValueOnce(
      Response.json({ id: 927160608, status: 'rejected' }),
    );

    await payOrder(id, account.cookie)
      .query({ resumeAfter: 'none' })
      .set('Idempotency-Key', submissionId)
      .send({ ...cardPayment, token: 'checkout-fresh-token' })
      .expect(201, { data: { id: attempt.id, status: 'REJECTED' } });

    expect(gateway).toHaveBeenCalledTimes(1);
    expect(
      new Headers(gateway.mock.calls[0][1]?.headers).get('X-Idempotency-Key'),
    ).toBe(attempt.id);
    expect(await storedPayments(id)).toEqual([
      expect.objectContaining({
        id: attempt.id,
        providerPaymentId: '927160608',
        status: 'REJECTED',
      }),
    ]);
  });

  it('recovers an expired send reservation and ignores a late result from its owner', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    const submissionId = randomUUID();
    const firstEntered = deferred<void>();
    const firstResult = deferred<void>();
    const replayEntered = deferred<void>();
    const replayResult = deferred<void>();

    gateway
      .mockImplementationOnce(async () => {
        firstEntered.resolve();
        await firstResult.promise;
        return Response.json({ id: 927160606, status: 'rejected' });
      })
      .mockImplementationOnce(async () => {
        replayEntered.resolve();
        await replayResult.promise;
        return Response.json({ id: 927160607, status: 'in_process' });
      });

    const first = payOrder(id, account.cookie)
      .set('Idempotency-Key', submissionId)
      .send(cardPayment)
      .then((response) => response);
    try {
      await Promise.race([
        firstEntered.promise,
        first.then((response) => {
          throw new Error(
            `First submission returned HTTP ${response.status} before entering the gateway`,
          );
        }),
      ]);
      const [attempt] = await storedPayments(id);
      await prisma.payment.update({
        where: { id: attempt.id },
        data: { dispatchExpiresAt: new Date(0) },
      });

      const replay = payOrder(id, account.cookie)
        .set('Idempotency-Key', submissionId)
        .send(cardPayment)
        .then((response) => response);
      const expectedPayment = {
        status: 201,
        body: { data: { id: attempt.id, status: 'PENDING' } },
      };
      try {
        await Promise.race([
          replayEntered.promise,
          replay.then((response) => {
            throw new Error(
              `Replay returned HTTP ${response.status} without reclaiming the expired reservation`,
            );
          }),
        ]);
        firstResult.resolve();
        expect(await first).toMatchObject(expectedPayment);
        expect(await storedPayments(id)).toStrictEqual([attempt]);
      } finally {
        replayResult.resolve();
        await replay;
      }
      expect(await replay).toMatchObject(expectedPayment);
      expect(await storedPayments(id)).toStrictEqual([
        { ...attempt, providerPaymentId: '927160607' },
      ]);
      expect(
        gateway.mock.calls.map(([, init]) =>
          new Headers(init?.headers).get('X-Idempotency-Key'),
        ),
      ).toEqual([attempt.id, attempt.id]);
    } finally {
      firstResult.resolve();
      await first;
    }
  });

  it('confirms a verified charge after a replay replaces its send reservation', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    const submissionId = randomUUID();
    const providerPaymentId = stubApprovedCharge();
    const results = app.get(PaymentResultService);
    const record = results.record.bind(results);
    const firstReady = deferred<string>();
    const replayReady = deferred<string>();
    const releaseFirst = deferred<void>();
    const releaseReplay = deferred<void>();

    const recording = vi
      .spyOn(results, 'record')
      .mockImplementationOnce(async (...args) => {
        firstReady.resolve(args[1]);
        await releaseFirst.promise;
        return record(...args);
      })
      .mockImplementationOnce(async (...args) => {
        replayReady.resolve(args[1]);
        await releaseReplay.promise;
        return record(...args);
      });

    const submit = () =>
      payOrder(id, account.cookie)
        .set('Idempotency-Key', submissionId)
        .send(cardPayment)
        .then((response) => response);

    const first = submit();
    let replay: ReturnType<typeof submit> | undefined;
    try {
      // Pause after verifying each gateway response and before recording it.
      const attemptId = await Promise.race([
        firstReady.promise,
        first.then(({ status }) => {
          throw new Error(
            'First charge returned before recording. HTTP ' + status,
          );
        }),
      ]);
      const where = { id: attemptId };
      const firstAttempt = await prisma.payment.findUniqueOrThrow({ where });
      expect(firstAttempt.dispatchExpiresAt).toEqual(expect.any(Date));
      await prisma.payment.update({
        where,
        data: { dispatchExpiresAt: new Date(0) },
      });

      replay = submit();
      expect(
        await Promise.race([
          replayReady.promise,
          replay.then(({ status }) => {
            throw new Error('Replay returned before recording. HTTP ' + status);
          }),
        ]),
      ).toBe(attemptId);
      const replacedAttempt = await prisma.payment.findUniqueOrThrow({ where });
      expect(replacedAttempt.dispatchExpiresAt?.getTime()).toBeGreaterThan(
        firstAttempt.dispatchExpiresAt!.getTime(),
      );
      expect(
        gateway.mock.calls
          .filter(([, init]) => init?.method === 'POST')
          .map(([, init]) =>
            new Headers(init?.headers).get('X-Idempotency-Key'),
          ),
      ).toEqual([attemptId, attemptId]);

      const expected = { data: { id: attemptId, status: 'APPROVED' } };
      releaseFirst.resolve();
      const firstResponse = await first;
      expect(firstResponse.status).toBe(201);
      expect(firstResponse.body).toEqual(expected);

      const readOrder = () =>
        prisma.order.findUniqueOrThrow({
          where: { id },
          include: {
            payments: true,
            user: { select: { accessExpiresAt: true } },
          },
        });
      const order = await readOrder();
      expect(order).toMatchObject({
        status: 'PAID',
        accessGrantedAt: expect.any(Date),
        payments: [
          {
            id: attemptId,
            providerPaymentId,
            status: 'APPROVED',
            confirmedAt: order.accessGrantedAt,
            dispatchExpiresAt: null,
          },
        ],
        user: {
          accessExpiresAt: new Date(
            order.accessGrantedAt!.getTime() + planDurationMs,
          ),
        },
      });

      releaseReplay.resolve();
      expect(await replay).toMatchObject({ status: 201, body: expected });
      expect(await readOrder()).toEqual(order);
    } finally {
      releaseFirst.resolve();
      releaseReplay.resolve();
      try {
        await Promise.all([first, replay]);
      } finally {
        recording.mockRestore();
      }
    }
  });

  it('surfaces a confirmed refusal, replays it, and gives a deliberate retry its own key', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    const declinedId = randomUUID();
    const retry = {
      ...cardPayment,
      token: 'checkout-test-new-card-token',
    };
    gateway
      .mockResolvedValueOnce(
        Response.json({ id: 927160610, status: 'rejected' }, { status: 201 }),
      )
      .mockResolvedValueOnce(
        Response.json({ id: 927160611, status: 'in_process' }, { status: 201 }),
      );

    const refusal = await payOrder(id, account.cookie)
      .set('Idempotency-Key', declinedId)
      .send(cardPayment)
      .expect(201);
    const refusedAttemptId: string = refusal.body.data.id;
    expect(refusal.body.data.status).toBe('REJECTED');
    await getOrder(id, account.cookie).expect(200, {
      data: {
        ...opened.body.data,
        accessExpiresAt: null,
        latestPayment: { id: refusedAttemptId, status: 'REJECTED' },
      },
    });
    await payOrder(id, account.cookie)
      .set('Idempotency-Key', declinedId)
      .send(cardPayment)
      .expect(201, refusal.body);
    expect(gateway).toHaveBeenCalledTimes(1);

    const next = await payOrder(id, account.cookie)
      .query({ resumeAfter: refusedAttemptId })
      .send(retry)
      .expect(201);
    const nextAttemptId: string = next.body.data.id;
    expect(nextAttemptId).not.toBe(refusedAttemptId);
    expect(next.body.data.status).toBe('PENDING');
    await payOrder(id, account.cookie)
      .set('Idempotency-Key', declinedId)
      .send(cardPayment)
      .expect(201, refusal.body);
    expect(
      gateway.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get('X-Idempotency-Key'),
      ),
    ).toEqual([refusedAttemptId, nextAttemptId]);
    expect(await storedPayments(id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: refusedAttemptId,
          providerPaymentId: '927160610',
          status: 'REJECTED',
        }),
        expect.objectContaining({
          id: nextAttemptId,
          providerPaymentId: '927160611',
          status: 'PENDING',
        }),
      ]),
    );
    expect(await storedPayments(id)).toHaveLength(2);
  });

  it('blocks a new attempt when a payment recorded before submission IDs is unresolved', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    const legacy = await prisma.payment.create({
      data: {
        orderId: id,
        provider: 'MERCADO_PAGO',
        amount: '9.90',
        currency: 'BRL',
      },
    });

    await payOrder(id, account.cookie).send(cardPayment).expect(409);
    await getOrder(id, account.cookie).expect(200, {
      data: {
        ...opened.body.data,
        accessExpiresAt: null,
        latestPayment: { id: legacy.id, status: 'PENDING' },
        pendingSubmission: { id: null, state: 'LOCAL' },
      },
    });
    expect(await storedPayments(id)).toHaveLength(1);
    expect(gateway).not.toHaveBeenCalled();
  });

  it('requires a valid submission key before creating an attempt', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;

    await payOrder(id, account.cookie)
      .unset('Idempotency-Key')
      .send(cardPayment)
      .expect(400);
    await payOrder(id, account.cookie)
      .set('Idempotency-Key', 'invalid-id')
      .send(cardPayment)
      .expect(400);
    expect(await storedPayments(id)).toEqual([]);
    expect(gateway).not.toHaveBeenCalled();
  });

  it('rejects a client amount or a non-card payment before calling the gateway', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;

    await payOrder(id, account.cookie)
      .send({ ...cardPayment, transaction_amount: 0.01 })
      .expect(400);
    await payOrder(id, account.cookie)
      .send({ ...cardPayment, paymentMethodId: 'pix' })
      .expect(400);
    expect(gateway).not.toHaveBeenCalled();
    expect(await storedPayments(id)).toEqual([]);
  });

  it('requires an authorized developer session and web origin to submit a payment', async () => {
    const account = await login();
    const admin = await login('ADMIN');
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;

    await payOrder(id).send(cardPayment).expect(401);
    await payOrder(id, admin.cookie).send(cardPayment).expect(403);
    await payOrder(id, account.cookie, 'https://other.example')
      .send(cardPayment)
      .expect(403);
    expect(gateway).not.toHaveBeenCalled();
    expect(await storedPayments(id)).toEqual([]);
  });

  it('hides another developer’s order and rejects payment on a paid order', async () => {
    const account = await login();
    const other = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;

    const missing = await payOrder(randomUUID(), other.cookie)
      .send(cardPayment)
      .expect(404);
    await payOrder(id, other.cookie)
      .send(cardPayment)
      .expect(404, missing.body);
    expect(missing.body).not.toHaveProperty('data');

    await prisma.order.update({ where: { id }, data: { status: 'PAID' } });
    await payOrder(id, account.cookie).send(cardPayment).expect(409);
    expect(gateway).not.toHaveBeenCalled();
    expect(await storedPayments(id)).toEqual([]);
  });

  it('keeps checkout disabled without a complete pair of test credentials', async () => {
    const account = await login();
    const opened = await startOrder(account.cookie).expect(200);
    const id: string = opened.body.data.id;
    const config = app.get(ConfigService);

    try {
      for (const [name, value] of [
        ['PAGAMENTO_ACCESS_TOKEN', 'APP_USR-checkout'],
        ['PAGAMENTO_PUBLIC_KEY', ''],
        ['PAGAMENTO_PUBLIC_KEY', 'TEST-checkout-public-key\n'],
      ]) {
        config.set(name, value);
        await request(app.getHttpServer())
          .get('/checkout/configuration')
          .set('Cookie', account.cookie)
          .expect(503);
        await payOrder(id, account.cookie).send(cardPayment).expect(503);
        config.set('PAGAMENTO_ACCESS_TOKEN', accessToken);
        config.set('PAGAMENTO_PUBLIC_KEY', publicKey);
      }
    } finally {
      config.set('PAGAMENTO_ACCESS_TOKEN', accessToken);
      config.set('PAGAMENTO_PUBLIC_KEY', publicKey);
    }
    expect(gateway).not.toHaveBeenCalled();
    expect(await storedPayments(id)).toEqual([]);
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}
