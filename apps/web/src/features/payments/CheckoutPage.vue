<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import CardPaymentForm from "./CardPaymentForm.vue";
import { useCheckout } from "./useCheckout";

const props = defineProps<{ accountId: string; resumeOnly: boolean }>();
const {
  order, busy, loading, sending, orderFailure, paymentFailure, showForm, canResend,
  sessionUnavailable, canRecover, canRetryDecline, checkSession, configuration, submitPayment,
  resendPayment, retryDeclinedPayment, startOrder, consultOrder, retryLoading,
} = useCheckout(props.accountId, props.resumeOnly);

const gatewayPending = computed(() =>
  order.value?.latestPayment?.status === "PENDING" && order.value.pendingSubmission?.state === "AT_GATEWAY",
);
const expiryFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short" });
const price = computed(() => {
  if (!order.value) return "";
  const { amount, currency } = order.value;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(Number(amount));
});
</script>

<template>
  <main>
    <RouterLink :to="{ name: 'private-area' }">Voltar à área privada</RouterLink>
    <h1>Contratar ou renovar plano</h1>

    <template v-if="sessionUnavailable">
      <p role="alert">Não foi possível verificar sua sessão.</p>
      <button type="button" :disabled="busy" @click="checkSession">Verificar sessão</button>
    </template>
    <template v-else-if="!order">
      <p v-if="loading" role="status">Consultando pedido…</p>
      <template v-else-if="orderFailure">
        <p role="alert">Não foi possível carregar o pedido.</p>
        <button type="button" @click="retryLoading">Consultar novamente</button>
      </template>
      <button v-else type="button" @click="startOrder">Iniciar checkout</button>
    </template>
    <section v-else class="checkout-order" aria-label="Pedido do plano">
      <p>Plano de 30 dias por <strong>{{ price }}</strong></p>
      <p
        v-if="order.accessExpiresAt && (order.status === 'PAID' || order.latestPayment?.status !== 'APPROVED')"
      >
        Validade do plano até
        <time :datetime="order.accessExpiresAt">
          {{ expiryFormat.format(new Date(order.accessExpiresAt)) }}
        </time>
      </p>

      <div role="status">
        <p v-if="sending">Enviando pagamento…</p>
        <p v-else-if="order.status === 'PAID'">Pedido pago</p>
        <p v-else-if="gatewayPending">Pagamento em análise</p>
        <p v-else-if="paymentFailure === 'unconfirmed' || order.pendingSubmission">Ainda não foi possível confirmar o envio.</p>
        <p v-else-if="order.latestPayment?.status === 'APPROVED'">Pagamento aprovado. Consulte a validade atualizada.</p>
        <p v-else-if="order.latestPayment?.status === 'REJECTED'">Pagamento recusado</p>
      </div>

      <p v-if="orderFailure" role="alert">Não foi possível consultar a situação do pedido.</p>
      <p v-else-if="paymentFailure === 'invalid'" role="alert">Confira os dados do pagamento.</p>
      <p v-else-if="paymentFailure === 'unavailable'" role="alert">Não foi possível enviar o pagamento.</p>
      <p v-else-if="paymentFailure === 'storage-unavailable'" role="alert">
        Não foi possível guardar a tentativa. Permita o armazenamento do navegador ou libere espaço e tente novamente.
      </p>

      <p v-if="canRecover && showForm && paymentFailure === 'unconfirmed'">
        Informe os dados do cartão novamente para reenviar o mesmo pagamento.
      </p>
      <CardPaymentForm
        v-if="showForm"
        :key="order.id"
        :amount="order.amount"
        :busy="busy"
        :get-configuration="configuration"
        :submit="submitPayment"
      />

      <div class="checkout-actions">
        <button
          v-if="order.status === 'PAID' && !orderFailure"
          type="button"
          :disabled="busy"
          @click="startOrder"
        >
          Fazer nova renovação
        </button>
        <button
          v-else-if="canResend"
          type="button"
          :disabled="busy"
          @click="resendPayment"
        >
          Reenviar pagamento
        </button>
        <button
          v-else-if="canRetryDecline && !showForm"
          type="button"
          :disabled="busy"
          @click="retryDeclinedPayment"
        >
          Tentar novamente
        </button>
        <button
          v-if="orderFailure || (order.status !== 'PAID' && (!showForm || canRecover || paymentFailure === 'storage-unavailable'))"
          type="button"
          :disabled="busy"
          @click="consultOrder"
        >
          {{ orderFailure ? "Consultar novamente" : "Consultar pedido" }}
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
main {
  display: grid;
  gap: var(--espaco-lg);
  max-width: 42rem;
  margin-inline: auto;
  padding: var(--espaco-xl);
}

h1 {
  font-size: var(--titulo-pagina);
}

a {
  justify-self: start;
  color: var(--primaria);
}

.checkout-order {
  display: grid;
  gap: var(--espaco-md);
  padding: var(--espaco-lg);
  border: 1px solid var(--desabilitado);
  border-radius: var(--espaco-sm);
  background: var(--superficie);
}

.checkout-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--espaco-sm);
}

.checkout-actions:empty,
div[role="status"]:empty {
  display: none;
}

button {
  justify-self: start;
  padding: var(--espaco-sm) var(--espaco-md);
  border: 1px solid var(--primaria);
  border-radius: var(--espaco-xs);
  color: var(--primaria);
  background: var(--superficie);
  font: inherit;
  cursor: pointer;
}

button:hover:not(:disabled) {
  color: var(--superficie);
  background: var(--primaria-hover);
}

button:disabled {
  border-color: var(--desabilitado);
  color: var(--texto-suave);
  cursor: default;
}

[role="alert"] {
  color: var(--perigo);
}
</style>
