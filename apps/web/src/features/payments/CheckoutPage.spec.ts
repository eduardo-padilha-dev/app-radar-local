import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import App from "../../App.vue";
import router from "../../app/router";
import CheckoutPage from "./CheckoutPage.vue";
import type { CheckoutOrderDetails } from "./checkout.service";

const profile = { id: "user-1", name: "Ana", role: "DEVELOPER" };
const orderPath = "/checkout/orders";
const checkoutPath = "/area-privada/checkout";
const order = { id: "order-1", amount: "9.90", currency: "BRL", status: "OPEN" } as const;
const renewalId = "order-2";
const expiry = "2030-05-27T15:00:00.000Z";
const previousExpiry = "2030-04-27T15:00:00.000Z";
const approved = { id: "payment-1", status: "APPROVED" } as const;
const rejected = { id: "payment-1", status: "REJECTED" } as const;
const pending = { id: "payment-1", status: "PENDING" } as const;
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
let otherTab: VueWrapper | undefined;
let signedIn = true;
let account = profile;
let details: CheckoutOrderDetails;
let orderDetailsUnavailable = false;
let orderExists = false;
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
    return String(input).split("?")[0]?.endsWith(orderPath + suffix) && init?.method === method;
  });
}

function failTabStorageWrite(submissionKey: string) {
  const originalSetItem = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (this === window.sessionStorage && key === submissionKey) {
      throw new DOMException("Tab storage is full", "QuotaExceededError");
    }
    originalSetItem.call(this, key, value);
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

async function reloadCheckout() {
  await router.push("/area-privada");
  await flushPromises();
  page?.unmount();
  page = mount(App, { attachTo: document.body, global: { plugins: [router] } });
  await openCheckout();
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
  window.sessionStorage.clear();
  account = profile;
  signedIn = true;
  orderDetailsUnavailable = false;
  orderExists = false;
  details = { ...order, accessExpiresAt: previousExpiry, latestPayment: null };
  vi.stubGlobal("MercadoPago", class {
    constructor(key: string, options: unknown) { initBrick(key, options); }
    bricks() { return { create: createBrick }; }
  });
  submitPayment.mockReset();
  fetchApi.mockReset().mockImplementation(async (input, init) => {
    const [path = ""] = String(input).split("?");
    if (path.endsWith("/auth/session")) return response(account, signedIn ? 200 : 401);
    if (path.endsWith("/auth/sessions")) return response({ accountId: account.id, sessions: [] });
    if (path.endsWith("/auth/login")) {
      signedIn = true;
      return response(account);
    }
    if (path.endsWith("/checkout/configuration")) return response(config);
    if (path.endsWith(orderPath + "/" + details.id + "/payments")) return submitPayment(init);
    if (path.endsWith(orderPath + "/" + details.id)) {
      if (orderDetailsUnavailable) return response(null, 503);
      return response(details, signedIn ? 200 : 401);
    }
    if (path.endsWith(orderPath + "/latest")) {
      if (orderDetailsUnavailable) return response(null, 503);
      return response(orderExists && account.id === profile.id ? details : null, signedIn ? 200 : 401);
    }
    if (path.endsWith(orderPath)) {
      orderExists = true;
      if (details.status === "PAID") {
        details = { ...order, id: renewalId, accessExpiresAt: details.accessExpiresAt, latestPayment: null };
      }
      return response({ ...order, id: details.id });
    }
    throw new Error("Unexpected request " + path);
  });
  vi.stubGlobal("fetch", fetchApi);
  await router.push("/entrar");
  page = mount(App, { attachTo: document.body, global: { plugins: [router] } });
  await flushPromises();
});

