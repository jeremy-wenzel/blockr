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

export async function getRules(): Promise<BlockRule[]> {
  const result = await chrome.storage.sync.get(RULES_KEY);
  return parseStoredRules(result[RULES_KEY]);
}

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

export async function saveRuleRecord(input: {
  site: string;
  type: RuleType;
  enabled?: boolean;
}): Promise<SaveRuleResult> {
  return saveRule(input);
}

export async function deleteRuleRecord(ruleKey: string): Promise<void> {
  await deleteRule(ruleKey);
}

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

export async function updateRuleRecord(input: {
  ruleKey: string;
  site: string;
  type: RuleType;
}): Promise<SaveRuleResult> {
  return updateRule(input);
}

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

export async function setRuleEnabledRecord(
  ruleKey: string,
  enabled: boolean,
): Promise<BlockRule | null> {
  return setRuleEnabled(ruleKey, enabled);
}

export async function getSuspensionState(): Promise<SuspensionState> {
  const result = await chrome.storage.local.get(SUSPENSION_KEY);
  return parseStoredSuspension(result[SUSPENSION_KEY]);
}

export async function getSuspensionSnapshot(
  now = Date.now(),
): Promise<SuspensionSnapshot> {
  return describeSuspensionState(await getSuspensionState(), now);
}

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

export async function clearSuspension(): Promise<void> {
  await chrome.storage.local.remove(SUSPENSION_KEY);
}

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

export function isRuleListFilter(value: unknown): value is RuleListFilter {
  return typeof value === 'string' && (RULE_LIST_FILTERS as readonly string[]).includes(value);
}

export function matchesRuleFilter(
  rule: Pick<BlockRule, 'type'>,
  filter: RuleListFilter,
): boolean {
  return filter === 'all' || rule.type === filter;
}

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

export function isSuspensionDurationMinutes(
  value: unknown,
): value is SuspensionDurationMinutes {
  return (
    typeof value === 'number' &&
    (SUSPENSION_DURATION_OPTIONS_MINUTES as readonly number[]).includes(value)
  );
}

export function normalizeSuspensionDurationMinutes(
  value: unknown,
): SuspensionDurationMinutes {
  return isSuspensionDurationMinutes(value)
    ? value
    : DEFAULT_SUSPENSION_DURATION_MINUTES;
}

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

export function isRuleType(value: unknown): value is RuleType {
  return typeof value === 'string' && (RULE_TYPES as readonly string[]).includes(value);
}

export function normalizeRuleInput(input: string): string | null {
  const parsed = parseUrlLikeInput(input);
  if (!parsed) {
    return null;
  }

  return normalizeHostname(parsed.hostname);
}

export function normalizeRuleSearchQuery(input: string): string | null {
  return normalizeRuleSearchInput(input);
}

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

export function compareRulesByPrecedence(
  left: Pick<PersistedBlockRule, 'hostname'>,
  right: Pick<PersistedBlockRule, 'hostname'>,
): number {
  return right.hostname.length - left.hostname.length || left.hostname.localeCompare(right.hostname);
}

export function formatRuleType(type: RuleType): string {
  return type === 'hard' ? 'Hard block' : 'Confirm first';
}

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

function hydrateRule(rule: PersistedBlockRule): BlockRule {
  return {
    ...rule,
    key: rule.id,
  };
}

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

function normalizeRuleKey(ruleKey: string): string | null {
  const trimmed = ruleKey.trim();
  if (!trimmed) {
    return null;
  }

  const withoutPrefix = trimmed.startsWith('id:') ? trimmed.slice(3) : trimmed;
  return normalizeRuleInput(withoutPrefix);
}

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

function readRuleType(value: unknown): RuleType | null {
  return isRuleType(value) ? value : null;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function readBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function readTimestamp(value: unknown): string {
  return typeof value === 'string' && value.length > 0 ? value : FALLBACK_TIMESTAMP;
}

function readEpoch(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function isIpv4Address(hostname: string): boolean {
  return IPV4_PATTERN.test(hostname);
}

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

function coerceSuspensionDurationMinutes(value: number): SuspensionDurationMinutes {
  if (!Number.isFinite(value)) {
    return DEFAULT_SUSPENSION_DURATION_MINUTES;
  }

  const roundedMinutes = Math.ceil(value / 5) * 5;
  const clampedMinutes = Math.min(60, Math.max(5, roundedMinutes));
  return normalizeSuspensionDurationMinutes(clampedMinutes);
}
