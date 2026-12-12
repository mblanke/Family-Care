// Plain-language copy per failure. A server `detail` wins only when it reads like
// a sentence for a person (e.g. "Wrong username or password") — never on a 5xx.
const STATUS_COPY: Record<number, string> = {
  401: "Please sign in again",
  403: "You don't have permission to do that",
  404: "That item no longer exists",
};
export const NETWORK_COPY = "Can't reach the family server";
const SERVER_COPY = "The family server had a problem — try again in a minute";

function isHumanSentence(detail: unknown): detail is string {
  // FastAPI 422s send an array; ids/codes ("not_found") have no spaces.
  return typeof detail === "string" && /\s/.test(detail.trim()) && detail.length < 200 && !/[_{}<>]/.test(detail);
}

export function errorMessage(status: number, detail: unknown): string {
  if (status >= 500) return SERVER_COPY;
  if (isHumanSentence(detail)) return detail;
  return STATUS_COPY[status] ?? "That didn't work — please try again";
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(NETWORK_COPY);
  }
  if (!res.ok) throw new Error(errorMessage(res.status, (await res.json().catch(() => ({}))).detail));
  return res.status === 204 ? (undefined as T) : res.json();
}
export const api = {
  get: <T>(p: string) => req<T>("GET", p),
  post: <T>(p: string, b?: unknown) => req<T>("POST", p, b),
  put: <T>(p: string, b?: unknown) => req<T>("PUT", p, b),
  delete: <T>(p: string) => req<T>("DELETE", p),
};
