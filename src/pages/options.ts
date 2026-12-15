import './activation-control';
import '../styles/surfaces.css';
import {
  deleteRuleRecord,
  formatRuleDate,
  formatRuleType,
  getRulesSnapshot,
  normalizeRuleSearchInput,
  queryRules,
  saveRuleRecord,
  setRuleEnabledRecord,
  updateRuleRecord,
  type BlockRule,
  type RuleType,
  type RulesSnapshot,
} from '../shared/rules';

const FILTER_OPTIONS = [
  { value: 'all', label: 'All rules' },
  { value: 'hard', label: 'Hard block' },
  { value: 'confirm', label: 'Confirm first' },
] as const;

type RuleFilter = (typeof FILTER_OPTIONS)[number]['value'];

type StatusMessage = {
  tone: 'success' | 'error';
  text: string;
};

const app = requireAppRoot();

const state = {
  saving: false,
  deletingKey: null as string | null,
  togglingKey: null as string | null,
  editingKey: null as string | null,
  filter: 'all' as RuleFilter,
  query: '',
  snapshot: null as RulesSnapshot | null,
};

void initOptionsPage();

/** Initializes the options page, renders the initial view, and attaches the hash-change listener. */
async function initOptionsPage(): Promise<void> {
  await renderOptionsPage();
  focusRuleFormIfRequested();
  window.addEventListener('hashchange', () => {
    focusRuleFormIfRequested();
  });
}

/** Fetches the latest rules snapshot and re-renders the full options UI, optionally showing a status message. */
async function renderOptionsPage(statusMessage?: StatusMessage): Promise<void> {
  let snapshot: RulesSnapshot;

  try {
    snapshot = await getRulesSnapshot();
  } catch {
    app.innerHTML = `
      <section class="surface surface--options">
        <section class="card stack">
          <activation-control></activation-control>
          <span class="badge">Unavailable</span>
          <h1>Rules</h1>
          <p class="muted">blockr couldn't load your rules right now.</p>
        </section>
      </section>
    `;
    return;
  }

  state.snapshot = snapshot;

  let editingRule: BlockRule | null = null;
  if (state.editingKey) {
    editingRule = snapshot.rules.find((rule) => rule.key === state.editingKey) ?? null;
    if (!editingRule) {
      state.editingKey = null;
    }
  }

  app.innerHTML = `
    <section class="surface surface--options">
      <section class="card stack hero-card">
        <div class="stack stack--compact">
          <span class="badge">Rules</span>
          <h1>Keep the path obvious</h1>
          <p class="muted">Search fast, edit what changed, and disable sites without deleting them.</p>
        </div>
        <activation-control></activation-control>
        <section class="summary-grid" aria-label="Rule summary">
          <article class="summary-item">
            <span class="summary-item__label">Total rules</span>
            <strong>${snapshot.totalCount}</strong>
          </article>
          <article class="summary-item">
            <span class="summary-item__label">Enabled</span>
            <strong>${snapshot.enabledCount}</strong>
          </article>
          <article class="summary-item">
            <span class="summary-item__label">Disabled</span>
            <strong>${snapshot.disabledCount}</strong>
          </article>
        </section>
      </section>

      <section class="options-grid">
        <section class="card stack">
          <div class="section-heading">
            <div>
              <h2>Saved rules</h2>
              <p class="muted">Filter by behavior, search by hostname, then enable, disable, edit, or delete.</p>
            </div>
          </div>

          ${
            snapshot.hasMalformedRoot || snapshot.skippedCount > 0
              ? `<p class="notice">Some saved rule data was unreadable, so blockr only loaded the entries it could safely understand.</p>`
              : ''
          }

          <section class="rule-tools" aria-label="Filter rules">
            <label class="field field--search">
              <span>Search</span>
              <input
                id="rule-search"
                name="rule-search"
                type="search"
                inputmode="url"
                autocomplete="off"
                placeholder="reddit.com or https://www.reddit.com/r/all"
                value="${escapeHtml(state.query)}"
              />
            </label>

            <div class="filter-group" id="rule-filters" role="group" aria-label="Filter rules by behavior">
              ${FILTER_OPTIONS.map((option) => renderFilterButton(option.value, option.label)).join('')}
            </div>
          </section>

          <p class="caption" id="rule-results-copy" aria-hidden="true"></p>
          <p class="sr-only" id="rule-results-announcer" role="status" aria-live="polite" aria-atomic="true"></p>
          <div class="rule-list" id="rule-list"></div>
        </section>

        <section class="card stack">
          <div class="section-heading">
            <div>
              <h2>${editingRule ? 'Edit rule' : 'Add a rule'}</h2>
              <p class="muted">${
                editingRule
                  ? 'Update the site or behavior, then save the changes.'
                  : 'Use a domain like reddit.com or a full URL. blockr saves the hostname for matching.'
              }</p>
            </div>
          </div>

          ${
            editingRule && !editingRule.enabled
              ? '<p class="notice">This rule is currently disabled. Save your edits, then re-enable it whenever you are ready.</p>'
              : ''
          }

          <form id="rule-form" class="stack" novalidate>
            <label class="field">
              <span>Site</span>
              <input
                id="site-input"
                name="site"
                type="text"
                inputmode="url"
                autocomplete="off"
                placeholder="reddit.com"
                value="${escapeHtml(editingRule?.hostname ?? '')}"
                ${state.saving ? 'disabled' : ''}
              />
            </label>

            <fieldset class="choice-grid choice-grid--behavior" ${state.saving ? 'disabled' : ''}>
              <legend>Behavior</legend>
              <div class="choice-grid__options">
                ${renderBehaviorChoice('hard', 'Hard block', 'Stop the visit and send the user to the blocked page.', editingRule)}
                ${renderBehaviorChoice('confirm', 'Confirm first', 'Ask the user to choose before the site loads.', editingRule)}
              </div>
            </fieldset>

            <div class="actions actions--stack-on-small">
              <button class="primary" type="submit" ${state.saving ? 'disabled' : ''}>
                ${state.saving ? 'Saving…' : editingRule ? 'Save changes' : 'Save rule'}
              </button>
              ${
                editingRule
                  ? `<button class="ghost" type="button" id="cancel-edit" ${state.saving ? 'disabled' : ''}>Cancel edit</button>`
                  : ''
              }
            </div>
          </form>

          <p
            id="form-status"
            class="status ${statusMessage ? `status--${statusMessage.tone}` : ''}"
            ${statusMessage ? '' : 'hidden'}
            aria-live="polite"
          >${statusMessage?.text ?? ''}</p>
        </section>
      </section>
    </section>
  `;

  renderRuleResults();
  bindOptionsEvents();
}

