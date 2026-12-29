import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import App from './App.tsx';
import './index.css';
import { registerSW } from 'virtual:pwa-register';
import {
  setSwOfflineReady,
  setSwNeedRefresh,
} from './offlineCache';

// Register PWA service worker cleanly (resource downloads & delta updates are handled by ResourceUpdateModal)
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    setSwNeedRefresh(updateSW);
  },
  onOfflineReady() {
    setSwOfflineReady();
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
