import { useEffect, useState } from 'react';
import { LandingPage } from './pages/LandingPage';
import { AdminPage } from './pages/AdminPage';

export interface PublicStatusPayload {
  appEnabled: boolean;
  lockMessage: string;
  minVersion: string;
  notice: string;
  requireAccessKey: boolean;
  latestVersion: string;
  releaseDate: string;
  fileSizeWin: number;
  downloadUrlWin: string;
  downloadUrlMac: string | null;
  releaseReady: boolean;
  dailyIntelUrl: string;
  dailyIntel: {
    dailyBuildId: string | null;
    generatedAtUtc: string | null;
    chromeVersion: string | null;
    templateCount: number;
  } | null;
}

export default function App() {
  const [route, setRoute] = useState<'home' | 'admin'>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'home'
  );
  const [status, setStatus] = useState<PublicStatusPayload | null>(null);

  useEffect(() => {
    const onPop = () => {
      setRoute(window.location.pathname.startsWith('/admin') ? 'admin' : 'home');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    fetch('/api/status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setStatus(data);
      })
      .catch(() => {});
  }, []);

  const navigate = (to: 'home' | 'admin') => {
    const target = to === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== target) {
      window.history.pushState({}, '', target);
    }
    setRoute(to);
  };

  if (route === 'admin') {
    return <AdminPage onBack={() => navigate('home')} />;
  }
  return <LandingPage status={status} onOpenAdmin={() => navigate('admin')} />;
}
