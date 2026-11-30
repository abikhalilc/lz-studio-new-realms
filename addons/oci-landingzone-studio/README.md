# **[OCI Landing Zone Studio](#)**
## **An OCI Open LZ [Addon](#) for visual Landing Zone design**

**[Open OCI Landing Zone Studio](https://oci-landing-zones.github.io/oci-landing-zone-operating-entities/)** in your browser. No installation or server is required. All design data and generated files remain stored locally in your browser profile.

&nbsp;

**Table of Contents**

[1. Overview](#1-overview)<br>
[2. Design workflow](#2-design-workflow)<br>
[3. What Studio supports](#3-what-studio-supports)<br>
[4. Review and deployment](#4-review-and-deployment)<br>
[5. Security and data handling](#5-security-and-data-handling)<br>
[6. Complementary resources](#6-complementary-resources)<br>

&nbsp;

## 1. Overview

**OCI Landing Zone Studio** is a browser-based visual design tool for OCI Landing Zone Operating Entities. It guides an operator through a Landing Zone design, shows the resulting network as a live diagram, and creates a reviewable deployment package from the repository's Jsonnet generator.

Studio is designed for teams that want a guided alternative to editing configuration files by hand while keeping the design, generated files, and deployment decision under their own control.

> [!IMPORTANT]
> Studio is provided as-is and used at your own risk. Review every design, generated file, placeholder, route, security setting, and compliance requirement before deployment. Studio does not deploy resources to OCI and is not an Oracle-managed deployment service.

Studio complements the [OCI LZ Blueprint Factory](../oci-lz-blueprint-factory/README.md). Blueprint Factory provides the config-driven generation path; Studio provides a guided visual interface for creating and reviewing a supported config-driven design.

&nbsp;

## 2. Design workflow

In Foundation, **Identity domain** defaults to creating `id_lz_common`. Select
**Use existing Default domain** to enter the OCID of your active Default domain
in the selected realm. Studio checks its format and realm; verify its actual
identity and deployment permissions in OCI and check group-name conflicts.
The choice and OCID are saved in this browser and included in config exports.
Review identifies the selected domain. Linked DR designs inherit this setting
from Home; DR does not create a domain or groups. Existing groups are not adopted.

Studio keeps one canonical Landing Zone model while you work. The wizard, JSON configuration, live network diagram, packet-flow trace, downloadable Draw.io diagram, and generated deployment files all derive from that same model.

1. **Start a design**: choose a design name, OCI region and realm, deployment type, the CIS baseline, and One-OE notification recipients. Configure Cloud Guard, IAM, Network, and Security separately, or select one email list for all applicable topics. Regional DR uses Network and Security topics. The Network recipient also covers ExaCS network notifications.
1. **Design the hub network**: select a Hub A, B, C, or E layout and review the VCN, subnets, gateways, DRG, and attachments.
   Subnet CIDRs must fit inside their VCN and must not overlap. Invalid subnet rows offer an available replacement CIDR; applying it changes that subnet only. Review blocks downloads until the network ranges are valid. The same editor is used for hub, environment and custom-platform networks.
1. **Add environments and projects**: define environment networks and projects when needed. Environments are optional for hub and shared-services designs; an environment may also use platform networks without a Projects VCN.
1. **Add platforms**: use the separate Shared Platforms and Environment Platforms panels. Both type dropdowns include Custom, EXACC, and EXACS; OKE is also available for environment platforms. Shared Exadata infrastructure is fixed to shared placement; its VMC dropdown selects shared or dedicated-per-environment placement. Choosing dedicated VMCs automatically shows a linked card in Environment Platforms. The shared infrastructure card controls placement and shared notification recipients; VMC/AVMC services, environment selection, networks, project tiers, and per-environment recipients are configured in the linked environment card. Exadata added directly in Environment Platforms has infrastructure and VMC placement fixed to dedicated per environment, shown as plain text. A linked environment card names Shared Platforms as its infrastructure source. Use the trash icon in an Exadata card header to remove the platform, including its linked card. Settings are retained when re-added, and a type cannot be added twice. OKE validation also runs before generation in Review.
   **Exadata options**: EXACC and EXACS start disabled. Studio identifies the resulting UC1 shared, UC2 hybrid, or UC3 dedicated scenario from the platform panel and VMC placement. VMC and AVMC both start unchecked in each extension; select either or both to continue. Autonomous project tiers appear only when AVMC is selected. Configure separate infrastructure and DBA recipients for each topic in the selected use case. Autonomous project recipients appear only when a project tier is selected. Use one email for all notifications is selected by default for new Exadata platforms. In a hybrid design this option and the common email are managed in Shared Platforms; the linked environment card displays that email as text. Clear it to configure recipients by topic in the card that owns them. Existing saved choices are retained. Add CIDRs for ExaCS VMC/AVMC networks as needed. The diagram shows generated platform child compartments and selected Autonomous project DB compartments.
1. **Review and export**: download one ZIP containing `config.jsonnet` and deployment files regenerated from the current Blueprint Factory. Export the diagram as a `.drawio` file when you need to continue diagramming outside Studio. The Review export always includes the complete design and every routing table. It excludes example endpoint VMs, packet-flow paths and active-rule highlighting, independently of the layers selected while editing.

To continue a previously exported design, select **Import** next to **New Landing Zone** on the dashboard. The import window explains which file to choose: extract the ZIP downloaded in Review and select its **`config.jsonnet`** file (up to 1 MB). Studio validates it locally, shows a summary, and lets you name the new design before importing it. Existing saved designs are kept; generated deployment outputs must be regenerated in Review.

Import supports standalone configuration files exported by Studio. Files with unsupported settings or external imports are rejected rather than silently dropping values. Exadata exports do not record the VMC/AVMC service selection: review those choices in Platforms after import. Autonomous project tiers restore the required AVMC selection; where no tiers establish a service choice, the service selection remains empty until you choose it.

**New Landing Zone** opens Foundation directly with the default Frankfurt region, prod and preprod environments, and proj1 project. Environments are optional: remove them all for a hub and shared-services design. Set **Deployment type**, above the region controls, to **Complete** or **DR** (Disaster Recovery). Region short name is filled from the selected region and can be edited beside it, with a maximum of three characters. Choose **Create DR** on a complete design's saved card to retain its inputs in a linked DR design. Its environment names and membership sync automatically from Home and are read-only in DR; regional networks remain editable. **Open Home Region** opens the source design in a new tab. The link applies to designs saved in this browser; imported or newly created standalone DR designs keep editable environments. Both deployment types use the standard Foundation, Hub Network, Projects, Platforms and Review flow. Review retained platform settings and CIDRs for the target region.

Regional DR reuses the Home stack's compartments, IAM and governance. In Foundation, choose Home and DR regions in the same realm; linked DR designs take their Home Region and realm from the source. Review's deployment steps explain the Home prerequisites: select the DR region in the complete Home design to grant DR Object Storage access to Home encryption keys, deploy Home first, then supply its dependency outputs to a separate DR stack/state. Regional downloads exclude IAM, governance, Cloud Guard and Security Zones and retain regional security and observability resources. Saved regional designs are labelled **DR**. Diagram export is available only in **Review**.

Configure **Remote peering connection (RPC)** in Hub Network. Each connection needs a unique name, peer region and reviewed remote VCN CIDRs. Requesters also need the acceptor RPC OCID or an Orchestrator network dependency key. Deploy acceptors first and review routes and firewall policies on both sides. Regional DR supports same-tenancy peering. Complete deployments also support cross-tenancy peering: acceptors require the foreign requester tenancy and network-administrator group OCIDs; requesters require the acceptor tenancy OCID.

Import restores regional scope and RPC connections when present in a supported standalone configuration. Choose the Home region after importing a regional design and follow Review's deployment steps. Older combined Home + DR designs open in the standard regional editor when their settings can be represented; the original combined source is retained when edits are saved. Designs with unrepresentable legacy settings are kept intact and display a review message.

Studio's initial One-OE address plan uses the following reservations. These are suggestions for new networks; operators can edit CIDRs and saved designs retain their existing values.

| Environment | Projects VCN | ExaCS reservation |
|---|---|---|
| Prod | `10.0.64.0/21` | `10.0.104.0/21` |
| Preprod | `10.0.128.0/21` | `10.0.168.0/21` |
| DR | `10.0.200.0/21` | `10.0.240.0/22` |
| Dev | `10.1.64.0/21` | `10.1.104.0/21` |
| UAT | `10.1.128.0/21` | `10.1.168.0/21` |

Names are matched without case sensitivity. Shared ExaCS starts at `10.0.24.0/21`. Optional shared Custom networks use free `/21` blocks from `10.0.32.0/19`. Custom environment networks use that environment's optional slots. The catalog also retains EBS, AI, and OKE reservations without creating those resources.

Other environment names share the `10.1.192.0/18` pool. Each new Projects, Custom, or environment ExaCS VCN consumes a separate free `/21` block from its eight available blocks. `10.1.0.0/18` remains unallocated by these defaults. An exhausted pool leaves the CIDR empty and requires a manual allocation before generation.

The first OKE platform starts at `10.0.80.0/20` for the `small` profile. Changing an OKE network profile checks every selected environment against configured VCNs and allocates free, aligned blocks within the same private address range when needed. Each allocation is saved per environment. If no block is available, its CIDR remains empty for correction instead of overlapping another network. Review the resulting address plan, including networks outside Studio; reservations alone do not guarantee a deployable combination.

The diagram grows with the wizard. In diagram-only view, Studio can show route tables, example endpoints, and packet paths for supported traffic flows. This gives network and security reviewers a way to inspect the intended path before deployment.

The [diagram design rules](DIAGRAM-DESIGN.md) define composition, readable sizing, colors, resource ownership and routing consistency. Studio's test suite checks those rules across representative configurations and visible layers.

Events, vaults, vulnerability scanning recipes, notifications, VCN flow log groups and Security Zone recipes are listed inside their owning compartments. Their names and compartment references come from the selected final Blueprint Factory outputs, including CIS and DR filtering. Adding or renaming resources in those generated collections updates the diagram automatically. The website and Draw.io export use the same measured resource blocks, icons and line wrapping.

Route tables and their subnet, gateway, VCN-ingress and DRG-attachment associations come from the evaluated Blueprint Factory network configuration. DRG import distributions provide expected route advertisements; remote prefixes come from the supplied peer CIDRs. These are configuration previews, not live learned routes. Designs without Projects VCNs can use **Show routing tables** without selecting a packet flow.

VCN tables also show OCI's automatic local routes as shaded, italic **Implicit** rows. Routes use longest-prefix matching; a configured static route wins over an implicit local route with the same prefix. **(fully superseded)** means preferred routes cover the entire destination in the preview. A route with only partial coverage remains active for the remaining addresses. Traffic within the same subnet is forwarded directly and does not use these route lookups. See [VCN routing and precedence](https://docs.oracle.com/en-us/iaas/Content/Network/Tasks/managingroutetables.htm).

Packets follow the same connection geometry as the structural diagram, including repeated attachment visits. Each numbered hop uses one processing anchor on that path for its marker, packet pause and effective-rule highlight. Routing anchors come from the table's resource association; component entry and exit remain on the path. Manual stepping holds the same anchor, and reduced-motion mode uses static steps. Draw.io downloads retain the same table inventory, processing anchors and connection geometry as a static diagram, without an animation phase.

Hub E shows direct DRG routing without firewall inspection, local spoke NAT gateways for internet egress, and local service gateways for OCI Services. Its DRG preview derives dynamic routes from configured subnets, matching the default [VCN attachment route advertisement](https://docs.oracle.com/en-us/iaas/Content/Network/Tasks/drg-create-attachment.htm). When an OKE extension suppresses the example hub load balancer in the generator, Studio omits that load balancer and its ingress flow choices. Flow traces describe routing paths; they do not verify deployed backends or security policy reachability.

&nbsp;

## 3. What Studio supports

Studio currently provides a guided interface for the following repository-supported design choices:

| Area | Supported choices |
|---|---|
| Landing Zone baseline | One-OE config-driven generation |
| Hub network | Hub A, Hub B, Hub C, and Hub E |
| Environments | Environment networks, optional OCI Security Zones, and projects |
| Platforms | Environment OKE (`oke_simple`), Custom, EXACC, and EXACS platforms; shared Custom, EXACC, and EXACS platforms. Choose a type from each panel's dropdown. |
| Exadata fields | Shared, hybrid, and dedicated EXACC/EXACS selections map to UC1, UC2, and UC3; EXACC stays networkless, while EXACS creates networks where AVMC/VMCs are placed. |
| Hybrid connectivity | BGP/static VPNs with two tunnels, private provider FastConnect circuits, custom attachment routing, and inline VPN/BGP keys |
| Outputs | Generated deployment ZIP, `config.jsonnet`, live diagram, and Draw.io export |
| Deployment scope | Complete or regional DR using the standard wizard |
| Remote peering | Multiple RPC acceptor/requester connections; same tenancy for regional DR, same or cross tenancy for complete deployments |

Hub A, B, and C use the final `network.json`; managed firewall and NLB route targets resolve by resource key. The package retains the security and observability pre/final files. Hub C still requires real third-party firewall backend targets in place of the generated external placeholders; see the [Hub C backend contract](../oci-hub-models/hub_c/readme.md#backend-targets).

Studio intentionally does not replace the Landing Zone framework contract. A resource, topology, or behavior not supported by the generator must be handled as a separate manual post-deployment activity, with customer ownership for lifecycle, drift, and compliance review.

&nbsp;

## 4. Review and deployment

### Shared administration

Open **Administration** in the top navigation, or `/admin/realms`. A standalone
administrator account can create, edit, disable and delete realms, including
their regions, console/API domains, service principals and Security Zone policy
OCIDs. Changes are shared by every browser using the same Studio server.
The original OC1, OC19 and OC41 catalog is seeded once from
[`gen/realm-defaults.json`](../../gen/realm-defaults.json).

From this add-on directory, use Node.js **22.18 or later**:

```sh
npm install
npm run admin:create
npm run server
```

Administrator creation prompts for a username and a hidden password (at least
12 characters). There is no default account/password. Keep the server running.
Building or starting the frontend also needs the Go/WASM toolchain described in
the [runtime requirements](3rd/go-jsonnet/README.md#runtime-requirements).
For development, run `npm run dev` in another terminal; its `/api` proxy uses the
server on port 8787. For a built installation, run `npm run build` and open
`http://127.0.0.1:8787/admin/realms`; the server serves the frontend and API together.

The server defaults to `127.0.0.1:8787`. `STUDIO_API_HOST`, `STUDIO_API_PORT` and
`STUDIO_DATA_DIR` configure its binding and database directory. To share it over
a network, operate one server behind an HTTPS reverse proxy on the same origin,
preserve the Host header, and set `STUDIO_SECURE_COOKIES=1`. Use the same data
directory for `admin:create` and the running server. Pure static hosting retains
the built-in catalog but cannot provide shared administration.

The private SQLite database defaults to `.studio-data/studio.sqlite`, is excluded
from Git, and contains realms, salted scrypt password hashes, expiring hashed
sessions, and the realm change audit trail. Back up this directory with your
normal server backups (stop the server before a filesystem copy). Session cookies
are HttpOnly and SameSite Strict; writes require same-origin and CSRF checks.
Sign-in attempts are rate limited. Studio does not accept OCI credentials or
connect to a tenancy; policy retrieval uses downloadable Cloud Shell scripts.

Realm IDs are immutable. Disabled/deleted realms disappear from new-design
choices and block new exports for saved designs using them; designs are not
silently moved to another realm. At least one enabled realm must remain. The
first configured region is the new-design default. Other browsers refresh the
catalog when focused, and export refreshes it before generation. Concurrent edits
are checked by revision, and changes are recorded with the administrator name.

Administrators must supply verified realm-specific service principals and policy
OCIDs. Cross-realm policy IDs and invalid console origins are rejected. Leave the
usage-report tenancy blank when unverified. An administrated profile is embedded
as `realm_profile` in exported config, keeping CLI generation portable. It does
not change previously downloaded ZIPs, uploaded bucket objects, existing ORM
stacks or OCI resources, and it does not certify service availability.

Studio exports explicitly omit the example hub public load balancer and its
test backends. Real application ingress requires workload endpoints and TLS
configuration. Audit export is configured active in both phases.

Cloud Guard coverage inside the landing zone uses the target that OCI creates
with its Security Zone. Studio does not create an ordinary target in the same
compartment: [Security Zone creation replaces ordinary targets](https://docs.oracle.com/en-us/iaas/Content/security-zone/using/create-security-zone.htm).
After each phase, verify Configuration and Activity detectors on every Security
Zone target. The existing tenancy-root target is externally managed. Monitoring
outside the landing zone, extra Threat detectors, and responder automation need
separate review. This does not certify CIS compliance.

Older Studio designs acquire these settings when regenerated. When updating an
already applied stack, review removal of any example load balancer or ordinary
Cloud Guard target before approving Apply. Previously downloaded ZIPs and staged
bucket objects do not change automatically.

The Studio download is a deployment input, not an automatic deployment. The ZIP contains the design configuration, generated JSON artifacts, a per-design `resource-manager-template.zip`, and a `README.txt` with the matching deployment file lists. Review it in your normal architecture, network, security, and change-management processes. The design source `config.jsonnet`, README and diagram exports are not Terraform deployment inputs.

Before deployment:

- Confirm region, realm, environment names, CIDRs, connectivity assumptions, and workload placement.
- Confirm CIDRs do not overlap with OCI, on-premises, or other-cloud networks that require routed connectivity.
- Review IAM, compartment, security, governance, and observability outputs.
- Resolve every generated placeholder and follow the security and observability pre/final workflow.
- Store source configuration and generated artifacts in a private, organization-controlled location.

Use OCI Resource Manager with the generated files in a private Object Storage bucket controlled by your organization. Terraform CLI and customer-controlled CI/CD remain alternatives over the same deployment phases.

Review and the ZIP README follow the same execution order:

1. **Prepare the files.** Unzip, review placeholders and upload the generated JSON files to your private bucket. Complete any Home or RPC acceptor prerequisites first.
2. **Create and apply phase 1.** Studio's **Deploy to OCI** link opens the selected realm's Create Stack page. Upload the included **`resource-manager-template.zip`**, select `terraform-oci-modules-orchestrator-2.2.0/rms-facade` as the working directory, and enter `oci_configuration_bucket`. Keep `configuration_source = "ocibucket"` and select `studio_deployment_phase = "phase1"`. The template automatically selects the listed phase 1 files: network and selected CIS security/observability `_pre` files, plus IAM and governance for Home. Set any applicable runtime dependency/output variables before creating the stack. Create without applying, then plan, review and apply.
3. **Update and apply phase 2.** After phase 1 succeeds, edit the same stack's variables. Set `studio_deployment_phase = "phase2"`; the template selects the listed phase 2 files, which replace `_pre` controls with final controls and add generated workload files. For Hub C, prepare the third-party firewalls first and upload the edited `network_backends.json`; use it instead of `network.json` for phase 2 and subsequent updates. Save the variables, then plan, review and apply in the same stack/state.
4. **Complete external setup, when applicable.** Finish the selected router/provider or platform work described in the guide. Instructions appear only for options in that design.

For DR, complete Home first with matching compartments and IAM, and set `save_output = true` on Home. Copy **both** `compartments_output.json` and `network_output.json` from its successful deployment to the private DR bucket where the separate DR template selects them automatically as dependency objects. Keep these runtime dependencies separate from configuration inputs; they are not included in the Studio ZIP. For CIS2, select the DR region in Home to prepare its Object Storage key grant.

The CLI alternative uses the same pinned `rms-facade`: set `configuration_source = "file"` and supply absolute paths in `local_config_file_paths`, with runtime dependencies in `local_dependency_file_paths` when required. Supply the tenancy and region, initialize, save and review a plan, then apply that plan. Retain the same state when moving to phase 2. Review and the ZIP README include this sequence for customer-controlled CI/CD as well.

For deployment details, use the [Terraform deployment guide](../../commons/content/terraform.md) or [OCI Resource Manager deployment guide](../../commons/content/orm.md).

&nbsp;

## 5. Security and data handling

Landing zone design and generation run in the browser. Designs and the latest
generated ZIP snapshot remain in the active browser profile using local storage.
The optional shared administration server stores realm metadata and administrator
accounts. Policy retrieval runs separately in the customer tenancy Cloud Shell;
only the reviewed discovery report is imported into Studio.

Use a browser profile controlled by the intended operator. Connectivity keys entered in masked inputs remain in memory for the current session; saved designs retain the authentication mode and require key re-entry after reload. Secret-bearing generated outputs are not cached in browser storage. Explicit downloads contain the keys in `config.jsonnet` and generated network files. Keep those files, Terraform state and raw outputs private. Studio does not automatically copy keys into the landing zone Vault.

Configure [VPN and FastConnect](../oci-lz-blueprint-factory/blueprint-factory-configuration-reference.md#9-vpn-and-fastconnect) in the separate optional sections under Hub Network. Field information buttons provide explanations, illustrative examples and relevant Oracle documentation. Help supports pointer and keyboard access and closes with Escape or a click outside. These connections use the same deployment workflow above. Provider service OCIDs and existing VPN secrets must be available before the connectivity apply; router configuration and carrier activation remain external work.

Studio displays a UPL license notice at the bottom of the dashboard. Your organization's architecture, security, compliance, and deployment approvals still apply.

&nbsp;

## 6. Complementary resources

| Resource | Purpose |
|---|---|
| [OCI LZ Blueprint Factory](../oci-lz-blueprint-factory/README.md) | Config-driven Landing Zone generation and examples. |
| [OCI LZ AI Agent](../oci-lz-ai-agent/README.md) | AI-assisted discovery and config drafting guidance. |
| [One-OE runtime documentation](../../blueprints/one-oe/runtime/one-stack/readme.md) | Published One-OE deployment reference. |
| [OCI Network Hubs](../oci-hub-models/readme.md) | Hub A, B, C, and E guidance. |
| [Workload Extensions](../../workload-extensions/readme.md) | Published workload-extension entry point. |

#### License

Copyright (c) 2026 Oracle and/or its affiliates.

Licensed under the Universal Permissive License (UPL), Version 1.0.

See [LICENSE](../../LICENSE.txt) for more details.


### Studio deployment template

The bundled template is generated from a vendored, checksum-tested Orchestrator
v2.2.0 archive. Studio adds an explicit deployment-phase selector, automatic
configuration/dependency object names, a missing-input Plan guard, and an empty
external Vault dependency correction for the pinned Security module. Provider
and module source versions are retained. The original archive and license
notices are preserved under `3rd/orchestrator`; compatibility changes are defined
and tested in `src/export/resourceManagerTemplate.ts`.

Upload only generated deployment JSON to the private configuration bucket.
Upload `resource-manager-template.zip` as the Resource Manager Terraform source.
Do not upload the outer Studio ZIP or the upstream release ZIP in its place.
Use one template per design/scope and the same stack/state for both phases.
Home/DR exports contain separate templates with their own file selections.
Updating Studio does not update an existing cloud stack: replace that stack's
source with the freshly exported template, review its phase/bucket and run a
new Plan. Do not switch to phase2 until phase1 Apply has succeeded.

This packaging is not a claim of successful cloud provisioning. A Plan must
succeed with the intended resource changes before Apply; review costs, IAM,
public exposure and existing resource ownership. Studio does not run jobs.

For first-time setup on your own computer, you can instead start the loopback server with
`STUDIO_LOCAL_SETUP=1 npm run server` and open `/admin/realms` to choose your account.
This optional setup accepts only direct local requests, rejects forwarded requests, and
closes permanently once the first account exists. Remote deployments should use
`npm run admin:create` on the server. No default username or password exists.

### Discover realm fields and policies in Cloud Shell

In the realm editor, select **Download realm discovery script**. Upload the single
`studio-realm-discovery.py` file into the target tenancy Cloud Shell and run:

```bash
python3 studio-realm-discovery.py > studio-realm-discovery.json
```

The generic script preserves Cloud Shell authentication and the active CLI profile.
It reads the tenancy from `OCI_CLI_TENANCY` or the active `OCI_CLI_CONFIG_FILE`
section, the region from `OCI_CLI_REGION` or that profile, and derives the realm
from the tenancy OCID. Optional `--tenancy-ocid`, `--region` and `--profile` overrides
remain available. No Studio-selected target realm or region is embedded.

The script reads both policy selections with one paginated Cloud Guard policy-list
operation, then calls `oci iam region list --all` for offered region identifiers
and keys. Offered regions do not prove tenancy subscription or service availability.
The active region is listed first when present. If region listing is unavailable,
the report falls back to an explicitly marked active-region entry when its key is
known, or marks regions for manual entry.

API domain and active-region metadata are obtained where available from the local
Python OCI SDK, `~/.oci/regions-config.json`, and `OCI_REGION_METADATA`, checking
that the metadata's realm matches the tenancy. No instance metadata service lookup
is enabled. Known Studio realm catalog values can supply reference names, console
URLs, service principals and usage-report tenancy IDs. These fields are marked as
reference data requiring operator confirmation, not live discoveries. Unknown
fields remain null and are listed for manual completion. The console URL and
service principals are never constructed from the API domain; the customer tenancy
is never substituted for the usage-report tenancy. Enabled status remains a Studio
operator choice.

Download `studio-realm-discovery.json` using the Cloud Shell menu, select it in
**Import realm discovery report** in Studio, and review the proposed fields,
policy lists and source descriptions. Acknowledge the review and select
**Use reviewed report in draft**. Complete unknown fields and confirm reference
values before saving the realm. Importing does not save automatically; enabled
status and revision are retained, and reports for a different realm are rejected
when editing an existing realm. Unknown report fields are not imported.

For labeled text output and individual copy/paste fields instead:

```bash
python3 studio-realm-discovery.py --format text
```

The two policy sections contain newline-separated actual OCIDs, without quotes,
commas or brackets. Shared network uses four policies; Environment uses 26,
including the four shared policies. Copy each section into its corresponding
Studio field. Mapping uses exact active Oracle-managed policy names from
`shared/security-policy-mapping.json`. Missing or ambiguous policies, duplicate or
foreign-realm OCIDs, or a failed policy-list request return a nonzero exit code
without printing a partial report. Region-list failures produce explicit report
warnings while retaining validated policy results.

Cloud Shell provides Python 3 and a pre-authenticated OCI CLI. Its identity needs
Security Zone policy-list and IAM region-list access. No deployed landing zone is
required. All OCI calls are read-only. Studio does not connect to OCI, accept
credentials or receive data automatically from Cloud Shell. Existing private data
from removed connection/credential features is left untouched and not accessed.
Existing server OCI configuration is not modified.

References: [Cloud Shell usage](https://docs.oracle.com/en-us/iaas/Content/API/Concepts/devcloudshellgettingstarted.htm),
[region metadata](https://docs.oracle.com/en-us/iaas/Content/API/Concepts/sdk_adding_new_region_endpoints.htm),
[listing regions](https://docs.oracle.com/en-us/iaas/tools/oci-cli/latest/oci_cli_docs/cmdref/iam/region/list.html).

To reset an existing administrator password locally, run `npm run admin:reset`
from the Studio server directory, using the same `STUDIO_DATA_DIR` as the server.
Enter the username and a new password twice; password input is hidden. The reset
revokes all sessions for that administrator and preserves realms and other accounts.
There is no unauthenticated web password-reset endpoint.
