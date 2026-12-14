import {
  getRules,
  matchRuleTarget,
  normalizeNavigableUrl,
  type RuleType,
} from '../shared/rules';

export {
  getRuleCounts,
  isRuleListFilter,
  matchesRuleFilter,
  matchesRuleSearch,
  normalizeRuleSearchInput,
  normalizeRuleSearchQuery,
  queryRules,
  RULE_LIST_FILTERS,
  type RuleCounts,
  type RuleListFilter,
} from '../shared/rules';

export type NavigationRuleType = RuleType;

export type NavigationRuleMatch = {
  id: string;
  target: string;
  matchedHostname: string;
  type: NavigationRuleType;
};

export async function findMatchingRule(
  targetUrl: string,
): Promise<NavigationRuleMatch | null> {
  const normalizedTarget = normalizeNavigableUrl(targetUrl);
  if (!normalizedTarget) {
    return null;
  }

  const rules = await getRules();
  const matchedRule = rules.find((rule) =>
    rule.enabled && matchRuleTarget(rule.hostname, normalizedTarget.hostname),
  );

  if (!matchedRule) {
    return null;
  }

  return {
    id: matchedRule.id,
    target: matchedRule.hostname,
    matchedHostname: normalizedTarget.hostname,
    type: matchedRule.type,
  };
}
