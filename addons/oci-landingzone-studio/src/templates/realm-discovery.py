#!/usr/bin/env python3
"""Discover Studio realm fields and Security Zone policy IDs using Cloud Shell's pre-authenticated OCI CLI.

Prints a JSON report for review/import. Diagnostics go to stderr.
Uses read-only OCI calls and local region metadata; changes no OCI resources.
"""
import argparse
import configparser
import json
import os
import re
import subprocess
import sys

POLICY_RULES = __POLICY_RULES__
REFERENCE_PROFILES = json.loads(__REFERENCE_PROFILES__)
EXPECTED_NAMES = [rule['name'] for rule in POLICY_RULES]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tenancy-ocid', help='Tenancy OCID; otherwise use the current Cloud Shell CLI configuration')
    parser.add_argument('--region', help='Optional override of the active Cloud Shell region')
    parser.add_argument('--format', choices=['json', 'text'], default='json', help='JSON for Studio import, or labeled text for copy/paste')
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
    region = args.region or os.environ.get('OCI_CLI_REGION') or configured.get('region', '')
    realm_match = re.fullmatch(r'ocid1\.tenancy\.(oc[1-9][0-9]*)\.\.[a-z0-9]+', tenancy)
    if not realm_match:
        raise ValueError('Could not determine the tenancy. Run again with --tenancy-ocid YOUR_TENANCY_OCID.')
    realm = realm_match.group(1)
    if not re.fullmatch(r'[a-z][a-z0-9-]+-\d+', region):
        raise ValueError('Could not determine the region. Check the active Cloud Shell CLI profile or supply --region REGION.')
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
    profile_fields = {'id': realm, 'label': None, 'apiDomain': None, 'consoleUrl': None,
                      'regions': [], 'fileStorageService': None, 'objectStorageServicePrefix': None,
                      'usageReportTenancy': None, 'enabled': None,
                      'securityZonePolicies': {group: [matches[rule['name']][0] for rule in POLICY_RULES if group in rule['groups']]
                                               for group in ['shared_network', 'environment']}}
    sources = {'id': 'active tenancy OCID', 'enabled': 'operator choice in Studio',
               'securityZonePolicies': 'live OCI policy API, exact framework name mapping'}
    warnings = []
    reference = next((p for p in REFERENCE_PROFILES if p['id'] == realm), {})
    confirmation = []
    for field in ['label', 'apiDomain', 'consoleUrl', 'fileStorageService', 'objectStorageServicePrefix', 'usageReportTenancy']:
        value = reference.get(field)
        if value is not None:
            profile_fields[field] = value
            sources[field] = 'Studio reference catalog; confirm with realm operator (not live discovery)'
            confirmation.append(field)
        else:
            sources[field] = 'not discoverable here; confirm with realm operator' if field != 'usageReportTenancy' else 'unverified; leave blank to omit report-tenancy access'
    metadata = []
    try:
        with open(os.path.expanduser('~/.oci/regions-config.json')) as handle:
            configured_regions = json.load(handle)
        if isinstance(configured_regions, list):
            metadata.extend(configured_regions)
    except (OSError, ValueError):
        pass
    try:
        if os.environ.get('OCI_REGION_METADATA'):
            metadata.append(json.loads(os.environ['OCI_REGION_METADATA']))
    except ValueError:
        warnings.append('OCI_REGION_METADATA is invalid JSON; it was not used.')
    active_key = None
    try:
        import oci.regions as sdk_regions
        sdk_regions.is_region(region)
        if sdk_regions.REGION_REALMS.get(region) == realm:
            domain = sdk_regions.REALMS.get(realm)
            active_key = next((key for key, value in sdk_regions.REGIONS_SHORT_NAMES.items() if value == region), None)
            if domain:
                metadata.insert(0, {'realmKey': realm, 'realmDomainComponent': domain, 'regionIdentifier': region, 'regionKey': active_key or ''})
    except (ImportError, AttributeError, KeyError, ValueError):
        pass
    domain_found = False
    for entry in metadata:
        if not isinstance(entry, dict) or entry.get('regionIdentifier') != region or str(entry.get('realmKey', '')).lower() != realm:
            continue
        domain = entry.get('realmDomainComponent', '')
        key = str(entry.get('regionKey', '')).lower()
        if not domain_found and isinstance(domain, str) and re.fullmatch(r'(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}', domain):
            domain_found = True
            profile_fields['apiDomain'] = domain
            sources['apiDomain'] = 'active region metadata (SDK, region config or OCI_REGION_METADATA)'
            if 'apiDomain' in confirmation:
                confirmation.remove('apiDomain')
        if not active_key and re.fullmatch(r'[a-z0-9]{2,3}', key):
            active_key = key
    region_command = ['oci', 'iam', 'region', 'list', '--all', '--region', region, '--output', 'json']
    if args.profile:
        region_command.extend(['--profile', args.profile])
    try:
        result = subprocess.run(region_command, check=True, capture_output=True, text=True, timeout=90)
        available = json.loads(result.stdout)['data']
        if not isinstance(available, list) or not available or len(available) > 200:
            raise ValueError()
        regions = []
        seen_ids, seen_keys = set(), set()
        for entry in available:
            name, key = entry['name'], entry['key'].lower()
            if not re.fullmatch(r'[a-z][a-z0-9]*(?:-[a-z0-9]+)+-\d+', name) or not re.fullmatch(r'[a-z0-9]{2,3}', key) or name in seen_ids or key in seen_keys:
                raise ValueError()
            seen_ids.add(name)
            seen_keys.add(key)
            regions.append({'id': name, 'shortName': key})
        profile_fields['regions'] = sorted(regions, key=lambda r: (r['id'] != region, r['id']))
        sources['regions'] = 'live IAM region list; offered regions, not proof of tenancy subscription or service availability'
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired, ValueError, KeyError, TypeError, AttributeError):
        warnings.append('Could not retrieve a valid IAM region list. Only the active region can be included when its key is known.')
        if not active_key:
            active_key = next((r['shortName'] for r in reference.get('regions', []) if r['id'] == region), None)
        if active_key:
            profile_fields['regions'] = [{'id': region, 'shortName': active_key}]
            sources['regions'] = 'active region only; key from local metadata or Studio reference catalog; confirm coverage'
        else:
            sources['regions'] = 'unavailable; add region identifiers and keys manually'
    manual = [field for field in ['label', 'apiDomain', 'consoleUrl', 'fileStorageService', 'objectStorageServicePrefix'] if profile_fields[field] is None]
    if not profile_fields['regions']:
        manual.append('regions')
    warnings.append('Console URL, service principals and usage-report tenancy are not inferred from API domains or the customer tenancy. Confirm reference values with the realm operator.')
    report = {'kind': 'studio-realm-discovery', 'version': 1, 'activeRegion': region,
              'profile': profile_fields, 'fieldSources': sources, 'manualFields': manual,
              'confirmationFields': confirmation, 'warnings': warnings}
    if args.format == 'text':
        for field in ['id', 'label', 'apiDomain', 'consoleUrl', 'fileStorageService', 'objectStorageServicePrefix', 'usageReportTenancy', 'enabled']:
            print(field + ': ' + (str(profile_fields[field]) if profile_fields[field] is not None else '[confirm or set manually; optional usage-report tenancy may stay blank]'))
            print('  Source: ' + sources.get(field, ''))
        print('Regions (identifier / key):')
        for item in profile_fields['regions']:
            print(item['id'] + ' / ' + item['shortName'])
        for group in ['shared_network', 'environment']:
            print('\n' + group + ' Security Zone policy OCIDs:')
            print('\n'.join(profile_fields['securityZonePolicies'][group]))
        print('\nManual fields: ' + ', '.join(manual))
        print('Reference fields to confirm: ' + ', '.join(confirmation))
        for warning in warnings:
            print('Note: ' + warning)
    else:
        sys.stdout.write(json.dumps(report, indent=2) + '\n')
    print('Discovery complete. Review field sources and unresolved fields before saving in Studio.', file=sys.stderr)


if __name__ == '__main__':
    try:
        main()
    except ValueError as error:
        print('Error: ' + str(error), file=sys.stderr)
        sys.exit(1)
