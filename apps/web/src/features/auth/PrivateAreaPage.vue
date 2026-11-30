<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { HttpError, HttpTransportError } from "../../shared/http/client";
import {
  listSessions,
  removeSession,
  revokeSession,
  type ManagedSession,
  type ManagedSessionList,
  type SessionProfile,
} from "./session.service";
import { usePrivateSession } from "./usePrivateSession";

const { profile } = defineProps<{ profile: SessionProfile }>();
const { state, revalidateSession, logoutStatus, endSession, requireLogin } = usePrivateSession(profile);
const { sessionList, sessionActionsDisabled, actionFailure, removalState, updateSession } =
  useManagedSessions();

type SessionAction = "revoke" | "remove";

const statusLabels: Record<ManagedSession["status"], string> = {
  active: "Ativa",
  revoked: "Revogada",
  expired: "Vencida",
};
const expiryFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

function useManagedSessions() {
  const router = useRouter();
  const isPrivateArea = () => router.currentRoute.value.name === "private-area";
  const listState = ref<
    | { status: "loading" }
    | { status: "failed" }
    | { status: "ready"; list: ManagedSessionList }
  >({ status: "loading" });

  const listRevision = ref(0);
  const isUpdatingSessions = ref(false);
  const actionFailure = ref<{ action: SessionAction; result: "failed" | "unconfirmed" }>();
  const sessionActionsDisabled = computed(
    () => isUpdatingSessions.value || actionFailure.value?.result === "unconfirmed",
  );
  const removalState = ref<{ accountId: string; status: "pending" | "refused" }>();
  let confirmingAccount = false;

  onScopeDispose(() => {
    removalState.value = undefined;
  });

  watch(
    [state, logoutStatus, listRevision],
    async ([current, logout], _previous, onCleanup) => {
      listState.value = { status: "loading" };
      actionFailure.value = undefined;
      if (current.status === "signed-out" || logout !== "idle") {
        removalState.value = undefined;
      }
      if (current.status !== "verified" || logout !== "idle") {
        if (current.status !== "checking") confirmingAccount = false;
        return;
      }
      if (removalState.value && removalState.value.accountId !== current.profile.id) {
        removalState.value = undefined;
      }

      let invalidated = false;
      onCleanup(() => {
        invalidated = true;
      });
      const isCurrentQuery = () => !invalidated && isPrivateArea();

      let list: ManagedSessionList;
      try {
        list = await listSessions();
      } catch (error) {
        if (!isCurrentQuery()) return;
        confirmingAccount = false;
        if (error instanceof HttpError && error.statusCode === 401) {
          await requireLogin();
        } else {
          listState.value = { status: "failed" };
        }
        return;
      }

      if (!isCurrentQuery()) return;
      if (list.accountId === current.profile.id) {
        confirmingAccount = false;
        listState.value = { status: "ready", list };
        return;
      }

      if (confirmingAccount) {
        confirmingAccount = false;
        listState.value = { status: "failed" };
      } else {
        confirmingAccount = true;
        await revalidateSession();
      }
    },
    { immediate: true, flush: "sync" },
  );

  async function updateSession(session: ManagedSession, action: SessionAction) {
    const currentList = listState.value;
    const allowed = action === "revoke"
      ? session.status === "active" && !session.isCurrent
      : session.status !== "active";
    if (
      !allowed ||
      sessionActionsDisabled.value ||
      currentList.status !== "ready" ||
      !currentList.list.sessions.includes(session)
    ) {
      return;
    }

    const { accountId } = currentList.list;
    const refreshListForAccount = () => {
      if (
        state.value.status === "verified" &&
        state.value.profile.id === accountId &&
        logoutStatus.value === "idle" &&
        isPrivateArea()
      ) {
        listRevision.value++;
      }
    };
    isUpdatingSessions.value = true;
    actionFailure.value = undefined;
    removalState.value = action === "remove" ? { accountId, status: "pending" } : undefined;
    try {
      const request = action === "revoke" ? revokeSession : removeSession;
      await request(session.id);
      refreshListForAccount();
    } catch (error) {
      if (error instanceof HttpError && error.statusCode === 401) {
        await revalidateSession();
      } else if (action === "remove" && error instanceof HttpError && error.statusCode === 409) {
        if (!isPrivateArea() || removalState.value?.status !== "pending") return;
        removalState.value = { accountId, status: "refused" };
        // Revalidation reloads the list once the profile is verified again.
        if (state.value.status === "verified") listRevision.value++;
      } else if (listState.value === currentList && isPrivateArea()) {
        actionFailure.value = {
          action,
          result: error instanceof HttpTransportError ? "unconfirmed" : "failed",
        };
      } else if (error instanceof HttpTransportError) {
        // A list requested on focus may predate the mutation.
        refreshListForAccount();
      }
    } finally {
      if (removalState.value?.status === "pending") removalState.value = undefined;
      isUpdatingSessions.value = false;
    }
  }

  return { sessionList: listState, sessionActionsDisabled, actionFailure, removalState, updateSession };
}
</script>

