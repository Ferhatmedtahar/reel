# Observability: Prometheus, Loki, Grafana and OpenTelemetry

The app shows everything in its own dashboard. These integrations send the same data, plus the app's own health,
to the monitoring tools you already run. All of them are optional and set with environment variables.

| What                   | How                                                                                         | Turn it on                                |
| ---------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Metrics for Prometheus | `GET /metrics`, Prometheus text format, bearer token                                        | `METRICS_TOKEN` (16+ characters)          |
| Request logs for Loki  | One JSON line per request on stdout, with `trace_id`                                        | Always on: collect the container's stdout |
| OTLP push              | Errors, failed requests, console and server logs as log records; every metric once a minute | `OTEL_EXPORTER_OTLP_ENDPOINT`             |
| Status                 | The dashboard's **Integrations** page                                                       | Nothing                                   |

## Try it locally

```sh
cd examples/observability
docker compose up -d
```

- The app: http://localhost:3000 (password `change-me-please`). Create a project and send some data.
- Grafana: http://localhost:3001 (`admin` / `admin`), dashboard **Replay** in the **Replay** folder.
- Prometheus: http://localhost:9090, target `replay` should be `UP`.

The passwords and tokens in `docker-compose.yml` and `prometheus/metrics-token` are placeholders. Change them
before you expose any of these ports.

## Environment variables

| Variable                      | Default        | Meaning                                                                                                                       |
| ----------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `METRICS_TOKEN`               | unset          | Bearer token for `/metrics`. Unset: `/metrics` answers 404.                                                                   |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | unset          | OTLP/HTTP base URL, e.g. `http://alloy:4318`. The app posts to `/v1/logs` and `/v1/metrics` under it. Unset: nothing is sent. |
| `OTEL_EXPORTER_OTLP_HEADERS`  | unset          | `key=value,key2=value2`, values may be URL-encoded. For auth, e.g. `Authorization=Basic%20<base64>`.                          |
| `OTEL_SERVICE_NAME`           | `replay`       | `service.name` on everything pushed.                                                                                          |
| `OTLP_SIGNALS`                | `logs,metrics` | Which signals to push. Use `logs` when Prometheus already scrapes `/metrics`.                                                 |
| `OTLP_INCLUDE_USER_ID`        | `false`        | Adds your app's user id (`enduser.id`) to exported records. Off: records name sessions, not people.                           |
| `MCP_ENABLED`                 | `true`         | `false` closes `/mcp` and its OAuth endpoints (404).                                                                          |

The push never slows or fails ingest: records wait in a bounded queue (5,000, oldest dropped and counted), are sent
in batches every 5 seconds, retried three times, and flushed on shutdown. The Integrations page shows what was
sent, what is waiting, what was dropped and the last error.

## Metrics

| Metric                                                                                                                                               | Type      | Labels                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------- |
| `app_http_requests_total`                                                                                                                            | counter   | `route` (pattern, never ids), `method`, `status`                                   |
| `app_http_request_duration_seconds`                                                                                                                  | histogram | `route`, `method`                                                                  |
| `app_ingest_batches_total`                                                                                                                           | counter   | `endpoint` (`browser`, `server`), `result` (`stored`, `duplicate`, `empty`, `bot`) |
| `app_ingest_events_total`                                                                                                                            | counter   | `project`, `type`                                                                  |
| `app_sessions_total`, `app_pageviews_total`                                                                                                          | counter   | `project`                                                                          |
| `app_errors_total`, `app_failed_requests_total`                                                                                                      | counter   | `project`, `source` (`browser`, `server`)                                          |
| `app_frustration_clicks_total`                                                                                                                       | counter   | `project`, `kind` (`rage`, `dead`)                                                 |
| `app_logs_total`                                                                                                                                     | counter   | `project`, `source`, `level`                                                       |
| `app_alerts_sent_total`                                                                                                                              | counter   | `channel`, `result`                                                                |
| `app_mcp_tool_calls_total`                                                                                                                           | counter   | `tool`, `result`                                                                   |
| `app_otlp_exports_total`, `app_otlp_dropped_total`                                                                                                   | counter   | `signal`, `result`                                                                 |
| `app_db_size_bytes`, `app_replay_storage_bytes`, `app_projects`                                                                                      | gauge     | none                                                                               |
| `process_resident_memory_bytes`, `nodejs_heap_used_bytes`, `process_cpu_seconds_total`, `process_uptime_seconds`, `nodejs_eventloop_lag_p99_seconds` | process   | none                                                                               |

Labels never hold user, session or visitor ids, so the number of series stays small. Each metric is capped at 2,000
series; anything past that is counted under `overflow="true"`.

## Grafana Cloud

1. In your Grafana Cloud stack, open **Connections → OpenTelemetry (OTLP)** and note the endpoint, the instance id
   and a token with write access.
2. Set:

   ```sh
   OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-<region>.grafana.net/otlp
   OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20<base64 of instanceId:token>
   OTLP_SIGNALS=logs,metrics
   ```

3. Import `grafana/dashboards/replay.json`. Pushed metrics may carry a `job` label of `replay` instead of the scrape
   job; adjust the `job="replay"` filters if your panels stay empty.

## Any other OpenTelemetry backend

Point `OTEL_EXPORTER_OTLP_ENDPOINT` at an OpenTelemetry Collector, Grafana Alloy, or a vendor's OTLP/HTTP endpoint
(JSON encoding). Put the vendor's API key header in `OTEL_EXPORTER_OTLP_HEADERS`.

## Loki without Alloy

Any shipper that reads Docker logs works (Promtail, Fluent Bit, Vector). Each line is JSON:

```json
{
  "level": "info",
  "time": "2026-12-08T10:00:00.000Z",
  "service": "replay",
  "version": "0.1.0",
  "method": "POST",
  "route": "/v1/e",
  "path": "/v1/e",
  "status": 202,
  "ms": 3,
  "trace_id": "0af7651916cd43dd8448eb211c80319c",
  "span_id": "b7ad6b7169203331",
  "msg": "request"
}
```

Useful LogQL:

```logql
{container="replay"} | json | status >= 500
{container="replay"} | json | trace_id="0af7651916cd43dd8448eb211c80319c"
```

Successful `/metrics` and `/health` requests are logged at debug level, so scrapers and probes do not flood Loki.
