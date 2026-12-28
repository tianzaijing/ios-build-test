"""Generate signing plists from the user's provisioning profile on the macOS runner."""
import datetime
import plistlib
import subprocess
import sys


def profile_at(path):
    return plistlib.loads(subprocess.check_output(['security', 'cms', '-D', '-i', path]))


if __name__ == '__main__':
    action, *args = sys.argv[1:]
    if action == 'entitlements':
        profile_path, bundle_id, team_id, output_path = args
        profile = profile_at(profile_path)
        if team_id not in profile.get('TeamIdentifier', []):
            raise SystemExit('Provisioning profile team does not match APPLE_TEAM_ID.')
        if profile['ExpirationDate'] <= datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None):
            raise SystemExit('Provisioning profile has expired.')
        entitlements = profile['Entitlements'].copy()
        prefix = profile['ApplicationIdentifierPrefix'][0]
        expected_id = f'{prefix}.{bundle_id}'
        allowed = entitlements['application-identifier']
        if allowed != expected_id and not (allowed.endswith('.*') and expected_id.startswith(allowed[:-1])):
            raise SystemExit('Provisioning profile does not cover IOS_BUNDLE_ID.')
        entitlements['application-identifier'] = expected_id
        entitlements['com.apple.developer.team-identifier'] = team_id
        if 'keychain-access-groups' in entitlements:
            entitlements['keychain-access-groups'] = [group.replace(f'{prefix}.*', expected_id) for group in entitlements['keychain-access-groups']]
        payload = entitlements
    elif action == 'export':
        bundle_id, team_id, profile_uuid, method, output_path = args
        payload = {
            'method': method, 'teamID': team_id, 'signingStyle': 'manual',
            'provisioningProfiles': {bundle_id: profile_uuid},
            'manageAppVersionAndBuildNumber': False, 'stripSwiftSymbols': True,
        }
    else:
        raise SystemExit('Unknown action')
    with open(output_path, 'wb') as output:
        plistlib.dump(payload, output)
