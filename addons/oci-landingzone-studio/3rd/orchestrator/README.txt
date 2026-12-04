Pinned upstream source archive: terraform-oci-modules-orchestrator v2.4.1
Source: https://github.com/oci-landing-zones/terraform-oci-modules-orchestrator/archive/refs/tags/v2.4.1.zip
SHA256: 09fe865770863a6d7756c47e227e29973909057edee0dc8be1089171dd70f999
Original license/copyright notices are preserved inside the archive.

Studio applies explicit compatibility edits in src/export/resourceManagerTemplate.ts
when creating a per-design Resource Manager template. The upstream ZIP is not
modified. The generated template is a Studio compatibility package, not an
unmodified upstream release. Module and provider versions remain those selected
by upstream; actual cloud provisioning must still be reviewed and validated.

Compatibility changes:
- Empty external Vault dependencies are normalized to null (the Security module
  otherwise attempts to look up a new managed Vault as an external Vault).
- An explicit deployment phase selects the design's exact phase file list.
- Missing configuration bucket/CLI inputs fail planning rather than yielding
  an apparently successful output-only plan.
- The template contains no private key, credentials or generated customer JSON.
