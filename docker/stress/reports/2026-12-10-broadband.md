# Reel stress test, 2026-12-10

- Host CPU: AMD Ryzen 5 5600G with Radeon Graphics
- App limits: 2 CPU, 2g memory (docker `cpus` / `mem_limit`)
- Network: `broadband` (toxiproxy) · 5 sites · 20% of sessions recorded
- A visitor sends one event batch every 5 s (5-25 events), plus one replay chunk if recorded (first chunk is a
  full page snapshot, about 150 kB before gzip). An admin reads the dashboard every 500 ms during the load.

| Visitors at once | Ingest req/s | Events p95 | Replay p95 | Dashboard p95 | CPU avg / max | Memory max |       RSS |     /data | App lag p99 |  202 |  429 | Failed |
| ---------------: | -----------: | ---------: | ---------: | ------------: | ------------: | ---------: | --------: | --------: | ----------: | ---: | ---: | -----: |
|                0 |            0 |       0 ms |       0 ms |        5.5 ms |       1% / 1% |     65 MiB | 116.7 MiB |   0.6 MiB |       21 ms |    0 |    0 |      0 |
|              100 |         23.5 |   168.1 ms |    52.9 ms |       93.5 ms |     11% / 19% |    120 MiB | 169.4 MiB |  25.4 MiB |      131 ms | 2113 |    0 |      0 |
|              250 |         58.3 |   181.7 ms |   170.1 ms |      126.8 ms |     23% / 35% |    127 MiB | 174.3 MiB |  74.3 MiB |      153 ms | 5249 |    0 |      0 |
|              500 |        111.4 |   874.7 ms |   832.6 ms |      784.7 ms |     26% / 45% |    161 MiB |   190 MiB | 135.9 MiB |      223 ms | 6876 | 3134 |     20 |
|              750 |        107.1 |  2973.5 ms |  2656.6 ms |     3428.9 ms |     34% / 46% |    229 MiB | 219.1 MiB | 279.1 MiB |      422 ms | 8748 |  820 |     68 |
|             1000 |          156 |  5673.5 ms |    5299 ms |     4971.6 ms |     31% / 46% |    259 MiB | 271.6 MiB | 351.5 MiB |      430 ms | 6992 | 6459 |    591 |

CPU is a percentage of one core (200% = two cores busy). Latencies include the simulated network.
429 means the app asked the client to retry later (rate limit or load shedding); the real SDKs retry.

- 500 visitors, first error: `replay 404`
- 750 visitors, first error: `replay 404`
- 1000 visitors, first error: `replay 404`
