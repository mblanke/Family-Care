// Browser-side Web Push: feature-detect, subscribe via the SW, register with the API.
// All functions degrade quietly — if anything is unsupported (notably older iOS, or a PWA
// that isn't installed to the home screen), the caller just hides the enable button and the
// on-screen "Needs attention" feed carries the load.
import { api } from "../api/client";

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  if (!pushSupported()) return "unsupported";
  return Notification.permission;
}

// VAPID public keys are base64url; PushManager wants a BufferSource. Back it with an
// explicit ArrayBuffer so the type is Uint8Array<ArrayBuffer> (TS's BufferSource excludes
// SharedArrayBuffer-backed views).
function urlB64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Request permission, subscribe, and register with the API. Returns true on success. */
export async function enablePush(): Promise<boolean> {
  if (!pushSupported()) return false;

  const { public_key } = await api.get<{ public_key: string }>("/api/push/vapid-public-key");
  if (!public_key) return false; // server has no VAPID keys configured

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return false;

  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlB64ToBytes(public_key),
    }));

  await api.post("/api/push/subscribe", sub.toJSON());
  return true;
}

/** Tear down the local subscription and tell the API to forget it. */
export async function disablePush(): Promise<void> {
  if (!pushSupported()) return;
  // getRegistration, not .ready: .ready never settles when no worker registered (sign-out must not hang).
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api.post("/api/push/unsubscribe", { endpoint: sub.endpoint });
    await sub.unsubscribe();
  }
}
