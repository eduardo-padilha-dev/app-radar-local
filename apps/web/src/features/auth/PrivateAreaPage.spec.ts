import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import App from "../../App.vue";
import router from "../../app/router";

afterEach(() => {
  vi.unstubAllGlobals();
});

const profile = { id: "user-1", name: "Ana", role: "DEVELOPER" };

function validSession(sessionProfile = profile) {
  return new Response(JSON.stringify({ data: sessionProfile }), { status: 200 });
}

const expiresAt = "2030-01-01T12:00:00.000Z";
const managedSessions = [
  { id: "device-1", expiresAt, status: "active", isCurrent: true },
  { id: "device-2", expiresAt, status: "revoked", isCurrent: false },
  { id: "device-3", expiresAt, status: "expired", isCurrent: false },
];

function sessionList(accountId: string, sessions: typeof managedSessions = []) {
  return new Response(JSON.stringify({ data: { accountId, sessions } }), { status: 200 });
}

function deferResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function stubSessionFetch(mock: typeof fetch, getAccountId = () => profile.id) {
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith("/auth/sessions")) {
      return Promise.resolve(sessionList(getAccountId()));
    }
    return mock(input, init);
  });
}

it("keeps the dashboard visible and shares profile verification on repeated focus", async () => {
  const verification = deferResponse();
  const active = { ...managedSessions[0]!, id: "device-4", isCurrent: false };
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/sessions")) {
      return sessionList(profile.id, [...managedSessions, active]);
    }
    return verification.promise;
  }).mockResolvedValueOnce(validSession());
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("focus"));
    await flushPromises();

    expect(page.get("#account-name").text()).toBe("Ana");
    expect(page.get("#sessions-heading").text()).toBe("Minhas sessões");
    expect(page.findAll("li")).toHaveLength(4);
    const actions = page.findAll("li button");
    for (const action of actions) {
      expect(action.attributes("disabled")).toBeDefined();
      await action.trigger("click");
    }
    expect(page.get("#sign-out").attributes("disabled")).toBeDefined();
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      expect.stringMatching(/\/auth\/session$/),
      expect.stringMatching(/\/auth\/sessions$/),
      expect.stringMatching(/\/auth\/session$/),
    ]);

    verification.resolve(validSession({ ...profile, name: "Ana Paula" }));
    await flushPromises();

    expect(page.get("#account-name").text()).toBe("Ana Paula");
    expect(page.findAll("li")).toHaveLength(4);
    expect(page.findAll("li button").every((button) => button.attributes("disabled") === undefined)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  } finally {
    page.unmount();
    verification.resolve(validSession());
  }
});

it("clears private content as soon as verification returns 401 while login navigation is pending", async () => {
  const verification = deferResponse();
  const navigation = deferResponse();
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) =>
    String(input).endsWith("/auth/sessions")
      ? sessionList(profile.id, managedSessions)
      : verification.promise,
  ).mockResolvedValueOnce(validSession());
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  const restoreLogin = router.beforeEach(async (to) => {
    if (to.name === "login") await navigation.promise;
  });
  try {
    await flushPromises();
    window.dispatchEvent(new Event("focus"));
    await flushPromises();
    expect(page.findAll("li")).toHaveLength(3);

    verification.resolve(new Response(null, { status: 401 }));
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("private-area");
    expect(page.find("#account-name").exists()).toBe(false);
    expect(page.find("#sessions-heading").exists()).toBe(false);

    navigation.resolve(new Response());
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("login");
  } finally {
    restoreLogin();
    page.unmount();
    verification.resolve(new Response(null, { status: 401 }));
    navigation.resolve(new Response());
  }
});

it.each(["focus", "retry"])("ignores %s and a stale verification while redirecting after a list 401", async (event) => {
  const originalCheck = deferResponse();
  const originalList = deferResponse();
  const loginNavigation = deferResponse();
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/sessions")) return originalList.promise;
    return originalCheck.promise;
  }).mockResolvedValueOnce(validSession());
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  const removeGuard = router.beforeEach(async (to) => {
    if (to.name === "login") await loginNavigation.promise;
  });
  try {
    await flushPromises();
    window.dispatchEvent(new Event("focus"));
    expect(fetchMock).toHaveBeenCalledTimes(3);

    originalList.resolve(new Response(null, { status: 401 }));
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("private-area");
    expect(page.find("#account-name").exists()).toBe(false);
    expect(page.find("#sessions-heading").exists()).toBe(false);

    const retry = page.get(".dashboard-session-state button");
    expect(retry.attributes("disabled")).toBeDefined();

    if (event === "focus") {
      window.dispatchEvent(new Event("focus"));
    } else {
      await retry.trigger("click");
    }

    originalCheck.resolve(validSession());
    await flushPromises();

    expect.soft(page.find("#account-name").exists()).toBe(false);
    expect.soft(page.find("#sessions-heading").exists()).toBe(false);
    expect.soft(fetchMock).toHaveBeenCalledTimes(3);

    loginNavigation.resolve(new Response());
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("login");
  } finally {
    removeGuard();
    page.unmount();
    loginNavigation.resolve(new Response());
    originalCheck.resolve(validSession());
    originalList.resolve(new Response(null, { status: 401 }));
  }
});

it("keeps retry authoritative after a list 401 aborts login navigation", async () => {
  const originalCheck = deferResponse();
  const originalList = deferResponse();
  const retryCheck = deferResponse();
  const sessionFetch = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(validSession())
    .mockReturnValueOnce(originalCheck.promise)
    .mockReturnValueOnce(retryCheck.promise);
  const listFetch = vi.fn<typeof fetch>()
    .mockReturnValueOnce(originalList.promise)
    .mockImplementation(async () => sessionList(profile.id, managedSessions));
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).endsWith("/auth/sessions") ? listFetch(input, init) : sessionFetch(input, init),
  );

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  let blockLogin = true;
  const removeGuard = router.beforeEach((to) => to.name !== "login" || !blockLogin);
  try {
    await flushPromises();
    window.dispatchEvent(new Event("focus"));
    expect(sessionFetch).toHaveBeenCalledTimes(2);

    originalList.resolve(new Response(null, { status: 401 }));
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("private-area");
    expect(page.find("#account-name").exists()).toBe(false);

    blockLogin = false;
    const retry = page.get(".dashboard-session-state button");
    expect(retry.attributes("disabled")).toBeUndefined();
    await retry.trigger("click");
    expect(sessionFetch).toHaveBeenCalledTimes(3);

    originalCheck.resolve(validSession());
    await flushPromises();

    expect.soft(page.find("#account-name").exists()).toBe(false);
    expect.soft(page.find("#sessions-heading").exists()).toBe(false);
    expect.soft(listFetch).toHaveBeenCalledTimes(1);

    retryCheck.resolve(new Response(null, { status: 401 }));
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("login");
  } finally {
    removeGuard();
    page.unmount();
    originalCheck.resolve(validSession());
    originalList.resolve(new Response(null, { status: 401 }));
    retryCheck.resolve(new Response(null, { status: 401 }));
  }
});

