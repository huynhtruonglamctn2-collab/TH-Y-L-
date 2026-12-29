import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initPWAInstallListener } from './hooks/usePWAInstall';
import './index.css';

initPWAInstallListener();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const swUrl =
      import.meta.env.BASE_URL === '/' ? '/sw.js' : `${import.meta.env.BASE_URL}sw.js`;
    navigator.serviceWorker
      .register(swUrl, { updateViaCache: 'none' })
      .catch(() => {
        // Service worker registration skipped if blocked in iframe/dev context
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
