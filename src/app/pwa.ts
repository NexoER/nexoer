export interface ServiceWorkerEnvironment {
  readonly isProd: boolean;
  readonly protocol: string;
  readonly hasServiceWorker: boolean;
  readonly isSecureContext?: boolean;
}

/**
 * Decide se o Service Worker offline deve ser registrado: apenas em produção
 * (evitando interferir no HMR do Vite em desenvolvimento), em contexto seguro
 * e em protocolos HTTP/HTTPS.
 */
export function canRegisterServiceWorker(env: ServiceWorkerEnvironment): boolean {
  if (!env.isProd) return false;
  if (!env.hasServiceWorker) return false;
  if (env.isSecureContext === false) return false;
  return env.protocol === 'https:' || env.protocol === 'http:';
}

/**
 * Registra o Service Worker offline com escopo relativo `./` (compatível com o
 * subcaminho `/nexoer/` no GitHub Pages) de forma resiliente a iframes restritos.
 */
export function registerOfflineServiceWorker(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;

  const allowed = canRegisterServiceWorker({
    isProd: Boolean(import.meta.env?.PROD),
    protocol: window.location.protocol,
    hasServiceWorker: 'serviceWorker' in navigator,
    isSecureContext: window.isSecureContext,
  });
  if (!allowed) return;

  const register = () => {
    try {
      void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        // Silencioso em iframes restritos ou navegadores com SW bloqueado
      });
    } catch {
      // Silencioso em ambientes que lançam SecurityError síncrono
    }
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
