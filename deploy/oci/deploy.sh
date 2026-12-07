#!/usr/bin/env bash
# Deploy OCI Landing Zone Studio to a private OCI server behind an API Gateway.
#
#   deploy/oci/deploy.sh dev      any committed branch, to the dev server
#   deploy/oci/deploy.sh prod     master only: clean, pushed, and already on dev
#
# Targets come from deploy/oci/targets (git-ignored; see targets.example). The
# servers have no public IP: SSH goes through an OCI Bastion port-forwarding
# session, which this script opens (or reuses) with the OCI CLI.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
DEST=lz-studio                       # under the server user's home
die() { echo "✗ $*" >&2; exit 1; }

NAME="${1:-}"; FORCE="${2:-}"
[[ "$NAME" == dev || "$NAME" == prod ]] || die "usage: deploy/oci/deploy.sh dev|prod [--force]"
[[ -f "$HERE/targets" ]] || die "no deploy/oci/targets (copy targets.example)"
read -r _ HOST KEY BASTION PUBLIC_HOST < <(awk -v t="$NAME" '$1==t' "$HERE/targets") || die "no '$NAME' line in deploy/oci/targets"

cd "$ROOT"
[[ -z "$(git status --porcelain)" ]] || die "commit or stash your changes first: the deploy ships the commit, not the working tree"
COMMIT=$(git rev-parse --short HEAD); BRANCH=$(git rev-parse --abbrev-ref HEAD)

ssh_cmd() {  # host key [bastion] -> prints the ssh command to use
  local host="$1" key="$2" bastion="${3:-}" ip="${1#*@}"
  local base="ssh -i $key -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new"
  [[ -z "$bastion" ]] && { echo "$base"; return; }
  command -v oci >/dev/null || die "the OCI CLI is needed to reach $ip through the bastion"
  local me allow sid cfg
  me=$(curl -s -m 10 https://checkip.amazonaws.com | tr -d '[:space:]')
  [[ "$me" =~ ^[0-9.]+$ ]] || die "could not find this machine's public IP (for the bastion allow list)"
  allow=$(oci bastion bastion get --bastion-id "$bastion" --query 'data."client-cidr-block-allow-list"' --raw-output 2>/dev/null) \
    || die "cannot read the bastion $bastion (OCI CLI profile, or policy)"
  if [[ "$allow" != *"\"$me/32\""* ]]; then
    echo "→ bastion: allowing this machine ($me)" >&2
    oci bastion bastion update --bastion-id "$bastion" --client-cidr-list "[\"$me/32\"]" --force \
      --wait-for-state SUCCEEDED --wait-for-state FAILED >/dev/null 2>&1 || die "could not update the bastion allow list"
  fi
  # an active session for this server and key with at least 20 minutes left
  sid=$(oci bastion session list --bastion-id "$bastion" --session-lifecycle-state ACTIVE --all --output json 2>/dev/null \
    | python3 -c 'import json,sys,datetime as d
ip,name=sys.argv[1],sys.argv[2]; now=d.datetime.now(d.timezone.utc)
for s in json.load(sys.stdin).get("data",[]):
  t=s.get("target-resource-details") or {}
  left=d.datetime.fromisoformat(s["time-created"].replace("Z","+00:00"))+d.timedelta(seconds=s["session-ttl-in-seconds"])-now
  if s.get("display-name")==name and t.get("target-resource-private-ip-address")==ip and left.total_seconds()>1200: print(s["id"]); break' "$ip" "deploy-${ip//./-}" || true)
  if [[ -z "$sid" ]]; then
    echo "→ bastion: opening a session to $ip" >&2
    sid=$(oci bastion session create-port-forwarding --bastion-id "$bastion" --display-name "deploy-${ip//./-}" \
      --ssh-public-key-file "$key.pub" --target-private-ip "$ip" --target-port 22 --session-ttl 10800 \
      --wait-for-state SUCCEEDED --wait-for-state FAILED --query 'data.resources[0].identifier' --raw-output 2>/dev/null | tail -1)
    [[ "$sid" == ocid1.bastionsession.* ]] || die "could not open a bastion session to $ip"
    sleep 20   # a new session takes a few seconds before it lets the key in
  fi
  local region; region=$(cut -d. -f4 <<<"$bastion")
  cfg="$HERE/.ssh-$ip.conf"
  printf 'Host %s\n  ProxyCommand ssh -i %s -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -W %%h:%%p -p 22 %s@host.bastion.%s.oci.oraclecloud.com\n' \
    "$ip" "$key" "$sid" "$region" > "$cfg"
  echo "$base -F $cfg"
}

SSH=$(ssh_cmd "$HOST" "$KEY" "$BASTION")

if [[ "$NAME" == prod && "$FORCE" != --force ]]; then
  [[ "$BRANCH" == master ]] || die "production takes master only (you are on $BRANCH)"
  git fetch -q origin master
  [[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/master)" ]] || die "master is not equal to origin/master: push or pull first"
  read -r _ DHOST DKEY DBASTION _ < <(awk '$1=="dev"' "$HERE/targets")
  DSSH=$(ssh_cmd "$DHOST" "$DKEY" "$DBASTION")
  ON_DEV=$($DSSH "$DHOST" "cat $DEST/.commit 2>/dev/null" || true)
  [[ "$ON_DEV" == "$COMMIT" ]] || die "dev runs ${ON_DEV:-nothing}, not $COMMIT: deploy it to dev and test it there first"
fi

echo "→ $NAME: shipping $BRANCH@$COMMIT to $HOST"
git archive --format=tar HEAD LICENSE.txt gen addons/oci-landingzone-studio deploy/oci \
  | $SSH "$HOST" "set -e; mkdir -p $DEST; cd $DEST; rm -rf gen addons deploy LICENSE.txt; tar -xf -
printf 'PUBLIC_HOST=%s\nCOMMIT=%s\nBASE_PATH=/lzstudio/\n' '$PUBLIC_HOST' '$COMMIT' > deploy/oci/.env
echo '$COMMIT' > .commit.new"

echo "→ $NAME: building (a few minutes on a small server)"
$SSH "$HOST" "cd $DEST/deploy/oci && docker compose build > /tmp/lz-studio-build.log 2>&1 || { tail -25 /tmp/lz-studio-build.log; exit 1; }
docker compose up -d --remove-orphans 2>&1 | tail -3; docker compose restart proxy >/dev/null 2>&1; mv ../../.commit.new ../../.commit; docker image prune -f >/dev/null" \
  || die "$NAME: the build failed (see above)"

for _ in $(seq 1 30); do
  if $SSH "$HOST" "curl -fsS -o /dev/null http://127.0.0.1:8081/api/realms" 2>/dev/null; then
    echo "✓ $NAME: Studio $COMMIT is up — https://$PUBLIC_HOST/lzstudio/"; exit 0
  fi
  sleep 4
done
die "$NAME: Studio did not answer in 120s; check: cd ~/$DEST/deploy/oci && docker compose logs --tail 50"
