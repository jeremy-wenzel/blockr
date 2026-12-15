import {
  normalizeNavigableUrl,
} from '../shared/rules';
import {
  clearSuspension,
  findMatchingRule,
  getActiveSuspensionState,
  getSuspensionSnapshot,
  isSuspensionDurationMinutes,
  setSuspensionMinutes,
} from './policy-gateway';
import {
  RUNTIME_MESSAGE,
  type RuntimeMessage,
  type RuntimeResponse,
} from '../shared/messages';
import { buildInterstitialUrl } from '../shared/interstitial';

const SAFE_NEW_TAB_URL = 'edge://newtab/';
const BYPASS_TTL_MS = 15_000;

chrome.runtime.onInstalled.addListener(() => {
  console.info('blockr foundation installed');
});

chrome.webNavigation.onBeforeNavigate.addListener(
  (details) => {
    void handleBeforeNavigate(details).catch((error) => {
      console.error('blockr failed to handle onBeforeNavigate.', error);
    });
  },
  {
    url: [{ schemes: ['http', 'https'] }],
  },
);

chrome.webNavigation.onCommitted.addListener(
  (details) => {
    void clearSettledBypass(details).catch((error) => {
      console.error('blockr failed to clear bypass after navigation commit.', error);
    });
  },
  {
    url: [{ schemes: ['http', 'https'] }],
  },
);

chrome.webNavigation.onErrorOccurred.addListener(
  (details) => {
    void clearSettledBypass(details).catch((error) => {
      console.error('blockr failed to clear bypass after navigation error.', error);
    });
  },
  {
    url: [{ schemes: ['http', 'https'] }],
  },
);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const runtimeMessage = message as RuntimeMessage;
  void handleRuntimeMessage(runtimeMessage, sender)
    .then(sendResponse)
    .catch((error) => {
      console.error('blockr failed to handle runtime message.', {
        error,
        type: runtimeMessage.type,
      });
      sendResponse({ ok: false, error: getErrorMessage(error) });
    });
  return true;
});

/** Checks bypass, suspension, and rule match before redirecting a top-level navigation to an interstitial page. */
async function handleBeforeNavigate(
  details: chrome.webNavigation.WebNavigationBaseCallbackDetails,
): Promise<void> {
  if (!isTopLevelNavigation(details)) {
    return;
  }

  if (await hasPendingBypass(details.tabId, details.url)) {
    console.info('blockr navigation bypass applied', { tabId: details.tabId });
    return;
  }

  const suspensionState = await getActiveSuspensionState();
  if (suspensionState.suspendedUntil !== null) {
    console.info('blockr navigation skipped while suspended', {
      suspendedUntil: suspensionState.suspendedUntil,
      tabId: details.tabId,
    });
    return;
  }

  const rule = await findMatchingRule(details.url);
  if (!rule) {
    return;
  }

  const page = rule.type === 'hard' ? 'blocked' : 'confirm';
  const redirectUrl = buildInterstitialUrl(page, details.url);

  console.info('blockr redirecting navigation', {
    page,
    ruleTarget: rule.target,
    matchedHostname: rule.matchedHostname,
    tabId: details.tabId,
    targetUrl: details.url,
  });

  await chrome.tabs.update(details.tabId, { url: redirectUrl });
}

/** Dispatches an incoming runtime message to the appropriate handler and returns the result. */
async function handleRuntimeMessage(
  message: RuntimeMessage,
  sender: chrome.runtime.MessageSender,
): Promise<RuntimeResponse> {
  const tabId = sender.tab?.id;

  switch (message.type) {
    case RUNTIME_MESSAGE.proceed:
      if (tabId === undefined) {
        return { ok: false, error: 'Missing sender tab for proceed request.' };
      }

      await setPendingBypass(tabId, message.targetUrl);
      await chrome.tabs.update(tabId, { url: message.targetUrl });
      return { ok: true };

    case RUNTIME_MESSAGE.goBack:
      if (tabId === undefined) {
        return { ok: false, error: 'Missing sender tab for go-back request.' };
      }

      await goBackOrFallback(tabId);
      return { ok: true };

    case RUNTIME_MESSAGE.openOptions:
      await chrome.runtime.openOptionsPage();
      return { ok: true };

    case RUNTIME_MESSAGE.getSuspensionState:
      {
        const suspensionSnapshot = await getSuspensionSnapshot();
        return {
          ok: true,
          suspensionState: suspensionSnapshot.state,
          suspensionSnapshot,
        };
      }

    case RUNTIME_MESSAGE.setSuspension:
      if (!isSuspensionDurationMinutes(message.durationMinutes)) {
        return { ok: false, error: 'Choose a valid suspension duration.' };
      }

      await setSuspensionMinutes(message.durationMinutes);
      {
        const suspensionSnapshot = await getSuspensionSnapshot();
        return {
          ok: true,
          suspensionState: suspensionSnapshot.state,
          suspensionSnapshot,
        };
      }

    case RUNTIME_MESSAGE.clearSuspension:
      await clearSuspension();
      {
        const suspensionSnapshot = await getSuspensionSnapshot();
        return {
          ok: true,
          suspensionState: suspensionSnapshot.state,
          suspensionSnapshot,
        };
      }

    default:
      return { ok: false, error: 'Unknown runtime message.' };
  }
}

