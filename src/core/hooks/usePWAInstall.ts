import { useCallback, useSyncExternalStore } from 'react';
import {
  getPWAInstallSnapshot,
  subscribePWAInstall,
  triggerPWAInstallPrompt,
} from '../services/pwaInstallStore';

export function usePWAInstall() {
  const snapshot = useSyncExternalStore(
    subscribePWAInstall,
    getPWAInstallSnapshot,
    getPWAInstallSnapshot
  );

  const install = useCallback(async () => {
    const result = await triggerPWAInstallPrompt();
    return result.outcome === 'accepted';
  }, []);

  return {
    isInstallable: snapshot.isInstallable,
    isInstalled: snapshot.isInstalled,
    isIOS: snapshot.isIOS,
    isAndroid: snapshot.isAndroid,
    isMobile: snapshot.isMobile,
    isInAppBrowser: snapshot.isInAppBrowser,
    isInsideIframe: snapshot.isInsideIframe,
    swReady: snapshot.swReady,
    install,
  };
}
