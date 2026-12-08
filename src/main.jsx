import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { LanguageProvider } from './i18n/LanguageContext.jsx';
import { DynamicTranslationProvider } from './context/DynamicTranslationContext.jsx';
import './index.css';

// Recover cleanly from stale chunk/dynamic import errors after deployments (single reload guard)
function safeChunkReload() {
  try {
    const key = 'dokan_chunk_reloaded';
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.location.reload();
    }
  } catch {
    // ignore storage errors
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    safeChunkReload();
  });

  window.addEventListener('unhandledrejection', (event) => {
    const msg = String(event?.reason?.message || event?.reason || '');
    if (
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('ChunkLoadError')
    ) {
      safeChunkReload();
    }
  });
}

if (
  import.meta.env.PROD &&
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  window.isSecureContext
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Silent fail if service worker registration is blocked
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <DynamicTranslationProvider>
          <App />
        </DynamicTranslationProvider>
      </LanguageProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
