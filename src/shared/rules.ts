export const RULE_TYPES = ['hard', 'confirm'] as const;
export const RULE_LIST_FILTERS = ['all', 'hard', 'confirm'] as const;
export const SUSPENSION_DURATION_OPTIONS_MINUTES = [
  5,
  10,
  15,
  20,
  25,
  30,
  35,
  40,
  45,
  50,
  55,
  60,
] as const;
export const DEFAULT_SUSPENSION_DURATION_MINUTES = 5;

export type RuleType = (typeof RULE_TYPES)[number];
export type RuleListFilter = (typeof RULE_LIST_FILTERS)[number];
export type SuspensionDurationMinutes =
  (typeof SUSPENSION_DURATION_OPTIONS_MINUTES)[number];

type PersistedBlockRule = {
  id: string;
  hostname: string;
  type: RuleType;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type BlockRule = PersistedBlockRule & {
  key: string;
};

export type RuleCounts = Record<RuleListFilter, number>;

export type RulesSnapshot = {
  rules: BlockRule[];
  totalCount: number;
  enabledCount: number;
  disabledCount: number;
  counts: RuleCounts;
  hasMalformedRoot: boolean;
  skippedCount: number;
};

export type SaveRuleResult =
  | { ok: true; rule: BlockRule }
  | { ok: false; error: string };

export type SuspensionState = {
  suspendedAt: number | null;
  suspendedUntil: number | null;
  durationMinutes: SuspensionDurationMinutes;
};

export type SuspensionStatus = 'inactive' | 'active' | 'expired';

export type SuspensionSnapshot = {
  state: SuspensionState;
  status: SuspensionStatus;
  remainingMs: number;
};

export type StorageSchema = {
  rules: PersistedBlockRule[];
  suspension: SuspensionState | null;
};

export type NormalizedNavigationTarget = {
  hostname: string;
};

const RULES_KEY = 'rules';
const SUSPENSION_KEY = 'suspension';
const SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+\-.]*:/u;
const SUPPORTED_PROTOCOLS = new Set(['http:', 'https:']);
const WWW_PREFIX = 'www.';
const IPV4_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$/u;
const HOSTNAME_SEARCH_PUNCTUATION_PATTERN = /^[.-]+$/u;
const FALLBACK_TIMESTAMP = '1970-01-01T00:00:00.000Z';
const MINUTE_MS = 60_000;
export const EMPTY_SUSPENSION_STATE: SuspensionState = {
  suspendedAt: null,
  suspendedUntil: null,
  durationMinutes: DEFAULT_SUSPENSION_DURATION_MINUTES,
};

/** Loads all rules from sync storage and returns a snapshot with computed counts and metadata. */
export async function getRulesSnapshot(): Promise<RulesSnapshot> {
  const result = await chrome.storage.sync.get(RULES_KEY);
  const rawRules = result[RULES_KEY];
  const rules = parseStoredRules(rawRules);
  const rawCount = Array.isArray(rawRules) ? rawRules.length : 0;
  const enabledRules = rules.filter((rule) => rule.enabled);

  return {
    rules: [...rules].sort(compareRulesForDisplay),
    totalCount: rules.length,
    enabledCount: enabledRules.length,
    disabledCount: rules.length - enabledRules.length,
    counts: getRuleCounts(enabledRules),
    hasMalformedRoot: rawRules !== undefined && !Array.isArray(rawRules),
    skippedCount: rawCount - rules.length,
  };
}

/** Returns the raw list of hydrated block rules from sync storage. */
export async function getRules(): Promise<BlockRule[]> {
  const result = await chrome.storage.sync.get(RULES_KEY);
  return parseStoredRules(result[RULES_KEY]);
}

