import { expect, it } from 'vitest';
import { generateKeyPairSync, createPublicKey, createHash } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { credentialStore } from '../../server/credentials';
import { createPolicyImporter } from '../../server/policyImport';
import { openDatabase, createStudioServer, createAdmin } from '../../server/app';

const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const privateKey = key.export({ format: 'pem', type: 'pkcs8' }).toString();
const fingerprint = createHash('md5').update(createPublicKey(key).export({ format: 'der', type: 'spki' })).digest('hex').match(/../g)!.join(':');
const input = { name: 'TEST_PROFILE', tenancyOcid: 'ocid1.tenancy.oc41..aaaaaaaatest', userOcid: 'ocid1.user.oc41..aaaaaaaatest', region: 'me-dubai-3', fingerprint, privateKey };
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'studio-credentials-')); const db = openDatabase(':memory:'); const store = credentialStore(db, dir, () => []);
  return { dir, db, store, close: () => { db.close(); rmSync(dir, { recursive: true, force: true }); } };
}
it('encrypts keys at rest, exposes only metadata, audits creation and prepares private temporary CLI files', () => {
  const f = fixture();
  try {
    const metadata = f.store.create(input, 'admin'); expect(metadata.fingerprint).toBe(fingerprint);
    expect(JSON.stringify(f.store.list())).not.toContain('PRIVATE KEY');
    const rows = JSON.stringify(f.db.prepare('SELECT * FROM credential_profiles').all()); expect(rows).not.toContain('PRIVATE KEY'); expect(rows).not.toContain(privateKey.slice(40, 100));
    expect(statSync(join(f.dir, 'credentials')).mode & 0o777).toBe(0o700);
    expect(statSync(join(f.dir, 'credentials/encryption.key')).mode & 0o777).toBe(0o600);
    const prepared = f.store.prepare(input.name)!; const configPath = prepared.args[1]; const config = readFileSync(configPath, 'utf8');
    expect(config).toContain(`fingerprint=${fingerprint}`); expect(config).not.toContain('PRIVATE KEY');
    const keyPath = config.match(/key_file=(.+)/)![1]; expect(readFileSync(keyPath, 'utf8')).toBe(privateKey);
    expect(statSync(keyPath).mode & 0o777).toBe(0o600); expect(statSync(configPath).mode & 0o777).toBe(0o600);
    prepared.dispose(); expect(existsSync(configPath)).toBe(false);
    expect(f.store.prepare('SERVER_PROFILE')).toBeUndefined();
    expect(f.db.prepare('SELECT action FROM audit').get()?.action).toBe('credential-create');
    expect(credentialStore(f.db, f.dir, () => []).list()).toHaveLength(1);
  } finally { f.close(); }
});
it('supports encrypted PEM without storing its passphrase, rejects duplicate names, mismatched fingerprints and invalid keys', () => {
  const f = fixture();
  try {
    const encrypted = key.export({ format: 'pem', type: 'pkcs8', cipher: 'aes-256-cbc', passphrase: 'test-secret-passphrase' }).toString();
    f.store.create({ ...input, privateKey: encrypted, passphrase: 'test-secret-passphrase' }, 'admin');
    expect(JSON.stringify(f.db.prepare('SELECT * FROM credential_profiles').all())).not.toContain('test-secret-passphrase');
    expect(() => f.store.create(input, 'admin')).toThrow('already exists');
    for (const patch of [{ name: 'Bad\nname' }, { userOcid: 'ocid1.user.oc1..aaaaaatest' }, { fingerprint: 'wrong' }, { privateKey: 'invalid' }, { privateKey: encrypted, passphrase: 'wrong' }]) expect(() => f.store.create({ ...input, name: 'OTHER', ...patch }, 'admin')).toThrow();
    const ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    expect(() => f.store.create({ ...input, name: 'EC', privateKey: ec }, 'admin')).toThrow('RSA');
    const blocked = credentialStore(f.db, f.dir, () => [{ name: 'SERVER', tenancyOcid: '', region: '' }]);
    expect(() => blocked.create({ ...input, name: 'SERVER' }, 'admin')).toThrow('already exists');
  } finally { f.close(); }
});
it('fails closed on tampered ciphertext or a missing encryption key', () => {
  const f = fixture();
  try {
    f.store.create(input, 'admin'); const original = String(f.db.prepare('SELECT sealed FROM credential_profiles').get()!.sealed);
    const damaged = JSON.parse(original); damaged.tag = '00'.repeat(16); f.db.prepare('UPDATE credential_profiles SET sealed=?').run(JSON.stringify(damaged));
    expect(() => f.store.prepare(input.name)).toThrow('unlock');
    f.db.prepare('UPDATE credential_profiles SET sealed=?').run(original); rmSync(join(f.dir, 'credentials/encryption.key'));
    expect(() => f.store.prepare(input.name)).toThrow('unlock');
    expect(() => f.store.create({ ...input, name: 'OTHER' }, 'admin')).toThrow('missing');
    expect(existsSync(join(f.dir, 'credentials/encryption.key'))).toBe(false);
  } finally { f.close(); }
});
it('cleans temporary key files even when the OCI CLI fails', async () => {
  const f = fixture();
  try {
    f.store.create(input, 'admin'); const cli = join(f.dir, 'fake-oci');
    writeFileSync(cli, '#!/usr/bin/env node\nconsole.error("SECRET_DO_NOT_RETURN");process.exit(1);', { mode: 0o700 });
    const importer = createPolicyImporter([{ id: 'test', label: 'Test', realm: 'oc41', region: input.region, tenancyOcid: input.tenancyOcid, profile: input.name }], cli, f.store.prepare);
    await expect(importer.discover('test', 'oc41')).rejects.toThrow('Could not retrieve policies');
    expect(readdirSync(join(f.dir, 'credentials/runtime'))).toEqual([]);
  } finally { f.close(); }
});
it('requires administrator authentication, CSRF and secure transport; never returns private key material', async () => {
  const f = fixture(); await createAdmin(f.db, 'admin-test', 'test-only-password-1234'); const server = createStudioServer({ db: f.db, credentials: f.store });
  try {
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = (path: string, value: unknown, extra = {}) => fetch(origin + '/api/admin/' + path, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(value) });
    expect((await post('credentials', input)).status).toBe(401);
    const login = await post('login', { username: 'admin-test', password: 'test-only-password-1234' }); const cookie = login.headers.get('set-cookie')!.split(';')[0]; const { csrf } = await login.json();
    expect((await post('credentials', input, { Cookie: cookie })).status).toBe(403);
    const auth = { Cookie: cookie, 'X-CSRF-Token': csrf };
    expect((await post('credentials', input, { ...auth, 'X-Forwarded-For': 'remote' })).status).toBe(403);
    const created = await post('credentials', input, auth); expect(created.status).toBe(201); const text = await created.text();
    expect(text).toContain(fingerprint); expect(text).not.toContain('PRIVATE KEY'); expect(text).not.toContain('privateKey');
    const rejected = await post('credentials', { ...input, name: 'INVALID', privateKey: 'BAD_SECRET' }, auth); expect(rejected.status).toBe(400); expect(await rejected.text()).not.toContain('BAD_SECRET');
  } finally { await new Promise<void>(r => server.close(() => r())); f.close(); }
});
it('uses an uploaded profile for successful discovery and cleans its temporary files', async () => {
  const f = fixture(); const previous = process.env.OCI_CLI_KEY_CONTENT;
  try {
    f.store.create(input, 'admin'); process.env.OCI_CLI_KEY_CONTENT = 'OVERRIDE_MUST_NOT_REACH_CLI';
    const rules = JSON.parse(readFileSync(new URL('../../server/security-policy-mapping.json', import.meta.url), 'utf8')) as { name: string }[];
    const response = { data: { items: rules.map((r, i) => ({ id: `ocid1.securityzonessecuritypolicy.oc41..aaaaaaaatest${i}`, 'display-name': r.name, description: r.name, owner: 'ORACLE', 'lifecycle-state': 'ACTIVE' })) } };
    const cli = join(f.dir, 'fake-oci');
    writeFileSync(cli, `#!/usr/bin/env node\nconst fs=require('node:fs');const args=process.argv.slice(2);const config=fs.readFileSync(args[args.indexOf('--config-file')+1],'utf8');if(process.env.OCI_CLI_KEY_CONTENT||args[args.indexOf('--auth')+1]!=='api_key'||!fs.readFileSync(config.match(/key_file=(.+)/)[1],'utf8').includes('PRIVATE KEY'))process.exit(1);process.stdout.write(${JSON.stringify(JSON.stringify(response))});`, { mode: 0o700 });
    const importer = createPolicyImporter([{ id: 'test', label: 'Test', realm: 'oc41', region: input.region, tenancyOcid: input.tenancyOcid, profile: input.name }], cli, f.store.prepare);
    expect((await importer.discover('test', 'oc41')).complete).toBe(true);
    expect(readdirSync(join(f.dir, 'credentials/runtime'))).toEqual([]);
  } finally { if (previous === undefined) delete process.env.OCI_CLI_KEY_CONTENT; else process.env.OCI_CLI_KEY_CONTENT = previous; f.close(); }
});
