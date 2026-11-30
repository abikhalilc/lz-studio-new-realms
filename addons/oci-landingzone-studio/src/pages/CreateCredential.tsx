import { useState } from 'react';
import type { CredentialProfile } from '../../shared/policyImport';

export default function CreateCredential({ realm, request, onCreated, onCancel }: {
  realm: string; request: (path: string, method?: string, data?: unknown) => Promise<unknown>;
  onCreated: (profile: CredentialProfile) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(''); const [tenancyOcid, setTenancy] = useState(''); const [userOcid, setUser] = useState('');
  const [region, setRegion] = useState(''); const [fingerprint, setFingerprint] = useState('');
  const [privateKey, setPrivateKey] = useState(''); const [passphrase, setPassphrase] = useState('');
  const [acknowledged, setAcknowledged] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function save() {
    setBusy(true); setError('');
    try {
      if (!tenancyOcid.startsWith(`ocid1.tenancy.${realm}..`)) throw new Error(`Use a tenancy in ${realm}.`);
      const result = await request('credentials', 'POST', { name, tenancyOcid, userOcid, region, fingerprint, privateKey, passphrase }) as { profile: CredentialProfile };
      onCreated(result.profile);
    } catch (e) { setError((e as Error).message); } finally { setPrivateKey(''); setPassphrase(''); setBusy(false); }
  }
  return <div className="realm-panel" aria-label="Create OCI credential profile" onKeyDown={e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
    <h4>Add OCI credential profile</h4>
    <p>Use an OCI API signing key whose public key is already registered for the specified OCI user. This creates a Studio credential profile; it does not create an OCI user or register an API key.</p>
    <p>The private key is sent to this Studio server and encrypted in its private data store. Other Studio administrators can use this profile for policy discovery. Its OCI permissions come from the specified user.</p>
    {error && <p className="realm-error" role="alert">{error} Re-enter the private key and passphrase before retrying.</p>}
    <fieldset disabled={busy}><div className="realm-form-grid">
      <label>New credential profile name<input maxLength={64} autoComplete="off" value={name} onChange={e => setName(e.target.value)} /></label>
      <label>Credential tenancy OCID<input autoComplete="off" value={tenancyOcid} onChange={e => setTenancy(e.target.value)} /></label>
      <label>Credential user OCID<input autoComplete="off" value={userOcid} onChange={e => setUser(e.target.value)} /></label>
      <label>Credential region<input autoComplete="off" placeholder="me-dubai-3" value={region} onChange={e => setRegion(e.target.value)} /></label>
      <label>API key fingerprint<input autoComplete="off" placeholder="aa:bb:…" value={fingerprint} onChange={e => setFingerprint(e.target.value)} /></label>
    </div>
    <label>Upload private key (.pem)<input type="file" accept=".pem" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; if (file.size > 32768) { setError('Private key files must be 32 KB or smaller.'); return; } void file.text().then(setPrivateKey).catch(() => setError('Could not read the private key file.')); }} /></label>
    <label>Private key PEM<textarea rows={5} autoComplete="off" spellCheck={false} value={privateKey} onChange={e => setPrivateKey(e.target.value)} /></label>
    <label>Private key passphrase (only for encrypted PEM)<input type="password" autoComplete="off" maxLength={1024} value={passphrase} onChange={e => setPassphrase(e.target.value)} /></label>
    <label className="realm-checkbox"><input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} />Store this credential on the Studio server for administrator policy discovery.</label>
    <div className="realm-actions"><button type="button" className="primary" disabled={!acknowledged || !privateKey || !name || !tenancyOcid || !userOcid || !region || !fingerprint} onClick={() => { void save(); }}>{busy ? 'Saving credential…' : 'Save credential profile'}</button><button type="button" onClick={() => { setPrivateKey(''); setPassphrase(''); onCancel(); }}>Cancel credential creation</button></div>
    </fieldset>
  </div>;
}
