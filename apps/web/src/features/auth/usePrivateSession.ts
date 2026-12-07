import { onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import { HttpError } from "../../shared/http/client";
import { getSession, logout, type SessionProfile } from "./session.service";

type SessionState =
  | { status: "verified"; profile: SessionProfile }
  | { status: "checking" }
  | { status: "failed"; expired: boolean }
  | { status: "signed-out" };

export function usePrivateSession(initialProfile: SessionProfile) {
  const router = useRouter();
  const state = ref<SessionState>({ status: "verified", profile: initialProfile });
  const logoutStatus = ref<"idle" | "pending" | "failed">("idle");
  let isMounted = false;

  function isPrivateAreaActive() {
    return isMounted && router.currentRoute.value.name === "private-area";
  }

  async function requireLogin() {
    if (!isPrivateAreaActive() || state.value.status === "signed-out") return;
    state.value = { status: "signed-out" };
    await router.replace({ name: "login" }).catch(() => undefined);
  }

  async function revalidateSession() {
    if (
      state.value.status === "checking" ||
      state.value.status === "signed-out" ||
      logoutStatus.value !== "idle"
    ) {
      return;
    }
    state.value = { status: "checking" };

    try {
      const profile = await getSession();
      if (isPrivateAreaActive() && state.value.status === "checking") {
        state.value = { status: "verified", profile };
      }
    } catch (error) {
      if (!isPrivateAreaActive() || state.value.status !== "checking") return;
      const expired = error instanceof HttpError && error.statusCode === 401;
      if (expired) {
        // The private area must offer a retry if navigation leaves it active.
        await router.replace({ name: "login" }).catch(() => undefined);
      }
      if (isPrivateAreaActive() && state.value.status === "checking") {
        state.value = { status: "failed", expired };
      }
    }
  }

  async function endSession() {
    if (state.value.status !== "verified" || logoutStatus.value === "pending") return;
    logoutStatus.value = "pending";

    try {
      await logout();
    } catch {
      logoutStatus.value = "failed";
      return;
    }

    state.value = { status: "signed-out" };
    logoutStatus.value = "idle";
    if (isPrivateAreaActive()) {
      await router.replace({ name: "login" }).catch(() => undefined);
    }
  }

  onMounted(() => {
    isMounted = true;
    window.addEventListener("focus", revalidateSession);
  });

  onUnmounted(() => {
    isMounted = false;
    window.removeEventListener("focus", revalidateSession);
  });

  return { state, revalidateSession, logoutStatus, endSession, requireLogin };
}