/** Validates and persists a new block rule to sync storage. Returns an error if the input is invalid or the hostname already has a rule. */
export async function saveRule(input: {
  site: string;
  type: RuleType;
  enabled?: boolean;
}): Promise<SaveRuleResult> {
  if (!isRuleType(input.type)) {
    return { ok: false, error: 'Choose a valid rule type.' };
  }

  const hostname = normalizeRuleInput(input.site);
  if (!hostname) {
    return { ok: false, error: 'Enter a valid domain or URL.' };
  }

  const rules = await getRules();
  if (rules.some((rule) => rule.hostname === hostname)) {
    return {
      ok: false,
      error: 'That normalized site already has a rule. Delete it first to change the behavior.',
    };
  }

  const now = new Date().toISOString();
  const nextRule: PersistedBlockRule = {
    id: hostname,
    hostname,
    type: input.type,
    enabled: input.enabled ?? true,
    createdAt: now,
    updatedAt: now,
  };
  const nextRules = rules
    .map(toPersistedRule)
    .concat(nextRule)
    .sort(compareRulesByPrecedence);

  await chrome.storage.sync.set({ [RULES_KEY]: nextRules satisfies StorageSchema['rules'] });

  return {
    ok: true,
    rule: hydrateRule(nextRule),
  };
}

/** Removes a block rule from sync storage by its normalized rule key. */
export async function deleteRule(ruleKey: string): Promise<void> {
  const normalizedRuleId = normalizeRuleKey(ruleKey);
  if (!normalizedRuleId) {
    return;
  }

  const rules = await getRules();
  const nextRules = rules
    .filter((rule) => rule.id !== normalizedRuleId)
    .map(toPersistedRule)
    .sort(compareRulesByPrecedence);

  await chrome.storage.sync.set({ [RULES_KEY]: nextRules satisfies StorageSchema['rules'] });
}

/** Alias for `saveRule`. Provides a stable identifier used by the options page. */
export async function saveRuleRecord(input: {
  site: string;
  type: RuleType;
  enabled?: boolean;
}): Promise<SaveRuleResult> {
  return saveRule(input);
}

/** Alias for `deleteRule`. Provides a stable identifier used by the options page. */
export async function deleteRuleRecord(ruleKey: string): Promise<void> {
  await deleteRule(ruleKey);
}

/** Validates and updates an existing block rule's hostname and type in sync storage. */
export async function updateRule(input: {
  ruleKey: string;
  site: string;
  type: RuleType;
}): Promise<SaveRuleResult> {
  const normalizedRuleId = normalizeRuleKey(input.ruleKey);
  if (!normalizedRuleId) {
    return { ok: false, error: 'Choose a valid rule to update.' };
  }

  if (!isRuleType(input.type)) {
    return { ok: false, error: 'Choose a valid rule type.' };
  }

  const hostname = normalizeRuleInput(input.site);
  if (!hostname) {
    return { ok: false, error: 'Enter a valid domain or URL.' };
  }

  const rules = await getRules();
  const existingRule = rules.find((rule) => rule.id === normalizedRuleId);
  if (!existingRule) {
    return { ok: false, error: 'That rule is no longer available.' };
  }

  if (rules.some((rule) => rule.id !== normalizedRuleId && rule.hostname === hostname)) {
    return {
      ok: false,
      error: 'That normalized site already has a rule. Delete it first to change the behavior.',
    };
  }

  const nextRule: PersistedBlockRule = {
    id: hostname,
    hostname,
    type: input.type,
    enabled: existingRule.enabled,
    createdAt: existingRule.createdAt,
    updatedAt: new Date().toISOString(),
  };
  const nextRules = rules
    .filter((rule) => rule.id !== normalizedRuleId)
    .map(toPersistedRule)
    .concat(nextRule)
    .sort(compareRulesByPrecedence);

  await chrome.storage.sync.set({ [RULES_KEY]: nextRules satisfies StorageSchema['rules'] });

  return {
    ok: true,
    rule: hydrateRule(nextRule),
  };
}

/** Alias for `updateRule`. Provides a stable identifier used by the options page. */
export async function updateRuleRecord(input: {
  ruleKey: string;
  site: string;
  type: RuleType;
}): Promise<SaveRuleResult> {
  return updateRule(input);
}