afterEach(() => {
  otherTab?.unmount();
  otherTab = undefined;
  page?.unmount();
  page = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
  details = {
    ...details,
    latestPayment: pending,
    pendingSubmission: { id: new Headers(request?.headers).get("Idempotency-Key"), state: "AT_GATEWAY" },
  };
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

  const id = new Headers(submitPayment.mock.calls[0]?.[0]?.headers).get("Idempotency-Key");
  details = {
    ...details,
    latestPayment: pending,
    pendingSubmission: { id, state: "AT_GATEWAY" },
  };
  submitPayment.mockResolvedValueOnce(response(pending, 201));
  await button("Reenviar pagamento").trigger("click");
  await flushPromises();

  expect(submitPayment).toHaveBeenCalledTimes(2);
  expect(submitPayment.mock.calls[1]?.[0]).toEqual(submitPayment.mock.calls[0]?.[0]);
  expect(page!.text()).toContain("Pagamento em análise");
  expect(page!.findAll("button").map((control) => control.text()))
    .not.toContain("Reenviar pagamento");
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

it("keeps the confirmed approval visible when querying the order fails after a previous refusal", async () => {
  details = { ...details, latestPayment: rejected };
  await openCheckout();
  expect(page!.text()).toContain("Pagamento recusado");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);

  await button("Tentar novamente").trigger("click");
  await flushPromises();
  const newPayment = { ...approved, id: "payment-2" };
  submitPayment.mockImplementationOnce(async () => {
    details = { ...details, status: "PAID", latestPayment: newPayment, accessExpiresAt: expiry };
    orderDetailsUnavailable = true;
    return response(newPayment, 201);
  });
  await callbacks.onSubmit(card);
  await flushPromises();

  expect(page!.text()).toContain("Pagamento aprovado");
  expect(page!.text()).not.toContain("Pagamento recusado");
  expect(page!.get('[role="alert"]').text()).toContain("Não foi possível consultar");
  expect(page!.find("time").exists()).toBe(false);

  orderDetailsUnavailable = false;
  await button("Consultar novamente").trigger("click");
  await flushPromises();

  expect(page!.text()).toContain("Pedido pago");
  expect(page!.get("time").attributes("datetime")).toBe(expiry);
  expect(submitPayment).toHaveBeenCalledTimes(1);
});

it.each([
  { label: "the POST never reached the API", previousPayment: null, localAttempt: false },
  { label: "only legacy storage", previousPayment: null, localAttempt: false, legacyStorage: true },
  { label: "a previous refusal", previousPayment: rejected, localAttempt: false },
  { label: "a pending local attempt", previousPayment: null, localAttempt: true },
])("lets the customer re-enter the card after reload with $label", async ({ previousPayment, localAttempt, legacyStorage }) => {
  details = { ...details, latestPayment: previousPayment };
  await openCheckout();
  if (previousPayment) {
    await button("Tentar novamente").trigger("click");
    await flushPromises();
  }

  let storedDuringSend: string[];
  submitPayment.mockImplementationOnce(async () => {
    storedDuringSend = [...Object.values(window.localStorage), ...Object.values(window.sessionStorage)];
    throw new Error("offline");
  });
  await callbacks.onSubmit(card).catch(() => undefined);
  await flushPromises();

  const request = submitPayment.mock.calls[0]?.[0];
  const originalKey = new Headers(request?.headers).get("Idempotency-Key")!;
  expect(storedDuringSend!.join(" ")).toContain(originalKey);
  for (const field of [card.token, card.payer.identification.number, card.cardNumber]) {
    expect(storedDuringSend!.join(" ")).not.toContain(field);
  }

  const currentPayment = { ...pending, id: "payment-2" };
  if (localAttempt) {
    details = {
      ...details,
      latestPayment: currentPayment,
      pendingSubmission: { id: originalKey, state: "DISPATCHING" },
    };
  }

  if (legacyStorage) window.sessionStorage.clear();
  await reloadCheckout();

  expect(createBrick).toHaveBeenCalledTimes(localAttempt ? 1 : 2);
  expect(page!.text()).toContain("Ainda não foi possível confirmar o envio");
  if (localAttempt) {
    details = { ...details, pendingSubmission: { id: originalKey, state: "LOCAL" } };
    await button("Consultar pedido").trigger("click");
    await flushPromises();
  }

  expect(page!.text()).toContain("Ainda não foi possível confirmar o envio");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  expect(createBrick).toHaveBeenCalledTimes(2);

  const newCard = { ...card, token: "fresh-test-token" };
  details = {
    ...details,
    latestPayment: currentPayment,
    pendingSubmission: { id: originalKey, state: "AT_GATEWAY" },
  };
  submitPayment.mockResolvedValueOnce(response(currentPayment, 201));
  await callbacks.onSubmit(newCard);
  await flushPromises();

  const paymentRequests = fetchApi.mock.calls.filter(([input]) => String(input).includes("/payments?"));
  const [replayUrl] = paymentRequests[1]!;
  expect(new URL(String(replayUrl), window.location.origin).searchParams.get("resumeAfter")).toBe(previousPayment?.id ?? "none");
  const resent = submitPayment.mock.calls[1]?.[0];
  expect(new Headers(resent?.headers).get("Idempotency-Key")).toBe(originalKey);
  expect(JSON.parse(String(resent?.body))).toMatchObject({ token: newCard.token });
  expect(ordersRequested("POST")).toHaveLength(1);
  expect(page!.text()).toContain("Pagamento em análise");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  expect(createBrick).toHaveBeenCalledTimes(2);
  expect(page!.findAll("button").map((control) => control.text()))
    .not.toContain("Reenviar pagamento");
});

it("preserves each tab's submission key after both requests fail before reaching the API", async () => {
  const firstTabStorage = window.sessionStorage;
  const secondTabValues = new Map<string, string>();
  const secondTabStorage: Storage = {
    get length() { return secondTabValues.size; },
    clear() { secondTabValues.clear(); },
    getItem: (key) => secondTabValues.get(key) ?? null,
    key: (index) => [...secondTabValues.keys()][index] ?? null,
    removeItem(key) { secondTabValues.delete(key); },
    setItem(key, value) { secondTabValues.set(key, value); },
  };
  const tabStorage = vi.spyOn(window, "sessionStorage", "get").mockReturnValue(firstTabStorage);
  await openCheckout();
  const submitFromFirstTab = callbacks.onSubmit;

  const tabRouter = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: checkoutPath, name: "checkout", component: CheckoutPage },
      { path: "/area-privada", name: "private-area", component: { template: "<div />" } },
    ],
  });
  const mountOtherTab = async () => {
    await tabRouter.push(checkoutPath);
    otherTab = mount(CheckoutPage, {
      attachTo: document.body,
      props: { accountId: profile.id, resumeOnly: false },
      global: { plugins: [tabRouter] },
    });
    await flushPromises();
  };
  tabStorage.mockReturnValue(secondTabStorage);
  await mountOtherTab();
  const submitFromSecondTab = callbacks.onSubmit;

  submitPayment.mockRejectedValue(new Error("offline before reaching the API"));
  tabStorage.mockReturnValue(firstTabStorage);
  await expect(submitFromFirstTab(card)).rejects.toThrow("sem confirmação");
  tabStorage.mockReturnValue(secondTabStorage);
  await expect(submitFromSecondTab(card)).rejects.toThrow("sem confirmação");

  const keyAt = (index: number) =>
    new Headers(submitPayment.mock.calls[index]?.[0]?.headers).get("Idempotency-Key");
  expect(keyAt(0)).toBeTruthy();
  expect(keyAt(1)).toBeTruthy();
  expect(keyAt(0)).not.toBe(keyAt(1));

  tabStorage.mockReturnValue(firstTabStorage);
  await reloadCheckout();
  expect(page!.text()).toContain("Informe os dados do cartão novamente");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  await expect(callbacks.onSubmit(card)).rejects.toThrow("sem confirmação");

  tabStorage.mockReturnValue(secondTabStorage);
  otherTab?.unmount();
  await mountOtherTab();
  expect(otherTab!.text()).toContain("Informe os dados do cartão novamente");
  expect(otherTab!.get("time").attributes("datetime")).toBe(previousExpiry);
  await expect(callbacks.onSubmit(card)).rejects.toThrow("sem confirmação");

  expect(submitPayment).toHaveBeenCalledTimes(4);
  expect(keyAt(2)).toBe(keyAt(0));
  expect(keyAt(3)).toBe(keyAt(1));
  expect(ordersRequested("POST")).toHaveLength(1);
});

