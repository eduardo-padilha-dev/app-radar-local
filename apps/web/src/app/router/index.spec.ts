import { expect, it } from "vitest";
import router from "./index";

it("opens the login page from the public site root", async () => {
  await router.push("/");

  expect(router.currentRoute.value.path).toBe("/entrar");
});
