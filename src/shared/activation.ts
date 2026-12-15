// Reuse the legacy key. Reading old records never races a newer write.
export const ACTIVATION_KEY = 'suspension';
export const DURATIONS = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];

export type Activation = {
  enabled: boolean;
  expiresAt: number | null;
};

export function createActivation(enabled: unknown, minutes: unknown, now = Date.now()): Activation | null {
  if (typeof enabled !== 'boolean' ||
      (minutes !== null && (typeof minutes !== 'number' || !DURATIONS.includes(minutes)))) {
    return null;
  }
  return { enabled, expiresAt: minutes === null ? null : now + minutes * 60_000 };
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function evaluateActivation(record: unknown, now = Date.now()): Activation {
  const fallback = { enabled: true, expiresAt: null };
  if (!record || typeof record !== 'object') return fallback;

  if ('enabled' in record && 'expiresAt' in record) {
    const { enabled, expiresAt } = record;
    if (typeof enabled !== 'boolean') return fallback;
    if (expiresAt === null) return { enabled, expiresAt };
    if (!isTimestamp(expiresAt)) return fallback;
    return expiresAt <= now ? { enabled: !enabled, expiresAt: null } : { enabled, expiresAt };
  }

  if ('suspendedAt' in record && 'suspendedUntil' in record) {
    const { suspendedAt, suspendedUntil } = record;
    if (isTimestamp(suspendedAt) && isTimestamp(suspendedUntil) &&
        suspendedAt <= now + 5000 && suspendedUntil > suspendedAt && suspendedUntil > now) {
      return { enabled: false, expiresAt: suspendedUntil };
    }
  }
  return fallback;
}

export async function readActivation(): Promise<Activation> {
  const stored = await chrome.storage.local.get(ACTIVATION_KEY);
  return evaluateActivation(stored[ACTIVATION_KEY]);
}

export async function saveActivation(enabled: boolean, minutes: number | null): Promise<Activation> {
  const activation = createActivation(enabled, minutes);
  if (!activation) throw new Error('Invalid activation settings.');
  await chrome.storage.local.set({ [ACTIVATION_KEY]: activation });
  return activation;
}
