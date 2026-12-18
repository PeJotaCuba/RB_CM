import React, { useEffect, useRef, useState } from 'react';
import { MousePointerClick } from 'lucide-react';
import {
  getSeenHoverKeys,
  HOVER_GUIDE_STATE_EVENT,
  isHoverGuideEnabled,
  markHoverKeySeen,
} from '../services/onboardingService';

interface FirstHoverGuideOverlayProps {
  active: boolean;
}

interface ActiveTooltipState {
  key: string;
  title: string;
  tip: string;
  left: number;
  top: number;
  placement: 'top' | 'bottom' | 'right';
}

const INTERACTIVE_SELECTOR =
  'button, select, input[type="checkbox"], input[type="radio"], input[type="text"], textarea, a[href], [role="button"], [data-guide-key]';

const HOVER_INTENT_MS = 170;
const MARK_SEEN_AFTER_MS = 500;
const AUTO_DISMISS_MS = 4500;
const TOOLTIP_WIDTH = 276;

function normalizeText(value: string | null | undefined): string {
  return (value || '').replace(/\s+/g, ' ').trim();
}

function resolveGuideMeta(el: HTMLElement): { key: string; title: string; tip: string } | null {
  if (
    el.hasAttribute('disabled') ||
    el.getAttribute('aria-disabled') === 'true' ||
    el.closest('[data-guide-ignore="true"]')
  ) {
    return null;
  }

  const explicitKey = normalizeText(el.getAttribute('data-guide-key'));
  const explicitTitle = normalizeText(el.getAttribute('data-guide-title'));
  const explicitTip = normalizeText(el.getAttribute('data-guide-tip'));
  const ariaLabel = normalizeText(el.getAttribute('aria-label'));
  const nativeTitle = normalizeText(
    el.getAttribute('data-rb-orig-title') || el.getAttribute('title')
  );
  const textLabel = normalizeText(el.textContent);
  const placeholder = normalizeText(el.getAttribute('placeholder'));

  if (!explicitTip && !nativeTitle && !ariaLabel && !textLabel && !placeholder) {
    return null;
  }

  const title =
    explicitTitle ||
    ariaLabel ||
    (textLabel && textLabel.length <= 44 ? textLabel : '') ||
    placeholder ||
    'Opción de control';

  const tip =
    explicitTip ||
    nativeTitle ||
    (ariaLabel && ariaLabel !== title ? ariaLabel : '') ||
    `Activa o ajusta «${title}» en esta sección.`;

  const fallbackSlug = (explicitTitle || ariaLabel || textLabel || placeholder || el.tagName)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  const key = explicitKey || `auto-${el.tagName.toLowerCase()}-${fallbackSlug}`;
  if (!key || !tip) return null;

  return { key, title, tip };
}

function computeTooltipPosition(el: HTMLElement): {
  left: number;
  top: number;
  placement: 'top' | 'bottom' | 'right';
} {
  const rect = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const estimatedHeight = 112;
  const inSidebar = Boolean(el.closest('aside'));

  if (inSidebar && rect.right + TOOLTIP_WIDTH + 24 < vw) {
    const left = Math.min(vw - TOOLTIP_WIDTH - 12, rect.right + 12);
    const top = Math.max(
      12,
      Math.min(vh - estimatedHeight - 12, rect.top + rect.height / 2 - estimatedHeight / 2)
    );
    return { left, top, placement: 'right' };
  }

  const centeredLeft = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
  const left = Math.max(12, Math.min(vw - TOOLTIP_WIDTH - 12, centeredLeft));

  if (rect.bottom + estimatedHeight + 16 <= vh) {
    return { left, top: rect.bottom + 10, placement: 'bottom' };
  }

  const top = Math.max(12, rect.top - estimatedHeight - 10);
  return { left, top, placement: 'top' };
}

