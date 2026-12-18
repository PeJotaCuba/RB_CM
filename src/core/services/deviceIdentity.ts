import type { DeviceType } from '../types';

const DEVICE_ID_LS_KEY = 'srg_musica_device_id_v1';
const DEVICE_LABEL_LS_KEY = 'srg_musica_device_label_v1';

export interface LocalDeviceDescriptor {
  deviceId: string;
  deviceType: DeviceType;
  label: string;
  platformHint: string;
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function detectDeviceType(): DeviceType {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isMobileUa || isIpadOs ? 'mobile' : 'desktop';
}

function detectPlatformLabel(type: DeviceType): { label: string; platformHint: string } {
  if (typeof navigator === 'undefined') {
    return {
      label: type === 'mobile' ? 'Teléfono móvil' : 'Computadora',
      platformHint: '',
    };
  }
  const ua = navigator.userAgent || '';
  let os = type === 'mobile' ? 'Móvil' : 'Computadora';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Navegador';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true);

  return {
    label: `${os} · ${browser}${isStandalone ? ' (App)' : ''}`,
    platformHint: `${os} / ${browser}`,
  };
}

export function getOrCreateDeviceDescriptor(): LocalDeviceDescriptor {
  let deviceId = '';
  try {
    deviceId = localStorage.getItem(DEVICE_ID_LS_KEY) || '';
  } catch {
    deviceId = '';
  }

  if (!deviceId || deviceId.length < 10) {
    deviceId = `dev_${generateUuid()}`;
    try {
      localStorage.setItem(DEVICE_ID_LS_KEY, deviceId);
    } catch {
      // ignore storage restrictions
    }
  }

  const deviceType = detectDeviceType();
  const detected = detectPlatformLabel(deviceType);

  let customLabel = '';
  try {
    customLabel = localStorage.getItem(DEVICE_LABEL_LS_KEY) || '';
  } catch {
    customLabel = '';
  }

  return {
    deviceId,
    deviceType,
    label: customLabel || detected.label,
    platformHint: detected.platformHint,
  };
}

export function setCustomDeviceLabel(label: string): void {
  const clean = label.trim().slice(0, 60);
  try {
    if (clean) localStorage.setItem(DEVICE_LABEL_LS_KEY, clean);
    else localStorage.removeItem(DEVICE_LABEL_LS_KEY);
  } catch {
    // ignore
  }
}
