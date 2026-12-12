"use client";

export class ClientApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, message: string, code = "ERROR", details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Fetch wrapper for course APIs. A 401 sends the browser back to the login
 * page (the session expired); other errors surface the server's safe message.
 */
export async function apiFetch<T = unknown>(input: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(input, { cache: "no-store", ...init, headers });
  let payload: { error?: string; code?: string; details?: unknown } & Record<string, unknown> = {};
  const text = await response.text();
  try {
    payload = JSON.parse(text);
    if (!payload || typeof payload !== "object") throw new Error();
  } catch {
    const message = "The course service returned an unexpected response. Please try again.";
    if (response.ok) throw new ClientApiError(502, message, "BAD_RESPONSE");
    payload = { error: message };
  }
  if (response.status === 401 && typeof window !== "undefined") {
    const callback = `${window.location.pathname}${window.location.search}`;
    window.location.assign(`/login?callbackUrl=${encodeURIComponent(callback)}&reason=expired`);
    throw new ClientApiError(401, "Your session expired. Sign in again.", "UNAUTHORIZED");
  }
  if (!response.ok) throw new ClientApiError(response.status, payload.error ?? `Request failed (${response.status}).`, payload.code ?? "ERROR", payload.details);
  return payload as T;
}

export function postJson<T = unknown>(input: string, body: unknown): Promise<T> {
  return apiFetch<T>(input, { method: "POST", body: JSON.stringify(body) });
}
