import '../styles/surfaces.css';
import {
  clearSuspension,
  DEFAULT_SUSPENSION_DURATION_MINUTES,
  EMPTY_SUSPENSION_STATE,
  formatRuleType,
  getRulesSnapshot,
  getSuspensionSnapshot,
  queryRules,
  setRuleEnabledRecord,
  setSuspensionMinutes,
  type BlockRule,
  type RulesSnapshot,
  type SuspensionSnapshot,
  type SuspensionState,
} from '../shared/rules';
import {
  POPUP_SUSPENSION_MINUTES,
  type PopupSuspensionMinutes,
} from '../shared/messages';

const DEFAULT_SUSPENSION_MINUTES: PopupSuspensionMinutes =
  DEFAULT_SUSPENSION_DURATION_MINUTES;

type StatusMessage = {
  tone: 'success' | 'error' | 'pending' | 'warning';
  text: string;
};

type PopupMessages = {
  suspension?: StatusMessage;
  rules?: StatusMessage;
};

const app = requireAppRoot();

const state: {
  pending: boolean;
  selectedMinutes: PopupSuspensionMinutes;
  suspensionAvailable: boolean;
  togglingRuleKey: string | null;
  query: string;
  snapshot: RulesSnapshot | null;
  suspension: SuspensionSnapshot;
} = {
  pending: false,
  selectedMinutes: DEFAULT_SUSPENSION_MINUTES,
  suspensionAvailable: true,
  togglingRuleKey: null,
  query: '',
  snapshot: null,
  suspension: {
    state: EMPTY_SUSPENSION_STATE,
    status: 'inactive',
    remainingMs: 0,
  },
};

let countdownHandle: number | null = null;
let syncListenerAttached = false;
let hadStoredSuspension = false;

void initPopup();

async function initPopup(): Promise<void> {
  renderLoadingState();
  await refreshPopup();
  ensureRealtimeSync();
}

function renderLoadingState(): void {
  app.innerHTML = `
    <section class="surface surface--popup">
      <section class="card stack">
        <span class="badge">Loading</span>
        <h1>blockr</h1>
        <p class="muted">Checking your rules…</p>
      </section>
    </section>
  `;
}

function renderFailureState(): void {
  stopCountdown();

  app.innerHTML = `
    <section class="surface surface--popup">
      <section class="card stack">
        <span class="badge">Unavailable</span>
        <h1>blockr</h1>
        <p class="muted">We couldn't load your rules right now. Open the options page to try again.</p>
        <div class="actions actions--stack-on-small">
          <button class="primary" id="open-options">Manage rules</button>
        </div>
      </section>
    </section>
  `;

  const openOptionsButton = document.querySelector<HTMLButtonElement>('#open-options');
  openOptionsButton?.addEventListener('click', () => {
    void openOptions();
  });
}

async function refreshPopup(messages: PopupMessages = {}): Promise<void> {
  let snapshot: RulesSnapshot;

  try {
    snapshot = await getRulesSnapshot();
  } catch (error) {
    console.error('blockr popup could not load saved rules.', error);
    renderFailureState();
    return;
  }

  let suspension: SuspensionSnapshot = {
    state: EMPTY_SUSPENSION_STATE,
    status: 'inactive',
    remainingMs: 0,
  };
  let suspensionMessage = messages.suspension;

  try {
    suspension = await readSuspensionSnapshot();
    state.suspensionAvailable = true;
    if (hasStoredSuspension(suspension.state)) {
      state.selectedMinutes = suspension.state.durationMinutes;
    } else if (hadStoredSuspension) {
      state.selectedMinutes = DEFAULT_SUSPENSION_MINUTES;
    }
    hadStoredSuspension = hasStoredSuspension(suspension.state);
  } catch (error) {
    console.error('blockr popup could not read suspension state from extension storage.', error);
    state.suspensionAvailable = false;
    state.selectedMinutes = DEFAULT_SUSPENSION_MINUTES;
    hadStoredSuspension = false;
    suspensionMessage ??= {
      tone: 'warning',
      text: 'Pause controls are unavailable right now.',
    };
  }

  state.snapshot = snapshot;
  state.suspension = suspension;
  renderPopup(snapshot, suspension, {
    suspension: suspensionMessage,
    rules: messages.rules,
  });
}

