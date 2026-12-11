import { createServer } from 'node:http';
import { describe, expect, it } from 'vite-plus/test';
import { tuneHttpServer } from './http-server.ts';

describe('tuneHttpServer', () => {
  it('keeps idle connections longer than a load balancer does, headers timeout above it', () => {
    const server = createServer();
    tuneHttpServer(server);
    expect(server.keepAliveTimeout).toBeGreaterThan(60_000); // AWS ALB idle timeout
    expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
  });
});
