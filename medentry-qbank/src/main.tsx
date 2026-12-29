import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
import './styles/practice.css';
import './styles/questions.css';
import './styles/review.css';
import './styles/mocks.css';
import './styles/sidebar-pages.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* URL-controlled form inputs must commit during the input event. */}
    <BrowserRouter useTransitions={false} basename={import.meta.env.BASE_URL === '/' ? undefined : import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