/** Toggles the enabled/disabled state of an existing rule and persists the change to sync storage. */
export async function setRuleEnabled(ruleKey: string, enabled: boolean): Promise<BlockRule | null> {
  const normalizedRuleId = normalizeRuleKey(ruleKey);
  if (!normalizedRuleId) {
    return null;
  }

  const rules = await getRules();
  const existingRule = rules.find((rule) => rule.id === normalizedRuleId);
  if (!existingRule) {
    return null;
  }

  const nextRule: PersistedBlockRule = {
    id: existingRule.id,
    hostname: existingRule.hostname,
    type: existingRule.type,
    enabled,
    createdAt: existingRule.createdAt,
    updatedAt: new Date().toISOString(),
  };
  const nextRules = rules
    .filter((rule) => rule.id !== normalizedRuleId)
    .map(toPersistedRule)
    .concat(nextRule)
    .sort(compareRulesByPrecedence);

  await chrome.storage.sync.set({ [RULES_KEY]: nextRules satisfies StorageSchema['rules'] });

  return hydrateRule(nextRule);
}

/** Alias for `setRuleEnabled`. Provides a stable identifier used by the popup and options page. */
export async function setRuleEnabledRecord(
  ruleKey: string,
  enabled: boolean,
): Promise<BlockRule | null> {
  return setRuleEnabled(ruleKey, enabled);
}

/** Reads the raw suspension state from local storage. */
export async function getSuspensionState(): Promise<SuspensionState> {
  const result = await chrome.storage.local.get(SUSPENSION_KEY);
  return parseStoredSuspension(result[SUSPENSION_KEY]);
}

/** Returns the current suspension state enriched with computed status and remaining time. */
export async function getSuspensionSnapshot(
  now = Date.now(),
): Promise<SuspensionSnapshot> {
  return describeSuspensionState(await getSuspensionState(), now);
}

/** Returns the suspension state only when blocking is currently suspended. Clears any expired suspension as a side effect. */
export async function getActiveSuspensionState(): Promise<SuspensionState> {
  const snapshot = await getSuspensionSnapshot();
  if (snapshot.status !== 'active') {
    if (snapshot.status === 'expired') {
      await clearSuspension();
    }

    return EMPTY_SUSPENSION_STATE;
  }

  return snapshot.state;
}

/** Activates a suspension for the specified duration in milliseconds. */
export async function setSuspension(durationMs: number): Promise<SuspensionState> {
  const suspendedAt = Date.now();
  const safeDurationMs = Math.max(0, durationMs);
  const state: SuspensionState = {
    suspendedAt,
    suspendedUntil: suspendedAt + safeDurationMs,
    durationMinutes: coerceSuspensionDurationMinutes(
      Math.ceil(safeDurationMs / MINUTE_MS),
    ),
  };

  await chrome.storage.local.set({ [SUSPENSION_KEY]: state satisfies StorageSchema['suspension'] });

  return state;
}

/** Activates a suspension for the specified duration in minutes. */
export async function setSuspensionMinutes(
  durationMinutes: SuspensionDurationMinutes,
): Promise<SuspensionState> {
  const normalizedDuration = normalizeSuspensionDurationMinutes(durationMinutes);
  const suspendedAt = Date.now();
  const state: SuspensionState = {
    suspendedAt,
    suspendedUntil: suspendedAt + normalizedDuration * MINUTE_MS,
    durationMinutes: normalizedDuration,
  };

  await chrome.storage.local.set({ [SUSPENSION_KEY]: state satisfies StorageSchema['suspension'] });

  return state;
}

/** Removes the active suspension from local storage, re-enabling all blocking rules. */
export async function clearSuspension(): Promise<void> {
  await chrome.storage.local.remove(SUSPENSION_KEY);
}

/** Returns `true` if blocking is currently suspended. Clears any expired suspension as a side effect. */
export async function isSuspended(): Promise<boolean> {
  const snapshot = await getSuspensionSnapshot();
  if (snapshot.status !== 'active') {
    if (snapshot.status === 'expired') {
      await clearSuspension();
    }

    return false;
  }

  return true;
}

