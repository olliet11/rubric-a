#!/bin/bash
# EC2 user-data for Rubric A (Ubuntu 24.04 AMI, t3.large / t4g.large, 30GB gp3).
# Paste into the instance's "User data" field, or run manually over SSH.
set -euxo pipefail

apt-get update
apt-get install -y ca-certificates curl git

# Docker + compose plugin
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
  https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin

# Deploy Rubric A (public clone URL; use the SSH URL + a deploy key for private access)
REPO_URL="${REPO_URL:-https://github.com/e-ndrus/annotator.git}"
cd /opt
git clone "$REPO_URL" rubric-a || true
cd rubric-a
cp -n .env.example .env
docker compose up -d --build
