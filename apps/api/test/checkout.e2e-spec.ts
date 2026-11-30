import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/configure-app.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { SESSION_COOKIE } from '../src/modules/auth/auth-session.guard.js';
import { PasswordHasher } from '../src/modules/auth/password-hasher.js';
import { requireTestDatabaseUrl } from './setup-database.js';

vi.hoisted(() => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'Radar Local <hello@example.com>';
  process.env.WEB_URL = 'https://web.example';
  process.env.CORS_ORIGIN = 'https://web.example';
});

const origin = 'https://web.example';
const password = 'checkout test password';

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
      data: { ...opened.body.data, accessExpiresAt: null },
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
});