/** Counts the given rules by type, returning totals for each `RuleListFilter` category. */
export function getRuleCounts(
  rules: readonly Pick<BlockRule, 'type'>[],
): RuleCounts {
  const counts: RuleCounts = {
    all: rules.length,
    hard: 0,
    confirm: 0,
  };

  for (const rule of rules) {
    if (rule.type === 'hard') {
      counts.hard += 1;
      continue;
    }

    counts.confirm += 1;
  }

  return counts;
}

/** Type guard: returns `true` if the value is a valid `RuleListFilter` string. */
export function isRuleListFilter(value: unknown): value is RuleListFilter {
  return typeof value === 'string' && (RULE_LIST_FILTERS as readonly string[]).includes(value);
}

/** Returns `true` if the rule's type matches the given filter, or the filter is `'all'`. */
export function matchesRuleFilter(
  rule: Pick<BlockRule, 'type'>,
  filter: RuleListFilter,
): boolean {
  return filter === 'all' || rule.type === filter;
}

/** Filters and searches a list of rules by type filter and/or hostname search string. */
export function queryRules(
  rules: readonly BlockRule[],
  options: {
    filter?: RuleListFilter;
    search?: string;
  } = {},
): BlockRule[] {
  const filter = isRuleListFilter(options.filter) ? options.filter : 'all';
  const search = options.search ?? '';

  return rules.filter(
    (rule) => matchesRuleFilter(rule, filter) && matchesRuleSearch(rule, search),
  );
}

/** Type guard: returns `true` if the value is one of the allowed suspension duration options. */
export function isSuspensionDurationMinutes(
  value: unknown,
): value is SuspensionDurationMinutes {
  return (
    typeof value === 'number' &&
    (SUSPENSION_DURATION_OPTIONS_MINUTES as readonly number[]).includes(value)
  );
}

/** Coerces an unknown value to the closest valid `SuspensionDurationMinutes`, falling back to the default. */
export function normalizeSuspensionDurationMinutes(
  value: unknown,
): SuspensionDurationMinutes {
  return isSuspensionDurationMinutes(value)
    ? value
    : DEFAULT_SUSPENSION_DURATION_MINUTES;
}

/** Computes the current status and remaining milliseconds from a raw `SuspensionState`. */
export function describeSuspensionState(
  state: SuspensionState,
  now = Date.now(),
): SuspensionSnapshot {
  if (state.suspendedAt === null || state.suspendedUntil === null) {
    return {
      state,
      status: 'inactive',
      remainingMs: 0,
    };
  }

  if (state.suspendedUntil <= now) {
    return {
      state,
      status: 'expired',
      remainingMs: 0,
    };
  }

  return {
    state,
    status: 'active',
    remainingMs: state.suspendedUntil - now,
  };
}

/** Returns `true` if the rule's hostname matches the given search string after normalization. */
export function matchesRuleSearch(
  rule: Pick<BlockRule, 'hostname'>,
  search: string,
): boolean {
  const trimmedSearch = search.trim();
  if (!trimmedSearch) {
    return true;
  }

  const normalizedSearch = normalizeRuleSearchInput(trimmedSearch);
  if (!normalizedSearch) {
    return false;
  }

  return (
    matchesHostnameSearch(rule.hostname, normalizedSearch) ||
    matchRuleTarget(rule.hostname, normalizedSearch)
  );
}

/** Type guard: returns `true` if the value is a valid `RuleType` string. */
export function isRuleType(value: unknown): value is RuleType {
  return typeof value === 'string' && (RULE_TYPES as readonly string[]).includes(value);
}

/** Parses a URL or bare domain string and returns a canonical hostname for use as a rule target, or `null` if invalid. */
export function normalizeRuleInput(input: string): string | null {
  const parsed = parseUrlLikeInput(input);
  if (!parsed) {
    return null;
  }

  return normalizeHostname(parsed.hostname);
}

/** Public alias for `normalizeRuleSearchInput`. */
export function normalizeRuleSearchQuery(input: string): string | null {
  return normalizeRuleSearchInput(input);
}

