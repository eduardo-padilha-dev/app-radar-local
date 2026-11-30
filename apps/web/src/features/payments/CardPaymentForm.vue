<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { mountCardPaymentBrick } from "./card-payment-brick";
import type { CheckoutConfiguration, CheckoutPaymentInput } from "./checkout.service";

const props = defineProps<{
  amount: string;
  busy: boolean;
  getConfiguration: () => Promise<CheckoutConfiguration>;
  submit: (payment: CheckoutPaymentInput) => Promise<void>;
}>();

const containerId = "card-payment-" + crypto.randomUUID();
const container = ref<HTMLElement>();
const status = ref<"loading" | "ready" | "failed">("loading");
const initializing = ref(false);
let disposed = false;
let controller: Awaited<ReturnType<typeof mountCardPaymentBrick>>;

async function initialize() {
  if (initializing.value) return;
  initializing.value = true;
  status.value = "loading";
  controller?.unmount();
  controller = undefined;
  try {
    const configuration = await props.getConfiguration();
    if (disposed || !container.value) return;
    const instance = await mountCardPaymentBrick(
      container.value,
      configuration,
      props.amount,
      (payment) => disposed ? Promise.resolve() : props.submit(payment),
      () => {
        if (!disposed) status.value = "ready";
      },
      () => {
        if (!disposed) status.value = "failed";
      },
    );
    if (disposed) instance?.unmount();
    else controller = instance;
  } catch {
    if (!disposed) status.value = "failed";
  } finally {
    initializing.value = false;
  }
}

onMounted(initialize);
onBeforeUnmount(() => {
  disposed = true;
  controller?.unmount();
});
</script>

<template>
  <div>
    <p v-if="status === 'loading'" role="status">Carregando formulário de pagamento…</p>
    <template v-else-if="status === 'failed'">
      <p role="alert">Não foi possível carregar o formulário de pagamento.</p>
      <button type="button" :disabled="initializing || busy" @click="initialize">Carregar formulário novamente</button>
    </template>
    <div
      v-show="status !== 'failed'"
      :id="containerId"
      ref="container"
      :inert="busy"
    />
  </div>
</template>
