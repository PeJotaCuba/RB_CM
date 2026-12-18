export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __rbDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __rbAppInstalled?: boolean;
  }
}

export interface PWAInstallSnapshot {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isInAppBrowser: boolean;
  isInsideIframe: boolean;
  swReady: boolean;
}

type Listener = () => void;

const listeners = new Set<Listener>();
let initialized = false;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let isInstalled = false;
let swReady = false;

function detectPlatformFlags() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isIOS: false,
      isAndroid: false,
      isMobile: false,
      isInAppBrowser: false,
      isInsideIframe: false,
    };
  }

  const ua = navigator.userAgent || '';
  const uaLower = ua.toLowerCase();
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(uaLower) || isIPadOS;
  const isAndroid = /android/.test(uaLower);
  const isMobile =
    isIOS ||
    isAndroid ||
    /mobile|tablet|silk|kindle|opera mini|iemobile/.test(uaLower) ||
    (window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth < 1024);

  const isInAppBrowser = /fban|fbav|instagram|whatsapp|telegram|line\/|micromessenger|; wv\)/i.test(
    ua
  );

  let isInsideIframe = false;
  try {
    isInsideIframe = window.self !== window.top;
  } catch {
    isInsideIframe = true;
  }

  return {
    isIOS,
    isAndroid,
    isMobile,
    isInAppBrowser,
    isInsideIframe,
  };
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as unknown as { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    nav.standalone === true
  );
}

let cachedSnapshot: PWAInstallSnapshot = buildSnapshot();

function buildSnapshot(): PWAInstallSnapshot {
  const platform = detectPlatformFlags();
  return {
    deferredPrompt,
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    swReady,
    ...platform,
  };
}

function notify() {
  cachedSnapshot = buildSnapshot();
  for (const listener of listeners) {
    listener();
  }
}

export function initPWAInstallStore(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  isInstalled = detectStandaloneMode() || Boolean(window.__rbAppInstalled);
  if (window.__rbDeferredInstallPrompt) {
    deferredPrompt = window.__rbDeferredInstallPrompt;
  }

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    const promptEvent = e as BeforeInstallPromptEvent;
    deferredPrompt = promptEvent;
    window.__rbDeferredInstallPrompt = promptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    isInstalled = true;
    deferredPrompt = null;
    window.__rbDeferredInstallPrompt = null;
    window.__rbAppInstalled = true;
    notify();
  });

  const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
  if (mediaQuery?.addEventListener) {
    mediaQuery.addEventListener('change', (evt) => {
      if (evt.matches) {
        isInstalled = true;
        deferredPrompt = null;
        notify();
      }
    });
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (reg && (reg.active || reg.waiting || reg.installing)) {
          swReady = true;
          notify();
        }
      })
      .catch(() => undefined);

    navigator.serviceWorker.ready
      .then(() => {
        swReady = true;
        notify();
      })
      .catch(() => undefined);
  }

  notify();
}

export function markServiceWorkerReady(): void {
  if (!swReady) {
    swReady = true;
    notify();
  }
}

export function subscribePWAInstall(listener: Listener): () => void {
  initPWAInstallStore();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPWAInstallSnapshot(): PWAInstallSnapshot {
  initPWAInstallStore();
  return cachedSnapshot;
}

export async function triggerPWAInstallPrompt(): Promise<{
  outcome: 'accepted' | 'dismissed' | 'unavailable';
}> {
  initPWAInstallStore();
  const promptEvent = deferredPrompt ?? window.__rbDeferredInstallPrompt ?? null;
  if (!promptEvent) {
    return { outcome: 'unavailable' };
  }

  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    deferredPrompt = null;
    window.__rbDeferredInstallPrompt = null;
    if (outcome === 'accepted') {
      isInstalled = true;
    }
    notify();
    return { outcome };
  } catch {
    deferredPrompt = null;
    window.__rbDeferredInstallPrompt = null;
    notify();
    return { outcome: 'unavailable' };
  }
}
