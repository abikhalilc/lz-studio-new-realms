import template from '../templates/security-zone-policies.py?raw';
import mapping from '../../shared/security-policy-mapping.json';
export type PolicyGroup = 'shared_network' | 'environment';
export const policyScriptFilename = (group: PolicyGroup) => `${group === 'shared_network' ? 'shared-network' : 'environment'}-security-zone-policies.py`;
export function buildPolicyScript(group: PolicyGroup, realm: string, region: string) {
  if (!/^oc[1-9][0-9]*$/.test(realm)) throw new Error('Enter a realm ID before downloading a script.');
  if (region && !/^[a-z][a-z0-9-]+-\d+$/.test(region)) throw new Error('Enter a valid region identifier before downloading a script.');
  const names = mapping.filter(m => m.groups.includes(group)).map(m => m.name);
  return template.replace('__POLICY_NAMES__', JSON.stringify(names, null, 2)).replace('__REALM__', JSON.stringify(realm)).replace('__REGION__', JSON.stringify(region));
}
