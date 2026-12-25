import { describe, expect, it } from 'vitest';
import pkgRaw from '../../package.json?raw';
import readmeRaw from '../../README.md?raw';
import swRaw from '../../public/sw.js?raw';
import appRaw from '../ui/App.tsx?raw';
import { canRegisterServiceWorker } from './pwa.ts';

describe('pwa', () => {
  it('permite registro de Service Worker apenas em produção sobre HTTP/HTTPS com suporte do navegador', () => {
    expect(
      canRegisterServiceWorker({ isProd: true, protocol: 'https:', hasServiceWorker: true }),
    ).toBe(true);
    expect(
      canRegisterServiceWorker({ isProd: true, protocol: 'http:', hasServiceWorker: true }),
    ).toBe(true);
    expect(
      canRegisterServiceWorker({ isProd: false, protocol: 'http:', hasServiceWorker: true }),
    ).toBe(false);
    expect(
      canRegisterServiceWorker({ isProd: true, protocol: 'file:', hasServiceWorker: true }),
    ).toBe(false);
    expect(
      canRegisterServiceWorker({ isProd: true, protocol: 'https:', hasServiceWorker: false }),
    ).toBe(false);
    expect(
      canRegisterServiceWorker({
        isProd: true,
        protocol: 'http:',
        hasServiceWorker: true,
        isSecureContext: false,
      }),
    ).toBe(false);
  });

  it('mantém versão sincronizada entre package.json, public/sw.js (CACHE_NAME), App.tsx e README.md', () => {
    const pkg = JSON.parse(pkgRaw) as { version?: string };
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(swRaw).toContain(`\${CACHE_PREFIX}v${pkg.version}`);
    expect(appRaw).toContain(`>v${pkg.version}<`);
    expect(readmeRaw).toContain(`\`v${pkg.version}\``);
  });
});