it("renders the authenticated account’s sessions, dates, and current device", async () => {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/sessions")) {
      return sessionList(profile.id, managedSessions);
    }
    return validSession();
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();

    expect(page.get("#sessions-heading").text()).toBe("Minhas sessões");
    const rows = page.findAll("li");
    expect(rows).toHaveLength(3);
    expect(rows[0]?.text()).toContain("Ativa");
    expect(rows[0]?.text()).toContain("Sessão atual");
    expect(rows[1]?.text()).toContain("Revogada");
    expect(rows[2]?.text()).toContain("Vencida");
    expect(page.findAll("time").map((time) => time.attributes("datetime"))).toEqual([
      expiresAt, expiresAt, expiresAt,
    ]);
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/sessions$/),
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );
  } finally {
    page.unmount();
  }
});

it("offers revocation only for another active session and reloads the list on success", async () => {
  const otherSession = { ...managedSessions[0]!, id: "device-4", isCurrent: false };
  const revocation = deferResponse();
  let sessions = [...managedSessions, otherSession];
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const path = String(input);
    if (path.endsWith("/auth/sessions/device-4/revoke")) return revocation.promise;
    if (path.endsWith("/auth/sessions")) return sessionList(profile.id, sessions);
    return validSession();
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();

    const rows = page.findAll("li");
    expect(page.findAll("li button").filter((button) => button.text() === "Revogar")).toHaveLength(1);
    const revoke = rows[3]!.get("button");
    expect(revoke.text()).toBe("Revogar");
    await revoke.trigger("click");
    expect(revoke.attributes("disabled")).toBeDefined();
    expect(revoke.text()).toBe("Revogando…");
    await revoke.trigger("click");

    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/sessions\/device-4\/revoke$/),
      expect.objectContaining({ method: "PATCH", credentials: "include" }),
    );
    sessions = [...managedSessions, { ...otherSession, status: "revoked" }];
    revocation.resolve(new Response(null, { status: 204 }));
    await flushPromises();

    const updatedRows = page.findAll("li");
    expect(updatedRows[3]?.text()).toContain("Revogada");
    expect(page.get('[role="status"]').text()).toBe("Sessão revogada.");
    expect(page.findAll("li button").some((button) => button.text() === "Revogar")).toBe(false);
    expect(updatedRows[0]?.text()).toContain("Sessão atual");
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/sessions$/),
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );
    expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/revoke"))).toHaveLength(1);
  } finally {
    page.unmount();
    revocation.resolve(new Response(null, { status: 204 }));
  }
});

it("removes an ended session and reloads the list on success", async () => {
  const otherActive = { ...managedSessions[0]!, id: "device-4", isCurrent: false };
  const removal = deferResponse();
  let sessions = [...managedSessions, otherActive];
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const path = String(input);
    if (path.endsWith("/auth/sessions/device-2") && init?.method === "DELETE") return removal.promise;
    if (path.endsWith("/auth/sessions")) return sessionList(profile.id, sessions);
    return validSession();
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();

    const rows = page.findAll("li");
    expect(rows.map((row) => row.findAll("button")[0]?.text())).toEqual([
      undefined, "Remover", "Remover", "Revogar",
    ]);
    const remove = rows[1]!.get("button");
    await remove.trigger("click");
    expect(remove.attributes("disabled")).toBeDefined();
    expect(remove.text()).toBe("Removendo…");
    await remove.trigger("click");

    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/sessions\/device-2$/),
      expect.objectContaining({ method: "DELETE", credentials: "include" }),
    );
    sessions = sessions.filter(({ id }) => id !== "device-2");
    removal.resolve(new Response(null, { status: 204 }));
    await flushPromises();

    const updatedRows = page.findAll("li");
    expect(updatedRows).toHaveLength(3);
    expect(updatedRows[0]?.text()).toContain("Sessão atual");
    expect(updatedRows[1]?.text()).toContain("Vencida");
    expect(page.get('[role="status"]').text()).toBe("Sessão removida.");
    expect(updatedRows[2]?.text()).toContain("Revogar");
    expect(page.text()).not.toContain("Revogada");
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/sessions$/),
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1);
  } finally {
    page.unmount();
    removal.resolve(new Response(null, { status: 204 }));
  }
});

it.each([
  { action: "Revogar", method: "PATCH", targetStatus: "active", confirmation: "Sessão revogada." },
  { action: "Remover", method: "DELETE", targetStatus: "revoked", confirmation: "Sessão removida." },
])("keeps the confirmation of $action while the list is loading, fails and recovers", async ({
  action, method, targetStatus, confirmation,
}) => {
  const current = managedSessions[0]!;
  const target = { ...managedSessions[1]!, status: targetStatus };
  const updatedSessions = method === "PATCH" ? [current, { ...target, status: "revoked" }] : [current];
  const listRefresh = deferResponse();
  const profileRetry = deferResponse();
  const listRetry = deferResponse();
  let listRequests = 0;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    if (init?.method === method) return new Response(null, { status: 204 });
    if (String(input).endsWith("/auth/sessions")) {
      const responses = [
        () => sessionList(profile.id, [current, target]),
        () => listRefresh.promise,
        () => listRetry.promise,
      ];
      return responses[listRequests++]!();
    }
    return profileRetry.promise;
  }).mockResolvedValueOnce(validSession());
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();
    const button = page.findAll("li")[1]!.get("button");
    expect(button.text()).toBe(action);
    await button.trigger("click");
    await flushPromises();
    const sessions = () => page.get('section[aria-labelledby="sessions-heading"]');
    const statusMessages = () => sessions().findAll('[role="status"]').map((status) => status.text());
    expect.soft(statusMessages()).toEqual([confirmation, "Consultando suas sessões…"]);
    expect(page.findAll("li")).toHaveLength(0);

    listRefresh.resolve(new Response(null, { status: 503 }));
    await flushPromises();
    expect.soft(statusMessages()).toEqual([confirmation]);
    expect(sessions().get('[role="alert"]').text()).toBe("Não foi possível consultar suas sessões.");
    const retry = sessions().get("button");
    expect(retry.text()).toBe("Consultar novamente");
    await retry.trigger("click");
    expect(page.get("#account-name").text()).toBe("Ana");
    expect(statusMessages()).toEqual([confirmation]);
    expect(retry.attributes("disabled")).toBeDefined();

    profileRetry.resolve(validSession());
    await flushPromises();
    expect.soft(statusMessages()).toEqual([confirmation, "Consultando suas sessões…"]);
    listRetry.resolve(sessionList(profile.id, updatedSessions));
    await flushPromises();

    expect.soft(statusMessages()).toEqual([confirmation]);
    expect(sessions().find('[role="alert"]').exists()).toBe(false);
    expect(sessions().findAll("li")).toHaveLength(updatedSessions.length);
    expect(sessions().findAll("li button").map((control) => control.text())).toEqual(
      method === "PATCH" ? ["Remover"] : [],
    );
    expect(fetchMock.mock.calls.map(([, init]) => init?.method)).toEqual([
      "GET", "GET", method, "GET", "GET", "GET",
    ]);
  } finally {
    page.unmount();
    listRefresh.resolve(sessionList(profile.id));
    profileRetry.resolve(validSession());
    listRetry.resolve(sessionList(profile.id));
  }
});

