import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "../../App.vue";
import router from "../../app/router";

const profile = { id: "user-1", name: "Ana", role: "DEVELOPER" };
const orderPath = "/checkout/orders";
const checkoutPath = "/area-privada/checkout";
const order = { id: "order-1", amount: "9.90", currency: "BRL", status: "OPEN" };
const expiry = "2030-05-27T15:00:00.000Z";
const previousExpiry = "2030-04-27T15:00:00.000Z";
const approved = { id: "payment-1", status: "APPROVED" };
const rejected = { id: "payment-1", status: "REJECTED" };
const pending = { id: "payment-1", status: "PENDING" };
const config = { publicKey: "TEST-public-key", payer: { email: "ana@example.com" } };
const card = {
  token: "test-token",
  payment_method_id: "visa",
  transaction_amount: 199.99,
  installments: 12,
  payer: { email: "ignored@example.com", identification: { type: "CPF", number: "test-document" } },
  cardNumber: "raw-card-number",
  expirationDate: "raw-expiration-date",
  securityCode: "raw-security-code",
};

type BrickCallbacks = {
  onReady: () => void;
  onError: () => void;
  onSubmit: (form: typeof card) => Promise<void>;
};

let callbacks: BrickCallbacks;
const unmountBrick = vi.fn<() => void>();
const createBrick = vi.fn<
  (name: string, container: string, settings: { callbacks: BrickCallbacks }) =>
    Promise<{ unmount: () => void }>
>(
  async (_name, _container, settings) => {
    callbacks = settings.callbacks;
    callbacks.onReady();
    return { unmount: unmountBrick };
  },
);
const initBrick = vi.fn<(key: string, options: unknown) => void>();

let page: VueWrapper | undefined;
let signedIn = true;
let account = profile;
let details = { ...order, accessExpiresAt: previousExpiry as string | null, latestPayment: pending as typeof pending | null };
const submitPayment = vi.fn<(init?: RequestInit) => Promise<Response>>();
const fetchApi = vi.fn<typeof fetch>();

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data }), { status });
}

function button(label: string) {
  const control = page?.findAll("button").find((element) => element.text() === label);
  expect(control).toBeDefined();
  return control!;
}

function ordersRequested(method: string, suffix = "") {
  return fetchApi.mock.calls.filter(([input, init]) => {
    return String(input).endsWith(orderPath + suffix) && init?.method === method;
  });
}

async function openCheckout() {
  await router.push("/area-privada");
  await flushPromises();
  await page!.get('a[href="' + checkoutPath + '"]').trigger("click");
  await flushPromises();
  await vi.waitFor(() => expect(page!.get("h1").text()).toBe("Contratar ou renovar plano"));
  await flushPromises();
}

async function signIn() {
  await page!.get('input[type="email"]').setValue("ana@example.com");
  await page!.get('input[type="password"]').setValue("test-password");
  await page!.get("form").trigger("submit");
  await flushPromises();
}

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  account = profile;
  signedIn = true;
  details = { ...order, accessExpiresAt: previousExpiry, latestPayment: null };
  vi.stubGlobal("MercadoPago", class {
    constructor(key: string, options: unknown) { initBrick(key, options); }
    bricks() { return { create: createBrick }; }
  });
  submitPayment.mockReset();
  fetchApi.mockReset().mockImplementation(async (input, init) => {
    const path = String(input);
    if (path.endsWith("/auth/session")) return response(account, signedIn ? 200 : 401);
    if (path.endsWith("/auth/sessions")) return response({ accountId: account.id, sessions: [] });
    if (path.endsWith("/auth/login")) {
      signedIn = true;
      return response(account);
    }
    if (path.endsWith("/checkout/configuration")) return response(config);
    if (path.endsWith(orderPath + "/" + order.id + "/payments")) return submitPayment(init);
    if (path.endsWith(orderPath + "/" + order.id)) return response(details, signedIn ? 200 : 401);
    if (path.endsWith(orderPath)) return response(order);
    throw new Error("Unexpected request " + path);
  });
  vi.stubGlobal("fetch", fetchApi);
  await router.push("/entrar");
  page = mount(App, { attachTo: document.body, global: { plugins: [router] } });
  await flushPromises();
});

afterEach(() => {
  page?.unmount();
  page = undefined;
  vi.unstubAllGlobals();
});

