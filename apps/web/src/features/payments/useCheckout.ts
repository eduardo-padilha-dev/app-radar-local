import { computed, onMounted, onScopeDispose, ref, shallowRef } from "vue";
import { useRouter } from "vue-router";
import { HttpError, HttpTransportError } from "../../shared/http/client";
import { getSession } from "../auth/session.service";
import {
  getCheckoutConfiguration,
  getCheckoutOrder,
  getLatestCheckoutOrder,
  startCheckoutOrder,
  submitCheckoutPayment,
  type CheckoutOrderDetails,
  type CheckoutPaymentInput,
} from "./checkout.service";

interface SubmissionMetadata {
  id: string;
  previousPaymentId?: string;
}

type PaymentFailure = "unconfirmed" | "invalid" | "unavailable" | "storage-unavailable";
type OrderFailure = "unavailable" | "after-confirmed-decline";
type LoadIntent = "initialize" | "consult" | "start";
type StorageArea = "localStorage" | "sessionStorage";

export function useCheckout(accountId: string, resumeOnly: boolean) {
  const router = useRouter();
  const storageKey = "radar.checkout.order." + accountId;
  let orderId = readStorage(storageKey);
  const submission = shallowRef(orderId ? readSavedSubmission(orderId) : undefined);
  const replay = shallowRef<CheckoutPaymentInput>();
  let active = true;

  const order = shallowRef<CheckoutOrderDetails>();
  const loading = ref(false);
  const checkingSession = ref(false);
  const sessionUnavailable = ref(false);
  const sending = ref(false);
  const orderFailure = ref<OrderFailure>();
  const paymentFailure = ref<PaymentFailure | undefined>(submission.value ? "unconfirmed" : undefined);
  const retryingDecline = ref(false);

  const busy = computed(() => loading.value || sending.value || checkingSession.value);
  const canPay = computed(() =>
    order.value?.status === "OPEN" &&
    orderFailure.value !== "unavailable" &&
    !sessionUnavailable.value,
  );
  const canRetryDecline = computed(() =>
    canPay.value && !submission.value && !order.value?.pendingSubmission &&
    order.value?.latestPayment?.status === "REJECTED",
  );
  const canRecover = computed(() => {
    const current = order.value;
    const saved = submission.value;
    if (!current || !saved || !canPay.value) return false;
    const pending = current.pendingSubmission;
    if (pending) return pending.id === saved.id && pending.state === "LOCAL";
    return current.latestPayment?.id === saved.previousPaymentId;
  });
  const canResend = computed(() => canRecover.value && !!replay.value);
  const showForm = computed(() => {
    if (!canPay.value) return false;
    if (submission.value) return canRecover.value && !replay.value;
    const payment = order.value?.latestPayment;
    return !payment || (canRetryDecline.value && retryingDecline.value);
  });

  function isActive() {
    return active && router.currentRoute.value.name === "checkout";
  }

  function selectOrder(id: string) {
    if (id !== orderId) {
      order.value = undefined;
      submission.value = readSavedSubmission(id);
      replay.value = undefined;
      paymentFailure.value = submission.value ? "unconfirmed" : undefined;
      retryingDecline.value = false;
    }
    orderId = id;
  }

  function submissionKey(id: string) {
    return storageKey + ".submission." + id;
  }

  function readSavedSubmission(id: string) {
    const key = submissionKey(id);
    // Prefer the original tab's submission over the shared fallback.
    return readSubmission(key, "sessionStorage") ?? readSubmission(key, "localStorage");
  }

  function persistSubmission(id: string, metadata: SubmissionMetadata) {
    const key = submissionKey(id);
    const stored = JSON.stringify(metadata);
    if (!writeStorage(key, stored, "sessionStorage")) return false;
    writeStorage(key, stored);
    return true;
  }

  function clearSubmission() {
    if (submission.value && orderId) {
      const key = submissionKey(orderId);
      for (const area of ["sessionStorage", "localStorage"] as const) {
        if (readSubmission(key, area)?.id === submission.value.id) writeStorage(key, undefined, area);
      }
    }
    submission.value = undefined;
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
    if (isActive()) applyOrderDetails(current);
  }

  function applyOrderDetails(current: CheckoutOrderDetails) {
    if (current.latestPayment?.id !== order.value?.latestPayment?.id) {
      retryingDecline.value = false;
    }
    order.value = current;
    const saved = submission.value;
    const pending = current.pendingSubmission;
    if (pending?.state === "LOCAL" && pending.id && pending.id !== saved?.id) {
      replay.value = undefined;
      const metadata = { id: pending.id };
      submission.value = metadata;
      persistSubmission(current.id, metadata);
      paymentFailure.value = "unconfirmed";
    } else if (
      current.status === "PAID" ||
      (saved && current.latestPayment?.id !== saved.previousPaymentId && pending?.id !== saved.id)
    ) {
      clearSubmission();
    } else if (pending?.state === "AT_GATEWAY") {
      replay.value = undefined;
    }
  }

  async function loadOrder(intent: LoadIntent) {
    if (!isActive() || busy.value) return;
    loading.value = true;
    orderFailure.value = undefined;
    try {
      if (intent !== "start") {
        let savedOrder: CheckoutOrderDetails | undefined;
        if (orderId) {
          try {
            savedOrder = await getCheckoutOrder(orderId);
            if (!isActive()) return;
            if (savedOrder.status === "OPEN") {
              applyOrderDetails(savedOrder);
              return;
            }
          } catch (error) {
            if (!(error instanceof HttpError) || error.statusCode !== 404) throw error;
            if (!isActive()) return;
            order.value = undefined;
            clearSubmission();
            if (readStorage(storageKey) === orderId) writeStorage(storageKey, undefined);
            orderId = undefined;
          }
        }

        // A paid order saved in this browser may precede a later renewal.
        const storedOrderId = readStorage(storageKey);
        let latest: CheckoutOrderDetails | null;
        try {
          latest = await getLatestCheckoutOrder();
        } catch (error) {
          const temporaryFailure = error instanceof HttpTransportError ||
            (error instanceof HttpError && error.statusCode >= 500);
          if (savedOrder && temporaryFailure && isActive() && await verifyAccount()) {
            applyOrderDetails(savedOrder);
          }
          throw error;
        }
        if (!isActive() || !await verifyAccount()) return;
        const current = latest ?? savedOrder;
        if (current) {
          selectOrder(current.id);
          if (readStorage(storageKey) === storedOrderId) writeStorage(storageKey, current.id);
          applyOrderDetails(current);
          return;
        }
        if (intent === "consult" || resumeOnly) return;
      }

      if (!await verifyAccount()) return;
      const started = await startCheckoutOrder();
      if (!isActive() || !await verifyAccount()) return;
      selectOrder(started.id);
      writeStorage(storageKey, started.id);
      await refreshOrder(started.id);
    } catch (error) {
      if (isActive() && !await handleUnauthorized(error)) orderFailure.value = "unavailable";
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
    if (orderId) await loadOrder("consult");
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
    if (busy.value || !canRetryDecline.value) return;
    retryingDecline.value = true;
  }

  async function send(
    id: string,
    metadata: SubmissionMetadata,
    payment: CheckoutPaymentInput,
    recovering: boolean,
  ) {
    sending.value = true;
    paymentFailure.value = undefined;
    orderFailure.value = undefined;
    try {
      const status = await sendPayment(id, metadata, payment, recovering);
      if (!isActive()) return;
      try {
        await refreshOrder(id);
      } catch (error) {
        if (isActive() && !await handleUnauthorized(error)) {
          const temporaryFailure = !(error instanceof HttpError) || error.statusCode >= 500;
          orderFailure.value =
            status === "REJECTED" && temporaryFailure ? "after-confirmed-decline" : "unavailable";
        }
      }
    } finally {
      sending.value = false;
    }
  }

  async function sendPayment(
    id: string,
    metadata: SubmissionMetadata,
    payment: CheckoutPaymentInput,
    recovering: boolean,
  ) {
    try {
      const result = await submitCheckoutPayment(id, metadata.id, payment, metadata.previousPaymentId);
      if (!isActive()) return;
      replay.value = undefined;
      if (result.status === "PENDING") paymentFailure.value = "unconfirmed";
      else clearSubmission();
      if (result.status !== "PENDING" && order.value) {
        order.value = { ...order.value, latestPayment: result, pendingSubmission: undefined };
      }
      retryingDecline.value = false;
      return result.status;
    } catch (error) {
      if (!isActive() || await handleUnauthorized(error)) return;
      const statusCode = error instanceof HttpError ? error.statusCode : undefined;
      if (statusCode === 409) {
        clearSubmission();
        retryingDecline.value = false;
        return;
      }
      if (statusCode && [400, 403, 404].includes(statusCode)) {
        replay.value = undefined;
        if (!recovering) clearSubmission();
        if (statusCode === 400) {
          paymentFailure.value = "invalid";
          throw new Error("Dados de pagamento inválidos.");
        }
        paymentFailure.value = "unavailable";
        return;
      }
      replay.value = payment;
      paymentFailure.value = "unconfirmed";
      throw new Error("Envio de pagamento sem confirmação.");
    }
  }

  async function submitPayment(payment: CheckoutPaymentInput) {
    if (!isActive() || busy.value || !showForm.value || !order.value) return;
    const saved = submission.value;
    // Only tracking identifiers survive a reload. The replay payload stays in memory.
    const metadata = saved ?? {
      id: crypto.randomUUID(),
      previousPaymentId: order.value.latestPayment?.id,
    };
    const { id, pendingSubmission } = order.value;
    const registered = pendingSubmission?.state === "LOCAL" && pendingSubmission.id === metadata.id;
    const storedInTab = saved && readSubmission(submissionKey(id), "sessionStorage")?.id === saved.id;
    if (!registered && !storedInTab && !persistSubmission(id, metadata)) {
      paymentFailure.value = "storage-unavailable";
      throw new Error("Armazenamento do navegador indisponível.");
    }
    submission.value = metadata;
    await send(id, metadata, payment, !!saved);
  }

  async function resendPayment() {
    if (!isActive() || busy.value || !canResend.value || !orderId || !submission.value || !replay.value) return;
    await send(orderId, submission.value, replay.value, true).catch(() => undefined);
  }

  onMounted(() => {
    void loadOrder("initialize");
    window.addEventListener("focus", checkSession);
  });
  onScopeDispose(() => {
    active = false;
    replay.value = undefined;
    window.removeEventListener("focus", checkSession);
  });

  return {
    order, busy, loading, sending, orderFailure, paymentFailure, showForm, canResend,
    sessionUnavailable, canRecover, canRetryDecline, checkSession, configuration, submitPayment,
    resendPayment, retryDeclinedPayment, startOrder: () => loadOrder("start"),
    consultOrder: () => loadOrder("consult"),
    retryLoading: () => loadOrder("initialize"),
  };
}

function readStorage(key: string, area: StorageArea = "localStorage") {
  try {
    return window[area].getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function readSubmission(key: string, area: StorageArea): SubmissionMetadata | undefined {
  try {
    const stored = readStorage(key, area);
    if (!stored) return undefined;
    const { id, previousPaymentId } = JSON.parse(stored);
    if (typeof id !== "string") return undefined;
    return {
      id,
      previousPaymentId: typeof previousPaymentId === "string" ? previousPaymentId : undefined,
    };
  } catch {
    return undefined;
  }
}

function writeStorage(key: string, value: string | undefined, area: StorageArea = "localStorage") {
  try {
    if (value === undefined) window[area].removeItem(key);
    else window[area].setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
