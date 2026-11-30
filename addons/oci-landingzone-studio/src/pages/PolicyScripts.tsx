import { useState } from 'react';
import { buildPolicyScript, policyScriptFilename, type PolicyGroup } from '../services/policyScripts';

export default function PolicyScripts({ realm, region }: { realm: string; region: string }) {
  const [error, setError] = useState('');
  function download(group: PolicyGroup) {
    setError('');
    try {
      const url = URL.createObjectURL(new Blob([buildPolicyScript(group, realm, region)], { type: 'text/plain;charset=utf-8' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = policyScriptFilename(group);
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError((e as Error).message); }
  }
  return <section className="realm-panel" aria-label="Retrieve Security Zone policies in Cloud Shell">
    <h3>Retrieve policy OCIDs in Cloud Shell</h3>
    <p>Download both scripts and upload them to Cloud Shell in the target tenancy. Each uses your existing Cloud Shell session and only reads policies. Studio does not connect to OCI or request credentials.</p>
    {error && <p className="realm-error" role="alert">{error}</p>}
    <div className="realm-actions"><button type="button" onClick={() => download('shared_network')}>Download shared network policy script</button><button type="button" onClick={() => download('environment')}>Download environment policy script</button></div>
    <p>Run these commands in Cloud Shell:</p>
    <pre><code>python3 shared-network-security-zone-policies.py{'\n'}python3 environment-security-zone-policies.py</code></pre>
    <p>The scripts target {realm || 'the selected realm'}{region ? ` in ${region}` : ''}. They read the tenancy from Cloud Shell’s CLI configuration. If needed, append <code>--tenancy-ocid YOUR_TENANCY_OCID --region YOUR_REGION</code>.</p>
    <p>Copy only the OCID lines into the corresponding field below—one OCID per line, without quotes, commas or brackets. The scripts stop without printing OCIDs if any required policy is missing or ambiguous. Review both selections before saving the realm.</p>
  </section>;
}
