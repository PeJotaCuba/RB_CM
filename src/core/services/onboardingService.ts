import { getSetting, setSetting } from '../db/database';

const ONBOARDING_COMPLETED_LS_KEY = 'rb_onboarding_guide_completed_v1';
const HOVER_TIPS_SEEN_LS_KEY = 'rb_hover_guide_seen_keys_v1';
const HOVER_TIPS_ENABLED_LS_KEY = 'rb_hover_guide_enabled_v1';
const ONBOARDING_COMPLETED_DB_KEY = 'onboardingGuideCompleted';

export const HOVER_GUIDE_STATE_EVENT = 'rb-hover-guide-state-change';

function notifyHoverGuideListeners(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(HOVER_GUIDE_STATE_EVENT));
  }
}

export async function hasCompletedOnboarding(): Promise<boolean> {
  try {
    if (localStorage.getItem(ONBOARDING_COMPLETED_LS_KEY) === 'true') {
      return true;
    }
  } catch {
    // ignore storage access issues
  }

  try {
    const dbValue = await getSetting<boolean>(ONBOARDING_COMPLETED_DB_KEY, false);
    if (dbValue) {
      try {
        localStorage.setItem(ONBOARDING_COMPLETED_LS_KEY, 'true');
      } catch {
        // ignore
      }
      return true;
    }
  } catch {
    // ignore IndexedDB errors
  }

  return false;
}

export async function markOnboardingCompleted(): Promise<void> {
  try {
    localStorage.setItem(ONBOARDING_COMPLETED_LS_KEY, 'true');
  } catch {
    // ignore
  }
  try {
    await setSetting(ONBOARDING_COMPLETED_DB_KEY, true);
  } catch {
    // ignore
  }
}

export function isHoverGuideEnabled(): boolean {
  try {
    const raw = localStorage.getItem(HOVER_TIPS_ENABLED_LS_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setHoverGuideEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(HOVER_TIPS_ENABLED_LS_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
  notifyHoverGuideListeners();
}

export function getSeenHoverKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(HOVER_TIPS_SEEN_LS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    }
  } catch {
    // ignore
  }
  return new Set();
}

export function markHoverKeySeen(key: string): void {
  if (!key) return;
  const seen = getSeenHoverKeys();
  if (seen.has(key)) return;
  seen.add(key);
  try {
    localStorage.setItem(HOVER_TIPS_SEEN_LS_KEY, JSON.stringify(Array.from(seen)));
  } catch {
    // ignore
  }
  notifyHoverGuideListeners();
}

export function resetHoverGuideHints(): void {
  try {
    localStorage.removeItem(HOVER_TIPS_SEEN_LS_KEY);
    localStorage.setItem(HOVER_TIPS_ENABLED_LS_KEY, 'true');
  } catch {
    // ignore
  }
  notifyHoverGuideListeners();
}
