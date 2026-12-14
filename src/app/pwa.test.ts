import { describe, expect, it } from 'vitest';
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
});
