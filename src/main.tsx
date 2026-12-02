import '@fontsource/roboto/latin-300.css';
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/latin-700.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';

const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialMode={prefersDark ? 'dark' : 'light'} />
  </StrictMode>,
);
