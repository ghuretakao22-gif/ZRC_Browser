import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { FloatingSyncBar } from './components/FloatingSyncBar';
import './index.css';

const isSyncBar = window.location.hash === '#/sync-bar' || window.location.hash === '#sync-bar';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isSyncBar ? <FloatingSyncBar /> : <App />}
  </React.StrictMode>
);
