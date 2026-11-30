import { expect, it } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { buildPolicyScript, policyScriptFilename, type PolicyGroup } from './policyScripts';
import mapping from '../../shared/security-policy-mapping.json';

function fixture(group: PolicyGroup) {
  const dir = mkdtempSync(join(tmpdir(), 'studio-cloud-shell-')); const script = join(dir, policyScriptFilename(group));
  writeFileSync(script, buildPolicyScript(group, 'oc41', 'me-dubai-3'));
  const items = mapping.map((rule, i) => ({ id: `ocid1.securityzonessecuritypolicy.oc41..aaaaaaatest${i}`, 'display-name': rule.name, owner: 'ORACLE', 'lifecycle-state': 'ACTIVE' }));
  const inventory = join(dir, 'inventory.json'); const config = join(dir, 'config'); const argsFile = join(dir, 'args.json');
  writeFileSync(inventory, JSON.stringify({ data: { items } }));
  writeFileSync(config, '[me-dubai-3]\ntenancy=ocid1.tenancy.oc41..aaaaaaatest\nregion=me-dubai-3\n');
  writeFileSync(join(dir, 'oci'), '#!/usr/bin/env python3\nimport json,os,sys\njson.dump(sys.argv[1:],open(os.environ["TEST_ARGS"],"w"))\nif os.environ.get("TEST_FAIL"): sys.exit(1)\nsys.stdout.write(open(os.environ["TEST_INVENTORY"]).read())\n', { mode: 0o700 });
  const env = { ...process.env, PATH: dir + ':' + process.env.PATH, OCI_CLI_CONFIG_FILE: config, OCI_CLI_PROFILE: 'me-dubai-3', OCI_CLI_AUTH: 'instance_obo_user', TEST_INVENTORY: inventory, TEST_ARGS: argsFile };
  delete (env as Record<string, string | undefined>).OCI_CLI_TENANCY;
  return { dir, script, inventory, items, argsFile,
    run: (args: string[] = [], extra: Record<string, string> = {}) => spawnSync('python3', [script, ...args], { env: { ...env, ...extra }, encoding: 'utf8' }),
    close: () => rmSync(dir, { recursive: true, force: true }),
  };
}
for (const [group, count] of [['shared_network', 4], ['environment', 26]] as const) {
  it(`runs the standalone ${group} script and emits exactly ${count} copy-paste OCID lines`, () => {
    const f = fixture(group);
    try {
      const result = f.run(); expect(result.status).toBe(0); expect(result.stderr).toContain('Success');
      const ids = result.stdout.trim().split('\n'); expect(ids).toHaveLength(count);
      expect(ids.every(id => /^ocid1\.securityzonessecuritypolicy\.oc41\.\.[a-z0-9]+$/.test(id))).toBe(true);
      expect(ids).toEqual(mapping.map((r, i) => r.groups.includes(group) ? f.items[i].id : null).filter(Boolean));
      const args = JSON.parse(readFileSync(f.argsFile, 'utf8'));
      expect(args).toContain('--all'); expect(args).not.toContain('--auth'); expect(args).not.toContain('--profile');
      expect(args.slice(0, 3)).toEqual(['cloud-guard', 'security-policy-collection', 'list-security-policies']);
    } finally { f.close(); }
  });
}
it('supports explicit tenancy, region and profile overrides without changing authentication', () => {
  const f = fixture('shared_network');
  try {
    const result = f.run(['--tenancy-ocid', 'ocid1.tenancy.oc41..aaaaaaother', '--region', 'me-dubai-2', '--profile', 'OTHER']); expect(result.status).toBe(0);
    const args = JSON.parse(readFileSync(f.argsFile, 'utf8')); expect(args).toContain('ocid1.tenancy.oc41..aaaaaaother'); expect(args).toContain('me-dubai-2'); expect(args.slice(-2)).toEqual(['--profile', 'OTHER']);
  } finally { f.close(); }
});
for (const failure of ['missing', 'ambiguous', 'foreign', 'inactive', 'customer', 'duplicate-id', 'malformed', 'cli-failure'] as const) {
  it(`prints no OCIDs when inventory is ${failure}`, () => {
    const f = fixture('environment');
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
it('rejects the wrong tenancy realm before running OCI and rejects code injection in downloads', () => {
  const f = fixture('shared_network');
  try { const result = f.run(['--tenancy-ocid', 'ocid1.tenancy.oc1..aaaaaatest']); expect(result.status).toBe(1); expect(result.stdout).toBe(''); expect(result.stderr).toContain('script is for oc41'); }
  finally { f.close(); }
  expect(() => buildPolicyScript('environment', 'oc41\nmalicious', '')).toThrow();
  expect(() => buildPolicyScript('environment', 'oc41', 'bad"region')).toThrow();
});
