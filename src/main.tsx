import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { AppPreferencesProvider } from './lib/appPreferences.tsx';

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <AppPreferencesProvider>
    <App />
  </AppPreferencesProvider>
);