it.each([
  { event: "a temporary verification failure", status: 503, retainConfirmation: true },
  { event: "account switch", status: 200, retainConfirmation: false },
  { event: "session expiry", status: 401, retainConfirmation: false },
])("handles the previous confirmation after $event", async ({ status, retainConfirmation }) => {
  const otherProfile = { ...profile, id: "user-2", name: "Marina" };
  let verifiedProfile = profile;
  let removed = false;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    if (init?.method === "DELETE") {
      removed = true;
      return new Response(null, { status: 204 });
    }
    if (String(input).endsWith("/auth/sessions")) {
      return sessionList(verifiedProfile.id, removed ? managedSessions.slice(0, 1) : managedSessions.slice(0, 2));
    }
    return validSession(verifiedProfile);
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  const restoreLogin = router.beforeEach((to) => to.name !== "login");
  try {
    await flushPromises();
    await page.findAll("li")[1]!.get("button").trigger("click");
    await flushPromises();
    expect(page.get('[role="status"]').text()).toBe("Sessão removida.");

    if (status === 200) {
      verifiedProfile = otherProfile;
    } else {
      fetchMock.mockResolvedValueOnce(new Response(null, { status }));
    }
    window.dispatchEvent(new Event("focus"));
    await flushPromises();

    expect(page.get(status === 200 ? "#account-name" : '[role="alert"]').text()).toBe(
      status === 200 ? "Marina" : "Não foi possível verificar sua sessão.",
    );
    expect(page.text().includes("Sessão removida.")).toBe(retainConfirmation);

    verifiedProfile = profile;
    window.dispatchEvent(new Event("focus"));
    await flushPromises();
    expect(page.get("#account-name").text()).toBe("Ana");
    expect(page.findAll("li")).toHaveLength(1);
    expect(page.text().includes("Sessão removida.")).toBe(retainConfirmation);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1);
  } finally {
    restoreLogin();
    page.unmount();
  }
});

it.each([
  {
    action: "Revogar",
    method: "PATCH",
    path: "/auth/sessions/device-4/revoke",
    target: { ...managedSessions[0]!, id: "device-4", isCurrent: false },
  },
  {
    action: "Remover",
    method: "DELETE",
    path: "/auth/sessions/device-2",
    target: managedSessions[1]!,
  },
] as const)("requires a new login when $action returns 401", async ({ action, method, path, target }) => {
  const mutation = deferResponse();
  let sessionExpired = false;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith(path) && init?.method === method) return mutation.promise;
    if (url.endsWith("/auth/sessions")) {
      return sessionList(profile.id, [managedSessions[0]!, target]);
    }
    if (url.endsWith("/auth/session") && sessionExpired) {
      return new Response(null, { status: 401 });
    }
    return validSession();
  });
  vi.stubGlobal("fetch", fetchMock);
  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();
    expect(page.text()).toContain("Minhas sessões");
    const targetRow = page.findAll("li")[1]!;
    const actionButton = targetRow.findAll("button").find((button) => button.text() === action);
    expect(actionButton).toBeDefined();
    await actionButton!.trigger("click");
    expect(fetchMock.mock.calls.some(([input, init]) => String(input).endsWith(path) && init?.method === method)).toBe(true);

    sessionExpired = true;
    mutation.resolve(new Response(null, { status: 401 }));
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("login");
    expect(page.get("h1").text()).toBe("Entre no Radar Local");
    expect(page.text()).not.toContain("Olá, Ana.");
    expect(page.text()).not.toContain("Minhas sessões");
  } finally {
    page.unmount();
  }
});

it.each([
  { arrival: "before", account: "different" },
  { arrival: "after", account: "different" },
  { arrival: "before", account: "same" },
  { arrival: "after", account: "same" },
] as const)(
  "keeps the new login for the $account account when the old session's 401 arrives $arrival confirmation",
  async ({ arrival, account }) => {
    const newProfile = account === "same"
      ? profile
      : { id: "user-2", name: "Marina", role: "DEVELOPER" };
    const mutation = deferResponse();
    const revalidation = deferResponse();
    let signedInAgain = false;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/auth/sessions/device-2") && init?.method === "DELETE") {
        return mutation.promise;
      }
      if (url.endsWith("/auth/sessions")) {
        return signedInAgain
          ? sessionList(newProfile.id, managedSessions)
          : sessionList(profile.id, managedSessions.slice(0, 2));
      }
      if (signedInAgain) return (await revalidation.promise).clone();
      return validSession();
    });
    vi.stubGlobal("fetch", fetchMock);
    await router.push("/login");
    await router.push("/dashboard");
    const page = mount(App, { global: { plugins: [router] } });

    try {
      await flushPromises();
      expect(page.text()).toContain("Olá, Ana.");
      const actionButton = page.findAll("li")[1]!
        .findAll("button")
        .find((button) => button.text() === "Remover");
      expect(actionButton).toBeDefined();
      await actionButton!.trigger("click");
      expect(fetchMock.mock.calls.some(([input, init]) =>
        String(input).endsWith("/auth/sessions/device-2") && init?.method === "DELETE",
      )).toBe(true);

      signedInAgain = true;
      window.dispatchEvent(new Event("focus"));
      await flushPromises();
      expect(page.text()).toContain("Minhas sessões");
      expect(page.findAll("li")).toHaveLength(2);
      expect(actionButton!.attributes("disabled")).toBeDefined();

      if (arrival === "before") {
        mutation.resolve(new Response(null, { status: 401 }));
        await flushPromises();
      }
      revalidation.resolve(validSession(newProfile));
      await flushPromises();
      expect(page.text()).toContain(`Olá, ${newProfile.name}.`);
      if (arrival === "after") {
        mutation.resolve(new Response(null, { status: 401 }));
        await flushPromises();
      }

      expect(router.currentRoute.value.path).toBe("/dashboard");
      expect(page.text()).toContain(`Olá, ${newProfile.name}.`);
      expect(page.findAll("li")).toHaveLength(3);
    } finally {
      page.unmount();
    }
  },
);

