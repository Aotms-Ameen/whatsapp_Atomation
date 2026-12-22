/**
 * Change signal for the workspace address book.
 *
 * The Contacts screen and the Inbox live in separate features and often in
 * separate tabs, so the "a contact was saved" nudge travels through the
 * browser rather than through an import between features:
 *   - a `CustomEvent` for listeners in this tab,
 *   - a `BroadcastChannel` for other tabs/windows,
 *   - a `localStorage` stamp for the `storage` event fallback,
 *   - window focus / tab visibility so a sleeping tab catches up.
 */

export const CONTACTS_CHANGED_EVENT = "aotms:contacts-changed";
export const CONTACTS_CHANGED_KEY = "aotms:contacts:updated";

const CHANNEL_NAME = "aotms:contacts";
const TAB_ID = Math.random().toString(36).slice(2);

type ChangeDetail = { source: string; at: number; tab?: string };
type Listener = (detail: { source: string; at: number }) => void;

let outbound: BroadcastChannel | null = null;

function outboundChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    outbound ??= new BroadcastChannel(CHANNEL_NAME);
    return outbound;
  } catch {
    return null;
  }
}

/** Tell this tab and every other open tab that the contact list changed. */
export function emitContactsChanged(source = "contacts"): void {
  if (typeof window === "undefined") return;

  const detail: ChangeDetail = { source, at: Date.now(), tab: TAB_ID };

  try {
    window.dispatchEvent(new CustomEvent(CONTACTS_CHANGED_EVENT, { detail }));
  } catch {
    // CustomEvent should exist in every supported browser; ignore if not.
  }

  try {
    outboundChannel()?.postMessage(detail);
  } catch {
    // A closed channel or restricted context: the local listeners still ran.
  }

  try {
    window.localStorage.setItem(CONTACTS_CHANGED_KEY, String(detail.at));
  } catch {
    // Private mode can refuse storage writes; the event already fired.
  }
}

/** Listen for address-book changes; returns the unsubscribe function. */
export function subscribeContactsChanged(listener: Listener): () => void {
  if (typeof window === "undefined") return () => {};

  const notify = (source: string, at = Date.now()) => listener({ source, at });

  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<{ source?: string; at?: number }>).detail;
    notify(detail?.source ?? "local", detail?.at ?? Date.now());
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key !== CONTACTS_CHANGED_KEY || !event.newValue) return;
    notify("storage", Number(event.newValue) || Date.now());
  };

  const onFocus = () => notify("focus");
  const onVisible = () => {
    if (document.visibilityState === "visible") notify("visible");
  };

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<ChangeDetail>) => {
        const data = event.data;
        if (!data || typeof data !== "object") return;
        // The sender already woke its own tab through the CustomEvent.
        if (data.tab === TAB_ID) return;
        notify("broadcast", data.at);
      };
    }
  } catch {
    channel = null;
  }

  window.addEventListener(CONTACTS_CHANGED_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    window.removeEventListener(CONTACTS_CHANGED_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onVisible);
    channel?.close();
  };
}