it("opens checkout from the private area and submits only the allowed card fields once", async () => {
  await openCheckout();

  expect(ordersRequested("POST")).toHaveLength(1);
  expect(initBrick).toHaveBeenCalledWith(config.publicKey, { locale: "pt-BR" });
  expect(createBrick).toHaveBeenCalledWith("cardPayment", expect.any(String), expect.objectContaining({
    initialization: { amount: 9.9, payer: { email: config.payer.email } },
    customization: { paymentMethods: { maxInstallments: 1 } },
  }));
  expect(page!.text()).toMatch(/R\$\s*9,90/);

  let finish!: (result: Response) => void;
  submitPayment.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const first = callbacks.onSubmit(card);
  const second = callbacks.onSubmit(card).catch(() => undefined);
  await flushPromises();
  expect(submitPayment).toHaveBeenCalledTimes(1);
  const request = submitPayment.mock.calls[0]?.[0];
  expect(request?.credentials).toBe("include");
  expect(new Headers(request?.headers).get("Idempotency-Key")).toMatch(/^[0-9a-f-]{14}4[0-9a-f-]{21}$/);
  expect(JSON.parse(String(request?.body))).toEqual({
    token: card.token,
    paymentMethodId: card.payment_method_id,
    identification: card.payer.identification,
  });
  details = { ...details, latestPayment: pending };
  finish(response(pending, 201));
  await Promise.all([first, second]);
  await flushPromises();

  expect(page!.text()).toContain("Pagamento em análise");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  expect(page!.findAll("button").map((control) => control.text())).not.toContain("Tentar novamente");
});

it("resends an unconfirmed submission with its original key and waits for the pending order", async () => {
  await openCheckout();
  submitPayment.mockRejectedValueOnce(new Error("offline"));
  await callbacks.onSubmit(card).catch(() => undefined);
  await flushPromises();
  expect(page!.text()).toContain("Ainda não foi possível confirmar o envio");
  expect(page!.text()).not.toContain("Pagamento recusado");

  details = { ...details, latestPayment: pending };
  submitPayment.mockResolvedValueOnce(response(pending, 201));
  await button("Reenviar pagamento").trigger("click");
  await flushPromises();

  expect(submitPayment).toHaveBeenCalledTimes(2);
  expect(submitPayment.mock.calls[1]?.[0]).toEqual(submitPayment.mock.calls[0]?.[0]);
  expect(page!.text()).toContain("Pagamento em análise");
  // PENDING can also be the reply to a replay while the original request is still reserved.
  details = { ...details, latestPayment: rejected };
  submitPayment.mockResolvedValueOnce(response(rejected, 201));
  await button("Reenviar pagamento").trigger("click");
  await flushPromises();

  expect(submitPayment).toHaveBeenCalledTimes(3);
  expect(submitPayment.mock.calls[2]?.[0]).toEqual(submitPayment.mock.calls[0]?.[0]);
  expect(page!.text()).toContain("Pagamento recusado");
  expect(page!.findAll("button").map((control) => control.text())).not.toContain("Reenviar pagamento");
  expect(Object.values(window.localStorage)).toEqual([order.id]);
});

it("opens a new attempt after a refusal and displays the approved validity", async () => {
  await openCheckout();
  details = { ...details, latestPayment: rejected };
  submitPayment.mockResolvedValueOnce(response(rejected, 201));
  await callbacks.onSubmit(card);
  await flushPromises();
  expect(page!.text()).toContain("Pagamento recusado");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  await button("Tentar novamente").trigger("click");
  await flushPromises();

  details = { ...details, status: "PAID", latestPayment: approved, accessExpiresAt: expiry };
  submitPayment.mockResolvedValueOnce(response(approved, 201));
  await callbacks.onSubmit(card);
  await flushPromises();
  const keys = submitPayment.mock.calls.map(([request]) => new Headers(request?.headers).get("Idempotency-Key"));
  expect(new Set(keys).size).toBe(2);
  expect(ordersRequested("POST")).toHaveLength(1);
  expect(page!.text()).toContain("Pedido pago");
  expect(page!.get("time").attributes("datetime")).toBe(expiry);
  expect(unmountBrick).toHaveBeenCalled();
});