it("keeps the order consultable without posting a new payment when tab storage cannot save it", async () => {
  await openCheckout();
  const storageKey = "radar.checkout.order." + profile.id;
  const submissionKey = storageKey + ".submission." + order.id;
  const write = failTabStorageWrite(submissionKey);
  const sharedSubmission = JSON.stringify({ id: crypto.randomUUID() });
  window.localStorage.setItem(submissionKey, sharedSubmission);

  submitPayment.mockRejectedValue(new Error("offline before reaching the API"));
  await callbacks.onSubmit(card).catch(() => undefined);
  await flushPromises();

  expect(submitPayment).not.toHaveBeenCalled();
  expect(window.localStorage.getItem(storageKey)).toBe(order.id);
  expect(window.localStorage.getItem(submissionKey)).toBe(sharedSubmission);
  expect(page!.get('[role="alert"]').text()).toContain("Permita o armazenamento do navegador");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);

  const orderSuffix = "/" + order.id;
  const consultationCount = ordersRequested("GET", orderSuffix).length;
  await button("Consultar pedido").trigger("click");
  await flushPromises();
  expect(ordersRequested("GET", orderSuffix)).toHaveLength(consultationCount + 1);

  write.mockRestore();
  await expect(callbacks.onSubmit(card)).rejects.toThrow("sem confirmação");
  expect(submitPayment).toHaveBeenCalledTimes(1);
  const key = new Headers(submitPayment.mock.calls[0]?.[0]?.headers).get("Idempotency-Key");
  expect(window.sessionStorage.getItem(submissionKey)).toContain(key);
});

