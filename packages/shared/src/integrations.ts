/** How the OTLP push is doing. Secrets never leave the server: the endpoint is scheme and host only. */
export interface OtlpStatus {
  enabled: boolean;
  /** Scheme and host only: the path and headers may hold credentials. */
  endpoint: string | null;
  signals: string[];
  queued: number;
  sent: number;
  dropped: number;
  lastSuccessAt: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
}

/** What the Integrations page shows. Every setting here comes from environment variables. */
export interface IntegrationsStatus {
  version: string;
  serviceName: string;
  publicUrl: string;
  metrics: {
    /** False while METRICS_TOKEN is unset: `/metrics` answers 404. */
    enabled: boolean;
    url: string;
  };
  otlp: OtlpStatus;
  mcp: { enabled: boolean; url: string };
  logs: { format: 'json'; destination: 'stdout' };
  health: { url: string };
}
