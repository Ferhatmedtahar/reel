import { IconBrandChrome, IconBrandUbuntu, IconDeviceMobile, IconWorld } from '@tabler/icons-react';
import { describe, expect, it } from 'vite-plus/test';
import { browserIcon, clientLabel, deviceIcon, systemIcon } from './client-icons.tsx';

describe('client icons', () => {
  it('picks an icon per browser, system and device, and a neutral one for the unknown', () => {
    expect(browserIcon('Chrome')).toBe(IconBrandChrome);
    expect(systemIcon('Linux')).toBe(IconBrandUbuntu);
    expect(deviceIcon('mobile')).toBe(IconDeviceMobile);
    expect(browserIcon('Other')).toBe(IconWorld);
    expect(systemIcon(null)).toBe(IconWorld);
  });
  it('words the client for hover and screen readers', () => {
    expect(clientLabel({ browser: 'Chrome', os: 'Linux', device: 'desktop' })).toBe(
      'Chrome on Linux, desktop',
    );
    expect(clientLabel({ browser: null, os: null, device: null })).toBe('Unknown device');
  });
});