it("reuses the server's local submission when tab storage cannot save it", async () => {
  const id = crypto.randomUUID();
  details = { ...details, latestPayment: pending, pendingSubmission: { id, state: "LOCAL" } };
  const submissionKey = "radar.checkout.order." + profile.id + ".submission." + order.id;
  failTabStorageWrite(submissionKey);
  await openCheckout();
  expect(page!.text()).toContain("Informe os dados do cartão novamente");

  submitPayment.mockImplementationOnce(async () => {
    details = { ...details, pendingSubmission: { id, state: "AT_GATEWAY" } };
    return response(pending, 201);
  });
  await callbacks.onSubmit(card);
  await flushPromises();

  expect(submitPayment).toHaveBeenCalledTimes(1);
  expect(new Headers(submitPayment.mock.calls[0]?.[0]?.headers).get("Idempotency-Key")).toBe(id);
  expect(window.localStorage.getItem(submissionKey)).toBeNull();
  expect(page!.text()).toContain("Pagamento em análise");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
});

it("shows a confirmed refusal and allows a fresh attempt when refreshing a local replay fails", async () => {
  await openCheckout();
  submitPayment.mockRejectedValueOnce(new Error("offline"));
  await expect(callbacks.onSubmit(card)).rejects.toThrow("sem confirmação");
  const keyAt = (index: number) =>
    new Headers(submitPayment.mock.calls[index]?.[0]?.headers).get("Idempotency-Key");
  const originalKey = keyAt(0);
  details = {
    ...details,
    latestPayment: pending,
    pendingSubmission: { id: originalKey, state: "LOCAL" },
  };

  await reloadCheckout();
  expect(page!.text()).toContain("Informe os dados do cartão novamente");
  submitPayment.mockImplementationOnce(async () => {
    details = { ...details, latestPayment: rejected, pendingSubmission: undefined };
    orderDetailsUnavailable = true;
    return response(rejected, 201);
  });
  await callbacks.onSubmit({ ...card, token: "fresh-test-token" });
  await flushPromises();

  expect(keyAt(1)).toBe(originalKey);
  expect(page!.text()).toContain("Pagamento recusado");
  expect(page!.text()).not.toContain("Ainda não foi possível confirmar o envio");
  expect(page!.get('[role="alert"]').text()).toContain("Não foi possível consultar");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  await button("Tentar novamente").trigger("click");
  await flushPromises();

  const nextPayment = { ...pending, id: "payment-2" };
  submitPayment.mockImplementationOnce(async (request) => {
    const id = new Headers(request?.headers).get("Idempotency-Key");
    expect(id).toBeTruthy();
    expect(id).not.toBe(originalKey);
    details = { ...details, latestPayment: nextPayment, pendingSubmission: { id, state: "AT_GATEWAY" } };
    orderDetailsUnavailable = false;
    return response(nextPayment, 201);
  });
  await callbacks.onSubmit(card);
  await flushPromises();

  expect(submitPayment).toHaveBeenCalledTimes(3);
  const paymentRequests = fetchApi.mock.calls.filter(([input]) => String(input).includes("/payments?"));
  expect(new URL(String(paymentRequests[2]![0]), window.location.origin).searchParams.get("resumeAfter")).toBe(rejected.id);
  expect(page!.text()).toContain("Pagamento em análise");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
});