it.each([
  { action: "Revogar", method: "PATCH", targetStatus: "active", result: ["Ativa", "Revogada"] },
  { action: "Remover", method: "DELETE", targetStatus: "revoked", result: ["Ativa"] },
])("recovers the list when the response to $action is lost", async ({ action, method, targetStatus, result }) => {
  const target = { id: "device-2", expiresAt, status: targetStatus, isCurrent: false };
  let sessions = [managedSessions[0]!, target];
  const refresh = deferResponse();
  let listRequests = 0;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const path = String(input);
    if (init?.method === method) {
      sessions = method === "PATCH"
        ? [sessions[0]!, { ...target, status: "revoked" }]
        : [sessions[0]!];
      throw new TypeError("Lost response");
    }
    if (path.endsWith("/auth/sessions")) {
      return ++listRequests === 1 ? sessionList(profile.id, sessions) : refresh.promise;
    }
    return validSession();
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();
    const change = page.findAll("li")[1]!.get("button");
    expect(change.text()).toBe(action);
    await change.trigger("click");
    await flushPromises();

    expect(page.get('[role="alert"]').text()).toContain("Não foi possível confirmar");
    const consult = page.findAll("button").find((button) => button.text() === "Consultar novamente");
    expect(consult).toBeDefined();
    expect(change.attributes("disabled")).toBeDefined();
    expect(fetchMock.mock.calls.map(([, init]) => init?.method)).toEqual(["GET", "GET", method]);

    await consult!.trigger("click");
    await flushPromises();
    expect(page.get('[role="status"]').text()).toBe("Consultando suas sessões…");
    expect(page.findAll("li")).toHaveLength(0);
    expect(fetchMock.mock.calls.slice(-2).map(([input]) => String(input))).toEqual([
      expect.stringMatching(/\/auth\/session$/),
      expect.stringMatching(/\/auth\/sessions$/),
    ]);

    refresh.resolve(sessionList(profile.id, sessions));
    await flushPromises();

    const rows = page.findAll("li");
    expect(rows).toHaveLength(result.length);
    result.forEach((status, index) => expect(rows[index]!.text()).toContain(status));
    expect(page.find('[role="alert"]').exists()).toBe(false);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === method)).toHaveLength(1);
  } finally {
    page.unmount();
    refresh.resolve(sessionList(profile.id));
  }
});

it.each([true, false])(
  "handles a lost mutation response after focus confirms the same account (%s)",
  async (sameAccount) => {
    const account = sameAccount ? profile : { ...profile, id: "user-2", name: "Marina" };
    const target = { ...managedSessions[0]!, id: "device-2", isCurrent: false };
    const startingSessions = [managedSessions[0]!, target];
    const focusSessions = sameAccount ? startingSessions : [{ ...managedSessions[0]!, id: "device-3" }];
    const appliedSessions = [managedSessions[0]!, { ...target, status: "revoked" }];
    let loseResponse!: () => void;
    const revocation = new Promise<Response>((_resolve, reject) => {
      loseResponse = () => reject(new TypeError("Lost response"));
    });
    const refresh = deferResponse();
    let listRequests = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      if (init?.method === "PATCH") return revocation;
      if (String(input).endsWith("/auth/sessions")) {
        listRequests++;
        if (listRequests === 1) return sessionList(profile.id, startingSessions);
        if (!sameAccount) return sessionList(account.id, focusSessions);
        return refresh.promise;
      }
      return validSession(account);
    });
    fetchMock.mockResolvedValueOnce(validSession());
    vi.stubGlobal("fetch", fetchMock);

    await router.push("/login");
    await router.push("/dashboard");
    const page = mount(App, { global: { plugins: [router] } });
    try {
      await flushPromises();
      await page.findAll("li")[1]!.get("button").trigger("click");
      window.dispatchEvent(new Event("focus"));
      await flushPromises();
      expect(page.get("#account-name").text()).toBe(account.name);
      expect(listRequests).toBe(sameAccount ? 1 : 2);
      expect(page.findAll("li")).toHaveLength(focusSessions.length);

      loseResponse();
      await flushPromises();
      expect(page.find('[role="alert"]').exists()).toBe(false);
      expect(listRequests).toBe(2);
      expect(page.findAll("li")).toHaveLength(sameAccount ? 0 : 1);
      expect(page.findAll('[role="status"]').map((status) => status.text())).toEqual(
        sameAccount ? ["Consultando suas sessões…"] : [],
      );

      refresh.resolve(sessionList(account.id, appliedSessions));
      await flushPromises();
      expect(page.findAll("li")).toHaveLength(sameAccount ? 2 : 1);
      expect(page.findAll("li")[sameAccount ? 1 : 0]!.text()).toContain(
        sameAccount ? "Revogada" : "Sessão atual",
      );
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH")).toHaveLength(1);
    } finally {
      page.unmount();
      loseResponse();
      refresh.resolve(sessionList(account.id));
    }
  },
);

const removalRefusal = "A sessão ainda está ativa e não pode ser removida.";
const refreshedSessions = managedSessions.map((session) =>
  session.id === "device-2" ? { ...session, status: "active" } : session,
);

it("explains a removal refusal and refreshes the still-active session", async () => {
  const refresh = deferResponse();
  const removal = deferResponse();
  let listRequests = 0;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const path = String(input);
    if (path.endsWith("/auth/sessions/device-2") && init?.method === "DELETE") return removal.promise;
    if (path.endsWith("/auth/sessions")) {
      return ++listRequests === 1 ? sessionList(profile.id, managedSessions) : refresh.promise;
    }
    return validSession();
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();
    const remove = page.findAll("li")[1]!.get("button");
    expect(remove.text()).toBe("Remover");
    await remove.trigger("click");
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/sessions\/device-2$/),
      expect.objectContaining({ method: "DELETE", credentials: "include" }),
    );

    removal.resolve(new Response(null, { status: 409 }));
    await flushPromises();
    expect(page.get('[role="alert"]').text()).toBe(removalRefusal);
    expect(listRequests).toBe(2);
    expect(page.get('[role="status"]').text()).toBe("Consultando suas sessões…");

    refresh.resolve(sessionList(profile.id, refreshedSessions));
    await flushPromises();
    const rows = page.findAll("li");
    expect(rows).toHaveLength(3);
    expect(rows[0]!.text()).toContain("Sessão atual");
    expect(rows[1]!.text()).toContain("Ativa");
    expect(rows[1]!.get("button").text()).toBe("Revogar");
    expect(page.get('[role="alert"]').text()).toBe(removalRefusal);
    expect(router.currentRoute.value.name).toBe("private-area");
  } finally {
    page.unmount();
    removal.resolve(new Response(null, { status: 409 }));
    refresh.resolve(sessionList(profile.id));
  }
});

