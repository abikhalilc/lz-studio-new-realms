import template from '../templates/security-zone-policies.py?raw';
import mapping from '../../shared/security-policy-mapping.json';
export type PolicyGroup = 'shared_network' | 'environment';
export const policyScriptFilename = (group: PolicyGroup) => `${group === 'shared_network' ? 'shared-network' : 'environment'}-security-zone-policies.py`;
export function buildPolicyScript(group: PolicyGroup) {
  const names = mapping.filter(m => m.groups.includes(group)).map(m => m.name);
  return template.replace('__POLICY_NAMES__', JSON.stringify(names, null, 2));
}