/** Normalizes arbitrary URL-like or hostname-like text into a search-friendly hostname fragment, or `null` if the input is empty or invalid. */
export function normalizeRuleSearchInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  const parsed = parseUrlLikeInput(trimmed);
  if (parsed) {
    return normalizeHostname(parsed.hostname);
  }

  let normalized = trimmed.toLowerCase();

  if (SCHEME_PATTERN.test(normalized)) {
    normalized = normalized.replace(SCHEME_PATTERN, '');
    if (normalized.startsWith('//')) {
      normalized = normalized.slice(2);
    }
  }

  normalized = normalized.split(/[/?#]/u, 1)[0] ?? '';

  if (normalized.startsWith(WWW_PREFIX)) {
    normalized = normalized.slice(WWW_PREFIX.length);
  }

  if (!HOSTNAME_SEARCH_PUNCTUATION_PATTERN.test(normalized)) {
    while (normalized.endsWith('.')) {
      normalized = normalized.slice(0, -1);
    }
  }

  return normalized.length > 0 ? normalized : null;
}

/** Extracts and normalizes the hostname from a fully navigable URL string. */
export function normalizeNavigableUrl(
  targetUrl: string,
): NormalizedNavigationTarget | null {
  const parsed = parseUrlLikeInput(targetUrl);
  if (!parsed) {
    return null;
  }

  const hostname = normalizeHostname(parsed.hostname);
  if (!hostname) {
    return null;
  }

  return { hostname };
}

/** Returns `true` if `candidateHostname` matches `ruleHostname` exactly, or is a subdomain of it. */
export function matchRuleTarget(
  ruleHostname: string,
  candidateHostname: string,
): boolean {
  if (ruleHostname === candidateHostname) {
    return true;
  }

  if (isIpv4Address(ruleHostname) || isIpv4Address(candidateHostname)) {
    return false;
  }

  return candidateHostname.endsWith(`.${ruleHostname}`);
}

/** Sort comparator for persisted rules: longer (more specific) hostnames sort first; ties broken alphabetically. */
export function compareRulesByPrecedence(
  left: Pick<PersistedBlockRule, 'hostname'>,
  right: Pick<PersistedBlockRule, 'hostname'>,
): number {
  return right.hostname.length - left.hostname.length || left.hostname.localeCompare(right.hostname);
}

/** Returns a human-readable label for a given rule type. */
export function formatRuleType(type: RuleType): string {
  return type === 'hard' ? 'Hard block' : 'Confirm first';
}

/** Formats a rule's `createdAt` ISO timestamp as a locale-aware date string. */
export function formatRuleDate(createdAt: string | null): string {
  if (!createdAt) {
    return 'Saved earlier';
  }

  const parsedDate = new Date(createdAt);
  if (Number.isNaN(parsedDate.getTime())) {
    return 'Saved earlier';
  }

  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsedDate);
}

/** Parses and deduplicates a raw storage value into an array of hydrated `BlockRule`s, discarding malformed entries. */
function parseStoredRules(value: unknown): BlockRule[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const dedupedRules = new Map<string, PersistedBlockRule>();

  for (const candidate of value) {
    const parsedRule = parseStoredRule(candidate);
    if (parsedRule) {
      dedupedRules.set(parsedRule.id, parsedRule);
    }
  }

  return [...dedupedRules.values()]
    .sort(compareRulesByPrecedence)
    .map(hydrateRule);
}

/** Attempts to parse a single candidate value from storage into a `PersistedBlockRule`, returning `null` if required fields are missing or invalid. */
function parseStoredRule(value: unknown): PersistedBlockRule | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const hostname = normalizeRuleInput(
    readString(
      candidate.hostname ??
        candidate.site ??
        candidate.pattern ??
        candidate.url ??
        candidate.targetUrl ??
        candidate.target,
    ) ?? '',
  );
  const type = readRuleType(candidate.type ?? candidate.ruleType);
  const enabled = readBoolean(candidate.enabled)
    ?? (readBoolean(candidate.disabled) === true ? false : true);

  if (!hostname || !type) {
    return null;
  }

  const createdAt = readTimestamp(candidate.createdAt ?? candidate.created ?? candidate.created_on);
  const updatedAt = readTimestamp(candidate.updatedAt) ?? createdAt;

  return {
    id: hostname,
    hostname,
    type,
    enabled,
    createdAt,
    updatedAt,
  };
}

