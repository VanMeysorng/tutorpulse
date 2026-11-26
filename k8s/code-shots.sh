#!/usr/bin/env bash
# Shows each Kubernetes YAML file (real file, with line numbers) full-screen and pauses for a screenshot.
# Run from the project folder:   bash k8s/code-shots.sh
cd "$(dirname "$0")/.."
SHOTDIR=k8s/.shots3; mkdir -p "$SHOTDIR"; step=0
page() {  # page file from to
  step=$((step+1)); clear
  local total; total=$(wc -l < "$1" | tr -d ' ')
  printf '\033[1;35m[C%02d] %s   (lines %d-%d of %d)\033[0m\n' "$step" "$1" "$2" "$3" "$total"
  printf '\033[1;32m$ cat -n %s\033[0m\n' "$1"
  awk -v a="$2" -v b="$3" 'NR>=a && NR<=b {printf "%4d  %s\n", NR, $0}' "$1" | perl -pe '
    s/^(\s*\d+  )(\s*#.*)$/$1\e[90m$2\e[0m/ and next;
    s/^(\s*\d+  )(\s*(?:- )?)([A-Za-z_][\w.\/-]*):/$1$2\e[34m$3\e[0m:/;
    s/(\s#[^"\x27]*)$/\e[90m$1\e[0m/;'
  printf '\n\033[2m(waiting for screenshot C%02d...)\033[0m' "$step"
  while [ ! -f "$SHOTDIR/go_$(printf %02d $step)" ]; do read -t 1 -n 1 && break; done
}
page k8s/00-namespace.yaml 1 6
page k8s/01-configmap.yaml 1 20
page k8s/templates/secret.example.yaml 1 16
page k8s/03-logs-pvc.yaml 1 15
page k8s/10-gateway.yaml 1 38
page k8s/10-gateway.yaml 39 76
page k8s/11-registration.yaml 1 33
page k8s/11-registration.yaml 34 66
page k8s/20-web.yaml 1 24
page k8s/20-web.yaml 25 48
page k8s/21-log-viewer.yaml 1 32
page k8s/21-log-viewer.yaml 33 63
page k8s/30-ingress.yaml 1 31
clear; echo "All code screenshots done. You can close this window."