function renderPopup(
  snapshot: RulesSnapshot,
  suspension: SuspensionSnapshot,
  messages: PopupMessages = {},
): void {
  stopCountdown();

  const hasRules = snapshot.totalCount > 0;
  const isPaused = suspension.status === 'active';
  const isExpired = suspension.status === 'expired';
  const suspensionCopy = isPaused ? buildActiveSuspensionCopy(suspension) : '';
  const suspendButtonLabel = !state.suspensionAvailable
    ? 'Pause unavailable'
    : isPaused
      ? 'Extend suspension'
      : isExpired
        ? 'Suspend again'
        : 'Suspend rules';
  const badgeLabel = !state.suspensionAvailable
    ? 'Limited'
    : isPaused
      ? 'Paused'
      : isExpired
        ? 'Expired'
        : 'Active';
  const expiredAt = suspension.state.suspendedUntil;
  const visibleRules = queryRules(snapshot.rules, { search: state.query });

  app.innerHTML = `
    <section class="surface surface--popup">
      <section class="card stack">
        <div class="stack stack--compact">
          <span class="badge ${!state.suspensionAvailable || isPaused || isExpired ? 'badge--warning' : ''}">${badgeLabel}</span>
          <div class="title-row">
            <div>
              <h1>blockr</h1>
              <p class="muted">${
                hasRules
                  ? `${snapshot.enabledCount} enabled of ${snapshot.totalCount} ${snapshot.totalCount === 1 ? 'rule' : 'rules'}`
                  : 'No rules yet'
              }</p>
            </div>
          </div>
        </div>

        <section class="card card--subtle stack" aria-label="Quick rule controls">
          <div class="section-heading">
            <div>
              <h2>Quick rule controls</h2>
              <p class="muted">Search a saved site, then enable or disable it without leaving the popup.</p>
            </div>
          </div>

          ${
            hasRules
              ? `
                <label class="field field--search">
                  <span>Search rules</span>
                  <input
                    id="popup-rule-search"
                    name="popup-rule-search"
                    type="search"
                    inputmode="url"
                    autocomplete="off"
                    placeholder="reddit.com"
                    value="${escapeHtml(state.query)}"
                  />
                </label>
                <p class="caption" id="popup-rule-results-copy">${buildQuickResultsCopy(snapshot.totalCount, visibleRules.length)}</p>
                <!-- TODO: fix layout shift — rule list jumps down when popup-rule-status appears/disappears on state change -->
                <p
                  id="popup-rule-status"
                  class="status ${messages.rules ? `status--${messages.rules.tone}` : ''}"
                  ${messages.rules ? '' : 'hidden'}
                  aria-live="polite"
                >${messages.rules?.text ?? ''}</p>
                <div class="rule-list rule-list--compact" id="popup-rule-list">
                  ${renderQuickRuleList(snapshot.rules, visibleRules)}
                </div>
              `
              : `
                <section class="empty-state empty-state--compact">
                  <h2>Add your first rule</h2>
                  <p>Start with a domain like reddit.com, then choose whether blockr should stop it or ask first.</p>
                </section>
              `
          }
        </section>

        <section class="suspension-card stack" aria-label="Temporary suspension">
          <div class="section-heading">
            <div>
              <h2>Pause blocking</h2>
              <p class="muted">${
                !state.suspensionAvailable
                  ? 'The pause timer is unavailable right now, but your saved rules still work.'
                  : isExpired
                    ? 'The timer ended. Blocking is active again until you start another pause.'
                    : 'Give yourself a short window, then let blockr resume on its own.'
              }</p>
            </div>
          </div>

          <p
            class="status ${messages.suspension ? `status--${messages.suspension.tone}` : ''}"
            id="suspension-status"
            ${messages.suspension ? '' : 'hidden'}
            aria-live="polite"
          >${messages.suspension?.text ?? ''}</p>

          <p
            class="status status--pending"
            id="suspension-countdown"
            ${isPaused ? '' : 'hidden'}
          >${suspensionCopy}</p>

          <p
            class="status status--warning"
            id="suspension-expired"
            ${isExpired ? '' : 'hidden'}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >${
            isExpired
              ? `Expired${expiredAt ? ` at ${formatClockTime(expiredAt)}` : ''} — blocking is active again.`
              : ''
          }</p>

          <div class="suspension-controls">
            <label class="field field--inline">
              <span>Duration</span>
              <select id="suspension-duration" ${state.pending || !state.suspensionAvailable ? 'disabled' : ''}>
                ${POPUP_SUSPENSION_MINUTES.map((minutes) => renderDurationOption(minutes)).join('')}
              </select>
            </label>

            <div class="actions actions--stack-on-small suspension-controls__actions">
              <button class="primary" id="start-suspension" ${state.pending || !state.suspensionAvailable ? 'disabled' : ''}>${
                state.pending ? 'Saving…' : suspendButtonLabel
              }</button>
              ${
                state.suspensionAvailable && (isPaused || isExpired)
                  ? `<button class="ghost" id="clear-suspension" ${state.pending ? 'disabled' : ''}>${
                      isPaused ? 'Resume now' : 'Reset status'
                    }</button>`
                  : ''
              }
            </div>
          </div>
        </section>

        ${
          snapshot.hasMalformedRoot || snapshot.skippedCount > 0
            ? `<p class="notice">Some saved rule data was unreadable, so blockr is only showing the entries it could safely load.</p>`
            : ''
        }

        <div class="actions actions--stack-on-small">
          <button class="primary" id="add-rule">Add rule</button>
          <button class="secondary" id="open-options">Manage rules</button>
        </div>
      </section>
    </section>
  `;

  bindPopupEvents(isPaused, suspension);
}