type PendingBypass = {
  expiresAt: number;
  targetHostname: string;
};

/** Returns the storage key for the pending bypass record of a given tab. */
function getPendingBypassKey(tabId: number): string {
  return `pending-bypass:${tabId}`;
}

/** Records a short-lived one-time bypass for the given tab and URL in storage. */
async function setPendingBypass(tabId: number, targetUrl: string): Promise<void> {
  const normalizedTarget = normalizeNavigableUrl(targetUrl);
  if (!normalizedTarget) {
    return;
  }

  const key = getPendingBypassKey(tabId);
  const value: PendingBypass = {
    expiresAt: Date.now() + BYPASS_TTL_MS,
    targetHostname: normalizedTarget.hostname,
  };

  await writeBypassValue(key, value);
}

/** Returns `true` if the tab has a valid, unexpired bypass targeting the same hostname as the given URL. */
async function hasPendingBypass(
  tabId: number,
  targetUrl: string,
): Promise<boolean> {
  const pending = await readPendingBypass(tabId);

  if (!pending) {
    return false;
  }

  if (pending.expiresAt < Date.now()) {
    await clearPendingBypass(tabId);
    return false;
  }

  const normalizedTarget = normalizeNavigableUrl(targetUrl);
  if (!normalizedTarget) {
    await clearPendingBypass(tabId);
    return false;
  }

  if (pending.targetHostname !== normalizedTarget.hostname) {
    await clearPendingBypass(tabId);
    return false;
  }

  return true;
}

/** Clears the pending bypass for a tab after its navigation has committed or errored. */
async function clearSettledBypass(
  details:
    | chrome.webNavigation.WebNavigationTransitionCallbackDetails
    | chrome.webNavigation.WebNavigationFramedErrorCallbackDetails,
): Promise<void> {
  if (!isTopLevelNavigation(details)) {
    return;
  }

  const pending = await readPendingBypass(details.tabId);
  if (!pending) {
    return;
  }

  if (pending.expiresAt < Date.now()) {
    await clearPendingBypass(details.tabId);
    return;
  }

  const normalizedTarget = normalizeNavigableUrl(details.url);
  if (!normalizedTarget) {
    await clearPendingBypass(details.tabId);
    return;
  }

  if (pending.targetHostname === normalizedTarget.hostname) {
    await clearPendingBypass(details.tabId);
  }
}

/** Parses a raw storage value into a `PendingBypass`, returning `null` if the value is malformed. */
function parsePendingBypass(value: unknown): PendingBypass | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const expiresAt = Reflect.get(value, 'expiresAt');
  const targetHostname = Reflect.get(value, 'targetHostname');

  if (typeof expiresAt !== 'number' || typeof targetHostname !== 'string') {
    return null;
  }

  return { expiresAt, targetHostname };
}

/** Reads and parses the pending bypass record for a given tab from storage. */
async function readPendingBypass(tabId: number): Promise<PendingBypass | null> {
  const key = getPendingBypassKey(tabId);
  const result = await readBypassValue(key);
  return parsePendingBypass(result);
}

/** Removes the pending bypass record for a given tab from storage. */
async function clearPendingBypass(tabId: number): Promise<void> {
  await removeBypassValue(getPendingBypassKey(tabId));
}

/** Returns `true` if the navigation event targets a top-level frame of a real tab. */
function isTopLevelNavigation(details: { frameId: number; tabId: number }): boolean {
  return details.frameId === 0 && details.tabId >= 0;
}

/** Navigates the given tab back in history, falling back to the safe new-tab URL if no history is available. */
async function goBackOrFallback(tabId: number): Promise<void> {
  try {
    await chrome.tabs.goBack(tabId);
    return;
  } catch {
    await chrome.tabs.update(tabId, { url: SAFE_NEW_TAB_URL });
  }
}

/** Reads a bypass value from session storage, falling back to local storage if session storage is unavailable. */
async function readBypassValue(key: string): Promise<unknown> {
  if (chrome.storage.session) {
    try {
      const result = await chrome.storage.session.get(key);
      if (result[key] !== undefined) {
        return result[key];
      }
    } catch (error) {
      console.warn('blockr could not read pending bypass from session storage; falling back to local storage.', error);
    }
  }

  const result = await chrome.storage.local.get(key);
  return result[key];
}

/** Writes a bypass value to session storage, falling back to local storage if session storage is unavailable. */
async function writeBypassValue(key: string, value: PendingBypass): Promise<void> {
  if (chrome.storage.session) {
    try {
      await chrome.storage.session.set({ [key]: value });
      return;
    } catch (error) {
      console.warn('blockr could not write pending bypass to session storage; falling back to local storage.', error);
    }
  }

  await chrome.storage.local.set({ [key]: value });
}

/** Removes a bypass value from both session and local storage. */
async function removeBypassValue(key: string): Promise<void> {
  if (chrome.storage.session) {
    try {
      await chrome.storage.session.remove(key);
    } catch (error) {
      console.warn('blockr could not remove pending bypass from session storage.', error);
    }
  }

  await chrome.storage.local.remove(key);
}

/** Extracts a human-readable message string from an unknown error value. */
function getErrorMessage(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : 'blockr could not complete that request.';
}
