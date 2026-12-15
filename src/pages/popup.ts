import './activation-control';
import '../styles/surfaces.css';
import {
  formatRuleType,
  getRulesSnapshot,
  queryRules,
  setRuleEnabledRecord,
  type BlockRule,
  type RulesSnapshot,
} from '../shared/rules';

type StatusMessage = {
  tone: 'success' | 'error' | 'pending' | 'warning';
  text: string;
};

type PopupMessages = {
  rules?: StatusMessage;
};

const app = requireAppRoot();

const state: {
  togglingRuleKey: string | null;
  query: string;
  snapshot: RulesSnapshot | null;
} = {
  togglingRuleKey: null,
  query: '',
  snapshot: null,
};

let syncListenerAttached = false;

void initPopup();

/** Renders the loading state, fetches initial data, and attaches the storage sync listener. */
async function initPopup(): Promise<void> {
  renderLoadingState();
  await refreshPopup();
  ensureRealtimeSync();
}

/** Renders the loading skeleton while rule data is being fetched. */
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

/** Renders the error state when rule data cannot be loaded. */
function renderFailureState(): void {
  app.innerHTML = `
    <section class="surface surface--popup">
      <section class="card stack">
        <activation-control></activation-control>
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

/** Fetches fresh rules, then re-renders the popup UI. */
async function refreshPopup(messages: PopupMessages = {}): Promise<void> {
  let snapshot: RulesSnapshot;

  try {
    snapshot = await getRulesSnapshot();
  } catch (error) {
    console.error('blockr popup could not load saved rules.', error);
    renderFailureState();
    return;
  }

  state.snapshot = snapshot;
  const hasRules = snapshot.totalCount > 0;
  const visibleRules = queryRules(snapshot.rules, { search: state.query });

  app.innerHTML = `
    <section class="surface surface--popup">
      <section class="card stack">
        <div class="stack stack--compact">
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
        <activation-control></activation-control>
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

  bindPopupEvents();
}

/** Attaches event listeners to the rendered popup. */
function bindPopupEvents(): void {
  const addRuleButton = document.querySelector<HTMLButtonElement>('#add-rule');
  const openOptionsButton = document.querySelector<HTMLButtonElement>('#open-options');
  const popupRuleSearch = document.querySelector<HTMLInputElement>('#popup-rule-search');
  const popupRuleList = document.querySelector<HTMLDivElement>('#popup-rule-list');

  addRuleButton?.addEventListener('click', () => {
    void openAddRule();
  });
  openOptionsButton?.addEventListener('click', () => {
    void openOptions();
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

}

/** Handles a rule toggle change in the quick rule list, updating the rule's enabled state. */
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

/** Attaches the storage change listener and unload cleanup handler exactly once. */
function ensureRealtimeSync(): void {
  if (syncListenerAttached) {
    return;
  }

  chrome.storage.onChanged.addListener(handleStorageChange);
  window.addEventListener('unload', cleanupPopup, { once: true });
  syncListenerAttached = true;
}

/** Removes the storage change listener when the popup unloads. */
function cleanupPopup(): void {

  if (!syncListenerAttached) {
    return;
  }

  chrome.storage.onChanged.removeListener(handleStorageChange);
  syncListenerAttached = false;
}

/** Reacts to changes in synced rules by refreshing the popup. */
function handleStorageChange(
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
): void {
  if (areaName === 'sync' && 'rules' in changes) {
    void refreshPopup();
  }
}

/** Opens the options page at the `#add-rule` anchor in a new tab, then closes the popup. */
async function openAddRule(): Promise<void> {
  await chrome.tabs.create({ url: chrome.runtime.getURL('options.html#add-rule') });
  window.close();
}

/** Opens the options page, then closes the popup. */
async function openOptions(): Promise<void> {
  await chrome.runtime.openOptionsPage();
  window.close();
}

/** Renders the compact quick-access rule list, including empty and no-results states. */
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

/** Updates the quick rule list and results copy in place without a full re-render. */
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

/** Builds the results count text for the quick rule list. */
function buildQuickResultsCopy(totalRules: number, visibleRules: number): string {
  if (!totalRules) {
    return 'Save a rule to start managing it here.';
  }

  if (!state.query.trim()) {
    return `Showing all ${totalRules} ${totalRules === 1 ? 'rule' : 'rules'}.`;
  }

  return `Showing ${visibleRules} of ${totalRules} ${totalRules === 1 ? 'rule' : 'rules'}.`;
}

/** Escapes HTML special characters in a string to prevent injection. */
function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Returns the `#app` element or throws if it is missing from the DOM. */
function requireAppRoot(): HTMLDivElement {
  const root = document.querySelector<HTMLDivElement>('#app');
  if (!root) {
    throw new Error('Missing popup app root.');
  }

  return root;
}