it.each([
  { label: "no payment yet", previousPayment: null },
  { label: "the previous refusal", previousPayment: rejected },
])("keeps the order unconfirmed on reload with $label", async ({ previousPayment }) => {
  details = { ...details, latestPayment: previousPayment };
  await openCheckout();
  if (previousPayment) {
    await button("Tentar novamente").trigger("click");
    await flushPromises();
  }

  let storedDuringSend: string[];
  submitPayment.mockImplementationOnce(async () => {
    storedDuringSend = Object.values(window.localStorage);
    throw new Error("offline");
  });
  await callbacks.onSubmit(card).catch(() => undefined);
  await flushPromises();

  await router.push("/area-privada");
  await flushPromises();
  page?.unmount();
  page = mount(App, { attachTo: document.body, global: { plugins: [router] } });
  await openCheckout();

  expect(page!.text()).toContain("Ainda não foi possível confirmar o envio");
  expect(page!.text()).not.toContain("Pagamento recusado");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  expect(createBrick).toHaveBeenCalledTimes(1);
  expect(page!.findAll("button").map((control) => control.text()))
    .not.toContain("Tentar novamente");
  expect(page!.findAll("button").map((control) => control.text()))
    .not.toContain("Reenviar pagamento");
  expect(ordersRequested("POST")).toHaveLength(1);

  const request = submitPayment.mock.calls[0]?.[0];
  const originalKey = new Headers(request?.headers).get("Idempotency-Key");
  expect(storedDuringSend!.join(" ")).toContain(originalKey);
  for (const field of [card.token, card.payer.identification.number, card.cardNumber]) {
    expect(storedDuringSend!.join(" ")).not.toContain(field);
  }

  const currentPayment = { ...pending, id: "payment-2" };
  details = { ...details, latestPayment: currentPayment };
  await button("Consultar pedido").trigger("click");
  await flushPromises();
  expect(page!.text()).toContain("Pagamento em análise");
  expect(createBrick).toHaveBeenCalledTimes(1);

  details = { ...details, latestPayment: previousPayment };
  await button("Consultar pedido").trigger("click");
  await flushPromises();
  expect(page!.text()).toContain("Ainda não foi possível confirmar o envio");
  expect(createBrick).toHaveBeenCalledTimes(1);

  details = { ...details, latestPayment: { ...currentPayment, status: "REJECTED" } };
  await button("Consultar pedido").trigger("click");
  await flushPromises();
  expect(page!.text()).toContain("Pagamento recusado");
  await button("Tentar novamente").trigger("click");
  await flushPromises();
  expect(createBrick).toHaveBeenCalledTimes(2);

  details = { ...details, status: "PAID", latestPayment: approved, accessExpiresAt: expiry };
  submitPayment.mockResolvedValueOnce(response(approved, 201));
  await callbacks.onSubmit(card);
  await flushPromises();
  expect(new Headers(submitPayment.mock.calls[1]?.[0]?.headers).get("Idempotency-Key"))
    .not.toBe(originalKey);
  expect(page!.text()).toContain("Pedido pago");
  expect(page!.get("time").attributes("datetime")).toBe(expiry);
  expect(Object.values(window.localStorage)).toEqual([order.id]);
});

it("resumes the same order on reload and after sign-in, including payment confirmed while away", async () => {
  await openCheckout();
  await router.push("/area-privada");
  await flushPromises();
  details = { ...details, latestPayment: pending };
  page?.unmount();
  page = mount(App, { attachTo: document.body, global: { plugins: [router] } });
  await openCheckout();
  expect(page!.text()).toContain("Pagamento em análise");
  expect(createBrick).toHaveBeenCalledTimes(1);

  signedIn = false;
  await router.push("/entrar");
  await router.push(checkoutPath);
  await flushPromises();
  expect(page!.get("h1").text()).toBe("Entre no Radar Local");

  details = { ...details, status: "PAID", latestPayment: approved, accessExpiresAt: expiry };
  await signIn();

  expect(page!.text()).toContain("Pedido pago");
  expect(page!.get("time").attributes("datetime")).toBe(expiry);
  expect(ordersRequested("POST")).toHaveLength(1);
  expect(ordersRequested("GET", "/" + order.id)).toHaveLength(3);
  expect(createBrick).toHaveBeenCalledTimes(1);

  await router.push("/entrar?checkout=retomar");
  account = { ...profile, id: "other-account" };
  await signIn();
  expect(page!.text()).not.toContain("Pedido pago");
  expect(button("Iniciar checkout").exists()).toBe(true);
  expect(ordersRequested("POST")).toHaveLength(1);
  expect(ordersRequested("GET", "/" + order.id)).toHaveLength(3);
});
