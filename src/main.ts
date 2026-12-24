import './styles.css';
import { startApp } from './app';

startApp();

// Register the offline shell in production builds so the app still opens without a network.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Offline shell is optional; the app works without it.
    });
  });
}
