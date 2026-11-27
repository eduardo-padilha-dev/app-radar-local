import { deleteWithoutContent, get, patchWithoutContent, post, postWithoutContent } from "../../shared/http/client";

interface LoginInput {
  email: string;
  password: string;
}

export interface SessionProfile {
  id: string;
  name: string;
  role: "DEVELOPER" | "ADMIN";
}

export interface ManagedSession {
  id: string;
  expiresAt: string;
  status: "active" | "revoked" | "expired";
  isCurrent: boolean;
}

export interface ManagedSessionList {
  accountId: string;
  sessions: ManagedSession[];
}

let pendingLogout: Promise<void> | undefined;

function afterLogout<T>(request: () => Promise<T>): Promise<T> {
  // The logout response can clear the cookie used by either request.
  return pendingLogout ? pendingLogout.then(request, request) : request();
}

export function login(input: LoginInput): Promise<SessionProfile> {
  return afterLogout(() => post<SessionProfile>("/auth/login", input, { credentials: "include" }));
}

export function getSession(): Promise<SessionProfile> {
  return afterLogout(() => get<SessionProfile>("/auth/session", { credentials: "include" }));
}

export function listSessions(): Promise<ManagedSessionList> {
  return afterLogout(() => get<ManagedSessionList>("/auth/sessions", { credentials: "include" }));
}

export function revokeSession(id: string): Promise<void> {
  return patchWithoutContent(`/auth/sessions/${encodeURIComponent(id)}/revoke`, { credentials: "include" });
}

export function removeSession(id: string): Promise<void> {
  return deleteWithoutContent(`/auth/sessions/${encodeURIComponent(id)}`, { credentials: "include" });
}

export function logout(): Promise<void> {
  pendingLogout ??= postWithoutContent("/auth/logout", { credentials: "include" }).finally(() => {
    pendingLogout = undefined;
  });
  return pendingLogout;
}