/** Attaches all event listeners to the rendered options form, filter controls, and rule list. */
function bindOptionsEvents(): void {
  const form = document.querySelector<HTMLFormElement>('#rule-form');
  const ruleList = document.querySelector<HTMLDivElement>('#rule-list');
  const searchInput = document.querySelector<HTMLInputElement>('#rule-search');
  const filterGroup = document.querySelector<HTMLDivElement>('#rule-filters');
  const cancelEditButton = document.querySelector<HTMLButtonElement>('#cancel-edit');

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    void handleRuleSubmit();
  });

  cancelEditButton?.addEventListener('click', () => {
    state.editingKey = null;
    void renderOptionsPage();
  });

  ruleList?.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const actionButton = target.closest<HTMLButtonElement>('button[data-action]');
    if (!actionButton) {
      return;
    }

    const action = actionButton.dataset.action;
    if (action === 'delete-rule') {
      const ruleKey = actionButton.dataset.ruleKey;
      if (!ruleKey) {
        return;
      }

      void handleRuleDelete(ruleKey);
      return;
    }

    if (action === 'edit-rule') {
      const ruleKey = actionButton.dataset.ruleKey;
      if (!ruleKey) {
        return;
      }

      state.editingKey = ruleKey;
      void renderOptionsPage().then(() => {
        focusRuleFormIfRequested(true);
      });
      return;
    }

    if (action === 'toggle-rule') {
      const ruleKey = actionButton.dataset.ruleKey;
      const nextEnabled = actionButton.dataset.nextEnabled === 'true';
      if (!ruleKey) {
        return;
      }

      void handleRuleToggle(ruleKey, nextEnabled);
      return;
    }

    if (action === 'clear-search') {
      state.query = '';
      const currentSearchInput = document.querySelector<HTMLInputElement>('#rule-search');
      if (currentSearchInput) {
        currentSearchInput.value = '';
        currentSearchInput.focus();
      }
      renderRuleResults();
      return;
    }

    if (action === 'clear-rule-filters') {
      state.filter = 'all';
      renderRuleResults();
    }
  });

  searchInput?.addEventListener('input', () => {
    state.query = searchInput.value;
    renderRuleResults();
  });

  filterGroup?.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const filterButton = target.closest<HTMLButtonElement>('button[data-filter-value]');
    const filterValue = filterButton?.dataset.filterValue;
    if (!isRuleFilter(filterValue)) {
      return;
    }

    state.filter = state.filter === filterValue ? 'all' : filterValue;
    renderRuleResults();
  });
}

