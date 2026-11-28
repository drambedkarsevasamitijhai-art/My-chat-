import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

window.addEventListener('error', (event) => {
  console.error('[VerveChat Runtime Error]', event.error || event.message);
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('[VerveChat Unhandled Promise Rejection]', event.reason);
});

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root mount element #root not found in index.html');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);
