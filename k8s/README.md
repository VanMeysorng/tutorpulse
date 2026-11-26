# TutorPulse on Kubernetes (Final Project)

Everything is deployed with YAML files only (`kubectl apply -f k8s/`). The database is **MongoDB Atlas (cloud)**; no database container runs in the cluster.

```
Browser / Postman
      │  http://tutorpulsekh.com
      ▼
Ingress (ingress-nginx)  ── fanout by path ──┬── /api/*, /health ──► Service gateway (2 pods, load-balanced)
                                             ├── /logs/          ──► Service log-viewer
                                             └── /               ──► Service web
gateway pods ──► registration · login · classes · content · practice · analytics   (ClusterIP only)
all 6 services ──► MongoDB Atlas (mongodb+srv://…, one database per service)
all Node pods  ──► PVC tutorpulse-logs  (/var/log/tutorpulse/<service>.log)
                       ▲ read by: log-tailer sidecar (in each gateway pod) + log-viewer pod
```

| File | Objects |
|---|---|
| `00-namespace.yaml` | Namespace `tutorpulse` |
| `01-configmap.yaml` | Shared settings + service URLs (Kubernetes DNS) |
| `02-secret.yaml` | Secrets incl. Atlas `MONGO_URL` (you create it from `templates/secret.example.yaml`; git-ignored) |
| `03-logs-pvc.yaml` | Shared log volume (PersistentVolumeClaim) |
| `10-gateway.yaml` | API Gateway Deployment (2 replicas, gateway + log-tailer containers) + Service |
| `11`–`16-*.yaml` | Registration, Login, Classes, Content, Practice, Analytics: Deployment + ClusterIP Service each |
| `20-web.yaml` | Front-end Deployment + Service |
| `21-log-viewer.yaml` | Log viewer ConfigMap + Deployment + Service (reads the shared volume) |
| `30-ingress.yaml` | Fanout Ingress for `tutorpulsekh.com` |

Only the gateway, web and log-viewer have Ingress paths. The six microservices are ClusterIP (no outside address), and they also reject any request without the gateway's internal key.

---

## 1. MongoDB Atlas (cloud database), one time

1. Sign in at cloud.mongodb.com → **Create** cluster → **M0 Free** → region Singapore (closest).
2. **Database Access** → Add user `tpuser` with a password (letters and digits only, so it needs no URL-encoding) → role *Read and write to any database*.
3. **Network Access** → Add IP → `0.0.0.0/0` (needed because Minikube leaves through your Wi-Fi's public IP, which changes between home and campus).
4. **Connect** → Drivers → copy the `mongodb+srv://…` string and put the password in it.

Each service picks its own database (`tp_auth`, `tp_login`, `tp_classes`, `tp_content`, `tp_practice`, `tp_analytics`) through `DB_NAME`, so they appear in Atlas automatically on first start.

## 2. Secret file

```bash
cp k8s/templates/secret.example.yaml k8s/02-secret.yaml
# edit k8s/02-secret.yaml: JWT_SECRET, INTERNAL_KEY, MONGO_URL (Atlas string), ADMIN_PASSWORD, GROQ_API_KEY
```
Generate the two random secrets with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

## 3. Start Minikube and build the images

```bash
minikube start --cpus 4 --memory 6144
minikube addons enable ingress
eval $(minikube docker-env)                       # build straight into Minikube's Docker
docker build -t tutorpulse/node-service:1.0 .     # one image for all 7 Node services (SERVICE env picks which)
docker build -t tutorpulse/web:1.0 -f Dockerfile.web .
```

## 4. Deploy (YAML only)

```bash
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/
kubectl get pods -n tutorpulse -w                 # wait until every pod is 1/1 (gateway 2/2) Running
```

## 5. Domain name (tutorpulsekh.com → the cluster)

```bash
echo "127.0.0.1 tutorpulsekh.com" | sudo tee -a /etc/hosts
minikube tunnel                                   # keep this terminal open (asks for your Mac password)
```
Open **http://tutorpulsekh.com**. (On macOS with the Docker driver the Ingress is reached through `minikube tunnel` on 127.0.0.1.)

---

## Demo commands (one per rubric point)

**Deployment and architecture**
```bash
kubectl get all -n tutorpulse -o wide
kubectl get deploy,svc,pvc,ingress -n tutorpulse
kubectl describe deploy gateway -n tutorpulse
```

**API Gateway is the only way in + load balancing across 2 gateway pods**
```bash
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -D - http://tutorpulsekh.com/health | grep -i x-served-by; done
# X-Served-By alternates between the two gateway pod names

# Direct call to a microservice from inside the cluster, without the gateway -> 403
kubectl run tmp --rm -it --image=curlimages/curl:8.10.1 -n tutorpulse --restart=Never -- \
  curl -s http://registration:3001/users/me
# => {"error":"Direct access forbidden. Use the API Gateway."}
```

**Fanout DNS**
```bash
kubectl describe ingress tutorpulse-fanout -n tutorpulse    # host tutorpulsekh.com, 4 paths, 3 backends
curl -i http://tutorpulsekh.com/health        # -> gateway
curl -I http://tutorpulsekh.com/              # -> web
curl    http://tutorpulsekh.com/logs/         # -> log-viewer
```

**Cloud database**
```bash
curl -s -X POST http://tutorpulsekh.com/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@tutorpulse.dev","password":"<ADMIN_PASSWORD>"}'
kubectl logs deploy/registration -n tutorpulse | grep -i mongodb    # "MongoDB connected (tp_auth)"
```
Then screenshot Atlas → **Browse Collections** showing the `tp_*` databases and documents.

**Shared Kubernetes Volume (logs from many pods, read by other containers)**
```bash
kubectl exec deploy/log-viewer -n tutorpulse -- ls -l /var/log/tutorpulse       # one file per service
kubectl exec deploy/log-viewer -n tutorpulse -- tail -n 5 /var/log/tutorpulse/api-gateway.log
kubectl logs <gateway-pod-name> -c log-tailer -n tutorpulse                    # sidecar container, same file
```
The gateway log has lines from **both** gateway pods (pod name is in each line), which shows several containers writing to and reading from one volume. Also open http://tutorpulsekh.com/logs/ in the browser.

**Self-healing (good for the Q&A)**
```bash
kubectl delete pod -l app=gateway -n tutorpulse --wait=false; kubectl get pods -n tutorpulse -w
```

## Postman
Set `baseUrl` = `http://tutorpulsekh.com` and run the collection as before; all requests go through the Ingress to the gateway.

## Troubleshooting
| Symptom | Fix |
|---|---|
| Pod `ErrImageNeverPull` | You built outside Minikube. Run `eval $(minikube docker-env)` and build again. |
| Service logs `MongoDB not ready, retry …` | Atlas Network Access missing `0.0.0.0/0`, or wrong password in `MONGO_URL`. Fix `02-secret.yaml`, `kubectl apply -f k8s/02-secret.yaml`, `kubectl rollout restart deploy -n tutorpulse`. |
| `tutorpulsekh.com` does not open | `minikube tunnel` not running, or `/etc/hosts` line missing. |
| Ingress has no ADDRESS | `minikube addons enable ingress`, wait ~1 min. |
