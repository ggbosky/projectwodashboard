import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/inter-tight';
import './index.css';
import App from './App';

// Ochrana proti clickjackingu: v cizím <iframe> se aplikace nespustí.
if (window.top !== window.self) {
  document.body.textContent = 'Project Two CRM nelze otevřít uvnitř jiné stránky.';
} else {
  createRoot(document.getElementById('root')).render(<App />);
}

// Instalovatelná aplikace (Chrome / Edge → „Nainstalovat“). Výzvu si schováme pro tlačítko na přihlášení.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__installPrompt = e;
  window.dispatchEvent(new Event('installable'));
});
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}
