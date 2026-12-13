import {
  IconBrandAndroid,
  IconBrandApple,
  IconBrandChrome,
  IconBrandEdge,
  IconBrandFirefox,
  IconBrandOpera,
  IconBrandSafari,
  IconBrandUbuntu,
  IconBrandWindows,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
  IconWorld,
  type Icon,
} from '@tabler/icons-react';

const BROWSERS: Record<string, Icon> = {
  Chrome: IconBrandChrome,
  Firefox: IconBrandFirefox,
  Safari: IconBrandSafari,
  Edge: IconBrandEdge,
  Opera: IconBrandOpera,
};
const SYSTEMS: Record<string, Icon> = {
  Windows: IconBrandWindows,
  macOS: IconBrandApple,
  iOS: IconBrandApple,
  Android: IconBrandAndroid,
  // Tabler has no Tux; Ubuntu is the closest recognizable Linux mark.
  Linux: IconBrandUbuntu,
};
const DEVICES: Record<string, Icon> = {
  desktop: IconDeviceDesktop,
  mobile: IconDeviceMobile,
  tablet: IconDeviceTablet,
};

export const browserIcon = (name: string | null): Icon => BROWSERS[name ?? ''] ?? IconWorld;
export const systemIcon = (name: string | null): Icon => SYSTEMS[name ?? ''] ?? IconWorld;
export const deviceIcon = (name: string | null): Icon => DEVICES[name ?? ''] ?? IconDeviceDesktop;

/** The text behind the icons, for hover and screen readers: "Chrome on Linux, desktop". */
export function clientLabel(c: {
  browser: string | null;
  os: string | null;
  device: string | null;
}): string {
  const on = [c.browser, c.os].filter(Boolean).join(' on ');
  return [on, c.device].filter(Boolean).join(', ') || 'Unknown device';
}

/** Browser, system and device as three small icons, like a session list in PostHog. */
export function ClientIcons(c: {
  browser: string | null;
  os: string | null;
  device: string | null;
}) {
  const parts: [Icon, string | null, string][] = [
    [browserIcon(c.browser), c.browser, 'Browser'],
    [systemIcon(c.os), c.os, 'System'],
    [deviceIcon(c.device), c.device, 'Device'],
  ];
  return (
    <span
      role="img"
      aria-label={clientLabel(c)}
      className="inline-flex shrink-0 items-center gap-1"
    >
      {parts.map(([Cmp, value, kind]) => (
        <span
          key={kind}
          title={`${kind}: ${value ?? 'unknown'}`}
          className="grid size-6 place-items-center rounded-md border border-line bg-sunken text-muted"
        >
          <Cmp size={14} stroke={1.75} aria-hidden="true" />
        </span>
      ))}
    </span>
  );
}