it("recovers a local payment in a new tab after shared metadata was overwritten and cleared", async () => {
  await openCheckout();
  const submitFromFirstTab = callbacks.onSubmit;
  const tabRouter = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: checkoutPath, name: "checkout", component: CheckoutPage },
      { path: "/area-privada", name: "private-area", component: { template: "<div />" } },
    ],
  });
  await tabRouter.push(checkoutPath);
  otherTab = mount(CheckoutPage, {
    attachTo: document.body,
    props: { accountId: profile.id, resumeOnly: false },
    global: { plugins: [tabRouter] },
  });
  await flushPromises();
  expect(createBrick).toHaveBeenCalledTimes(2);

  const storageKey = "radar.checkout.order." + profile.id + ".submission." + order.id;
  const registeredSubmissions = new Set<string>();
  const submissionId = (request?: RequestInit) =>
    new Headers(request?.headers).get("Idempotency-Key")!;
  submitPayment.mockImplementationOnce(async (request) => {
    const id = submissionId(request);
    registeredSubmissions.add(id);
    details = { ...details, latestPayment: pending, pendingSubmission: { id, state: "DISPATCHING" } };
    throw new Error("offline");
  });
  await submitFromFirstTab(card).catch(() => undefined);
  await flushPromises();
  const originalKey = submissionId(submitPayment.mock.calls[0]?.[0]);
  expect(window.localStorage.getItem(storageKey)).toContain(originalKey);

  submitPayment.mockImplementationOnce(async (request) => {
    const id = submissionId(request);
    expect(id).not.toBe(originalKey);
    expect(window.localStorage.getItem(storageKey)).toContain(id);
    return response(null, 409);
  });
  await callbacks.onSubmit(card);
  await flushPromises();
  expect(window.localStorage.getItem(storageKey)).toBeNull();
  expect(createBrick).toHaveBeenCalledTimes(2);

  details = { ...details, pendingSubmission: { id: originalKey, state: "LOCAL" } };
  window.sessionStorage.clear();
  await reloadCheckout();

  expect(page!.text()).toContain("Informe os dados do cartão novamente");
  expect(createBrick).toHaveBeenCalledTimes(3);
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);

  submitPayment.mockImplementationOnce(async (request) => {
    const id = submissionId(request);
    registeredSubmissions.add(id);
    details = { ...details, pendingSubmission: { id, state: "AT_GATEWAY" } };
    return response(pending, 201);
  });
  await callbacks.onSubmit({ ...card, token: "fresh-test-token" });
  await flushPromises();

  expect(submitPayment).toHaveBeenCalledTimes(3);
  expect(submissionId(submitPayment.mock.calls[2]?.[0])).toBe(originalKey);
  expect([...registeredSubmissions]).toEqual([originalKey]);
  expect(ordersRequested("POST")).toHaveLength(1);
  expect(page!.text()).toContain("Pagamento em análise");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  expect(page!.findAll("button").map((control) => control.text())).not.toContain("Reenviar pagamento");
  expect(createBrick).toHaveBeenCalledTimes(3);
});

