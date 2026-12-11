/**
 * Idle keep-alive connections stay open 65 s (Node's default is 5 s).
 *
 * Browsers send a batch every 5 to 10 s. With a 5 s timeout most batches open a new connection, and with
 * many visitors that reconnect storm overflows the listen queue: dropped SYNs come back after 1, 3, 7, 15 s
 * (measured: p50 170 ms, p95 18 s at 1,000 visitors). Load balancers expect the same: AWS ALB keeps idle
 * connections 60 s, and a backend that closes first causes intermittent 502s. The headers timeout must be
 * longer than the keep-alive timeout, or Node can cut a request that arrives on a reused connection.
 */
export const KEEP_ALIVE_MS = 65_000;
export const HEADERS_TIMEOUT_MS = 66_000;

export function tuneHttpServer(server: { keepAliveTimeout: number; headersTimeout: number }): void {
  server.keepAliveTimeout = KEEP_ALIVE_MS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
}
