<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from "vue";
import { RouterLink } from "vue-router";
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
const {
  verifiedProfile,
  verificationStatus,
  revalidateSession,
  canChangeSessions,
  logoutStatus,
  endSession,
  requireLogin,
  isPrivateAreaActive,
} = usePrivateSession(profile);
const {
  sessionList, sessionActionsDisabled, actionFailure, actionSuccess,
  pendingSession, removalRefused, listAccountMismatch, consultSessions, updateSession,
} = useManagedSessions();

const visibleProfile = computed(() => listAccountMismatch.value ? undefined : verifiedProfile.value);
const navigationOpen = ref(false);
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
  const accountId = computed(() => verifiedProfile.value?.id);
  const listState = ref<
    | { status: "loading" }
    | { status: "failed" }
    | { status: "ready"; list: ManagedSessionList }
  >({ status: "loading" });

  const pendingSession = ref<ManagedSession>();
  const actionSuccess = ref<SessionAction>();
  const actionFailure = ref<{ action: SessionAction; result: "failed" | "unconfirmed" }>();
  const removalRefused = ref(false);
  const listAccountMismatch = ref(false);
  const sessionActionsDisabled = computed(() =>
    !canChangeSessions.value
    || Boolean(pendingSession.value)
    || actionFailure.value?.result === "unconfirmed",
  );

  let accountRevision = 0;
  let listRevision = 0;
  let confirmingListAccount = false;
  let refreshPending = false;
  let pendingActionResult: (() => void) | undefined;

  onScopeDispose(() => {
    accountRevision++;
  });

  function isCurrentAccount(revision: number) {
    return accountRevision === revision && isPrivateAreaActive();
  }

  function refreshWhenVerified() {
    const id = accountId.value;
    if (!id || !canChangeSessions.value || !refreshPending) return;
    refreshPending = false;
    void loadList(id);
  }

  async function loadList(id: string) {
    const account = accountRevision;
    const revision = ++listRevision;
    const isCurrentQuery = () => listRevision === revision && isCurrentAccount(account);
    listState.value = { status: "loading" };
    actionFailure.value = undefined;

    let list: ManagedSessionList;
    try {
      list = await listSessions();
    } catch (error) {
      if (!isCurrentQuery()) return;
      confirmingListAccount = false;
      if (error instanceof HttpError && error.statusCode === 401) {
        await requireLogin();
      } else {
        listState.value = { status: "failed" };
      }
      return;
    }

    if (!isCurrentQuery()) return;
    if (list.accountId === id) {
      confirmingListAccount = false;
      listState.value = { status: "ready", list };
    } else if (confirmingListAccount) {
      confirmingListAccount = false;
      listState.value = { status: "failed" };
    } else {
      // A changed cookie can return another account before the next profile check.
      confirmingListAccount = true;
      listAccountMismatch.value = true;
      refreshPending = true;
      await revalidateSession();
    }
  }

  watch(accountId, (id) => {
    accountRevision++;
    refreshPending = false;
    pendingActionResult = undefined;
    pendingSession.value = undefined;
    actionSuccess.value = undefined;
    actionFailure.value = undefined;
    removalRefused.value = false;
    if (id) {
      void loadList(id);
    } else {
      listState.value = { status: "loading" };
      confirmingListAccount = false;
      listAccountMismatch.value = false;
    }
  }, { immediate: true, flush: "sync" });

  watch(verificationStatus, (status) => {
    if (status !== "verified") return;
    listAccountMismatch.value = false;
    const finish = pendingActionResult;
    pendingActionResult = undefined;
    finish?.();
    refreshWhenVerified();
  }, { flush: "sync" });

  function consultSessions() {
    refreshPending = true;
    void revalidateSession();
  }

  async function updateSession(session: ManagedSession, action: SessionAction) {
    const currentList = listState.value;
    const allowed = action === "revoke"
      ? session.status === "active" && !session.isCurrent
      : session.status !== "active";
    if (
      !isPrivateAreaActive() ||
      !allowed ||
      sessionActionsDisabled.value ||
      currentList.status !== "ready" ||
      !currentList.list.sessions.includes(session)
    ) {
      return;
    }

    const account = accountRevision;
    const profileAtStart = verifiedProfile.value;
    function finishAction(result: () => void) {
      if (!isCurrentAccount(account)) return;
      if (canChangeSessions.value) {
        result();
        refreshWhenVerified();
      } else {
        pendingActionResult = result;
      }
    }

    pendingSession.value = session;
    actionFailure.value = undefined;
    actionSuccess.value = undefined;
    removalRefused.value = false;
    try {
      const request = action === "revoke" ? revokeSession : removeSession;
      await request(session.id);
      finishAction(() => {
        actionSuccess.value = action;
        refreshPending = true;
      });
    } catch (error) {
      if (!isCurrentAccount(account)) return;
      if (error instanceof HttpError && error.statusCode === 401) {
        consultSessions();
      } else if (action === "remove" && error instanceof HttpError && error.statusCode === 409) {
        finishAction(() => {
          removalRefused.value = true;
          refreshPending = true;
        });
      } else if (error instanceof HttpTransportError) {
        // A concurrent consultation may predate the mutation whose response was lost.
        if (
          !canChangeSessions.value ||
          verifiedProfile.value !== profileAtStart ||
          listState.value !== currentList
        ) {
          finishAction(() => {
            refreshPending = true;
          });
        } else {
          actionFailure.value = { action, result: "unconfirmed" };
        }
      } else if (listState.value === currentList) {
        finishAction(() => {
          actionFailure.value = { action, result: "failed" };
        });
      }
    } finally {
      if (isCurrentAccount(account)) pendingSession.value = undefined;
    }
  }

  return {
    sessionList: listState, sessionActionsDisabled, actionFailure, actionSuccess,
    pendingSession, removalRefused, listAccountMismatch, consultSessions, updateSession,
  };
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
        <button type="button" :disabled="!canChangeSessions" @click="endSession">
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

      <div
        v-if="verificationStatus === 'failed' || (!visibleProfile && logoutStatus === 'idle')"
        class="dashboard-card dashboard-session-state"
      >
        <RouterLink v-if="verificationStatus === 'signed-out'" class="access-action" :to="{ name: 'login' }">
          Entrar
        </RouterLink>
        <p v-else-if="verificationStatus === 'checking'" class="dashboard-muted" role="status">
          Verificando sua sessão…
        </p>
        <template v-else>
          <p class="access-error" role="alert">Não foi possível verificar sua sessão.</p>
          <button
            class="access-action access-action--secondary"
            type="button"
            :disabled="verificationStatus === 'redirecting'"
            @click="revalidateSession"
          >
            Tentar novamente
          </button>
        </template>
      </div>

      <div v-if="visibleProfile || logoutStatus !== 'idle'" class="dashboard-grid">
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
              :disabled="!canChangeSessions && logoutStatus !== 'failed'"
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
            v-if="removalRefused"
            class="access-error"
            role="alert"
          >
            A sessão ainda está ativa e não pode ser removida.
          </p>
          <p v-if="actionSuccess" class="access-success" role="status">
            {{ actionSuccess === "revoke" ? "Sessão revogada." : "Sessão removida." }}
          </p>
          <p v-if="sessionList.status === 'loading'" class="dashboard-muted" role="status">
            Consultando suas sessões…
          </p>
          <template v-else-if="sessionList.status === 'failed'">
            <p class="access-error" role="alert">Não foi possível consultar suas sessões.</p>
            <button class="access-action access-action--secondary" type="button" :disabled="verificationStatus === 'checking'" @click="consultSessions">
              Consultar novamente
            </button>
          </template>
          <template v-else-if="sessionList.list.accountId === visibleProfile.id">
            <template v-if="actionFailure?.result === 'unconfirmed'">
              <p class="access-error" role="alert">
                Não foi possível confirmar {{ actionFailure.action === "revoke" ? "a revogação" : "a remoção" }}.
                Consulte a lista antes de tentar novamente.
              </p>
              <button class="access-action access-action--secondary" type="button" :disabled="verificationStatus === 'checking'" @click="consultSessions">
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

    </main>
  </div>
</template>

<style scoped src="./dashboard.css"></style>
