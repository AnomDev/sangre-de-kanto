import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ExitHint } from './components/ExitHint.tsx';
import { installAndroidBack } from './navigation/index.ts';
import './index.css';
import './theme.css';

installAndroidBack();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <ExitHint />
  </StrictMode>,
);
