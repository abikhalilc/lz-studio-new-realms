import { expect, it } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { buildRealmScript, realmScriptFilename, parseRealmReport } from './policyScripts';
import mapping from '../../shared/security-policy-mapping.json';

function fixture(realm = 'oc41', region = 'me-dubai-3') {
  const dir = mkdtempSync(join(tmpdir(), 'studio-realm-discovery-')); const script = join(dir, realmScriptFilename);
  writeFileSync(script, buildRealmScript());
  const items = mapping.map((rule, i) => ({ id: `ocid1.securityzonessecuritypolicy.${realm}..aaaaaaatest${i}`, 'display-name': rule.name, owner: 'ORACLE', 'lifecycle-state': 'ACTIVE' }));
  const inventory = join(dir, 'inventory.json'); const config = join(dir, 'config'); const argsFile = join(dir, 'args.jsonl'); const regionsFile = join(dir, 'regions.json');
  writeFileSync(inventory, JSON.stringify({ data: { items } }));
  writeFileSync(regionsFile, JSON.stringify({ data: [{ name: region, key: 'TST' }, { name: 'zz-second-2', key: 'TS2' }] }));
  writeFileSync(config, `[${region}]\ntenancy=ocid1.tenancy.${realm}..aaaaaaatest\nregion=${region}\n`);
  writeFileSync(join(dir, 'oci'), '#!/usr/bin/env python3\nimport json,os,sys\nargs=sys.argv[1:]\nwith open(os.environ["TEST_ARGS"],"a") as f: f.write(json.dumps(args)+"\\n")\nregions=args[:3]==["iam","region","list"]\nif os.environ.get("TEST_FAIL") or (regions and os.environ.get("TEST_FAIL_REGIONS")): sys.exit(1)\nsys.stdout.write(open(os.environ["TEST_REGIONS"] if regions else os.environ["TEST_INVENTORY"]).read())\n', { mode: 0o700 });
  const env = { ...process.env, PATH: dir + ':' + process.env.PATH, OCI_CLI_CONFIG_FILE: config, OCI_CLI_PROFILE: region, OCI_CLI_AUTH: 'instance_obo_user', OCI_REGION_METADATA: JSON.stringify({ realmKey: realm.toUpperCase(), regionIdentifier: region, regionKey: 'TST', realmDomainComponent: 'testrealm.example' }), TEST_INVENTORY: inventory, TEST_REGIONS: regionsFile, TEST_ARGS: argsFile };
  for (const key of ['OCI_CLI_TENANCY', 'OCI_CLI_REGION']) delete (env as Record<string, string | undefined>)[key];
  return { dir, script, inventory, regionsFile, items, argsFile,
    run: (args: string[] = [], extra: Record<string, string> = {}) => spawnSync('python3', [script, ...args], { env: { ...env, ...extra }, encoding: 'utf8' }),
    close: () => rmSync(dir, { recursive: true, force: true }),
  };
}
for (const [realm, region] of [['oc1', 'us-ashburn-1'], ['oc19', 'eu-frankfurt-2'], ['oc41', 'me-dubai-3'], ['oc99', 'zz-custom-9']]) {
  it(`discovers both policy groups and fields from active Cloud Shell in ${realm}`, () => {
    const f = fixture(realm, region);
    try {
      const result = f.run(); expect(result.status).toBe(0); const report = JSON.parse(result.stdout);
      expect(report.profile.id).toBe(realm); expect(report.activeRegion).toBe(region);
      expect(report.profile.securityZonePolicies.shared_network).toHaveLength(4); expect(report.profile.securityZonePolicies.environment).toHaveLength(26);
      expect(report.profile.securityZonePolicies.environment.every((id: string) => id.startsWith(`ocid1.securityzonessecuritypolicy.${realm}..`))).toBe(true);
      expect(report.profile.apiDomain).toMatch(/^[a-z0-9.-]+\.[a-z]{2,}$/); expect(report.profile.regions[0]).toEqual({ id: region, shortName: 'tst' });
      expect(report.fieldSources.apiDomain).toContain('metadata');
      const calls = readFileSync(f.argsFile, 'utf8').trim().split('\n').map(s => JSON.parse(s));
      expect(calls).toHaveLength(2); expect(calls.every(c => c.includes('--all') && !c.includes('--auth') && !c.includes('--profile'))).toBe(true);
      expect(calls.map(c => c.slice(0, 3))).toEqual([['cloud-guard', 'security-policy-collection', 'list-security-policies'], ['iam', 'region', 'list']]);
      expect(parseRealmReport(report).patch.id).toBe(realm);
    } finally { f.close(); }
  });
}
it('flags undiscoverable fields for an unknown realm instead of guessing console URLs or service principals', () => {
  const f = fixture('oc99', 'zz-custom-9');
  try {
    const result = f.run([], { OCI_REGION_METADATA: '{}' }); expect(result.status).toBe(0); const report = JSON.parse(result.stdout);
    for (const field of ['label', 'apiDomain', 'consoleUrl', 'fileStorageService', 'objectStorageServicePrefix', 'usageReportTenancy']) expect(report.profile[field]).toBeNull();
    expect(report.manualFields).toContain('consoleUrl'); expect(report.profile.enabled).toBeNull();
    const parsed = parseRealmReport(report); expect(parsed.patch).not.toHaveProperty('apiDomain'); expect(parsed.patch).not.toHaveProperty('enabled');
    expect(parsed.manualFields).toContain('fileStorageService'); expect(result.stdout).not.toContain('ocid1.tenancy.oc99..aaaaaaatest');
  } finally { f.close(); }
});
it('labels known catalog metadata as reference values requiring confirmation', () => {
  const f = fixture();
  try {
    const report = JSON.parse(f.run().stdout); expect(report.profile.fileStorageService).toBe('fssocprod');
    expect(report.confirmationFields).toContain('fileStorageService'); expect(report.fieldSources.fileStorageService).toContain('not live discovery');
    expect(report.profile.usageReportTenancy).toBeNull(); expect(report.confirmationFields).not.toContain('apiDomain');
  } finally { f.close(); }
});
it('falls back to an explicitly marked active region when region discovery fails', () => {
  const f = fixture('oc99', 'zz-custom-9');
  try {
    const report = JSON.parse(f.run([], { TEST_FAIL_REGIONS: '1' }).stdout);
    expect(report.profile.regions).toEqual([{ id: 'zz-custom-9', shortName: 'tst' }]); expect(report.fieldSources.regions).toContain('active region only');
    expect(report.warnings.join(' ')).toContain('Could not retrieve');
  } finally { f.close(); }
});
it('produces labeled text with one actual policy OCID per line within each section', () => {
  const f = fixture();
  try {
    const result = f.run(['--format', 'text']); expect(result.status).toBe(0);
    expect(result.stdout).toContain('shared_network Security Zone policy OCIDs:'); expect(result.stdout).toContain('environment Security Zone policy OCIDs:');
    const lines = result.stdout.split('\n').filter(line => line.startsWith('ocid1.')); expect(lines).toHaveLength(30);
    expect(lines.every(line => /^ocid1\.securityzonessecuritypolicy\.oc41\.\.[a-z0-9]+$/.test(line))).toBe(true);
  } finally { f.close(); }
});
it('supports explicit overrides without replacing Cloud Shell authentication', () => {
  const f = fixture();
  try {
    const result = f.run(['--tenancy-ocid', 'ocid1.tenancy.oc41..aaaaaaother', '--region', 'me-dubai-2', '--profile', 'OTHER']); expect(result.status).toBe(0);
    const calls = readFileSync(f.argsFile, 'utf8').trim().split('\n').map(s => JSON.parse(s));
    expect(calls.every(c => c.includes('me-dubai-2') && c.slice(-2).join(',') === '--profile,OTHER' && !c.includes('--auth'))).toBe(true);
  } finally { f.close(); }
});
for (const failure of ['missing', 'ambiguous', 'foreign', 'inactive', 'customer', 'duplicate-id', 'malformed', 'cli-failure'] as const) {
  it(`prints no partial report when policies are ${failure}`, () => {
    const f = fixture();
    try {
      if (failure === 'missing') f.items.shift();
      if (failure === 'ambiguous') f.items.push({ ...f.items[0], id: f.items[0].id + 'other' });
      if (failure === 'foreign') f.items[0].id = f.items[0].id.replace('.oc41.', '.oc1.');
      if (failure === 'inactive') f.items[0]['lifecycle-state'] = 'INACTIVE';
      if (failure === 'customer') f.items[0].owner = 'CUSTOMER';
      if (failure === 'duplicate-id') f.items[1].id = f.items[0].id;
      writeFileSync(f.inventory, failure === 'malformed' ? 'invalid JSON' : JSON.stringify({ data: { items: f.items } }));
      const result = f.run([], failure === 'cli-failure' ? { TEST_FAIL: '1' } : {});
      expect(result.status).toBe(1); expect(result.stdout).toBe(''); expect(result.stderr).toContain('Error:');
    } finally { f.close(); }
  });
}
it('validates imported report fields and strips unknown fields, enabled state and revisions', () => {
  const f = fixture();
  try {
    const report = JSON.parse(f.run().stdout); report.profile.enabled = false; report.profile.revision = 999; report.profile.secret = 'DO NOT IMPORT';
    const parsed = parseRealmReport(report); expect(parsed.patch).not.toHaveProperty('enabled'); expect(parsed.patch).not.toHaveProperty('revision'); expect(parsed.patch).not.toHaveProperty('secret');
    expect(() => parseRealmReport({})).toThrow();
    report.profile.consoleUrl = 'http://unsafe.test'; expect(() => parseRealmReport(report)).toThrow('HTTPS');
    report.profile.consoleUrl = null; report.profile.securityZonePolicies.environment[0] = 'ocid1.securityzonessecuritypolicy.oc1..aaaaaaaabad'; expect(() => parseRealmReport(report)).toThrow('belonging');
  } finally { f.close(); }
});