it.each([
  { firstStatus: 409, sameAccount: true },
  { firstStatus: 503, sameAccount: true },
  { firstStatus: 409, sameAccount: false },
  { firstStatus: 503, sameAccount: false },
])(
  "handles a removal refusal with $firstStatus arriving first and same account $sameAccount on retry",
  async ({ firstStatus, sameAccount }) => {
    const otherProfile = { ...profile, id: "user-2", name: "Marina" };
    const confirmedProfile = sameAccount ? profile : otherProfile;
    const otherExpiry = "2031-01-01T12:00:00.000Z";
    const otherSessions = [{ ...managedSessions[0]!, id: "device-4", expiresAt: otherExpiry }];
    const removal = deferResponse();
    const focusCheck = deferResponse();
    const retryCheck = deferResponse();
    let listRequests = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const path = String(input);
      if (path.endsWith("/auth/sessions/device-2") && init?.method === "DELETE") return removal.promise;
      if (path.endsWith("/auth/sessions")) {
        if (++listRequests === 1) return sessionList(profile.id, managedSessions);
        return sessionList(confirmedProfile.id, sameAccount ? refreshedSessions : otherSessions);
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    fetchMock.mockResolvedValueOnce(validSession());
    vi.stubGlobal("fetch", fetchMock);

    await router.push("/login");
    await router.push("/dashboard");
    const page = mount(App, { global: { plugins: [router] } });
    try {
      await flushPromises();
      const remove = page.findAll("li")[1]!.get("button");
      expect(remove.text()).toBe("Remover");
      await remove.trigger("click");
      expect(remove.attributes("disabled")).toBeDefined();
      expect(remove.text()).toBe("Removendo…");

      fetchMock.mockReturnValueOnce(focusCheck.promise);
      window.dispatchEvent(new Event("focus"));
      await flushPromises();
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.stringMatching(/\/auth\/session$/),
        expect.objectContaining({ method: "GET", credentials: "include" }),
      );
      expect(page.get("#account-name").text()).toBe("Ana");
      expect(page.findAll("li")).toHaveLength(3);
      expect(page.findAll("li button").every((button) => button.attributes("disabled") !== undefined)).toBe(true);

      const refuseRemoval = () => removal.resolve(new Response(null, { status: 409 }));
      const failFocusCheck = () => focusCheck.resolve(new Response(null, { status: 503 }));
      const [first, second] = firstStatus === 409
        ? [refuseRemoval, failFocusCheck]
        : [failFocusCheck, refuseRemoval];
      first();
      await flushPromises();
      expect(page.get("#account-name").text()).toBe("Ana");
      expect(page.findAll("li")).toHaveLength(3);
      expect(page.findAll("li button").every((button) => button.attributes("disabled") !== undefined)).toBe(true);
      expect(listRequests).toBe(1);

      second();
      await flushPromises();
      expect(page.get('[role="alert"]').text()).toBe("Não foi possível verificar sua sessão.");
      expect(page.get("#account-name").text()).toBe("Ana");
      expect(page.findAll("li")).toHaveLength(3);
      expect(page.findAll("li button").every((button) => button.attributes("disabled") !== undefined)).toBe(true);
      expect(page.text()).not.toContain(removalRefusal);
      expect(listRequests).toBe(1);

      const retry = page.get(".dashboard-session-state button");
      expect(retry.text()).toBe("Tentar novamente");
      fetchMock.mockReturnValueOnce(retryCheck.promise);
      await retry.trigger("click");
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.stringMatching(/\/auth\/session$/),
        expect.objectContaining({ method: "GET", credentials: "include" }),
      );
      expect(page.get("#account-name").text()).toBe("Ana");
      expect(page.findAll("li")).toHaveLength(3);
      expect(page.findAll("li button").every((button) => button.attributes("disabled") !== undefined)).toBe(true);
      expect(listRequests).toBe(1);

      retryCheck.resolve(validSession(confirmedProfile));
      await flushPromises();
      expect(page.get("#account-name").text()).toBe(confirmedProfile.name);
      expect(listRequests).toBe(2);
      expect(page.findAll('[role="alert"]').map((alert) => alert.text())).toEqual(
        sameAccount ? [removalRefusal] : [],
      );
      const rows = page.findAll("li");
      expect(rows.map((row) => row.get("time").attributes("datetime"))).toEqual(
        sameAccount ? [expiresAt, expiresAt, expiresAt] : [otherExpiry],
      );
      const activeRows = rows.filter((row) => row.text().includes("Ativa"));
      expect(activeRows.map((row) => row.findAll("button")[0]?.text())).toEqual(
        sameAccount ? [undefined, "Revogar"] : [undefined],
      );
    } finally {
      page.unmount();
      removal.resolve(new Response(null, { status: 409 }));
      focusCheck.resolve(new Response(null, { status: 503 }));
      retryCheck.resolve(validSession(confirmedProfile));
    }
  },
);