export const FirstHoverGuideOverlay: React.FC<FirstHoverGuideOverlayProps> = ({ active }) => {
  const [tooltip, setTooltip] = useState<ActiveTooltipState | null>(null);
  const [enabled, setEnabled] = useState<boolean>(() => isHoverGuideEnabled());

  const seenKeysRef = useRef<Set<string>>(getSeenHoverKeys());
  const currentTargetRef = useRef<HTMLElement | null>(null);
  const activeTooltipKeyRef = useRef<string | null>(null);
  const intentTimerRef = useRef<number | null>(null);
  const markSeenTimerRef = useRef<number | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

  const restoreNativeTitle = (el: HTMLElement | null) => {
    if (!el) return;
    const orig = el.getAttribute('data-rb-orig-title');
    if (orig !== null) {
      el.setAttribute('title', orig);
      el.removeAttribute('data-rb-orig-title');
    }
  };

  const clearAllTimers = () => {
    if (intentTimerRef.current !== null) {
      window.clearTimeout(intentTimerRef.current);
      intentTimerRef.current = null;
    }
    if (markSeenTimerRef.current !== null) {
      window.clearTimeout(markSeenTimerRef.current);
      markSeenTimerRef.current = null;
    }
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  };

  const hideTooltip = () => {
    clearAllTimers();
    restoreNativeTitle(currentTargetRef.current);
    currentTargetRef.current = null;
    activeTooltipKeyRef.current = null;
    setTooltip(null);
  };

  useEffect(() => {
    const handleStateSync = () => {
      seenKeysRef.current = getSeenHoverKeys();
      const nextEnabled = isHoverGuideEnabled();
      setEnabled(nextEnabled);
      if (!nextEnabled) {
        hideTooltip();
      }
    };
    window.addEventListener(HOVER_GUIDE_STATE_EVENT, handleStateSync);
    return () => window.removeEventListener(HOVER_GUIDE_STATE_EVENT, handleStateSync);
  }, []);

  useEffect(() => {
    if (!active || !enabled) {
      hideTooltip();
      return;
    }

    if (
      typeof window === 'undefined' ||
      !window.matchMedia('(hover: hover) and (pointer: fine)').matches
    ) {
      return;
    }

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const rawTarget = e.target as HTMLElement | null;
      if (!rawTarget) return;

      const candidate = rawTarget.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!candidate) return;
      if (candidate === currentTargetRef.current) return;

      const meta = resolveGuideMeta(candidate);
      if (!meta || seenKeysRef.current.has(meta.key)) {
        hideTooltip();
        return;
      }

      clearAllTimers();
      restoreNativeTitle(currentTargetRef.current);
      activeTooltipKeyRef.current = null;
      currentTargetRef.current = candidate;

      intentTimerRef.current = window.setTimeout(() => {
        if (!document.body.contains(candidate) || currentTargetRef.current !== candidate) {
          return;
        }
        if (seenKeysRef.current.has(meta.key)) return;

        const existingTitle = candidate.getAttribute('title');
        if (existingTitle !== null) {
          candidate.setAttribute('data-rb-orig-title', existingTitle);
          candidate.removeAttribute('title');
        }

        const pos = computeTooltipPosition(candidate);
        activeTooltipKeyRef.current = meta.key;
        setTooltip({
          key: meta.key,
          title: meta.title,
          tip: meta.tip,
          left: pos.left,
          top: pos.top,
          placement: pos.placement,
        });

        markSeenTimerRef.current = window.setTimeout(() => {
          seenKeysRef.current.add(meta.key);
          markHoverKeySeen(meta.key);
        }, MARK_SEEN_AFTER_MS);

        dismissTimerRef.current = window.setTimeout(() => {
          hideTooltip();
        }, AUTO_DISMISS_MS);
      }, HOVER_INTENT_MS);
    };

    const onPointerOut = (e: PointerEvent) => {
      const target = currentTargetRef.current;
      if (!target) return;
      const related = e.relatedTarget as Node | null;
      if (related && target.contains(related)) return;
      hideTooltip();
    };

    const onPointerDown = () => {
      if (activeTooltipKeyRef.current) {
        seenKeysRef.current.add(activeTooltipKeyRef.current);
        markHoverKeySeen(activeTooltipKeyRef.current);
      }
      hideTooltip();
    };

    const onScrollOrKey = () => {
      hideTooltip();
    };

    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScrollOrKey, true);
    window.addEventListener('keydown', onScrollOrKey);

    return () => {
      document.removeEventListener('pointerover', onPointerOver, true);
      document.removeEventListener('pointerout', onPointerOut, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScrollOrKey, true);
      window.removeEventListener('keydown', onScrollOrKey);
      hideTooltip();
    };
  }, [active, enabled]);

  if (!active || !enabled || !tooltip) return null;

  return (
    <div
      data-guide-ignore="true"
      role="status"
      aria-live="polite"
      className="fixed z-[70] pointer-events-none hover-tip-enter"
      style={{
        left: `${tooltip.left}px`,
        top: `${tooltip.top}px`,
        width: `${TOOLTIP_WIDTH}px`,
      }}
    >
      <div className="overflow-hidden rounded-xl border border-[#25589D]/35 bg-white text-[#1B3861] shadow-[0_12px_28px_rgba(25,55,102,0.18)] dark:border-blue-500/40 dark:bg-slate-900 dark:text-slate-100">
        <div className="p-3 space-y-1.5">
          <div className="flex items-start gap-2">
            <MousePointerClick className="h-4 w-4 text-[#25589D] dark:text-blue-400 shrink-0 mt-0.5" />
            <p className="text-xs font-bold text-[#153057] dark:text-slate-100 leading-snug">
              {tooltip.title}
            </p>
          </div>
          <p className="text-[11.5px] text-[#445A7A] dark:text-slate-300 leading-relaxed">
            {tooltip.tip}
          </p>
          <p className="text-[10px] font-medium text-[#7E90AC] dark:text-slate-500 pt-0.5">
            Ayuda de primer uso · solo se muestra una vez
          </p>
        </div>
        <div className="h-0.5 w-full bg-[#E6EEF9] dark:bg-slate-800">
          <div key={tooltip.key} className="h-full bg-[#25589D] hover-tip-progress" />
        </div>
      </div>
    </div>
  );
};