/** Updates the rule list, results count copy, and filter button states based on current filter and search state. */
function renderRuleResults(): void {
  const snapshot = state.snapshot;
  const ruleList = document.querySelector<HTMLDivElement>('#rule-list');
  const resultsCopy = document.querySelector<HTMLParagraphElement>('#rule-results-copy');
  const resultsAnnouncer = document.querySelector<HTMLParagraphElement>('#rule-results-announcer');
  const filterButtons = document.querySelectorAll<HTMLButtonElement>('[data-filter-value]');

  if (!snapshot || !ruleList || !resultsCopy) {
    return;
  }

  const filteredRules = filterRules(snapshot.rules);
  const visibleRules = queryRules(filteredRules, { search: state.query });

  ruleList.innerHTML = renderRuleListMarkup(snapshot.rules, visibleRules);
  resultsCopy.textContent = buildResultsCopy(
    snapshot.rules.length,
    filteredRules.length,
    visibleRules.length,
  );
  if (resultsAnnouncer) {
    resultsAnnouncer.textContent = buildResultsAnnouncement(
      snapshot.rules.length,
      filteredRules.length,
      visibleRules.length,
    );
  }

  for (const button of filterButtons) {
    const isActive = button.dataset.filterValue === state.filter;
    button.setAttribute('aria-pressed', String(isActive));
    button.classList.toggle('filter-chip--active', isActive);
  }
}

/** Handles the add/edit rule form submission, saving a new rule or updating an existing one. */
async function handleRuleSubmit(): Promise<void> {
  if (state.saving) {
    return;
  }

  const siteInput = document.querySelector<HTMLInputElement>('#site-input');
  const typeInput = document.querySelector<HTMLInputElement>('input[name="rule-type"]:checked');
  const editingKey = state.editingKey;

  const site = siteInput?.value ?? '';
  const type = (typeInput?.value ?? 'hard') as RuleType;

  state.saving = true;
  await renderOptionsPage();
  restoreFormValues(site, type);

  const result = editingKey
    ? await updateRuleRecord({ ruleKey: editingKey, site, type })
    : await saveRuleRecord({ site, type });

  state.saving = false;

  if (!result.ok) {
    await renderOptionsPage({ tone: 'error', text: result.error });
    restoreFormValues(site, type);
    focusRuleFormIfRequested(true);
    return;
  }

  state.editingKey = null;
  await renderOptionsPage({
    tone: 'success',
    text: editingKey
      ? `${result.rule.hostname} was updated.`
      : `${result.rule.hostname} is now set to ${formatRuleType(result.rule.type).toLowerCase()}.`,
  });

  const refreshedSiteInput = document.querySelector<HTMLInputElement>('#site-input');
  if (refreshedSiteInput) {
    refreshedSiteInput.focus();
    if (!editingKey) {
      refreshedSiteInput.value = '';
    }
  }
}

/** Handles a delete action for a rule by key, removing it and re-rendering the page. */
async function handleRuleDelete(ruleKey: string): Promise<void> {
  if (state.deletingKey || state.togglingKey) {
    return;
  }

  state.deletingKey = ruleKey;
  await renderOptionsPage();

  await deleteRuleRecord(ruleKey);

  if (state.editingKey === ruleKey) {
    state.editingKey = null;
  }
  state.deletingKey = null;
  await renderOptionsPage({ tone: 'success', text: 'Rule removed.' });
}

/** Handles a toggle action for a rule's enabled state and re-renders the page. */
async function handleRuleToggle(ruleKey: string, enabled: boolean): Promise<void> {
  if (state.deletingKey || state.togglingKey) {
    return;
  }

  state.togglingKey = ruleKey;
  await renderOptionsPage();

  const updatedRule = await setRuleEnabledRecord(ruleKey, enabled);

  state.togglingKey = null;
  await renderOptionsPage({
    tone: 'success',
    text: updatedRule
      ? `${updatedRule.hostname} ${enabled ? 'enabled' : 'disabled'}.`
      : 'Rule updated.',
  });
}

/** Restores the site and type inputs after a re-render during a save operation. */
function restoreFormValues(site: string, type: RuleType): void {
  const siteInput = document.querySelector<HTMLInputElement>('#site-input');
  const typeInput = document.querySelector<HTMLInputElement>(`input[name="rule-type"][value="${type}"]`);

  if (siteInput) {
    siteInput.value = site;
  }

  if (typeInput) {
    typeInput.checked = true;
  }
}

