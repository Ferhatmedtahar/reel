# Disk diagnostic, 2026-12-10

Same load each time: 500 visitors at once, 100 s, no network delay (`NETWORK=lan`), app limited to 2 CPU / 2 GB.
Host CPU: AMD Ryzen 5 5600G. Disk: a non-rotational SSD (ext4) that was also running other workloads.

| `/data`                                | Events p50 | Events p95 | Dashboard p95 | Throttled (429) |
| -------------------------------------- | ---------: | ---------: | ------------: | --------------: |
| on disk (default)                      |     201 ms |     686 ms |        783 ms |           3,430 |
| recordings in RAM, database on disk    |        n/a |     578 ms |        624 ms |           1,983 |
| everything in RAM                      |     4.5 ms |     9.2 ms |        9.1 ms |               0 |
| on disk, WAL checkpoints off           |        n/a |      41 ms |         51 ms |               0 |
| on disk, checkpoint every 20,000 pages |       8 ms |   1,818 ms |      1,793 ms |           1,753 |

## What it shows

- Capacity on a small box is set by the disk, not the CPU. CPU stayed under 50% of one core while latency rose, a
  1-CPU box performed like a 2-CPU box, and moving `/data` to RAM removed the problem.
- The recording files are not the cause. SQLite is.
- Each 500-visitor second writes about 20 MB to SQLite's write-ahead log (every batch dirties dozens of 4 kB
  pages across the events table and its indexes). SQLite checkpoints that log on the request thread, with an fsync,
  so the event loop stalls. Checkpointing less often (20,000 pages) trades many short stalls for a few 2 s ones.
- The fix has to be structural: write fewer pages per batch (group several batches into one transaction) or run
  SQLite on its own thread so a stall never blocks requests. Not done here.

Reproduce: `REEL_DATA_TMPFS=1 NETWORK=lan STEPS=0:20,500:100 ./docker/stress/stress.sh all`
(`REEL_DATA_TMPFS=replay` puts only the recordings in RAM).
