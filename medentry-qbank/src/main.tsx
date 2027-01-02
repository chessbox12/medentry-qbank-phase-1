import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
import './styles/practice.css';
import './styles/questions.css';
import './styles/review.css';
import './styles/mocks.css';
import './fullMock/mock.css';
import './styles/sidebar-pages.css';
import './styles/header-menus.css';
import { restoreTheme } from './theme';

// An offline copy has no web server to resolve deep links or route reloads.
const offline = import.meta.env.VITE_OFFLINE_PREVIEW === 'true';
const Router = offline ? HashRouter : BrowserRouter;

restoreTheme();
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* Preserve the directory slash for Home on subpath hosts. A slashless
        URL can render in memory but fail on reload or in a new tab. */}
    <Router useTransitions={false} basename={offline ? '/' : import.meta.env.BASE_URL}>
      <App />
    </Router>
  </React.StrictMode>,
);