function bindPopupEvents(isPaused: boolean, suspension: SuspensionSnapshot): void {
  const addRuleButton = document.querySelector<HTMLButtonElement>('#add-rule');
  const openOptionsButton = document.querySelector<HTMLButtonElement>('#open-options');
  const startSuspensionButton = document.querySelector<HTMLButtonElement>('#start-suspension');
  const clearSuspensionButton = document.querySelector<HTMLButtonElement>('#clear-suspension');
  const durationSelect = document.querySelector<HTMLSelectElement>('#suspension-duration');
  const popupRuleSearch = document.querySelector<HTMLInputElement>('#popup-rule-search');
  const popupRuleList = document.querySelector<HTMLDivElement>('#popup-rule-list');

  addRuleButton?.addEventListener('click', () => {
    void openAddRule();
  });
  openOptionsButton?.addEventListener('click', () => {
    void openOptions();
  });
  durationSelect?.addEventListener('change', () => {
    const selectedMinutes = parsePopupSuspensionMinutes(durationSelect.value);
    if (!selectedMinutes) {
      return;
    }

    state.selectedMinutes = selectedMinutes;
  });
  startSuspensionButton?.addEventListener('click', () => {
    void handleStartSuspension();
  });
  clearSuspensionButton?.addEventListener('click', () => {
    void handleClearSuspension();
  });
  popupRuleSearch?.addEventListener('input', () => {
    state.query = popupRuleSearch.value;
    renderQuickRuleResults();
  });
  popupRuleList?.addEventListener('change', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    const input = target.closest<HTMLInputElement>('input[data-action="toggle-rule"]');
    if (!input) {
      return;
    }

    const ruleKey = input.dataset.ruleKey;
    if (!ruleKey) {
      return;
    }

    void handleRuleToggle(ruleKey, input.checked);
  });
  popupRuleList?.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const actionButton = target.closest<HTMLButtonElement>('button[data-action]');
    if (!actionButton) {
      return;
    }

    if (actionButton.dataset.action === 'clear-popup-search') {
      state.query = '';
      const searchInput = document.querySelector<HTMLInputElement>('#popup-rule-search');
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      renderQuickRuleResults();
    }
  });

  if (isPaused) {
    startCountdown(suspension);
  }
}

