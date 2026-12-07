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
import accountIcon from "./assets/account-nav.svg";
import checkoutIcon from "./assets/checkout-nav.svg";
import logoutActionIcon from "./assets/logout-action.svg";
import logoutNavIcon from "./assets/logout-nav.svg";
import menuIcon from "./assets/dashboard-menu.svg";
import radarIcon from "./assets/radar.svg";
import "./access.css";

const { profile } = defineProps<{ profile: SessionProfile }>();
const { state, revalidateSession, logoutStatus, endSession, requireLogin } = usePrivateSession(profile);
const { sessionList, sessionActionsDisabled, actionFailure, actionSuccess, pendingSession, removalState, updateSession } =
  useManagedSessions();

const navigationOpen = ref(false);
const visibleProfile = computed(() =>
  state.value.status === "verified" && logoutStatus.value === "idle" ? state.value.profile : undefined,
);
const roleLabels: Record<SessionProfile["role"], string> = {
  ADMIN: "Administrador",
  DEVELOPER: "Desenvolvedor",
};
const accountInitials = computed(() =>
  visibleProfile.value?.name.trim().split(/\s+/, 2)
    .map((part) => Array.from(part)[0]).join("").toLocaleUpperCase("pt-BR"),
);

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
  const pendingSession = ref<ManagedSession>();
  const actionSuccess = ref<{ accountId: string; action: SessionAction }>();
  const actionFailure = ref<{ action: SessionAction; result: "failed" | "unconfirmed" }>();
  const sessionActionsDisabled = computed(
    () => Boolean(pendingSession.value) || actionFailure.value?.result === "unconfirmed",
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
      if (
        logout !== "idle" ||
        current.status === "signed-out" ||
        (current.status === "failed" && current.expired) ||
        (current.status === "verified" && actionSuccess.value?.accountId !== current.profile.id)
      ) {
        actionSuccess.value = undefined;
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
    const refreshListForAccount = (confirmedAction?: SessionAction) => {
      if (
        state.value.status === "verified" &&
        state.value.profile.id === accountId &&
        logoutStatus.value === "idle" &&
        isPrivateArea()
      ) {
        if (confirmedAction) actionSuccess.value = { accountId, action: confirmedAction };
        listRevision.value++;
      }
    };
    pendingSession.value = session;
    actionFailure.value = undefined;
    actionSuccess.value = undefined;
    removalState.value = action === "remove" ? { accountId, status: "pending" } : undefined;
    try {
      const request = action === "revoke" ? revokeSession : removeSession;
      await request(session.id);
      refreshListForAccount(action);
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
      pendingSession.value = undefined;
    }
  }

  return { sessionList: listState, sessionActionsDisabled, actionFailure, actionSuccess, pendingSession, removalState, updateSession };
}
</script>