<template>
  <main>
    <template v-if="state.status === 'verified'">
      <template v-if="logoutStatus === 'idle'">
        <h1>{{ state.profile.role === "ADMIN" ? "Área da administração" : "Área do desenvolvedor" }}</h1>
        <p>Olá, {{ state.profile.name }}.</p>
        <RouterLink v-if="state.profile.role === 'DEVELOPER'" :to="{ name: 'checkout' }">
          Contratar ou renovar plano
        </RouterLink>
        <section aria-labelledby="sessions-heading">
          <h2 id="sessions-heading">Minhas sessões</h2>
          <p
            v-if="removalState?.status === 'refused' && removalState.accountId === state.profile.id"
            role="alert"
          >
            A sessão ainda está ativa e não pode ser removida.
          </p>
          <p v-if="sessionList.status === 'loading'" role="status">Consultando suas sessões…</p>
          <template v-else-if="sessionList.status === 'failed'">
            <p role="alert">Não foi possível consultar suas sessões.</p>
            <button type="button" @click="revalidateSession">Consultar novamente</button>
          </template>
          <template v-else-if="sessionList.list.accountId === state.profile.id">
            <template v-if="actionFailure?.result === 'unconfirmed'">
              <p role="alert">
                Não foi possível confirmar {{ actionFailure.action === "revoke" ? "a revogação" : "a remoção" }}.
                Consulte a lista antes de tentar novamente.
              </p>
              <button type="button" @click="revalidateSession">Consultar novamente</button>
            </template>
            <p v-else-if="actionFailure?.action === 'revoke'" role="alert">Não foi possível revogar a sessão.</p>
            <p v-else-if="actionFailure?.action === 'remove'" role="alert">Não foi possível remover a sessão.</p>
            <ul v-if="sessionList.list.sessions.length">
              <li v-for="session in sessionList.list.sessions" :key="session.id">
                {{ statusLabels[session.status] }}
                <strong v-if="session.isCurrent">Sessão atual</strong>
                <span>
                  Válida até
                  <time :datetime="session.expiresAt">
                    {{ expiryFormat.format(new Date(session.expiresAt)) }}
                  </time>
                </span>
                <button
                  v-if="session.status === 'active' && !session.isCurrent"
                  type="button"
                  :disabled="sessionActionsDisabled"
                  @click="updateSession(session, 'revoke')"
                >
                  Revogar
                </button>
                <button
                  v-else-if="session.status !== 'active'"
                  type="button"
                  :disabled="sessionActionsDisabled"
                  @click="updateSession(session, 'remove')"
                >
                  Remover
                </button>
              </li>
            </ul>
            <p v-else>Nenhuma sessão encontrada.</p>
          </template>
        </section>
      </template>
      <p v-if="logoutStatus === 'failed'" role="alert">Não foi possível sair da conta.</p>
      <button type="button" :disabled="logoutStatus === 'pending'" @click="endSession">
        {{ { idle: "Sair", pending: "Saindo…", failed: "Tentar novamente" }[logoutStatus] }}
      </button>
    </template>
    <RouterLink v-else-if="state.status === 'signed-out'" :to="{ name: 'login' }">Entrar</RouterLink>
    <p v-else-if="state.status === 'checking'" role="status">Verificando sua sessão…</p>
    <template v-else>
      <p role="alert">Não foi possível verificar sua sessão.</p>
      <button type="button" @click="revalidateSession">Tentar novamente</button>
    </template>
  </main>
</template>

<style scoped>
main {
  max-width: 68rem;
  margin-inline: auto;
  padding: var(--espaco-xl);
}

h1 {
  font-size: var(--titulo-pagina);
}
</style>
