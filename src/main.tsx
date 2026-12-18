import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/public-sans/400.css';
import '@fontsource/public-sans/500.css';
import '@fontsource/public-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';

import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { initPWAInstallStore, markServiceWorkerReady } from './core/services/pwaInstallStore';
import './index.css';

initPWAInstallStore();

registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (registration && (registration.active || registration.waiting || registration.installing)) {
      markServiceWorkerReady();
    }
  },
  onOfflineReady() {
    markServiceWorkerReady();
    try {
      sessionStorage.setItem('rb_sw_offline_ready', 'true');
    } catch {
      // ignore
    }
  },
});

if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {
    // ignore if browser denies persistent storage
  });
}

createRoot(document.getElementById('root')!).render(<App />);
