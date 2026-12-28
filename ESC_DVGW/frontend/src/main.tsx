import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadLiveContent } from './content';
import './styles/index.css';

// Load the latest published content from ESC Content Studio before the first render.
loadLiveContent().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
