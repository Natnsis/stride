import { useSyncExternalStore } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

let ready: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const set = (event: InstallPrompt | null) => {
  ready = event;
  listeners.forEach((notify) => notify());
};

// Browsers send this once, soon after loading, so it is caught here and not in a component.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  set(e as InstallPrompt);
});
window.addEventListener('appinstalled', () => set(null));

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
// iPads call themselves Macs, but Macs have no touch screen.
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** `prompt` opens the browser's install window. Apple devices have none, so people there need instructions. */
export function useInstall() {
  const event = useSyncExternalStore(subscribe, () => ready);
  return {
    prompt: event && (() => event.prompt().finally(() => set(null))),
    needsSteps: isApple && !isInstalled(),
  };
}