<template>
  <div class="dashboard">
    <header class="dashboard-header">
      <div class="dashboard-mobile-header">
        <button
          v-if="visibleProfile"
          class="dashboard-menu-button"
          type="button"
          aria-label="Menu de navegação"
          aria-controls="dashboard-navigation"
          :aria-expanded="navigationOpen"
          @click="navigationOpen = !navigationOpen"
        >
          <img :src="menuIcon" alt="" />
        </button>
        <span class="access-brand">
          <span class="access-brand-symbol"><img :src="radarIcon" alt="" /></span>
          Radar Local
        </span>
      </div>
      <p class="dashboard-breadcrumb">Workspace / Conta</p>
      <div v-if="visibleProfile" class="dashboard-account">
        <span class="dashboard-greeting">Olá, {{ visibleProfile.name }}.</span>
        <span class="dashboard-avatar" aria-hidden="true">{{ accountInitials }}</span>
      </div>
    </header>

    <aside class="dashboard-sidebar" :class="{ 'dashboard-sidebar--open': navigationOpen && visibleProfile }">
      <span class="access-brand">
        <span class="access-brand-symbol"><img :src="radarIcon" alt="" /></span>
        Radar Local
      </span>
      <nav
        v-if="visibleProfile"
        id="dashboard-navigation"
        class="dashboard-navigation"
        aria-label="Navegação do painel"
      >
        <RouterLink v-if="visibleProfile.role === 'DEVELOPER'" :to="{ name: 'checkout' }">
          <img :src="checkoutIcon" alt="" />
          Meu plano
        </RouterLink>
        <RouterLink :to="{ name: 'private-area' }" @click="navigationOpen = false">
          <img :src="accountIcon" alt="" />
          Conta
        </RouterLink>
      </nav>
      <div v-if="visibleProfile" class="dashboard-sidebar-account">
        <p>{{ visibleProfile.name }}</p>
        <p class="dashboard-muted">{{ roleLabels[visibleProfile.role] }}</p>
        <button type="button" @click="endSession">
          <img :src="logoutNavIcon" alt="" />
          Sair
        </button>
      </div>
    </aside>

    <main class="dashboard-main">
      <div class="dashboard-title">
        <h1>Minha conta</h1>
        <p v-if="visibleProfile">Consulte seus dados e gerencie suas sessões.</p>
      </div>

      <div v-if="state.status === 'verified'" class="dashboard-grid">
        <section v-if="visibleProfile" class="dashboard-card" aria-labelledby="account-details-heading">
          <h2 id="account-details-heading">Dados da conta</h2>
          <dl class="dashboard-fields">
            <div>
              <dt>Nome</dt>
              <dd id="account-name">{{ visibleProfile.name }}</dd>
            </div>
            <div>
              <dt>Perfil</dt>
              <dd>{{ roleLabels[visibleProfile.role] }}</dd>
            </div>
          </dl>
        </section>

        <div class="dashboard-account-actions">
          <section
            v-if="visibleProfile?.role === 'DEVELOPER'"
            class="dashboard-card"
            aria-labelledby="checkout-heading"
          >
            <h2 id="checkout-heading">Acesso</h2>
            <RouterLink class="access-link" :to="{ name: 'checkout' }">
              Contratar ou renovar plano
            </RouterLink>
          </section>
          <section class="dashboard-card" aria-labelledby="sign-out-heading">
            <h2 id="sign-out-heading">Sessão</h2>
            <p v-if="logoutStatus === 'failed'" class="access-error" role="alert">
              Não foi possível sair da conta.
            </p>
            <button
              id="sign-out"
              class="access-action access-action--secondary"
              type="button"
              :disabled="logoutStatus === 'pending'"
              aria-live="polite"
              @click="endSession"
            >
              <img :src="logoutActionIcon" alt="" />
              {{ { idle: "Sair da conta", pending: "Saindo…", failed: "Tentar novamente" }[logoutStatus] }}
            </button>
          </section>
        </div>

        <section v-if="visibleProfile" class="dashboard-card dashboard-sessions" aria-labelledby="sessions-heading">
          <h2 id="sessions-heading">Minhas sessões</h2>
          <p
            v-if="removalState?.status === 'refused' && removalState.accountId === visibleProfile.id"
            class="access-error"
            role="alert"
          >
            A sessão ainda está ativa e não pode ser removida.
          </p>
          <p v-if="actionSuccess?.accountId === visibleProfile.id" class="access-success" role="status">
            {{ actionSuccess.action === "revoke" ? "Sessão revogada." : "Sessão removida." }}
          </p>
          <p v-if="sessionList.status === 'loading'" class="dashboard-muted" role="status">
            Consultando suas sessões…
          </p>
          <template v-else-if="sessionList.status === 'failed'">
            <p class="access-error" role="alert">Não foi possível consultar suas sessões.</p>
            <button class="access-action access-action--secondary" type="button" @click="revalidateSession">
              Consultar novamente
            </button>
          </template>
          <template v-else-if="sessionList.list.accountId === visibleProfile.id">
            <template v-if="actionFailure?.result === 'unconfirmed'">
              <p class="access-error" role="alert">
                Não foi possível confirmar {{ actionFailure.action === "revoke" ? "a revogação" : "a remoção" }}.
                Consulte a lista antes de tentar novamente.
              </p>
              <button class="access-action access-action--secondary" type="button" @click="revalidateSession">
                Consultar novamente
              </button>
            </template>
            <p v-else-if="actionFailure?.action === 'revoke'" class="access-error" role="alert">
              Não foi possível revogar a sessão.
            </p>
            <p v-else-if="actionFailure?.action === 'remove'" class="access-error" role="alert">
              Não foi possível remover a sessão.
            </p>
            <ul v-if="sessionList.list.sessions.length" class="dashboard-session-list">
              <li v-for="session in sessionList.list.sessions" :key="session.id" class="dashboard-session">
                <div class="dashboard-session-details">
                  <div class="dashboard-session-labels">
                    <span class="dashboard-session-status">{{ statusLabels[session.status] }}</span>
                    <strong v-if="session.isCurrent">Sessão atual</strong>
                  </div>
                  <span class="dashboard-muted">
                    Válida até
                    <time :datetime="session.expiresAt">
                      {{ expiryFormat.format(new Date(session.expiresAt)) }}
                    </time>
                  </span>
                </div>
                <button
                  v-if="session.status === 'active' && !session.isCurrent"
                  class="access-action access-action--secondary"
                  type="button"
                  :disabled="sessionActionsDisabled"
                  @click="updateSession(session, 'revoke')"
                >
                  {{ pendingSession?.id === session.id ? "Revogando…" : "Revogar" }}
                </button>
                <button
                  v-else-if="session.status !== 'active'"
                  class="access-action access-action--secondary"
                  type="button"
                  :disabled="sessionActionsDisabled"
                  @click="updateSession(session, 'remove')"
                >
                  {{ pendingSession?.id === session.id ? "Removendo…" : "Remover" }}
                </button>
              </li>
            </ul>
            <p v-else class="dashboard-muted" role="status">Nenhuma sessão encontrada.</p>
          </template>
        </section>
      </div>

      <div v-else class="dashboard-card dashboard-session-state">
        <RouterLink v-if="state.status === 'signed-out'" class="access-action" :to="{ name: 'login' }">
          Entrar
        </RouterLink>
        <p v-else-if="state.status === 'checking'" class="dashboard-muted" role="status">
          Verificando sua sessão…
        </p>
        <template v-else>
          <p class="access-error" role="alert">Não foi possível verificar sua sessão.</p>
          <button class="access-action access-action--secondary" type="button" @click="revalidateSession">
            Tentar novamente
          </button>
        </template>
      </div>
    </main>
  </div>
</template>

<style scoped src="./dashboard.css"></style>