/** Focuses and selects the site input when the URL hash is `#add-rule` or when forced. */
function focusRuleFormIfRequested(force = false): void {
  const siteInput = document.querySelector<HTMLInputElement>('#site-input');
  if (!siteInput) {
    return;
  }

  if (force || window.location.hash === '#add-rule') {
    siteInput.focus();
    siteInput.select();
  }
}

/** Returns the rules filtered to the currently active type filter. */
function filterRules(rules: BlockRule[]): BlockRule[] {
  return queryRules(rules, {
    filter: state.filter,
  });
}

/** Builds the HTML markup for the rule list, including empty and no-results states. */
function renderRuleListMarkup(allRules: BlockRule[], visibleRules: BlockRule[]): string {
  if (!allRules.length) {
    return `
      <section class="empty-state">
        <h2>No rules yet</h2>
        <p>Add a domain below to make blockr stop the visit or ask first.</p>
      </section>
    `;
  }

  if (!visibleRules.length) {
    return renderNoResultsState();
  }

  return visibleRules
    .map(
      (rule) => `
        <article class="rule-row ${rule.enabled ? '' : 'rule-row--disabled'}">
          <div class="rule-row__main">
            <strong class="rule-row__hostname">${escapeHtml(rule.hostname)}</strong>
            <div class="rule-row__meta">
              <span class="tag tag--${rule.type}">${formatRuleType(rule.type)}</span>
              <span class="tag ${rule.enabled ? 'tag--enabled' : 'tag--disabled'}">${
                rule.enabled ? 'Enabled' : 'Disabled'
              }</span>
              <span class="rule-row__detail">Saved ${formatRuleDate(rule.createdAt)}</span>
            </div>
          </div>
          <div class="rule-row__actions">
            <button
              class="secondary ghost--compact"
              type="button"
              data-action="toggle-rule"
              data-rule-key="${escapeHtml(rule.key)}"
              data-next-enabled="${String(!rule.enabled)}"
              ${state.togglingKey === rule.key || state.deletingKey === rule.key ? 'disabled' : ''}
            >
              ${
                state.togglingKey === rule.key
                  ? 'Updating…'
                  : rule.enabled
                    ? 'Disable'
                    : 'Enable'
              }
            </button>
            <button
              class="ghost ghost--compact"
              type="button"
              data-action="edit-rule"
              data-rule-key="${escapeHtml(rule.key)}"
              ${state.saving || state.editingKey === rule.key ? 'disabled' : ''}
            >
              ${state.editingKey === rule.key ? 'Editing…' : 'Edit'}
            </button>
            <button
              class="ghost ghost--compact"
              type="button"
              data-action="delete-rule"
              data-rule-key="${escapeHtml(rule.key)}"
              ${state.deletingKey === rule.key || state.togglingKey === rule.key ? 'disabled' : ''}
            >
              ${state.deletingKey === rule.key ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        </article>
      `,
    )
    .join('');
}

/** Builds the results count text shown below the rule list. */
function buildResultsCopy(
  totalRules: number,
  filteredRules: number,
  visibleRules: number,
): string {
  const rawQuery = state.query.trim();
  const queryCopy = getNormalizedQueryCopy();
  const hasFilter = state.filter !== 'all';

  if (!totalRules) {
    return 'Save a rule to start filtering.';
  }

  if (!rawQuery && !hasFilter) {
    return `Showing all ${totalRules} ${totalRules === 1 ? 'rule' : 'rules'}.`;
  }

  if (!rawQuery && hasFilter) {
    if (!filteredRules) {
      return `No ${getFilteredRuleCopy(0)} yet.`;
    }

    return `Showing all ${filteredRules} ${getFilteredRuleCopy(filteredRules)}.`;
  }

  if (!visibleRules) {
    return hasFilter
      ? `No ${getFilteredRuleCopy(filteredRules)} match${queryCopy}.`
      : `No rules match${queryCopy}.`;
  }

  if (!hasFilter) {
    return `Showing ${visibleRules} of ${totalRules} ${totalRules === 1 ? 'rule' : 'rules'}${queryCopy}.`;
  }

  return `Showing ${visibleRules} of ${filteredRules} ${getFilteredRuleCopy(filteredRules)}${queryCopy}.`;
}