it.each([true, false])(
  "keeps a removal refusal after a divergent list only if the same account is reconfirmed (%s)",
  async (sameAccount) => {
    const otherProfile = { ...profile, id: "user-2", name: "Marina" };
    const otherExpiry = "2031-01-01T12:00:00.000Z";
    const otherSessions = [{ ...managedSessions[0]!, id: "device-4", expiresAt: otherExpiry }];
    const confirmedProfile = sameAccount ? profile : otherProfile;
    const removal = deferResponse();
    const focusCheck = deferResponse();
    const divergentList = deferResponse();
    const accountConfirmation = deferResponse();
    let listRequests = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const path = String(input);
      if (path.endsWith("/auth/sessions/device-2") && init?.method === "DELETE") return removal.promise;
      if (path.endsWith("/auth/sessions")) {
        listRequests++;
        if (listRequests === 1) return sessionList(profile.id, managedSessions);
        if (listRequests === 2) return divergentList.promise;
        return sessionList(confirmedProfile.id, sameAccount ? refreshedSessions : otherSessions);
      }
      if (path.endsWith("/auth/session") && listRequests === 2) return accountConfirmation.promise;
      throw new Error(`Unexpected request: ${path}`);
    });
    fetchMock.mockResolvedValueOnce(validSession());
    vi.stubGlobal("fetch", fetchMock);

    await router.push("/login");
    await router.push("/dashboard");
    const page = mount(App, { global: { plugins: [router] } });
    try {
      await flushPromises();
      await page.findAll("li")[1]!.get("button").trigger("click");
      fetchMock.mockReturnValueOnce(focusCheck.promise);
      window.dispatchEvent(new Event("focus"));
      focusCheck.resolve(new Response(null, { status: 503 }));
      await flushPromises();
      removal.resolve(new Response(null, { status: 409 }));
      await flushPromises();
      expect(page.get("#account-name").text()).toBe("Ana");
      expect(page.get('[role="alert"]').text()).toBe("Não foi possível verificar sua sessão.");

      fetchMock.mockResolvedValueOnce(validSession());
      const retry = page.get(".dashboard-session-state button");
      expect(retry.text()).toBe("Tentar novamente");
      await retry.trigger("click");
      await flushPromises();
      expect(page.get("#account-name").text()).toBe("Ana");
      expect(page.get('[role="alert"]').text()).toBe(removalRefusal);

      divergentList.resolve(sessionList(otherProfile.id, otherSessions));
      await flushPromises();
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.stringMatching(/\/auth\/session$/),
        expect.objectContaining({ method: "GET", credentials: "include" }),
      );
      expect(page.get('[role="status"]').text()).toBe("Verificando sua sessão…");
      expect(page.find("#account-name").exists()).toBe(false);
      expect(page.find("li").exists()).toBe(false);
      expect(page.text()).not.toContain(removalRefusal);

      accountConfirmation.resolve(validSession(confirmedProfile));
      await flushPromises();
      expect(listRequests).toBe(3);
      expect(page.get("#account-name").text()).toBe(confirmedProfile.name);
      const rows = page.findAll("li");
      expect(rows.map((row) => row.get("time").attributes("datetime"))).toEqual(
        sameAccount ? [expiresAt, expiresAt, expiresAt] : [otherExpiry],
      );
      expect(rows.filter((row) => row.text().includes("Ativa"))).toHaveLength(sameAccount ? 2 : 1);
      const expectedAlerts = sameAccount ? [removalRefusal] : [];
      expect(page.findAll('[role="alert"]').map((alert) => alert.text())).toEqual(expectedAlerts);

      fetchMock
        .mockResolvedValueOnce(validSession())
        .mockResolvedValueOnce(sessionList(profile.id, refreshedSessions));
      window.dispatchEvent(new Event("focus"));
      await flushPromises();
      expect(page.get("#account-name").text()).toBe("Ana");
      expect(page.findAll("li")).toHaveLength(3);
      expect(page.findAll('[role="alert"]').map((alert) => alert.text())).toEqual(expectedAlerts);
      expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/auth/sessions")))
        .toHaveLength(sameAccount ? 3 : 4);
    } finally {
      page.unmount();
      removal.resolve(new Response(null, { status: 409 }));
      focusCheck.resolve(new Response(null, { status: 503 }));
      divergentList.resolve(sessionList(otherProfile.id));
      accountConfirmation.resolve(validSession(confirmedProfile));
    }
  },
);

it("requires a new login when listing sessions returns 401", async () => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation(async (input) =>
    String(input).endsWith("/auth/sessions")
      ? new Response(null, { status: 401 })
      : validSession(),
  ));

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("login");
    expect(page.get("h1").text()).toBe("Entre no Radar Local");
    expect(page.text()).not.toContain("Olá, Ana.");
    expect(page.text()).not.toContain("Minhas sessões");
  } finally {
    page.unmount();
  }
});

it("keeps account B’s sessions hidden while confirming B after the cookie changes", async () => {
  const accountB = { ...profile, id: "user-2", name: "Marina" };
  let currentAccount = profile;
  const confirmation = deferResponse();
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/session")) {
      return currentAccount === profile ? validSession() : confirmation.promise;
    }
    return sessionList(currentAccount.id, managedSessions);
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  currentAccount = accountB;
  const page = mount(App, { global: { plugins: [router] } });
  try {
    expect(page.text()).toContain("Olá, Ana.");
    await flushPromises();

    expect(page.find("li").exists()).toBe(false);
    expect(page.text()).not.toContain("Sessão atual");
    expect(page.text()).not.toContain("Olá, Marina.");

    confirmation.resolve(validSession(accountB));
    await flushPromises();

    expect(page.text()).toContain("Olá, Marina.");
    expect(page.text()).not.toContain("Olá, Ana.");
    expect(page.findAll("li")).toHaveLength(3);
    expect(page.text()).toContain("Sessão atual");
  } finally {
    page.unmount();
    confirmation.resolve(validSession(accountB));
  }
});

it("offers a manual query when the account changes again during confirmation", async () => {
  const accountB = { ...profile, id: "user-2", name: "Marina" };
  const accountC = { ...profile, id: "user-3", name: "Paula" };
  let currentAccount = profile;
  let listRequests = 0;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/session")) return validSession(currentAccount);

    listRequests++;
    if (listRequests === 1) currentAccount = accountB;
    if (listRequests === 2) currentAccount = accountC;
    return sessionList(currentAccount.id, managedSessions);
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();

    expect(listRequests).toBe(2);
    expect(page.find("li").exists()).toBe(false);
    const retry = page.findAll("button").find((button) => button.text() === "Consultar novamente");
    expect(retry).toBeDefined();

    await retry?.trigger("click");
    await flushPromises();

    expect(listRequests).toBe(3);
    expect(page.text()).toContain("Olá, Paula.");
    expect(page.findAll("li")).toHaveLength(3);
  } finally {
    page.unmount();
  }
});

it("discards an earlier list rejection after focus confirms another account", async () => {
  const accountB = { ...profile, id: "user-2", name: "Marina" };
  const oldList = deferResponse();
  let currentAccount = profile;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/session")) return validSession(currentAccount);
    if (currentAccount === profile) return oldList.promise;
    return sessionList(accountB.id, managedSessions);
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();
    currentAccount = accountB;
    window.dispatchEvent(new Event("focus"));
    await flushPromises();

    expect(page.text()).toContain("Olá, Marina.");
    expect(page.findAll("li")).toHaveLength(3);

    oldList.resolve(new Response(null, { status: 401 }));
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("private-area");
    expect(page.text()).toContain("Olá, Marina.");
    expect(page.findAll("li")).toHaveLength(3);
  } finally {
    page.unmount();
    oldList.resolve(sessionList(profile.id));
  }
});

it("ends the current session and requires a new login to reopen the private area", async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(validSession())
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }));
  stubSessionFetch(fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    expect(page.get("h1").text()).toBe("Minha conta");
    const logout = page.get("#sign-out");
    expect(logout.text()).toBe("Sair da conta");
    await logout.trigger("click");
    await flushPromises();

    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/logout$/),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    expect(router.currentRoute.value.path).toBe("/login");
    expect(page.get("h1").text()).toBe("Entre no Radar Local");

    await router.push("/dashboard");
    expect(router.currentRoute.value.path).toBe("/login");
    expect(page.get("h1").text()).toBe("Entre no Radar Local");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  } finally {
    page.unmount();
  }
});

