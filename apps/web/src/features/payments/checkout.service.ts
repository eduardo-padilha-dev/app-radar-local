import { get, post } from "../../shared/http/client";

export interface CheckoutOrder {
  id: string;
  amount: string;
  currency: string;
  status: "OPEN" | "PAID";
}

export interface CheckoutPayment {
  id: string;
  status: "PENDING" | "REJECTED" | "APPROVED";
}

export interface CheckoutOrderDetails extends CheckoutOrder {
  accessExpiresAt: string | null;
  latestPayment: CheckoutPayment | null;
  pendingSubmission?: {
    id: string | null;
    state: "LOCAL" | "DISPATCHING" | "AT_GATEWAY";
  };
}

export interface CheckoutConfiguration {
  publicKey: string;
  payer: { email: string };
}

export interface CheckoutPaymentInput {
  token: string;
  paymentMethodId: string;
  identification: { type: string; number: string };
}

const credentials = { credentials: "include" } as const;

export function startCheckoutOrder(): Promise<CheckoutOrder> {
  return post("/checkout/orders", undefined, credentials);
}

export function getCheckoutOrder(id: string): Promise<CheckoutOrderDetails> {
  return get("/checkout/orders/" + encodeURIComponent(id), credentials);
}

export function getLatestCheckoutOrder(): Promise<CheckoutOrderDetails | null> {
  return get("/checkout/orders/latest", credentials);
}

export function getCheckoutConfiguration(): Promise<CheckoutConfiguration> {
  return get("/checkout/configuration", credentials);
}

export function submitCheckoutPayment(
  id: string,
  submissionId: string,
  payment: CheckoutPaymentInput,
  previousPaymentId: string | undefined,
): Promise<CheckoutPayment> {
  const query = new URLSearchParams({ resumeAfter: previousPaymentId ?? "none" });
  return post("/checkout/orders/" + encodeURIComponent(id) + "/payments?" + query, payment, {
    ...credentials,
    headers: { "Idempotency-Key": submissionId },
  });
}