it("consults a conflicting replay without discarding another tab's submission", async () => {
  await openCheckout();
  submitPayment.mockRejectedValueOnce(new Error("offline"));
  await callbacks.onSubmit(card).catch(() => undefined);
  await reloadCheckout();

  expect(createBrick).toHaveBeenCalledTimes(2);
  details = { ...details, latestPayment: rejected };
  const storageKey = "radar.checkout.order." + profile.id + ".submission." + order.id;
  const otherSubmission = JSON.stringify({ id: crypto.randomUUID(), previousPaymentId: rejected.id });
  window.localStorage.setItem(storageKey, otherSubmission);
  submitPayment.mockResolvedValueOnce(response(null, 409));
  await callbacks.onSubmit({ ...card, token: "fresh-test-token" });
  await flushPromises();

  expect(page!.text()).toContain("Pagamento recusado");
  expect(button("Tentar novamente").exists()).toBe(true);
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  expect(window.localStorage.getItem(storageKey)).toBe(otherSubmission);
  expect(ordersRequested("POST")).toHaveLength(1);
});

it("resumes the same order on reload and after sign-in, including payment confirmed while away", async () => {
  await openCheckout();
  await router.push("/area-privada");
  await flushPromises();
  details = {
    ...details,
    latestPayment: pending,
    pendingSubmission: { id: crypto.randomUUID(), state: "AT_GATEWAY" },
  };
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

  details = { ...order, status: "PAID", latestPayment: approved, accessExpiresAt: expiry };
  await signIn();

  expect(page!.text()).toContain("Pedido pago");
  expect(page!.get("time").attributes("datetime")).toBe(expiry);
  expect(ordersRequested("POST")).toHaveLength(1);
  expect(ordersRequested("GET", "/" + order.id)).toHaveLength(3);
  expect(createBrick).toHaveBeenCalledTimes(1);
  expect(ordersRequested("GET", "/latest")).toHaveLength(2);

  await router.push("/entrar?checkout=retomar");
  account = { ...profile, id: "other-account" };
  await signIn();
  expect(page!.text()).not.toContain("Pedido pago");
  expect(button("Iniciar checkout").exists()).toBe(true);
  expect(ordersRequested("POST")).toHaveLength(1);
  expect(ordersRequested("GET", "/" + order.id)).toHaveLength(3);
});

it.each([
  { returnPath: "sign-in", expiredSession: true },
  { returnPath: "the private area", expiredSession: false },
])("recovers the approval after reopening the tab from $returnPath without local order storage", async ({ expiredSession }) => {
  const orderKey = "radar.checkout.order." + profile.id;
  const originalSetItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (this === window.localStorage) throw new DOMException("Storage is full", "QuotaExceededError");
    originalSetItem.call(this, key, value);
  });
  await openCheckout();
  expect(window.localStorage.getItem(orderKey)).toBeNull();

  submitPayment.mockImplementationOnce(async (init) => {
    details = {
      ...details,
      latestPayment: pending,
      pendingSubmission: { id: new Headers(init?.headers).get("Idempotency-Key"), state: "AT_GATEWAY" },
    };
    return response(pending, 201);
  });
  await callbacks.onSubmit(card);
  await flushPromises();
  expect(page!.text()).toContain("Pagamento em análise");

  page?.unmount();
  window.sessionStorage.clear();
  await router.push("/entrar");
  details = { ...order, status: "PAID", latestPayment: approved, accessExpiresAt: expiry };
  signedIn = !expiredSession;
  page = mount(App, { attachTo: document.body, global: { plugins: [router] } });

  if (expiredSession) {
    await router.push(checkoutPath);
    await flushPromises();
    await signIn();
  } else {
    await openCheckout();
  }

  expect(page!.text()).toContain("Pedido pago");
  expect(page!.get("time").attributes("datetime")).toBe(expiry);
  expect(ordersRequested("POST")).toHaveLength(1);
  expect(ordersRequested("GET", "/latest").at(-1)?.[1]?.credentials).toBe("include");
  expect(submitPayment).toHaveBeenCalledTimes(1);

  await button("Fazer nova renovação").trigger("click");
  await flushPromises();

  expect(ordersRequested("POST")).toHaveLength(2);
  expect(ordersRequested("GET", "/" + renewalId)).toHaveLength(1);
  expect(createBrick).toHaveBeenCalledTimes(2);
  expect(submitPayment).toHaveBeenCalledTimes(1);
});