it.each([
  { scenario: "the request never reaches the server", revokedOnFirstRequest: false },
  { scenario: "the response is lost after revocation", revokedOnFirstRequest: true },
])("allows logout retry when $scenario", async ({ revokedOnFirstRequest }) => {
  let sessionActive = true;
  let logoutRequests = 0;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/logout")) {
      logoutRequests++;
      if (logoutRequests === 1) {
        sessionActive = !revokedOnFirstRequest;
        throw new TypeError("Network unavailable");
      }

      sessionActive = false;
      return new Response(null, { status: 204 });
    }

    return sessionActive ? validSession() : new Response(null, { status: 401 });
  });
  stubSessionFetch(fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await page.get("#sign-out").trigger("click");
    await flushPromises();

    expect(page.get('[role="alert"]').text()).toBe("Não foi possível sair da conta.");

    window.dispatchEvent(new Event("focus"));
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("private-area");
    expect(page.get('[role="alert"]').text()).toBe("Não foi possível sair da conta.");
    expect(page.text()).not.toContain("Olá, Ana.");
    const retry = page.get("button");
    expect(retry.text()).toBe("Tentar novamente");
    expect(retry.attributes("disabled")).toBeUndefined();

    await retry.trigger("click");
    await flushPromises();

    expect(logoutRequests).toBe(2);
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/logout$/),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    expect(router.currentRoute.value.name).toBe("login");
    expect(page.get("h1").text()).toBe("Entre no Radar Local");

    await router.push("/dashboard");
    expect(router.currentRoute.value.name).toBe("login");
  } finally {
    page.unmount();
  }
});

it("requires a new login when the private area is reopened during logout", async () => {
  let completeLogout!: () => void;
  const logoutResponse = new Promise<void>((resolve) => {
    completeLogout = resolve;
  });
  let sessionActive = true;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/logout")) {
      await logoutResponse;
      sessionActive = false;
      return new Response(null, { status: 204 });
    }

    return sessionActive ? validSession() : new Response(null, { status: 401 });
  });
  stubSessionFetch(fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    const logoutButton = page.get("#sign-out");
    await logoutButton.trigger("click");
    expect(logoutButton.attributes("disabled")).toBeDefined();
    await logoutButton.trigger("click");

    await router.push("/login");
    const reopening = router.push("/dashboard");
    await flushPromises();
    const profileVisibleWhileLoggingOut = page.text().includes("Olá, Ana.");

    completeLogout();
    await reopening;
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("login");
    expect(page.get("h1").text()).toBe("Entre no Radar Local");
    expect(profileVisibleWhileLoggingOut).toBe(false);
    const logoutRequests = fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/auth/logout"));
    expect(logoutRequests).toHaveLength(1);
  } finally {
    page.unmount();
    completeLogout();
    await flushPromises();
  }
});

it("preserves a new login submitted while the previous logout is pending", async () => {
  let completeLogout!: () => void;
  const logoutResponse = new Promise<void>((resolve) => {
    completeLogout = resolve;
  });
  const nextProfile = { ...profile, id: "user-2", name: "Marina" };
  let currentProfile: typeof profile | undefined = profile;
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/logout")) {
      await logoutResponse;
      currentProfile = undefined;
      return new Response(null, { status: 204 });
    }

    if (String(input).endsWith("/auth/login")) {
      currentProfile = nextProfile;
    }

    return currentProfile ? validSession(currentProfile) : new Response(null, { status: 401 });
  });
  stubSessionFetch(fetchMock, () => currentProfile?.id ?? profile.id);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await page.get("#sign-out").trigger("click");
    await router.push("/login");

    await page.get('input[type="email"]').setValue("marina@example.com");
    await page.get('input[type="password"]').setValue("original password");
    await page.get("form").trigger("submit");
    await flushPromises();
    const requestCountBeforeLogout = fetchMock.mock.calls.length;

    completeLogout();
    await flushPromises();

    expect(requestCountBeforeLogout).toBe(2);
    expect(router.currentRoute.value.name).toBe("private-area");
    expect(page.text()).toContain("Olá, Marina.");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  } finally {
    page.unmount();
    completeLogout();
    await flushPromises();
  }
});

it("keeps private content hidden if navigation after logout is blocked", async () => {
  let removed = false;
  const logoutResponse = deferResponse();
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const path = String(input);
    if (path.endsWith("/auth/logout")) return logoutResponse.promise;
    if (path.endsWith("/auth/sessions")) {
      return sessionList(profile.id, removed ? managedSessions.slice(0, 1) : managedSessions.slice(0, 2));
    }
    if (init?.method === "DELETE") {
      removed = true;
      return new Response(null, { status: 204 });
    }
    return validSession();
  });
  vi.stubGlobal("fetch", fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  const restoreLogin = router.beforeEach((to) => to.name !== "login");
  try {
    await flushPromises();
    await page.findAll("li")[1]!.get("button").trigger("click");
    await flushPromises();
    expect(page.get('[role="status"]').text()).toBe("Sessão removida.");

    await page.get("#sign-out").trigger("click");
    expect(page.text()).not.toContain("Sessão removida.");
    logoutResponse.resolve(new Response(null, { status: 204 }));
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("private-area");
    expect(page.text()).not.toContain("Olá, Ana.");
    expect(page.text()).not.toContain("Sessão removida.");
    expect(page.get('a[href="/login"]').text()).toBe("Entrar");
    window.dispatchEvent(new Event("focus"));
    expect(fetchMock.mock.calls.map(([, init]) => init?.method)).toEqual([
      "GET", "GET", "DELETE", "GET", "POST",
    ]);
  } finally {
    restoreLogin();
    page.unmount();
    logoutResponse.resolve(new Response(null, { status: 204 }));
  }
});

it("requires a new login when an open private area is revisited after the session expires", async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(validSession())
    .mockResolvedValueOnce(validSession())
    .mockResolvedValueOnce(new Response(null, { status: 401 }));
  stubSessionFetch(fetchMock);

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    expect(page.get("h1").text()).toBe("Minha conta");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("focus"));
    await flushPromises();
    expect(page.get("h1").text()).toBe("Minha conta");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("focus"));

    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe("/login");
      expect(page.get("h1").text()).toBe("Entre no Radar Local");
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/session$/),
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );

    window.dispatchEvent(new Event("focus"));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  } finally {
    page.unmount();
  }
});

