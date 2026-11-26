#!/usr/bin/env bash
# One-command deploy of TutorPulse to Minikube (macOS). Run from the project folder:
#   bash k8s/deploy.sh
# The cluster itself is defined only by the YAML files in k8s/; this script just builds the
# images and runs `kubectl apply -f k8s/`.
set -euo pipefail
cd "$(dirname "$0")/.."
DOMAIN=tutorpulsekh.com

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

if grep -qE 'PASTE-YOUR-ATLAS|<db_username>|<db_password>' k8s/02-secret.yaml 2>/dev/null; then
  echo "Replace <db_username> and <db_password> in MONGO_URL in k8s/02-secret.yaml first."; exit 1
fi
[ -f k8s/02-secret.yaml ] || { echo "Missing k8s/02-secret.yaml (copy k8s/templates/secret.example.yaml)"; exit 1; }

FREE_GB=$(df -g . | awk 'NR==2{print $4}')
if [ "${FREE_GB:-0}" -lt 8 ]; then
  echo "Only ${FREE_GB} GB free on disk. Minikube needs about 8 GB; free some space and run again."; exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker Desktop is not running. Open Docker Desktop, wait for 'Engine running', then run this again."; exit 1
fi

step "Starting Minikube (Docker driver)"
# Remove a cluster that was created with another driver (e.g. VirtualBox): images can't be built into it.
if minikube profile list -o json 2>/dev/null | grep -q '"Name":"minikube"' && \
   ! minikube profile list -o json 2>/dev/null | grep -q '"Driver":"docker"'; then
  echo "Existing Minikube cluster is not using the Docker driver; recreating it."
  minikube delete
fi
minikube status >/dev/null 2>&1 || minikube start --driver=docker --container-runtime=docker --cpus 2 --memory 4096
minikube addons enable ingress

step "Building images inside Minikube"
eval "$(minikube docker-env)"
docker build -t tutorpulse/node-service:1.0 .
docker build -t tutorpulse/web:1.0 -f Dockerfile.web .

step "Applying YAML"
kubectl apply -f k8s/00-namespace.yaml
kubectl wait --for=condition=available deploy/ingress-nginx-controller -n ingress-nginx --timeout=180s
kubectl apply -f k8s/

step "Waiting for all deployments"
for d in gateway registration login classes content practice analytics web log-viewer; do
  kubectl rollout status deploy/$d -n tutorpulse --timeout=240s
done
kubectl get pods,svc,pvc,ingress -n tutorpulse -o wide

if ! grep -q "$DOMAIN" /etc/hosts; then
  step "Adding $DOMAIN to /etc/hosts (asks for your Mac password)"
  echo "127.0.0.1 $DOMAIN" | sudo tee -a /etc/hosts >/dev/null
fi

step "Done"
echo "Now run in a NEW terminal and keep it open:   minikube tunnel"
echo "Then open http://$DOMAIN   (test: curl -i http://$DOMAIN/health)"
