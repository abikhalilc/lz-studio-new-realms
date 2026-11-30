import type { DatabaseSync } from 'node:sqlite';
import { createPrivateKey, createPublicKey, createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, mkdtempSync, rmSync, lstatSync } from 'node:fs';
import { resolve, join } from 'node:path';
import type { CredentialProfile } from '../shared/policyImport.ts';

interface Metadata extends CredentialProfile { managed: true; userOcid: string; fingerprint: string }
export interface PreparedCredential { args: string[]; dispose: () => void }
export function credentialStore(db: DatabaseSync, directory: string, externalProfiles: () => CredentialProfile[]) {
  const root = resolve(directory, 'credentials'); const keyPath = join(root, 'encryption.key');
  const runtime = join(root, 'runtime');
  mkdirSync(root, { recursive: true, mode: 0o700 }); chmodSync(root, 0o700);
  // Only this server owns this fixed runtime directory; recover after an interrupted CLI job.
  rmSync(runtime, { recursive: true, force: true }); mkdirSync(runtime, { mode: 0o700 });
  db.exec('CREATE TABLE IF NOT EXISTS credential_profiles (name TEXT PRIMARY KEY, metadata TEXT NOT NULL, sealed TEXT NOT NULL)');
  const list = () => (db.prepare('SELECT metadata FROM credential_profiles ORDER BY name').all() as { metadata: string }[]).map(r => JSON.parse(r.metadata) as Metadata);
  function encryptionKey() {
    if (!existsSync(keyPath)) {
      if (list().length) throw new Error('Credential encryption key is missing. Restore it from the server backup.');
      writeFileSync(keyPath, randomBytes(32), { flag: 'wx', mode: 0o600 });
    }
    if (!lstatSync(keyPath).isFile() || lstatSync(keyPath).isSymbolicLink()) throw new Error('Invalid credential encryption key file.');
    chmodSync(keyPath, 0o600);
    const key = readFileSync(keyPath); if (key.length !== 32) throw new Error('Invalid credential encryption key file.'); return key;
  }
  return {
    list,
    create(value: unknown, admin: string) {
      const v = value as Record<string, unknown> | null;
      const name = v?.name; const tenancy = v?.tenancyOcid; const user = v?.userOcid; const region = v?.region;
      if (typeof name !== 'string' || !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}$/.test(name) || name === 'DEFAULT') throw new Error('Use a unique profile name of 1–64 letters, digits, dots, underscores or hyphens (not DEFAULT).');
      if (externalProfiles().some(p => p.name === name) || list().some(p => p.name === name)) throw new Error('A credential profile with this name already exists.');
      const realm = typeof tenancy === 'string' ? tenancy.match(/^ocid1\.tenancy\.(oc[1-9][0-9]*)\.\.[a-z0-9]+$/)?.[1] : undefined;
      if (!realm || typeof user !== 'string' || !new RegExp(`^ocid1\\.user\\.${realm}\\.\\.[a-z0-9]+$`).test(user) || typeof region !== 'string' || !/^[a-z][a-z0-9-]+-\d+$/.test(region)) throw new Error('Enter tenancy and user OCIDs in the same realm, and a valid region.');
      if (typeof v?.privateKey !== 'string' || v.privateKey.length > 32_768 || !v.privateKey.includes('PRIVATE KEY-----') || (v.passphrase !== undefined && (typeof v.passphrase !== 'string' || v.passphrase.length > 1024))) throw new Error('Provide a PEM API signing private key, with its passphrase if encrypted.');
      let normalized: string; let fingerprint: string;
      try {
        const key = createPrivateKey({ key: v.privateKey, format: 'pem', passphrase: String(v.passphrase ?? '') });
        if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error();
        const publicKey = createPublicKey(key).export({ type: 'spki', format: 'der' });
        fingerprint = createHash('md5').update(publicKey).digest('hex').match(/../g)!.join(':');
        normalized = key.export({ type: 'pkcs8', format: 'pem' }).toString();
      } catch { throw new Error('The private key or passphrase is invalid. Use an RSA PEM API signing key of at least 2048 bits.'); }
      if (typeof v.fingerprint !== 'string' || v.fingerprint.trim().toLowerCase() !== fingerprint) throw new Error('The fingerprint does not match the private key. Use the fingerprint registered in OCI.');
      const metadata: Metadata = { name, tenancyOcid: tenancy as string, userOcid: user, region, fingerprint, managed: true };
      const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv); cipher.setAAD(Buffer.from(name));
      const encrypted = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
      const sealed = JSON.stringify({ iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), data: encrypted.toString('base64') });
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('INSERT INTO credential_profiles VALUES (?,?,?)').run(name, JSON.stringify(metadata), sealed);
        db.prepare('INSERT INTO audit(at,username,action,realm_id) VALUES (?,?,?,?)').run(new Date().toISOString(), admin, 'credential-create', name); db.exec('COMMIT');
      } catch { db.exec('ROLLBACK'); throw new Error('Could not save the credential profile. Refresh and try again.'); }
      return metadata;
    },
    prepare(name: string): PreparedCredential | undefined {
      const row = db.prepare('SELECT metadata,sealed FROM credential_profiles WHERE name=?').get(name) as { metadata: string; sealed: string } | undefined;
      if (!row) return undefined;
      let privateKey: string;
      try {
        const sealed = JSON.parse(row.sealed); const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(sealed.iv, 'hex'));
        decipher.setAAD(Buffer.from(name)); decipher.setAuthTag(Buffer.from(sealed.tag, 'hex'));
        privateKey = Buffer.concat([decipher.update(Buffer.from(sealed.data, 'base64')), decipher.final()]).toString('utf8');
      } catch { throw new Error('Could not unlock this credential profile. Check the server encryption key and database backup.'); }
      const metadata = JSON.parse(row.metadata) as Metadata; const dir = mkdtempSync(join(runtime, 'oci-'));
      try {
        chmodSync(dir, 0o700); const key = join(dir, 'key.pem'); const config = join(dir, 'config');
        writeFileSync(key, privateKey, { mode: 0o600 });
        writeFileSync(config, `[${name}]\nuser=${metadata.userOcid}\ntenancy=${metadata.tenancyOcid}\nregion=${metadata.region}\nfingerprint=${metadata.fingerprint}\nkey_file=${key}\n`, { mode: 0o600 });
        return { args: ['--config-file', config, '--auth', 'api_key'], dispose: () => rmSync(dir, { recursive: true, force: true }) };
      } catch { rmSync(dir, { recursive: true, force: true }); throw new Error('Could not prepare the credential profile.'); }
    },
  };
}
export type CredentialStore = ReturnType<typeof credentialStore>;
