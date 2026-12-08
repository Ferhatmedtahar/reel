export interface DemoConfig {
  key: string;
  host: string;
}

const STORAGE = 'demo.config';

/**
 * Where to send data. Open the demo once as `/?key=pk_...&host=http://localhost:3000`; it remembers
 * the values. The key is the public one from the dashboard's Projects page.
 */
export function loadConfig(): DemoConfig | null {
  const params = new URLSearchParams(location.search);
  const key = params.get('key');
  if (key) {
    const config = { key, host: params.get('host') ?? 'http://localhost:3000' };
    localStorage.setItem(STORAGE, JSON.stringify(config));
    history.replaceState(null, '', location.pathname);
    return config;
  }
  try {
    return JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as DemoConfig | null;
  } catch {
    return null;
  }
}

export function saveConfig(config: DemoConfig): void {
  localStorage.setItem(STORAGE, JSON.stringify(config));
}