async function handleStartSuspension(): Promise<void> {
  if (state.pending || !state.suspensionAvailable) {
    return;
  }

  state.pending = true;
  await refreshPopup();

  try {
    await setSuspensionMinutes(state.selectedMinutes);
    state.pending = false;
    await refreshPopup({
      suspension: {
        tone: 'success',
        text: `Blocking paused for ${formatDurationMinutes(state.selectedMinutes)}.`,
      },
    });
  } catch {
    state.pending = false;
    await refreshPopup({
      suspension: {
        tone: 'error',
        text: 'blockr could not start the pause right now.',
      },
    });
  }
}

async function handleClearSuspension(): Promise<void> {
  if (state.pending || !state.suspensionAvailable) {
    return;
  }

  state.pending = true;
  await refreshPopup();

  try {
    await clearSuspension();
    state.pending = false;
    await refreshPopup({
      suspension: {
        tone: 'success',
        text: 'Blocking is active again.',
      },
    });
  } catch {
    state.pending = false;
    await refreshPopup({
      suspension: {
        tone: 'error',
        text: 'blockr could not resume blocking right now.',
      },
    });
  }
}

async function handleRuleToggle(ruleKey: string, enabled: boolean): Promise<void> {
  if (state.togglingRuleKey) {
    return;
  }

  state.togglingRuleKey = ruleKey;
  renderQuickRuleResults();

  const updatedRule = await setRuleEnabledRecord(ruleKey, enabled);
  state.togglingRuleKey = null;
  await refreshPopup({
    rules: {
      tone: 'success',
      text: updatedRule
        ? `${updatedRule.hostname} ${enabled ? 'enabled' : 'disabled'}.`
        : 'Rule updated.',
    },
  });
}

async function readSuspensionSnapshot(): Promise<SuspensionSnapshot> {
  return getSuspensionSnapshot();
}

function hasStoredSuspension(suspension: SuspensionState): boolean {
  return suspension.suspendedAt !== null && suspension.suspendedUntil !== null;
}

function startCountdown(suspension: SuspensionSnapshot): void {
  if (suspension.status !== 'active') {
    return;
  }

  countdownHandle = window.setTimeout(() => {
    stopCountdown();
    void refreshPopup();
  }, getNextSuspensionRefreshDelay(suspension.remainingMs));
}

function stopCountdown(): void {
  if (countdownHandle !== null) {
    window.clearTimeout(countdownHandle);
    countdownHandle = null;
  }
}

function ensureRealtimeSync(): void {
  if (syncListenerAttached) {
    return;
  }

  chrome.storage.onChanged.addListener(handleStorageChange);
  window.addEventListener('unload', cleanupPopup, { once: true });
  syncListenerAttached = true;
}

function cleanupPopup(): void {
  stopCountdown();

  if (!syncListenerAttached) {
    return;
  }

  chrome.storage.onChanged.removeListener(handleStorageChange);
  syncListenerAttached = false;
}

function handleStorageChange(
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
): void {
  if ((areaName === 'local' && 'suspension' in changes) || (areaName === 'sync' && 'rules' in changes)) {
    void refreshPopup();
  }
}

async function openAddRule(): Promise<void> {
  await chrome.tabs.create({ url: chrome.runtime.getURL('options.html#add-rule') });
  window.close();
}

async function openOptions(): Promise<void> {
  await chrome.runtime.openOptionsPage();
  window.close();
}

function renderDurationOption(minutes: PopupSuspensionMinutes): string {
  return `
    <option value="${minutes}" ${state.selectedMinutes === minutes ? 'selected' : ''}>
      ${formatDurationMinutes(minutes)}
    </option>
  `;
}

