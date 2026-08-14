# Deploying Rubric A to an AWS sandbox

Two options, both battle-tested as of 2026. **Do not** use App Runner (closed to new
customers since 2026), the Copilot CLI (end-of-support June 2026), SQLite-on-EFS
(NFS locking corrupts SQLite), or Lightsail containers (no persistent storage).

## Option A — single EC2 + docker compose (recommended, ~$55–70/mo)

The whole app is one container plus Caddy; SQLite lives happily on the EBS volume
and the in-process job runner keeps working exactly as it does locally.

1. **Launch instance**: Ubuntu 24.04, `t3.large` (x86) or `t4g.large` (ARM, ~$12/mo
   cheaper — all our wheels ship aarch64 builds). 2 vCPU / 8 GB is the safe floor
   for torch + whisper int8 + YOLO; 30 GB gp3 disk.
2. **Security group**: allow 80, 443 (and 22 from your IP).
3. **User data**: paste `deploy/ec2-userdata.sh` (set `REPO_URL`, or skip the clone
   and `scp` this directory to `/opt/rubric-a` instead).
4. First boot builds the image (~5–10 min: CPU torch wheels + baked model weights)
   and seeds the demo database. Then browse to `http://<public-ip>`.
5. **HTTPS** (optional): point a DNS record at the instance, set
   `SITE_ADDRESS=demo.example.com` in `.env`, `docker compose up -d` — Caddy
   provisions Let's Encrypt automatically.
6. **LLM suggestions** (optional): set `RUBRIC_LITELLM_MODEL` + the provider API key
   in `.env` and restart. Any LiteLLM provider string works (OpenAI, Anthropic,
   Bedrock, …). Bedrock needs an instance role with `bedrock:InvokeModel` instead
   of an API key.
7. **Demo reset**: `docker compose exec app python -m seed.seed` restores the
   pristine demo state (Beats 0 and 3 mutate data).

Costs (us-east-1, 24/7): t3.large ≈ $61/mo (t4g.large ≈ $49), EBS 30 GB ≈ $3,
public IPv4 ≈ $3.6. Stop the instance outside demo hours to cut most of that.

## Option B — ECS Express Mode + ALB (AWS-native, ~$100–110/mo)

Choose this if the sandbox must demonstrate a "productionizable" AWS architecture.

1. Build and push the image to ECR (`docker buildx build --platform linux/arm64`
   for Graviton Fargate, or amd64).
2. Create an **ECS Express Mode** service from the image: 2 vCPU / 8 GB. Express
   Mode provisions the Fargate service, ALB, TLS, and networking in one step —
   it is AWS's designated successor to App Runner.
3. Raise the ALB idle timeout to ~300 s (long inference requests; the app's async
   job + polling pattern makes this belt-and-braces rather than critical).
4. **State**: Fargate task storage is ephemeral — SQLite resets on each deploy.
   For a demo that's often fine (the container re-seeds on boot). If state must
   survive deploys, add RDS Postgres `db.t4g.micro` (~$15/mo) and set
   `RUBRIC_DB_URL=postgresql+psycopg://...` (SQLAlchemy is already dialect-agnostic;
   add `psycopg[binary]` to the image).
5. Media uploads at real scale would move to S3 presigned URLs; the storage layer
   is already isolated behind `MEDIA_ROOT` in `backend/app/config.py`.

## Sizing notes

- Resident memory: torch CPU + YOLO11n + MobileSAM + whisper-base int8 + spaCy +
  FastAPI ≈ 2.5–3.5 GB. 4 GB is marginal, 8 GB is comfortable.
- CPU latencies (2 vCPU): YOLO detect 100–300 ms/image; MobileSAM click 1–3 s;
  whisper ≈ 2–4× real-time; video tracking ~5–15 s per 8 s clip (async job with
  progress bar — good demo material, or pre-run it before the meeting).
