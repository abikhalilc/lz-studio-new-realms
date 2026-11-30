#!/usr/bin/env python3
"""Read Security Zone policy IDs using Cloud Shell's pre-authenticated OCI CLI.

Prints only newline-separated OCIDs on success. Diagnostics go to stderr.
Makes one read-only policy-list call (--all retrieves all pages); changes nothing.
"""
import argparse
import configparser
import json
import os
import re
import subprocess
import sys

EXPECTED_NAMES = __POLICY_NAMES__
EXPECTED_REALM = __REALM__
DEFAULT_REGION = __REGION__


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tenancy-ocid', help='Tenancy OCID; otherwise use the current Cloud Shell CLI configuration')
    parser.add_argument('--region', help='Override the region selected in Studio')
    parser.add_argument('--profile', help='Optional OCI CLI profile; Cloud Shell authentication is preserved')
    args = parser.parse_args()
    profile = args.profile or os.environ.get('OCI_CLI_PROFILE', 'DEFAULT')
    config = configparser.ConfigParser(interpolation=None)
    try:
        config.read(os.environ.get('OCI_CLI_CONFIG_FILE', os.path.expanduser('~/.oci/config')))
        configured = config[profile] if config.has_section(profile) or profile == 'DEFAULT' else {}
    except (OSError, configparser.Error):
        configured = {}
    tenancy = args.tenancy_ocid or os.environ.get('OCI_CLI_TENANCY') or configured.get('tenancy', '')
    region = args.region or DEFAULT_REGION or os.environ.get('OCI_CLI_REGION') or configured.get('region', '')
    realm_match = re.fullmatch(r'ocid1\.tenancy\.(oc[1-9][0-9]*)\.\.[a-z0-9]+', tenancy)
    if not realm_match:
        raise ValueError('Could not determine the tenancy. Run again with --tenancy-ocid YOUR_TENANCY_OCID.')
    realm = realm_match.group(1)
    if realm != EXPECTED_REALM:
        raise ValueError('This script is for ' + EXPECTED_REALM + ', but the tenancy belongs to ' + realm + '. Download it from the correct Studio realm.')
    if not re.fullmatch(r'[a-z][a-z0-9-]+-\d+', region):
        raise ValueError('Specify the target region with --region REGION.')
    command = ['oci', 'cloud-guard', 'security-policy-collection', 'list-security-policies',
               '--compartment-id', tenancy, '--region', region, '--all', '--output', 'json']
    if args.profile:
        command.extend(['--profile', args.profile])
    try:
        result = subprocess.run(command, check=True, capture_output=True, text=True, timeout=90)
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise ValueError('OCI policy retrieval failed. Check your Cloud Shell session, region, network connectivity and Security Zone read permissions.') from None
    try:
        items = json.loads(result.stdout)['data']['items']
        if not isinstance(items, list) or len(items) > 2000:
            raise ValueError()
        matches = {name: [] for name in EXPECTED_NAMES}
        seen = set()
        for item in items:
            if not isinstance(item, dict):
                raise ValueError()
            name = item.get('display-name')
            if not isinstance(name, str) or name not in matches or item.get('owner') != 'ORACLE' or item.get('lifecycle-state') != 'ACTIVE':
                continue
            ocid = item.get('id')
            if not isinstance(ocid, str) or not re.fullmatch(r'ocid1\.securityzonessecuritypolicy\.' + re.escape(realm) + r'\.\.[a-z0-9]+', ocid) or ocid in seen:
                raise ValueError()
            seen.add(ocid)
            matches[name].append(ocid)
    except (ValueError, KeyError, TypeError):
        raise ValueError('OCI returned an invalid policy inventory. No OCIDs were printed.') from None
    unresolved = [name + (' (missing)' if not ids else ' (ambiguous)') for name, ids in matches.items() if len(ids) != 1]
    if unresolved:
        raise ValueError('Cannot produce a complete selection. No OCIDs were printed. Verify these policies with your realm operator:\n' + '\n'.join(unresolved))
    # Validate the entire selection before printing anything: never copy a partial set.
    sys.stdout.write('\n'.join(matches[name][0] for name in EXPECTED_NAMES) + '\n')
    print('Success: copy the ' + str(len(EXPECTED_NAMES)) + ' OCID lines above into the matching Studio field. Review before saving.', file=sys.stderr)


if __name__ == '__main__':
    try:
        main()
    except ValueError as error:
        print('Error: ' + str(error), file=sys.stderr)
        sys.exit(1)
