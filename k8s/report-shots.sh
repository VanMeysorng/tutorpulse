#!/usr/bin/env bash
# Runs each report command, shows its REAL output full-screen, and pauses so a screenshot can be taken.
# Run from the project folder:   bash k8s/report-shots.sh
cd "$(dirname "$0")/.."
NS=tutorpulse; URL=http://tutorpulsekh.com
SHOTDIR=k8s/.shots2; mkdir -p "$SHOTDIR"
step=0
show() {   # show "title" "command"
  step=$((step+1)); clear
  printf '\033[1;35m[%02d] %s\033[0m\n' "$step" "$1"
  printf '\033[1;32m$ %s\033[0m\n' "$2"
  eval "$2"
  printf '\n\033[2m(waiting for screenshot %02d...)\033[0m' "$step"
  # wait until Claude signals the screenshot is taken (file go_NN appears), or Enter is pressed
  while [ ! -f "$SHOTDIR/go_$(printf %02d $step)" ]; do read -t 1 -n 1 && break; done
}
pass=$(kubectl get secret tutorpulse-secrets -n $NS -o jsonpath='{.data.ADMIN_PASSWORD}' | base64 -d)
stamp=$(date +%s); spass="Demo${stamp}x"

show "Minikube cluster and node"            "minikube status; kubectl get nodes -o wide"
show "Docker images built inside Minikube"   "eval \$(minikube docker-env); docker images | grep -E 'REPOSITORY|tutorpulse'"
show "Kubernetes YAML files (YAML only)"     "ls -1 k8s/*.yaml | column -c 120"
show "Apply all YAML files"                  "kubectl apply -f k8s/"
show "All pods in namespace tutorpulse"   "kubectl get pods -n $NS -o wide"
show "Deployments and ClusterIP Services"     "kubectl get deploy,svc -n $NS"
show "ConfigMap and Secret"                   "kubectl get configmap,secret -n $NS"
show "Shared log volume (PVC)"               "kubectl get pvc -n $NS; echo; kubectl describe pvc tutorpulse-logs -n $NS | grep -E 'Name:|Status|Capacity|Access|StorageClass|Used By' -A0"
show "Fanout Ingress for tutorpulsekh.com"   "kubectl describe ingress tutorpulse-fanout -n $NS | sed -n '1,25p'"
show "DNS mapping and health check"          "grep tutorpulsekh /etc/hosts; echo; curl -si $URL/health"
show "Load balancing across 2 gateway pods"  "for i in 1 2 3 4 5 6; do curl -s -D - -o /dev/null $URL/health | grep -i x-served-by; done"
show "Direct access to a microservice is blocked (403)" "kubectl run curl-test --rm -i --quiet --image=curlimages/curl:8.10.1 -n $NS --restart=Never -- curl -s -w '  HTTP %{http_code}\n' http://registration:3001/users/me 2>/dev/null"
show "Cloud database: services connected to MongoDB Atlas" "for d in registration login classes content practice analytics; do kubectl logs deploy/\$d -n $NS 2>/dev/null | grep -m1 'MongoDB connected'; done"
show "Login through the API Gateway (JWT)"   "curl -s -X POST $URL/api/auth/login -H 'content-type: application/json' -d '{\"email\":\"admin@tutorpulse.dev\",\"password\":\"'\$pass'\"}' | python3 -c 'import sys,json;r=json.load(sys.stdin);print(json.dumps({\"token\":r[\"token\"][:40]+\"...\",\"tokenType\":r[\"tokenType\"],\"expiresIn\":r[\"expiresIn\"],\"user\":r[\"user\"]},indent=2))'"
show "Role-based access: a student cannot create a class (403)" "curl -s -o /dev/null -w 'register student: HTTP %{http_code}\n' -X POST $URL/api/auth/register -H 'content-type: application/json' -d '{\"name\":\"Demo Student\",\"email\":\"demo.student.$stamp@tutorpulse.dev\",\"password\":\"$spass\",\"role\":\"student\"}'; ST=\$(curl -s -X POST $URL/api/auth/login -H 'content-type: application/json' -d '{\"email\":\"demo.student.$stamp@tutorpulse.dev\",\"password\":\"$spass\"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)[\"token\"])'); echo 'POST /api/classes as student:'; curl -s -w '  HTTP %{http_code}\n' -X POST $URL/api/classes -H \"Authorization: Bearer \$ST\" -H 'content-type: application/json' -d '{\"name\":\"Hack\"}'; echo 'GET /api/classes without token:'; curl -s -w '  HTTP %{http_code}\n' $URL/api/classes"
show "Log files on the shared volume (read by the log-viewer pod)" "kubectl exec deploy/log-viewer -n $NS -- ls -l /var/log/tutorpulse"
show "One log file written by BOTH gateway pods" "kubectl exec deploy/log-viewer -n $NS -- tail -n 8 /var/log/tutorpulse/api-gateway.log"
show "Sidecar container reading the same file" "kubectl logs \$(kubectl get pod -n $NS -l app=gateway -o jsonpath='{.items[0].metadata.name}') -c log-tailer -n $NS --tail=8"
show "Log viewer through the Ingress (/logs/)" "curl -s $URL/logs/ | sed -e 's/<[^>]*>//g' | grep -v '^[[:space:]]*\$'"
show "Self-healing: delete both gateway pods" "kubectl delete pod -l app=gateway -n $NS --wait=false; sleep 4; kubectl get pods -n $NS -l app=gateway"
show "Gateway pods recreated automatically" "sleep 20; kubectl get pods -n $NS -l app=gateway; echo; curl -si $URL/health | head -1"
clear; echo "All terminal screenshots done. You can close this window."
