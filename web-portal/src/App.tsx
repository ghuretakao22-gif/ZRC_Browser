import { useEffect, useState } from 'react';
import { LandingPage } from './pages/LandingPage';
import { AdminPage } from './pages/AdminPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { TermsPage } from './pages/TermsPage';

export interface PublicStatusPayload {
  appEnabled: boolean;
  lockMessage: string;
  minVersion: string;
  notice: string;
  requireAccessKey: boolean;
  latestVersion: string;
  releaseDate: string;
  fileSizeWin: number;
  fileSha256Win?: string;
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

type AppRoute = 'home' | 'admin' | 'privacy' | 'terms';

function resolveRoute(pathname: string): AppRoute {
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/privacy')) return 'privacy';
  if (pathname.startsWith('/terms')) return 'terms';
  return 'home';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location.pathname));
  const [status, setStatus] = useState<PublicStatusPayload | null>(null);

  useEffect(() => {
    const onPop = () => {
      setRoute(resolveRoute(window.location.pathname));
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

  const navigate = (to: AppRoute) => {
    const target = to === 'home' ? '/' : `/${to}`;
    if (window.location.pathname !== target) {
      window.history.pushState({}, '', target);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setRoute(to);
  };

  if (route === 'admin') {
    return <AdminPage onBack={() => navigate('home')} />;
  }
  if (route === 'privacy') {
    return <PrivacyPage onBack={() => navigate('home')} />;
  }
  if (route === 'terms') {
    return <TermsPage onBack={() => navigate('home')} />;
  }
  return <LandingPage status={status} onNavigate={navigate} />;
}
