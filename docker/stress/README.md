# Stress test

Runs Reel in Docker with the limits of a small cloud instance, sends simulated visitors through a network
simulator, records CPU, memory and disk, writes a report, then removes everything it created.

```sh
./docker/stress/stress.sh all
```

Needs Docker with Compose v2 and Node 22 on the host (for the report). Takes about 8 minutes with the default steps.

## What runs

| Container                                       | Role                                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `reel-stress-replay`                            | The app, built from `docker/Dockerfile`, capped at 2 CPU and 2 GB (like an EC2 `t4g.small`) |
| `reel-stress-toxiproxy`                         | Adds latency, jitter and bandwidth limits between visitors and the app                      |
| `reel-stress-loadgen`                           | Simulated visitors (`run.mjs`) and an admin reading the dashboard                           |
| `reel-stress-prometheus`, `reel-stress-grafana` | Optional, `MONITORING=1`: watch the run live on http://localhost:3301                       |

Each visitor sends an event batch every 5 s, like the browser SDK. A share of sessions is recorded: the first
replay chunk is a full page snapshot (about 150 kB before gzip), then small chunks of mouse moves, scrolls and
mutations. Sessions last 1 to 4 minutes, then the visitor starts a new one. Each visitor has its own IP
(`X-Forwarded-For`, with `TRUST_PROXY=true` as behind a load balancer).

## Knobs

| Variable                | Default                              | Meaning                                                                                |
| ----------------------- | ------------------------------------ | -------------------------------------------------------------------------------------- |
| `STEPS`                 | `0:30,100:90,500:90,1000:90,2000:90` | `visitors:seconds` per step. The first step measures idle.                             |
| `NETWORK`               | `broadband`                          | `lan` (none), `broadband` (40 ms ± 10), `mobile` (300 ms ± 100, 1 MB/s per connection) |
| `PROJECTS`              | `5`                                  | Sites the visitors are spread over                                                     |
| `REPLAY_SHARE`          | `0.2`                                | Share of sessions recorded                                                             |
| `REEL_CPUS`, `REEL_MEM` | `2`, `2g`                            | Container limits. Try `1` and `512m` for the smallest box.                             |
| `MONITORING`            | `0`                                  | `1` adds Prometheus and Grafana                                                        |

```sh
NETWORK=mobile REEL_CPUS=1 REEL_MEM=512m ./docker/stress/stress.sh all
```

## Step by step

```sh
./docker/stress/stress.sh up     # app on http://localhost:3300, password stress-test-password
./docker/stress/stress.sh run    # load, samples, report; the stack stays up so you can look around
./docker/stress/stress.sh down   # remove it all
```

## Clean up

`down` (and `all`, always, even on failure or Ctrl-C) removes the `reel-stress` containers, volume, network, the
images it built or pulled, and the temp folder `.out`. Only `reports/` stays. `down --purge` also prunes Docker's
build cache; that cache is shared by every project on the machine.

Check nothing is left: `docker ps -a; docker volume ls; docker images | grep -E 'reel-stress|toxiproxy'`.

## Reading the report

`reports/<date>-<network>.md`: per step, ingest requests per second, p95 latency of event batches, replay chunks and
dashboard reads, CPU (100% = one core), memory, `/data` size, and the count of accepted (202), throttled (429) and
failed requests. 429s are expected past the per-site limit of 6,000 batches a minute (about 500 visitors on one
site); the SDKs retry them.