it("recovers the paid renewal when local storage still points to the previous paid order", async () => {
  const orderKey = "radar.checkout.order." + profile.id;
  const previousOrder = {
    ...order,
    status: "PAID",
    latestPayment: approved,
    accessExpiresAt: previousExpiry,
  } as const;
  details = previousOrder;
  orderExists = true;
  window.localStorage.setItem(orderKey, order.id);
  const fetchCheckout = fetchApi.getMockImplementation()!;
  fetchApi.mockImplementation((input, init) => {
    if (String(input).endsWith(orderPath + "/" + order.id)) {
      return Promise.resolve(response({ ...previousOrder, accessExpiresAt: details.accessExpiresAt }, signedIn ? 200 : 401));
    }
    return fetchCheckout(input, init);
  });
  const originalSetItem = Storage.prototype.setItem;
  const originalRemoveItem = Storage.prototype.removeItem;
  const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (this === window.localStorage && key === orderKey) {
      throw new DOMException("Storage is full", "QuotaExceededError");
    }
    originalSetItem.call(this, key, value);
  });
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, key) {
    if (this === window.localStorage && key === orderKey) {
      throw new DOMException("Storage is unavailable", "SecurityError");
    }
    originalRemoveItem.call(this, key);
  });

  await openCheckout();
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  await button("Fazer nova renovação").trigger("click");
  await flushPromises();
  expect(window.localStorage.getItem(orderKey)).toBe(order.id);
  expect(ordersRequested("POST")).toHaveLength(1);

  const renewalPayment = { id: "payment-2", status: "PENDING" } as const;
  submitPayment.mockImplementationOnce(async (init) => {
    details = {
      ...details,
      latestPayment: renewalPayment,
      pendingSubmission: { id: new Headers(init?.headers).get("Idempotency-Key"), state: "AT_GATEWAY" },
    };
    return response(renewalPayment, 201);
  });
  await callbacks.onSubmit(card);
  await flushPromises();
  expect(page!.text()).toContain("Pagamento em análise");
  expect(ordersRequested("POST", "/" + renewalId + "/payments")).toHaveLength(1);

  page?.unmount();
  window.sessionStorage.clear();
  setItem.mockClear();
  await router.push("/entrar");
  details = {
    ...order,
    id: renewalId,
    status: "PAID",
    latestPayment: { ...renewalPayment, status: "APPROVED" },
    accessExpiresAt: expiry,
  };
  page = mount(App, { attachTo: document.body, global: { plugins: [router] } });
  await openCheckout();

  expect(page!.text()).toContain("Pedido pago");
  expect(page!.get("time").attributes("datetime")).toBe(expiry);
  expect(setItem).toHaveBeenCalledWith(orderKey, renewalId);
  expect(ordersRequested("POST")).toHaveLength(1);
  expect(ordersRequested("POST", "/" + renewalId + "/payments")).toHaveLength(1);
  expect(createBrick).toHaveBeenCalledTimes(1);
});

it("preserves a newer shared order pointer while confirming the previous paid order", async () => {
  const orderKey = "radar.checkout.order." + profile.id;
  const previousOrder = {
    ...order,
    status: "PAID",
    latestPayment: approved,
    accessExpiresAt: previousExpiry,
  } as const;
  details = previousOrder;
  orderExists = true;
  window.localStorage.setItem(orderKey, order.id);
  let finish!: (result: Response) => void;
  const fetchCheckout = fetchApi.getMockImplementation()!;
  fetchApi.mockImplementation((input, init) => {
    if (String(input).endsWith(orderPath + "/latest")) {
      return new Promise((resolve) => { finish = resolve; });
    }
    return fetchCheckout(input, init);
  });

  await openCheckout();
  expect(ordersRequested("GET", "/latest")).toHaveLength(1);

  // Another tab starts the next renewal while the first tab's response is in flight.
  window.localStorage.setItem(orderKey, renewalId);
  finish(response(previousOrder));
  await flushPromises();

  expect(window.localStorage.getItem(orderKey)).toBe(renewalId);
  expect(page!.text()).toContain("Pedido pago");
  expect(ordersRequested("POST")).toHaveLength(0);
});

