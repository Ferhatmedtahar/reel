# Reel on AWS: CloudWatch logs, metrics and alarms

Reel already speaks the formats monitoring tools use: Prometheus `/metrics`, JSON logs on stdout and OTLP push.
On AWS, the CloudWatch agent scrapes `/metrics` and Docker's `awslogs` driver ships the logs. No code changes,
no access keys on disk: everything uses the instance role.

```
 browsers ──HTTPS──▶ Caddy ──▶ Reel ──stdout──▶ awslogs driver ──▶ CloudWatch Logs  /reel/app, /reel/caddy
                                 ▲
                                 └── /metrics ◀── CloudWatch agent ──EMF──▶ CloudWatch Metrics  namespace Reel
                                                                            └─▶ Alarms ─▶ SNS ─▶ email, Slack, PagerDuty
```

## Files

| File                    | What                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| `compose.aws.yml`       | Add-on for `docker/compose.caddy.yml`: `awslogs` logging + the CloudWatch agent container |
| `cloudwatch-agent.json` | Agent config: scrape Reel, publish selected metrics to namespace `Reel`                   |
| `prometheus.yaml`       | What the agent scrapes (`replay:3000/metrics`, bearer token)                              |
| `iam-policy.json`       | Least-privilege policy for the instance role (or attach `CloudWatchAgentServerPolicy`)    |
| `alarms.sh`             | Three alarms: app overloaded, memory high, instance unhealthy                             |

## Set up

1. **Instance role.** Create a role for EC2 with `iam-policy.json` (or the managed `CloudWatchAgentServerPolicy`)
   and attach it to the instance.
2. **Metadata hop limit 2.** Containers reach the role's credentials through the instance metadata service, one
   network hop further than the host:
   ```sh
   aws ec2 modify-instance-metadata-options --instance-id i-... --http-tokens required --http-put-response-hop-limit 2
   ```
3. **Start with the add-on.** With `docker/ec2-user-data.sh`, set `REEL_CLOUDWATCH="true"`. By hand:
   ```sh
   cd /opt/reel/src/docker
   AWS_REGION=eu-west-1 REEL_DOMAIN=analytics.example.com docker compose \
     -f compose.caddy.yml -f ../examples/aws/compose.aws.yml --env-file /opt/reel/reel.conf up -d
   ```
4. **Alarms.** `AWS_REGION=eu-west-1 ./alarms.sh <sns-topic-arn> <instance-id>`

## What you get

**Logs** (`/reel/app`): one JSON line per request with route, status, duration and the browser's trace id. Query
them with Logs Insights:

```
fields @timestamp, method, route, status, duration_ms
| filter status >= 500
| sort @timestamp desc
```

**Metrics** (namespace `Reel`, dimension `job=reel`), every 60 s:

| Metric                                             | Use                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| `process_resident_memory_bytes`                    | Memory. Idle about 110 MB, under 250 MB at measured capacity                 |
| `nodejs_eventloop_lag_p99_seconds`                 | Saturation. Above 1 s the app is at capacity and ingest starts answering 429 |
| `process_cpu_seconds_total`                        | CPU time                                                                     |
| `app_db_size_bytes`, `app_replay_storage_bytes`    | Disk growth: plan the EBS volume size                                        |
| `app_http_requests_total` by `status`              | Errors                                                                       |
| `app_ingest_batches_total` by `endpoint`, `result` | Ingest volume, accepted vs throttled                                         |

Add more by extending `metric_selectors` in `cloudwatch-agent.json`; `curl -H "authorization: Bearer $TOKEN"
http://replay:3000/metrics` lists everything. Each metric costs money in CloudWatch, so the default list is short.

**Alarms**: `reel-overloaded` (lag above 1 s for 5 minutes), `reel-memory-high` (above 1 GB),
`reel-instance-status` (EC2 status check).

## Already on Grafana, Datadog or an OpenTelemetry collector?

You do not need this folder. See `examples/observability/` for Prometheus + Loki + Grafana, or set
`OTEL_EXPORTER_OTLP_ENDPOINT` to push logs and metrics to any OTLP collector (Grafana Cloud, Datadog Agent,
New Relic, Honeycomb, AWS Distro for OpenTelemetry).