/** Parses raw suspension storage data into a `SuspensionState`, returning the empty state if the data is missing, malformed, or logically invalid. */
function parseStoredSuspension(value: unknown): SuspensionState {
  if (!value || typeof value !== 'object') {
    return EMPTY_SUSPENSION_STATE;
  }

  const suspendedAt = readEpoch(Reflect.get(value, 'suspendedAt'));
  const suspendedUntil = readEpoch(Reflect.get(value, 'suspendedUntil'));
  const durationMinutes = deriveSuspensionDurationMinutes(
    value,
    suspendedAt,
    suspendedUntil,
  );

  if (
    suspendedAt === null ||
    suspendedUntil === null ||
    suspendedUntil <= suspendedAt ||
    suspendedAt > Date.now() + 5_000
  ) {
    return EMPTY_SUSPENSION_STATE;
  }

  return {
    suspendedAt,
    suspendedUntil,
    durationMinutes,
  };
}

/** Adds the runtime `key` field to a `PersistedBlockRule`, producing a full `BlockRule`. */
function hydrateRule(rule: PersistedBlockRule): BlockRule {
  return {
    ...rule,
    key: rule.id,
  };
}

/** Strips the runtime `key` field from a `BlockRule`, returning the storable `PersistedBlockRule` shape. */
function toPersistedRule(
  rule: Pick<BlockRule, 'id' | 'hostname' | 'type' | 'enabled' | 'createdAt' | 'updatedAt'>,
): PersistedBlockRule {
  return {
    id: rule.id,
    hostname: rule.hostname,
    type: rule.type,
    enabled: rule.enabled,
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  };
}

/** Sort comparator for display order: newest rules sort first by `createdAt`; ties broken alphabetically by hostname. */
function compareRulesForDisplay(left: BlockRule, right: BlockRule): number {
  const leftTime = Date.parse(left.createdAt);
  const rightTime = Date.parse(right.createdAt);

  if (!Number.isNaN(leftTime) && !Number.isNaN(rightTime) && leftTime !== rightTime) {
    return rightTime - leftTime;
  }

  if (!Number.isNaN(leftTime) && Number.isNaN(rightTime)) {
    return -1;
  }

  if (Number.isNaN(leftTime) && !Number.isNaN(rightTime)) {
    return 1;
  }

  return left.hostname.localeCompare(right.hostname);
}

/** Strips the optional `id:` prefix from a rule key string and normalizes it to a canonical hostname. */
function normalizeRuleKey(ruleKey: string): string | null {
  const trimmed = ruleKey.trim();
  if (!trimmed) {
    return null;
  }

  const withoutPrefix = trimmed.startsWith('id:') ? trimmed.slice(3) : trimmed;
  return normalizeRuleInput(withoutPrefix);
}

/** Lowercases a hostname, removes the `www.` prefix, and trims trailing dots. */
function normalizeHostname(hostname: string): string | null {
  let normalized = hostname.trim().toLowerCase();

  if (normalized.startsWith(WWW_PREFIX)) {
    normalized = normalized.slice(WWW_PREFIX.length);
  }

  while (normalized.endsWith('.')) {
    normalized = normalized.slice(0, -1);
  }

  return normalized.length > 0 ? normalized : null;
}

