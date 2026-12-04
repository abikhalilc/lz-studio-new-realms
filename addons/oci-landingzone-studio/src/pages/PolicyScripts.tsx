import { useState } from 'react';
import { buildRealmScript, realmScriptFilename, parseRealmReport } from '../services/policyScripts';
import type { RealmProfile } from '../../shared/realm';

export default function PolicyScripts({ fixedRealm, onImport }: { fixedRealm?: string; onImport: (patch: Partial<RealmProfile>) => void }) {
  const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof parseRealmReport> | null>(null); const [reviewed, setReviewed] = useState(false);
  function download() {
    setError('');
    try {
      const url = URL.createObjectURL(new Blob([buildRealmScript()], { type: 'text/plain;charset=utf-8' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = realmScriptFilename;
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError((e as Error).message); }
  }
  return <section className="realm-panel" aria-label="Discover realm fields in Cloud Shell">
    <h3>Discover realm fields and policies in Cloud Shell</h3>
    <p>One generic script collects region identifiers and keys, realm metadata and both Security Zone policy selections using your active Cloud Shell session. Studio does not connect to OCI or request credentials.</p>
    {error && <p className="realm-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <button type="button" onClick={download}>Download realm discovery script</button>
    <p>Upload the script to Cloud Shell and run:</p>
    <pre><code>python3 studio-realm-discovery.py &gt; studio-realm-discovery.json</code></pre>
    <p>Download the resulting JSON using the Cloud Shell menu, then select it below. For labeled copy/paste output instead, run <code>python3 studio-realm-discovery.py --format text</code>.</p>
    <p>The report identifies live API results, local metadata, reference catalog values to confirm, and fields requiring manual input. Console URLs, service principals and usage-report tenancy are never guessed. Listed regions do not prove tenancy subscription or service availability.</p>
    <label>Import realm discovery report<input type="file" accept=".json,application/json" onChange={e => {
      const file = e.target.files?.[0]; e.target.value = ''; setError(''); setNotice(''); setPreview(null); setReviewed(false);
      if (!file) return;
      if (file.size > 256000) { setError('Choose a report smaller than 256 KB.'); return; }
      void file.text().then(text => {
        const result = parseRealmReport(JSON.parse(text));
        if (fixedRealm && result.patch.id !== fixedRealm) throw new Error(`This report is for ${result.patch.id}; you are editing ${fixedRealm}.`);
        setPreview(result);
      }).catch(e => setError((e as Error).message));
    }} /></label>
    {preview && <>
      <h4>Review before populating the draft</h4>
      {preview.manualFields.length > 0 && <p>Manual fields: {preview.manualFields.join(', ')}. Existing draft values for unknown fields will be retained.</p>}
      {preview.confirmationFields.length > 0 && <p>Confirm reference values with the realm operator: {preview.confirmationFields.join(', ')}.</p>}
      <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify({ fieldsToImport: preview.patch, fieldSources: preview.sources, notes: preview.warnings }, null, 2)}</pre>
      <p>Realm enabled status is your choice and will be retained. Importing does not save the realm.</p>
      <label className="realm-checkbox"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />I reviewed the field sources, reference values, policy selections and draft replacements.</label>
      <button type="button" disabled={!reviewed} onClick={() => { onImport(preview.patch); setPreview(null); setReviewed(false); setNotice('Report populated the draft. Complete any manual fields, review, then save the realm.'); }}>Use reviewed report in draft</button>
      <button type="button" onClick={() => { setPreview(null); setReviewed(false); }}>Cancel report import</button>
    </>}
  </section>;
}
