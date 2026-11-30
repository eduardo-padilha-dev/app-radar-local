import { computed, onMounted, onScopeDispose, ref, shallowRef } from "vue";
import { useRouter } from "vue-router";
import { HttpError } from "../../shared/http/client";
import { getSession } from "../auth/session.service";
import {
  getCheckoutConfiguration,
  getCheckoutOrder,
  startCheckoutOrder,
  submitCheckoutPayment,
  type CheckoutOrderDetails,
  type CheckoutPaymentInput,
} from "./checkout.service";

interface SubmissionMetadata {
  id: string;
  previousPaymentId?: string;
  paymentId?: string;
}

interface Submission {
  id: string;
  payment: CheckoutPaymentInput;
}

type PaymentFailure = "unconfirmed" | "invalid" | "unavailable";

export function useCheckout(accountId: string, resumeOnly: boolean) {
  const router = useRouter();
  const storageKey = "radar.checkout.order." + accountId;
  let orderId = readStorage(storageKey);
  let submission = orderId ? readSubmission(submissionKey(orderId)) : undefined;
  const replay = shallowRef<Submission>();
  let active = true;

  const order = shallowRef<CheckoutOrderDetails>();
  const loading = ref(false);
  const checkingSession = ref(false);
  const sessionUnavailable = ref(false);
  const sending = ref(false);
  const orderFailure = ref(false);
  const paymentFailure = ref<PaymentFailure | undefined>(submission ? "unconfirmed" : undefined);
  const retryingDecline = ref(false);

  const busy = computed(() => loading.value || sending.value || checkingSession.value);
  const canResend = computed(() => !!replay.value);
  const showForm = computed(() => {
    const current = order.value;
    return (
      current?.status === "OPEN" &&
      !orderFailure.value &&
      !sessionUnavailable.value &&
      paymentFailure.value !== "unconfirmed" &&
      (!current.latestPayment ||
        (current.latestPayment.status === "REJECTED" && retryingDecline.value))
    );
  });

  function isActive() {
    return active && router.currentRoute.value.name === "checkout";
  }

  function saveOrder(id: string | undefined) {
    orderId = id;
    writeStorage(storageKey, id);
  }

  function submissionKey(id: string) {
    return storageKey + ".submission." + id;
  }

  function saveSubmission(metadata: SubmissionMetadata) {
    submission = metadata;
    if (orderId) writeStorage(submissionKey(orderId), JSON.stringify(metadata));
  }

  function clearSubmission() {
    if (submission && orderId) writeStorage(submissionKey(orderId), undefined);
    submission = undefined;
    replay.value = undefined;
    paymentFailure.value = undefined;
  }

  async function leaveCheckout(needsLogin: boolean) {
    if (!isActive()) return;
    active = false;
    order.value = undefined;
    replay.value = undefined;
    await router.replace(needsLogin
      ? { name: "login", query: { checkout: "retomar" } }
      : { name: "private-area" });
  }

  async function handleUnauthorized(error: unknown) {
    if (!(error instanceof HttpError) || error.statusCode !== 401) return false;
    await leaveCheckout(true);
    return true;
  }

  async function verifyAccount() {
    const current = await getSession();
    if (current.id !== accountId || current.role !== "DEVELOPER") {
      await leaveCheckout(false);
    }
    return isActive();
  }

  async function refreshOrder(id: string) {
    const current = await getCheckoutOrder(id);
    if (!isActive()) return;
    if (current.latestPayment?.id !== order.value?.latestPayment?.id) {
      retryingDecline.value = false;
    }
    order.value = current;
    const payment = current.latestPayment;
    if (current.status === "PAID") {
      clearSubmission();
    } else if (
      submission && payment && payment.id !== submission.previousPaymentId &&
      (!submission.paymentId || payment.id === submission.paymentId)
    ) {
      if (payment.status === "REJECTED") clearSubmission();
      else if (!submission.paymentId) saveSubmission({ ...submission, paymentId: payment.id });
    }
  }

  async function loadOrder(startNew: boolean) {
    if (!isActive() || busy.value) return;
    loading.value = true;
    orderFailure.value = false;
    try {
      if (startNew) {
        if (!await verifyAccount()) return;
        const started = await startCheckoutOrder();
        if (!isActive() || !await verifyAccount()) return;
        if (started.id !== orderId) {
          order.value = undefined;
          submission = readSubmission(submissionKey(started.id));
          replay.value = undefined;
          paymentFailure.value = submission ? "unconfirmed" : undefined;
          retryingDecline.value = false;
        }
        saveOrder(started.id);
      }
      if (orderId) await refreshOrder(orderId);
    } catch (error) {
      if (!isActive() || await handleUnauthorized(error)) return;
      if (error instanceof HttpError && error.statusCode === 404 && !startNew) {
        order.value = undefined;
        clearSubmission();
        saveOrder(undefined);
      } else {
        orderFailure.value = true;
      }
    } finally {
      loading.value = false;
    }
  }

  async function checkSession() {
    if (!isActive() || busy.value) return;
    checkingSession.value = true;
    try {
      if (!await verifyAccount()) return;
      sessionUnavailable.value = false;
    } catch (error) {
      if (isActive() && !await handleUnauthorized(error)) sessionUnavailable.value = true;
      return;
    } finally {
      checkingSession.value = false;
    }
    if (orderId) await loadOrder(false);
  }

  async function configuration() {
    try {
      const result = await getCheckoutConfiguration();
      if (!isActive() || !await verifyAccount()) throw new Error("Sessão alterada.");
      return result;
    } catch (error) {
      await handleUnauthorized(error);
      throw error;
    }
  }

  function retryDeclinedPayment() {
    if (submission || busy.value || orderFailure.value || sessionUnavailable.value) return;
    retryingDecline.value = true;
  }

  async function send(id: string, request: Submission) {
    sending.value = true;
    if (!replay.value) paymentFailure.value = undefined;
    try {
      await sendPayment(id, request);
      if (!isActive()) return;
      try {
        await refreshOrder(id);
      } catch (error) {
        if (isActive() && !await handleUnauthorized(error)) orderFailure.value = true;
      }
    } finally {
      sending.value = false;
    }
  }

  async function sendPayment(id: string, request: Submission) {
    try {
      const payment = await submitCheckoutPayment(id, request.id, request.payment);
      if (!isActive()) return;
      if (payment.status === "PENDING" && submission) {
        saveSubmission({ ...submission, paymentId: payment.id });
        paymentFailure.value = "unconfirmed";
      } else {
        clearSubmission();
      }
      retryingDecline.value = false;
      if (order.value) order.value = { ...order.value, latestPayment: payment };
    } catch (error) {
      if (!isActive()) return;
      const statusCode = error instanceof HttpError ? error.statusCode : undefined;
      if (!replay.value && statusCode && [400, 401, 403, 404, 409].includes(statusCode)) {
        clearSubmission();
        if (await handleUnauthorized(error)) return;
        if (statusCode === 400) {
          paymentFailure.value = "invalid";
          throw new Error("Dados de pagamento inválidos.");
        }
        paymentFailure.value = "unavailable";
        return;
      }
      if (await handleUnauthorized(error)) return;
      replay.value = request;
      paymentFailure.value = "unconfirmed";
      throw new Error("Envio de pagamento sem confirmação.");
    }
  }

  async function submitPayment(payment: CheckoutPaymentInput) {
    if (submission || !isActive() || busy.value || !showForm.value || !order.value) return;
    const id = crypto.randomUUID();
    // Only tracking identifiers survive a reload. The replay payload stays in memory.
    saveSubmission({ id, previousPaymentId: order.value.latestPayment?.id });
    await send(order.value.id, { id, payment });
  }

  async function resendPayment() {
    if (!isActive() || busy.value || sessionUnavailable.value || !orderId || !replay.value) return;
    await send(orderId, replay.value).catch(() => undefined);
  }

  onMounted(() => {
    void loadOrder(!orderId && !resumeOnly);
    window.addEventListener("focus", checkSession);
  });
  onScopeDispose(() => {
    active = false;
    replay.value = undefined;
    window.removeEventListener("focus", checkSession);
  });

  return {
    order, busy, loading, sending, orderFailure, paymentFailure, showForm, canResend,
    sessionUnavailable, checkSession, configuration, submitPayment, resendPayment, retryDeclinedPayment,
    startOrder: () => loadOrder(true),
    consultOrder: () => loadOrder(false),
    retryLoading: () => loadOrder(!orderId),
  };
}

function readStorage(key: string) {
  try {
    return window.localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function readSubmission(key: string): SubmissionMetadata | undefined {
  try {
    const stored = readStorage(key);
    if (!stored) return undefined;
    const { id, previousPaymentId, paymentId } = JSON.parse(stored);
    if (typeof id !== "string") return undefined;
    return {
      id,
      previousPaymentId: typeof previousPaymentId === "string" ? previousPaymentId : undefined,
      paymentId: typeof paymentId === "string" ? paymentId : undefined,
    };
  } catch {
    return undefined;
  }
}

function writeStorage(key: string, value: string | undefined) {
  try {
    if (value === undefined) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Checkout remains usable when browser storage is blocked.
  }
}