it.each([
  ["a transport failure", () => Promise.reject(new TypeError("Network unavailable"))],
  ["a server error", () => Promise.resolve(new Response(null, { status: 503 }))],
])("offers a retry after %s while revalidating the private area", async (_failure, fail) => {
  let completeRetry!: (response: Response) => void;
  const retryResponse = new Promise<Response>((resolve) => {
    completeRetry = resolve;
  });
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(validSession())
    .mockImplementationOnce(fail)
    .mockReturnValueOnce(retryResponse);
  const listFetch = vi.fn<() => Promise<Response>>(async () =>
    sessionList(profile.id, managedSessions),
  );
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).endsWith("/auth/sessions") ? listFetch() : fetchMock(input, init),
  );

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    expect(page.text()).toContain("Olá, Ana.");

    window.dispatchEvent(new Event("focus"));
    await flushPromises();

    expect(router.currentRoute.value.path).toBe("/dashboard");
    expect(page.get('[role="alert"]').text()).toBe("Não foi possível verificar sua sessão.");
    expect(page.text()).toContain("Olá, Ana.");
    expect(page.findAll("li")).toHaveLength(3);
    expect(page.findAll("li button").every((button) => button.attributes("disabled") !== undefined)).toBe(true);

    const retry = page.get(".dashboard-session-state button");
    expect(retry.text()).toBe("Tentar novamente");
    await retry.trigger("click");
    expect(page.get("#account-name").text()).toBe("Ana");
    expect(page.findAll("li")).toHaveLength(3);
    window.dispatchEvent(new Event("focus"));
    expect(fetchMock).toHaveBeenCalledTimes(3);

    completeRetry(validSession({ ...profile, name: "Ana Paula" }));
    await flushPromises();

    expect(page.get("h1").text()).toBe("Minha conta");
    expect(page.text()).toContain("Olá, Ana Paula.");
    expect(page.find('[role="alert"]').exists()).toBe(false);
    expect(page.findAll("li button").every((button) => button.attributes("disabled") === undefined)).toBe(true);
    expect(listFetch).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  } finally {
    page.unmount();
  }
});

it.each([
  {
    failure: "the login page fails to load",
    preventLogin() {
      const components = router.getRoutes().find((route) => route.name === "login")!.components!;
      const originalLogin = components.default!;
      components.default = () => Promise.reject(new Error("Login page unavailable"));
      const removeErrorHandler = router.onError(() => {});
      return () => {
        components.default = originalLogin;
        removeErrorHandler();
      };
    },
  },
  {
    failure: "navigation to login is aborted",
    preventLogin() {
      return router.beforeEach((to) => to.name !== "login");
    },
  },
])("allows a new login after session expiry when $failure", async ({ preventLogin }) => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(validSession())
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(validSession())
    .mockResolvedValueOnce(validSession({ ...profile, name: "Ana Paula" }));
  stubSessionFetch(fetchMock);

  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    expect(page.text()).toContain("Olá, Ana.");

    const restoreLogin = preventLogin();
    try {
      window.dispatchEvent(new Event("focus"));
      await flushPromises();

      expect(router.currentRoute.value.name).toBe("private-area");
      expect(page.get('[role="alert"]').text()).toBe("Não foi possível verificar sua sessão.");
      expect(page.text()).not.toContain("Olá, Ana.");
      expect(page.find('[role="status"]').exists()).toBe(false);
    } finally {
      restoreLogin();
    }

    await page.get(".dashboard-session-state button").trigger("click");
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("login");
    expect(page.get("h1").text()).toBe("Entre no Radar Local");

    await page.get('input[type="email"]').setValue("ana@example.com");
    await page.get('input[type="password"]').setValue("original password");
    await page.get("form").trigger("submit");
    await flushPromises();

    expect(router.currentRoute.value.name).toBe("private-area");
    expect(page.text()).toContain("Olá, Ana Paula.");
    expect(fetchMock).toHaveBeenCalledTimes(5);
  } finally {
    page.unmount();
  }
});

it.each([
  { role: "DEVELOPER", accountType: "Desenvolvedor", hasCheckout: true },
  { role: "ADMIN", accountType: "Administrador", hasCheckout: false },
])("shows the account, sessions and sign-out controls for $role", async ({ role, accountType, hasCheckout }) => {
  stubSessionFetch(async () => validSession({ ...profile, role }));

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    await flushPromises();

    expect(page.get("header").text()).toContain("Radar Local");
    expect(page.get("header").text()).toContain("Ana");
    expect(page.get("main h1").text()).toBe("Minha conta");
    expect(page.get('section[aria-labelledby="account-details-heading"]').text()).toContain(accountType);
    expect(page.get('section[aria-labelledby="sessions-heading"] h2').text()).toBe("Minhas sessões");
    expect(page.get('section[aria-labelledby="sign-out-heading"] button').text()).toBe("Sair da conta");
    expect(page.find('main a[href="/dashboard/checkout"]').exists()).toBe(hasCheckout);

    const navigation = page.get('button[aria-controls="dashboard-navigation"]');
    expect(navigation.attributes("aria-expanded")).toBe("false");
    await navigation.trigger("click");
    expect(navigation.attributes("aria-expanded")).toBe("true");
    expect(page.get('#dashboard-navigation [aria-current="page"]').text()).toBe("Conta");
  } finally {
    page.unmount();
  }
});

it("announces session list loading, error, retry and the empty result in the sessions card", async () => {
  const initialList = deferResponse();
  const refreshedList = deferResponse();
  let listRequests = 0;
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation(async (input) => {
    if (String(input).endsWith("/auth/sessions")) {
      return ++listRequests === 1 ? initialList.promise : refreshedList.promise;
    }
    return validSession();
  }));

  await router.push("/login");
  await router.push("/dashboard");
  const page = mount(App, { global: { plugins: [router] } });
  try {
    const sessions = () => page.get('section[aria-labelledby="sessions-heading"]');
    expect(sessions().get('[role="status"]').text()).toBe("Consultando suas sessões…");

    initialList.resolve(new Response(null, { status: 503 }));
    await flushPromises();
    expect(sessions().get('[role="alert"]').text()).toBe("Não foi possível consultar suas sessões.");

    await sessions().get("button").trigger("click");
    await flushPromises();
    expect(sessions().get('[role="status"]').text()).toBe("Consultando suas sessões…");

    refreshedList.resolve(sessionList(profile.id));
    await flushPromises();
    expect(sessions().get('[role="status"]').text()).toBe("Nenhuma sessão encontrada.");
    expect(sessions().find('[role="alert"]').exists()).toBe(false);
  } finally {
    page.unmount();
    initialList.resolve(sessionList(profile.id));
    refreshedList.resolve(sessionList(profile.id));
  }
});