/** Builds the accessible live-region announcement for rule list results. */
function buildResultsAnnouncement(
  totalRules: number,
  filteredRules: number,
  visibleRules: number,
): string {
  const rawQuery = state.query.trim();
  const queryCopy = getNormalizedQueryCopy();
  const hasFilter = state.filter !== 'all';

  if (!totalRules) {
    return 'No saved rules yet.';
  }

  if (!rawQuery && !hasFilter) {
    return `Showing all ${totalRules} ${totalRules === 1 ? 'rule' : 'rules'}.`;
  }

  if (!visibleRules) {
    if (rawQuery && hasFilter) {
      return `No ${getFilteredRuleCopy(filteredRules)} match${queryCopy}. Clear the search or show all rules.`;
    }

    if (rawQuery) {
      return `No rules match${queryCopy}. Clear the search to show every saved rule again.`;
    }

    return `No ${getFilteredRuleCopy(filteredRules)} yet. Show all rules to recover the full list.`;
  }

  if (!rawQuery && hasFilter) {
    return `Showing all ${filteredRules} ${getFilteredRuleCopy(filteredRules)}.`;
  }

  if (hasFilter) {
    return `Showing ${visibleRules} of ${filteredRules} ${getFilteredRuleCopy(filteredRules)}${queryCopy}.`;
  }

  return `Showing ${visibleRules} of ${totalRules} ${totalRules === 1 ? 'rule' : 'rules'}${queryCopy}.`;
}

/** Renders a single filter chip button with its active state. */
function renderFilterButton(value: RuleFilter, label: string): string {
  const isActive = state.filter === value;
  return `
    <button
      type="button"
      class="filter-chip ${isActive ? 'filter-chip--active' : ''}"
      data-filter-value="${value}"
      aria-pressed="${isActive}"
    >
      ${label}
    </button>
  `;
}

/** Renders a single behavior radio card for the rule form. */
function renderBehaviorChoice(
  value: RuleType,
  title: string,
  body: string,
  editingRule: BlockRule | null,
): string {
  const isChecked = editingRule ? editingRule.type === value : value === 'hard';

  return `
    <label class="choice-card choice-card--behavior">
      <input type="radio" name="rule-type" value="${value}" ${isChecked ? 'checked' : ''} />
      <span class="choice-card__content">
        <span class="choice-card__title">${title}</span>
        <span class="choice-card__body">${body}</span>
      </span>
    </label>
  `;
}

/** Renders the empty-state markup when no rules match the current filter and search. */
function renderNoResultsState(): string {
  const rawQuery = state.query.trim();
  const normalizedQuery = normalizeRuleSearchInput(state.query) ?? rawQuery.toLowerCase();
  const hasSearch = rawQuery.length > 0;
  const hasFilter = state.filter !== 'all';

  let title = 'No matching rules';
  let description = 'Try a broader hostname or switch back to all behaviors.';

  if (hasSearch && hasFilter) {
    title = `No ${getFilteredRuleCopy(0)} match "${normalizedQuery}"`;
    description = 'Clear the search or show all rules to recover the full list.';
  } else if (hasSearch) {
    title = `No rules match "${normalizedQuery}"`;
    description = 'Clear the search to show every saved rule again.';
  } else if (state.filter === 'hard') {
    title = `No ${getFilteredRuleCopy(0)} yet`;
    description = 'Show all rules or add a new hard-block rule below.';
  } else if (state.filter === 'confirm') {
    title = `No ${getFilteredRuleCopy(0)} yet`;
    description = 'Show all rules or add a new confirm-first rule below.';
  }

  const actions = [
    hasSearch
      ? `<button class="secondary" type="button" data-action="clear-search">Clear search</button>`
      : '',
    hasFilter
      ? `<button class="ghost" type="button" data-action="clear-rule-filters">Show all rules</button>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  return `
    <section class="empty-state empty-state--compact">
      <h2>${escapeHtml(title)}</h2>
      <p>${escapeHtml(description)}</p>
      ${actions ? `<div class="empty-state__actions">${actions}</div>` : ''}
    </section>
  `;
}

/** Returns a formatted copy fragment describing the current search query. */
function getNormalizedQueryCopy(): string {
  const rawQuery = state.query.trim();
  if (!rawQuery) {
    return '';
  }

  const normalizedQuery = normalizeRuleSearchInput(state.query) ?? rawQuery.toLowerCase();
  return ` for "${normalizedQuery}"`;
}

/** Returns the singular or plural label for the currently active rule type filter. */
function getFilteredRuleCopy(count: number): string {
  if (state.filter === 'hard') {
    return count === 1 ? 'hard-block rule' : 'hard-block rules';
  }

  return count === 1 ? 'confirm-first rule' : 'confirm-first rules';
}

/** Type guard: returns `true` if the value is a valid `RuleFilter` string. */
function isRuleFilter(value: string | undefined): value is RuleFilter {
  return FILTER_OPTIONS.some((option) => option.value === value);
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
    throw new Error('Missing options app root.');
  }

  return root;
}
