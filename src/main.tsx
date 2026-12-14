import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/tokens/tokens.css';
import './ui/tokens/base.css';
import { registerOfflineServiceWorker } from './app/pwa.ts';
import { App } from './ui/App.tsx';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Elemento #root não encontrado no index.html.');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerOfflineServiceWorker();