it.each(["503", "network"])("keeps the last paid confirmation when the latest lookup fails with %s", async (failure) => {
  const orderKey = "radar.checkout.order." + profile.id;
  details = { ...order, status: "PAID", latestPayment: approved, accessExpiresAt: previousExpiry };
  orderExists = true;
  window.localStorage.setItem(orderKey, order.id);
  let latestUnavailable = true;
  const fetchCheckout = fetchApi.getMockImplementation()!;
  fetchApi.mockImplementation(async (input, init) => {
    if (latestUnavailable && String(input).endsWith(orderPath + "/latest")) {
      if (failure === "network") throw new TypeError("Network unavailable");
      return response(null, 503);
    }
    return fetchCheckout(input, init);
  });

  await openCheckout();

  expect(page!.text()).toContain("Pedido pago");
  expect(page!.get("time").attributes("datetime")).toBe(previousExpiry);
  expect(page!.get('[role="alert"]').text()).toBe("Não foi possível consultar a situação do pedido.");
  expect(page!.findAll("button").map((control) => control.text())).toEqual(["Consultar novamente"]);
  expect(ordersRequested("POST")).toHaveLength(0);

  latestUnavailable = false;
  details = { ...details, accessExpiresAt: expiry };
  await button("Consultar novamente").trigger("click");
  await flushPromises();

  expect(page!.text()).toContain("Pedido pago");
  expect(page!.get("time").attributes("datetime")).toBe(expiry);
  expect(page!.find('[role="alert"]').exists()).toBe(false);
  expect(button("Fazer nova renovação").exists()).toBe(true);
  expect(ordersRequested("GET", "/latest")).toHaveLength(2);
  expect(ordersRequested("POST")).toHaveLength(0);
});

it.each([
  { failure: "expired session", destination: "/entrar" },
  { failure: "changed account", destination: "/area-privada" },
])("keeps the paid order private after a latest lookup with $failure", async ({ failure, destination }) => {
  details = { ...order, status: "PAID", latestPayment: approved, accessExpiresAt: previousExpiry };
  orderExists = true;
  window.localStorage.setItem("radar.checkout.order." + profile.id, order.id);
  const fetchCheckout = fetchApi.getMockImplementation()!;
  fetchApi.mockImplementation(async (input, init) => {
    if (String(input).endsWith(orderPath + "/latest")) {
      if (failure === "expired session") {
        signedIn = false;
        return response(null, 401);
      }
      account = { ...profile, id: "other-account" };
      return response(null, 503);
    }
    return fetchCheckout(input, init);
  });

  await router.push("/area-privada");
  await flushPromises();
  await router.push(checkoutPath);
  await flushPromises();

  expect(ordersRequested("GET", "/" + order.id)).toHaveLength(1);
  expect(ordersRequested("GET", "/latest")).toHaveLength(1);
  expect(router.currentRoute.value.path).toBe(destination);
  expect(page!.text()).not.toContain("Pedido pago");
  expect(page!.find("time").exists()).toBe(false);
  expect(ordersRequested("POST")).toHaveLength(0);
});

it("reports a latest lookup failure when there is no confirmed order to retain", async () => {
  orderDetailsUnavailable = true;

  await openCheckout();

  expect(page!.get('[role="alert"]').text()).toBe("Não foi possível carregar o pedido.");
  expect(button("Consultar novamente").exists()).toBe(true);
  expect(page!.find("time").exists()).toBe(false);
  expect(ordersRequested("POST")).toHaveLength(0);
});