function renderQuickRuleList(allRules: BlockRule[], visibleRules: BlockRule[]): string {
  if (!allRules.length) {
    return '';
  }

  if (!visibleRules.length) {
    return `
      <section class="empty-state empty-state--compact">
        <h2>No matching rules</h2>
        <p>Clear the search to show every saved rule again.</p>
        <div class="empty-state__actions">
          <button class="secondary" type="button" data-action="clear-popup-search">Clear search</button>
        </div>
      </section>
    `;
  }

  return visibleRules
    .map(
      (rule) => `
        <article class="rule-row rule-row--compact ${rule.enabled ? '' : 'rule-row--disabled'}">
          <div class="rule-row__main">
            <strong class="rule-row__hostname">${escapeHtml(rule.hostname)}</strong>
            <div class="rule-row__meta">
              <span class="tag tag--${rule.type}">${formatRuleType(rule.type)}</span>
            </div>
          </div>
          <div class="rule-row__actions">
            <label class="toggle">
              <input
                type="checkbox"
                data-action="toggle-rule"
                data-rule-key="${escapeHtml(rule.key)}"
                aria-label="Toggle ${escapeHtml(rule.hostname)}"
                ${rule.enabled ? 'checked' : ''}
                ${state.togglingRuleKey === rule.key ? 'disabled' : ''}
              />
              <span class="toggle__track" aria-hidden="true"></span>
            </label>
          </div>
        </article>
      `,
    )
    .join('');
}

function renderQuickRuleResults(): void {
  const snapshot = state.snapshot;
  const ruleList = document.querySelector<HTMLDivElement>('#popup-rule-list');
  const resultsCopy = document.querySelector<HTMLParagraphElement>('#popup-rule-results-copy');

  if (!snapshot || !ruleList || !resultsCopy) {
    return;
  }

  const visibleRules = queryRules(snapshot.rules, { search: state.query });
  ruleList.innerHTML = renderQuickRuleList(snapshot.rules, visibleRules);
  resultsCopy.textContent = buildQuickResultsCopy(snapshot.totalCount, visibleRules.length);
}

function buildQuickResultsCopy(totalRules: number, visibleRules: number): string {
  if (!totalRules) {
    return 'Save a rule to start managing it here.';
  }

  if (!state.query.trim()) {
    return `Showing all ${totalRules} ${totalRules === 1 ? 'rule' : 'rules'}.`;
  }

  return `Showing ${visibleRules} of ${totalRules} ${totalRules === 1 ? 'rule' : 'rules'}.`;
}

function formatDurationMinutes(minutes: number): string {
  return minutes === 60 ? '60 minutes' : `${minutes} minutes`;
}

function formatRemainingTime(durationMs: number): string {
  const minutes = Math.max(1, Math.ceil(durationMs / 60_000));
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

function buildActiveSuspensionCopy(suspension: SuspensionSnapshot): string {
  const suspendedUntil = suspension.state.suspendedUntil;
  if (suspendedUntil === null) {
    return `Rules suspended — ${formatRemainingTime(suspension.remainingMs)} remaining.`;
  }

  return `Suspended until ${formatClockTime(suspendedUntil)} — ${formatRemainingTime(suspension.remainingMs)} remaining.`;
}

function getNextSuspensionRefreshDelay(remainingMs: number): number {
  if (remainingMs <= 0) {
    return 0;
  }

  if (remainingMs <= 60_000) {
    return remainingMs;
  }

  const untilNextMinute = remainingMs % 60_000;
  return untilNextMinute === 0 ? 60_000 : untilNextMinute;
}

function formatClockTime(epochMs: number): string {
  const timestamp = new Date(epochMs);
  if (Number.isNaN(timestamp.getTime())) {
    return 'just now';
  }

  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(timestamp);
}

function parsePopupSuspensionMinutes(value: string): PopupSuspensionMinutes | null {
  const minutes = Number.parseInt(value, 10);
  return POPUP_SUSPENSION_MINUTES.find((candidate) => candidate === minutes) ?? null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function requireAppRoot(): HTMLDivElement {
  const root = document.querySelector<HTMLDivElement>('#app');
  if (!root) {
    throw new Error('Missing popup app root.');
  }

  return root;
}
