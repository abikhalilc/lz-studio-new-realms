# Oracle-account fork integration

This fork combines upstream `7b767d5d050f64696221fd944b289972d508ca75`
(Studio 0.6.2) with the OC41, shared realm administration and Cloud Shell discovery
customizations from `abikhalilc/lz-studio-new-realms` at `7eb7943`.

The integration retains upstream OKE 0.3.0 and Orchestrator v2.4.1, consolidated
CIS files, separate environment Security Zones, configurable common-domain names,
Bastion behavior, asynchronous generation, diagram improvements, changelog and
feedback link. The deployment template is rebased onto the exact v2.4.1 archive;
its SHA-256 and explicit compatibility changes are documented in
`3rd/orchestrator/README.txt`.

Imported features include verified OC41 metadata and console links, existing
Default-domain reuse, portable custom realm profiles, a shared realm catalog with
standalone administrator authentication and local password reset, and the generic
Cloud Shell realm-discovery report with client-side review/import. Disabled or
deleted realms block exports. Environment Security Zone policy overrides follow
the custom realm into the separate add-on configuration.

Private databases, administrator accounts, keys and other runtime data are not
part of this code migration. Set up the administrator in this checkout using the
README instructions. There is no default administrator password. Studio does not
accept OCI credentials or connect to a tenancy; discovery runs in Cloud Shell.
The OC41 planning/verification `.txt` documents describe earlier work and are
historical evidence, not validation of a v2.4.1 deployment. Review fresh plans and
resource ownership before changing an existing Terraform state.

Validation is source-level: the full Studio suite, generator fixtures, type
checking, lint and production build. It does not replace Terraform Plan/Apply or
service-availability checks in a target tenancy.

Integration checks completed on 2026-12-04:

- 1,206 Studio tests across 97 files, including HTTP login/realm lifecycle,
  Cloud Shell CLI fixtures, OC41 exports and v2.4.1 template checks.
- Generator suite: 10 checks covering 243 fixtures.
- TypeScript checks and ESLint passed.
- Production build uses the existing compiled Jsonnet runtime and matching Go
  loader. Its Go source/build inputs are unchanged between the source branches.
  Go is unavailable on this machine, so the runtime was not rebuilt; the build
  command is `npm --ignore-scripts run build` after supplying those local assets.
  A fresh checkout needs the documented Go toolchain for `npm run build`.

Cloud Shell tests use representative CLI fixtures; no live tenancy Plan or Apply
was performed for this integration.
