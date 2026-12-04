import { validateRealm, type RealmProfile } from '../../shared/realm';
import template from '../templates/realm-discovery.py?raw';
import mapping from '../../shared/security-policy-mapping.json';
import defaults from '../../../../gen/realm-defaults.json';
export const realmScriptFilename = 'studio-realm-discovery.py';
export function buildRealmScript() {
  const reference = defaults.map(({ id, label, apiDomain, consoleUrl, regions, fileStorageService, objectStorageServicePrefix, usageReportTenancy }) =>
    ({ id, label, apiDomain, consoleUrl, regions, fileStorageService, objectStorageServicePrefix, usageReportTenancy }));
  return template.replace('__POLICY_RULES__', JSON.stringify(mapping, null, 2))
    .replace('__REFERENCE_PROFILES__', JSON.stringify(JSON.stringify(reference)));
}

export function parseRealmReport(value: unknown) {
  const report = value as Record<string, unknown> | null;
  if (!report || report.kind !== 'studio-realm-discovery' || report.version !== 1 || !report.profile || typeof report.profile !== 'object') throw new Error('Choose a Studio realm discovery JSON report (version 1).');
  const p = report.profile as Record<string, unknown>;
  const fields = ['label', 'apiDomain', 'consoleUrl', 'fileStorageService', 'objectStorageServicePrefix', 'usageReportTenancy'] as const;
  // Placeholders validate supplied fields only; they are never imported into the draft.
  const validated = validateRealm({ id: p.id, label: p.label ?? 'Pending', apiDomain: p.apiDomain ?? 'pending.invalid', consoleUrl: p.consoleUrl ?? 'https://pending.invalid',
    fileStorageService: p.fileStorageService ?? 'pending', objectStorageServicePrefix: p.objectStorageServicePrefix ?? 'pending', usageReportTenancy: p.usageReportTenancy ?? null,
    regions: p.regions == null || (Array.isArray(p.regions) && !p.regions.length) ? [{ id: 'pending-region-1', shortName: 'unk' }] : p.regions,
    securityZonePolicies: p.securityZonePolicies, enabled: true });
  const patch: Partial<RealmProfile> = { id: validated.id, securityZonePolicies: validated.securityZonePolicies };
  for (const field of fields) if (p[field] != null) Object.assign(patch, { [field]: validated[field] });
  if (Array.isArray(p.regions) && p.regions.length) patch.regions = validated.regions;
  const sources: Record<string, string> = {};
  if (report.fieldSources && typeof report.fieldSources === 'object') for (const [key, source] of Object.entries(report.fieldSources)) {
    if (['id', ...fields, 'regions', 'enabled', 'securityZonePolicies'].includes(key) && typeof source === 'string' && source.length <= 1000) sources[key] = source;
  }
  const notes = (input: unknown) => Array.isArray(input) ? input.filter((v): v is string => typeof v === 'string' && v.length <= 2000).slice(0, 100) : [];
  const manualFields = ['label', 'apiDomain', 'consoleUrl', 'regions', 'fileStorageService', 'objectStorageServicePrefix'].filter(key => !(key in patch));
  return { patch, sources, manualFields, confirmationFields: notes(report.confirmationFields), warnings: notes(report.warnings) };
}