/** Attempts to parse a string as an http or https URL, prepending `https://` if no scheme is present. Returns `null` for unsupported schemes or malformed inputs. */
function parseUrlLikeInput(input: string): URL | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  const candidate = SCHEME_PATTERN.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (!SUPPORTED_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

/** Returns the value as a `RuleType` if valid, otherwise `null`. */
function readRuleType(value: unknown): RuleType | null {
  return isRuleType(value) ? value : null;
}

/** Returns the value as a `string` if it is one, otherwise `null`. */
function readString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** Returns the value as a `boolean` if it is one, otherwise `null`. */
function readBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

/** Returns the string if non-empty, otherwise a safe fallback ISO timestamp. */
function readTimestamp(value: unknown): string {
  return typeof value === 'string' && value.length > 0 ? value : FALLBACK_TIMESTAMP;
}

/** Returns the value as a finite epoch number if valid, otherwise `null`. */
function readEpoch(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Returns `true` if the hostname string is a valid IPv4 address. */
function isIpv4Address(hostname: string): boolean {
  return IPV4_PATTERN.test(hostname);
}

/** Checks whether a hostname matches a normalized search query using label-by-label substring matching. */
function matchesHostnameSearch(hostname: string, normalizedSearch: string): boolean {
  if (HOSTNAME_SEARCH_PUNCTUATION_PATTERN.test(normalizedSearch)) {
    return hostname.includes(normalizedSearch);
  }

  const queryLabels = normalizedSearch
    .split('.')
    .filter((label) => label.length > 0);
  if (queryLabels.length === 0) {
    return false;
  }

  const hostnameLabels = hostname.split('.');

  if (queryLabels.length === 1) {
    return hostnameLabels.some((label) =>
      matchesHostnameLabelFragment(label, queryLabels[0] ?? ''),
    );
  }

  for (
    let startIndex = 0;
    startIndex <= hostnameLabels.length - queryLabels.length;
    startIndex += 1
  ) {
    const matchesAllLabels = queryLabels.every((queryLabel, index) =>
      matchesHostnameLabelFragment(hostnameLabels[startIndex + index] ?? '', queryLabel),
    );

    if (matchesAllLabels) {
      return true;
    }
  }

  return false;
}

/** Checks whether a single hostname label contains a query label, with support for hyphen-segmented matching. */
function matchesHostnameLabelFragment(
  hostnameLabel: string,
  queryLabel: string,
): boolean {
  if (!queryLabel) {
    return false;
  }

  if (HOSTNAME_SEARCH_PUNCTUATION_PATTERN.test(queryLabel)) {
    return hostnameLabel.includes(queryLabel);
  }

  if (hostnameLabel === queryLabel) {
    return true;
  }

  const hostnameSegments = hostnameLabel.split('-').filter((segment) => segment.length > 0);
  const querySegments = queryLabel.split('-').filter((segment) => segment.length > 0);

  if (querySegments.length === 0 || hostnameSegments.length < querySegments.length) {
    return false;
  }

  for (
    let startIndex = 0;
    startIndex <= hostnameSegments.length - querySegments.length;
    startIndex += 1
  ) {
    const matchesAllSegments = querySegments.every(
      (segment, index) => hostnameSegments[startIndex + index] === segment,
    );

    if (matchesAllSegments) {
      return true;
    }
  }

  return false;
}

/** Derives `durationMinutes` from the stored value if present, or computes it from the elapsed time between `suspendedAt` and `suspendedUntil`. */
function deriveSuspensionDurationMinutes(
  value: object,
  suspendedAt: number | null,
  suspendedUntil: number | null,
): SuspensionDurationMinutes {
  if (Reflect.has(value, 'durationMinutes')) {
    return normalizeSuspensionDurationMinutes(
      Reflect.get(value, 'durationMinutes'),
    );
  }

  if (suspendedAt === null || suspendedUntil === null) {
    return DEFAULT_SUSPENSION_DURATION_MINUTES;
  }

  return coerceSuspensionDurationMinutes(
    Math.ceil((suspendedUntil - suspendedAt) / MINUTE_MS),
  );
}

/** Rounds a raw minute count up to the nearest 5-minute interval and clamps it within the valid range. */
function coerceSuspensionDurationMinutes(value: number): SuspensionDurationMinutes {
  if (!Number.isFinite(value)) {
    return DEFAULT_SUSPENSION_DURATION_MINUTES;
  }

  const roundedMinutes = Math.ceil(value / 5) * 5;
  const clampedMinutes = Math.min(60, Math.max(5, roundedMinutes));
  return normalizeSuspensionDurationMinutes(clampedMinutes);
}
