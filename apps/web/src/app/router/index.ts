import { createRouter, createWebHistory } from "vue-router";
import { getSession, type SessionProfile } from "../../features/auth/session.service";
import { HttpError } from "../../shared/http/client";

declare module "vue-router" {
  interface RouteMeta {
    sessionProfile?: SessionProfile;
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: "/",
      name: "home",
      component: () => import("../../views/HomeView.vue"),
    },
    {
      path: "/about",
      name: "about",
      // route level code-splitting
      // this generates a separate chunk (About.[hash].js) for this route
      // which is lazy-loaded when the route is visited.
      component: () => import("../../views/AboutView.vue"),
    },
    {
      path: "/entrar",
      name: "login",
      component: () => import("../../features/auth/LoginPage.vue"),
    },
    {
      path: "/area-privada",
      name: "private-area",
      component: () => import("../../features/auth/PrivateAreaPage.vue"),
      props: (route) => ({ profile: route.meta.sessionProfile }),
      beforeEnter: async (to, from) => {
        try {
          const profile = await getSession();
          if (profile.role === "DEVELOPER" && from.name === "login" && from.query.checkout === "retomar") {
            return { name: "checkout", query: { retomar: "1" }, replace: true };
          }
          to.meta.sessionProfile = profile;
        } catch (error) {
          if (error instanceof HttpError && error.statusCode === 401) {
            return { name: "login", replace: true };
          }
          throw error;
        }
      },
    },

    {
      path: "/area-privada/checkout",
      name: "checkout",
      component: () => import("../../features/payments/CheckoutPage.vue"),
      props: (route) => ({
        accountId: route.meta.sessionProfile?.id,
        resumeOnly: route.query.retomar === "1",
      }),
      beforeEnter: async (to) => {
        try {
          const profile = await getSession();
          if (profile.role !== "DEVELOPER") return { name: "private-area", replace: true };
          to.meta.sessionProfile = profile;
        } catch (error) {
          if (error instanceof HttpError && error.statusCode === 401) {
            return { name: "login", query: { checkout: "retomar" }, replace: true };
          }
          throw error;
        }
      },
    },
    {
      path: "/criar-conta",
      name: "register",
      component: () => import("../../features/auth/RegisterPage.vue"),
    },
    {
      path: "/confirmar-email",
      name: "verify-email",
      component: () => import("../../features/auth/VerifyEmailPage.vue"),
    },
  ],
});

export default router;
