import { computed, onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import { HttpError } from "../../shared/http/client";
import { getSession, logout, type SessionProfile } from "./session.service";

type VerificationStatus = "verified" | "checking" | "failed" | "redirecting" | "expired" | "signed-out";

export function usePrivateSession(initialProfile: SessionProfile) {
  const router = useRouter();
  const verifiedProfile = ref<SessionProfile | undefined>(initialProfile);
  const verificationStatus = ref<VerificationStatus>("verified");
  const logoutStatus = ref<"idle" | "pending" | "failed">("idle");
  const canChangeSessions = computed(
    () => verificationStatus.value === "verified" && logoutStatus.value === "idle",
  );
  let isMounted = false;
  let checkGeneration = 0;

  function isPrivateAreaActive() {
    return isMounted && router.currentRoute.value.name === "private-area";
  }

  async function navigateToLogin() {
    await router.replace({ name: "login" }).catch(() => undefined);
  }

  async function requireLogin() {
    if (
      !isPrivateAreaActive() ||
      verificationStatus.value === "redirecting" ||
      logoutStatus.value !== "idle"
    ) {
      return;
    }
    checkGeneration++;
    verificationStatus.value = "redirecting";
    verifiedProfile.value = undefined;
    await navigateToLogin();
    verificationStatus.value = "expired";
  }

  async function revalidateSession() {
    if (
      !isPrivateAreaActive() ||
      verificationStatus.value === "checking" ||
      verificationStatus.value === "redirecting" ||
      verificationStatus.value === "signed-out" ||
      logoutStatus.value !== "idle"
    ) {
      return;
    }
    const generation = ++checkGeneration;
    verificationStatus.value = "checking";
    const isCurrentCheck = () => isPrivateAreaActive() && generation === checkGeneration;

    try {
      const profile = await getSession();
      if (!isCurrentCheck()) return;
      verifiedProfile.value = profile;
      verificationStatus.value = "verified";
    } catch (error) {
      if (!isCurrentCheck()) return;
      if (error instanceof HttpError && error.statusCode === 401) {
        await requireLogin();
      } else {
        verificationStatus.value = "failed";
      }
    }
  }

  async function endSession() {
    if (!isPrivateAreaActive() || (!canChangeSessions.value && logoutStatus.value !== "failed")) return;
    logoutStatus.value = "pending";
    verifiedProfile.value = undefined;

    try {
      await logout();
    } catch {
      logoutStatus.value = "failed";
      return;
    }

    verificationStatus.value = "signed-out";
    logoutStatus.value = "idle";
    if (isPrivateAreaActive()) await navigateToLogin();
  }

  onMounted(() => {
    isMounted = true;
    window.addEventListener("focus", revalidateSession);
  });

  onUnmounted(() => {
    isMounted = false;
    window.removeEventListener("focus", revalidateSession);
  });

  return {
    verifiedProfile, verificationStatus, revalidateSession, canChangeSessions, logoutStatus,
    endSession, requireLogin, isPrivateAreaActive,
  };
}
