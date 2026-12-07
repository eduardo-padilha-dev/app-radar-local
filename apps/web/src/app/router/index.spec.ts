import { afterEach, expect, it, vi } from "vitest";
import router from "./index";
import { getSession } from "../../features/auth/session.service";
import { HttpError } from "../../shared/http/client";

vi.mock("../../features/auth/session.service", { spy: true });

const developer = { id: "user-1", name: "Ana", role: "DEVELOPER" } as const;

afterEach(() => {
  vi.mocked(getSession).mockReset();
});

it("opens the login page from the public site root", async () => {
  await router.push("/");

  expect(router.currentRoute.value.path).toBe("/login");
});

it.each([
  ["/login", "login"],
  ["/register", "register"],
  ["/verify-email", "verify-email"],
  ["/dashboard", "private-area"],
  ["/dashboard/checkout", "checkout"],
])("opens the named route directly at %s", async (path, name) => {
  vi.mocked(getSession).mockResolvedValue(developer);

  await router.push(path);

  expect(router.currentRoute.value).toMatchObject({ path, name });
});

it.each([
  ["/entrar?checkout=retomar#formulario", "/login?checkout=retomar#formulario"],
  ["/criar-conta?origem=convite#formulario", "/register?origem=convite#formulario"],
  ["/confirmar-email?token=a%2Bb%2Fc#resultado", "/verify-email?token=a%2Bb/c#resultado"],
  ["/area-privada?aba=sessoes#sessions-heading", "/dashboard?aba=sessoes#sessions-heading"],
  ["/area-privada/checkout?retomar=1#resumo", "/dashboard/checkout?retomar=1#resumo"],
])("redirects the old address %s with its query and fragment", async (legacy, canonical) => {
  vi.mocked(getSession).mockResolvedValue(developer);

  await router.push(legacy);

  const destination = router.resolve(canonical);
  expect(router.currentRoute.value).toMatchObject({
    path: destination.path,
    query: destination.query,
    hash: destination.hash,
  });
  expect(router.currentRoute.value.redirectedFrom?.fullPath).toBe(legacy);
});

it("resumes checkout after signing in with a legacy return link", async () => {
  vi.mocked(getSession).mockResolvedValue(developer);

  await router.push("/entrar?checkout=retomar");
  await router.replace({ name: "private-area" });

  expect(router.currentRoute.value.fullPath).toBe("/dashboard/checkout?retomar=1");
});

it.each(["/dashboard", "/area-privada"])("requires an active session to open %s", async (path) => {
  vi.mocked(getSession).mockRejectedValue(new HttpError(401));

  await router.push(path);

  expect(router.currentRoute.value.fullPath).toBe("/login");
});

it.each(["/dashboard/checkout", "/area-privada/checkout"])(
  "requires an active developer session to open %s",
  async (path) => {
    vi.mocked(getSession).mockRejectedValue(new HttpError(401));
    await router.push(path);
    expect(router.currentRoute.value.fullPath).toBe("/login?checkout=retomar");

    vi.mocked(getSession).mockResolvedValue({ ...developer, role: "ADMIN" });
    await router.push(path);
    expect(router.currentRoute.value.fullPath).toBe("/dashboard");
  },
);
