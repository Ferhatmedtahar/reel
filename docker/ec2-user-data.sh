#!/bin/bash
# Reel on one EC2 instance. Paste as "User data" when launching Amazon Linux 2023 (arm64 or x86_64).
# Sized for: t4g.small (2 vCPU, 2 GB), 20 GB gp3 root volume, security group open on 80 and 443.
#
# Before launching:
#   1. Set REEL_DOMAIN below and point its DNS A record at the instance's Elastic IP.
#   2. REEL_IMAGE is the published image. Pin a version if you like, or empty it to build from source on the instance.
#   3. REEL_CLOUDWATCH="true" also ships logs and metrics to CloudWatch. It needs an instance role with
#      examples/aws/iam-policy.json and the metadata hop limit set to 2 (containers cannot reach the role's
#      credentials with the default of 1).
#
# Secrets are generated on the instance into /opt/reel/reel.conf (root only). Read the admin password with
#   sudo grep ADMIN_PASSWORD /opt/reel/reel.conf
set -euo pipefail
exec > >(tee -a /var/log/reel-setup.log) 2>&1

REEL_DOMAIN="analytics.example.com"
REEL_IMAGE="ghcr.io/ferhatmedtahar/reel:latest"  # or a version, e.g. ghcr.io/ferhatmedtahar/reel:0.1.1
REEL_REPO="https://github.com/Ferhatmedtahar/reel.git"
REEL_REF="main"                                # pin a tag for repeatable installs
REEL_CLOUDWATCH="false"
COMPOSE_VERSION="v2.39.2"

echo "== packages"
dnf -y update
dnf -y install docker git
systemctl enable --now docker

echo "== docker compose plugin"
mkdir -p /usr/local/lib/docker/cli-plugins
curl -fsSL "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-linux-$(uname -m)" \
  -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

# Building the image needs more than 2 GB; swap keeps a small instance from running out of memory.
if [[ -z "$REEL_IMAGE" ]] && ! swapon --show | grep -q /swapfile; then
  echo "== swap for the build"
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

echo "== reel files"
mkdir -p /opt/reel
if [[ ! -d /opt/reel/src ]]; then git clone --depth 1 --branch "$REEL_REF" "$REEL_REPO" /opt/reel/src; fi
cd /opt/reel/src/docker

CONF=/opt/reel/reel.conf
if [[ ! -f "$CONF" ]]; then
  (
    umask 077
    printf 'ADMIN_PASSWORD=%s\nSESSION_SECRET=%s\nMETRICS_TOKEN=%s\n' \
      "$(openssl rand -base64 18)" "$(openssl rand -hex 32)" "$(openssl rand -hex 24)" >"$CONF"
  )
fi
# The CloudWatch agent reads the metrics token from its own file.
(umask 077 && grep '^METRICS_TOKEN=' "$CONF" | cut -d= -f2- | tr -d '\n' >/opt/reel/metrics-token)

echo "== start"
export REEL_DOMAIN
args=(-f compose.caddy.yml --env-file "$CONF")
if [[ "$REEL_CLOUDWATCH" == "true" ]]; then
  token=$(curl -fsS -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60')
  AWS_REGION=$(curl -fsS -H "X-aws-ec2-metadata-token: $token" http://169.254.169.254/latest/meta-data/placement/region)
  export AWS_REGION
  args+=(-f ../examples/aws/compose.aws.yml)
fi
if [[ -n "$REEL_IMAGE" ]]; then
  export REEL_IMAGE
  docker compose "${args[@]}" pull replay
  docker compose "${args[@]}" up -d --no-build
else
  docker compose "${args[@]}" up -d --build
fi

echo "== done: https://${REEL_DOMAIN} (admin password in ${CONF})"
