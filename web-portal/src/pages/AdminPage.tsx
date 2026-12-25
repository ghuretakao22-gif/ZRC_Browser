import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Power,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';

interface AdminState {
  appEnabled: boolean;
  lockMessage: string;
  minVersion: string;
  notice: string;
  requireAccessKey: boolean;
  accessKeys: string[];
  updatedAt?: string;
}

interface AdminPageProps {
  onBack: () => void;
}

export function AdminPage({ onBack }: AdminPageProps) {
  const [password, setPassword] = useState('');
  const [authed, setAuthed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshingIntel, setRefreshingIntel] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [state, setState] = useState<AdminState>({
    appEnabled: true,
    lockMessage: 'Service temporarily paused by administrator.',
    minVersion: '1.7.0',
    notice: '',
    requireAccessKey: false,
    accessKeys: [],
  });
  const [intelInfo, setIntelInfo] = useState<{
    dailyBuildId: string | null;
    chromeVersion: string | null;
    templateCount: number;
  } | null>(null);
  const [newKeyInput, setNewKeyInput] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/state', {
        headers: { 'x-admin-password': password },
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: 'err', text: data.error || 'Authentication failed' });
        return;
      }
      setState(data.state);
      setIntelInfo(data.dailyIntel || null);
      setAuthed(true);
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Request failed' });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (override?: Partial<AdminState>) => {
    const next = { ...state, ...override };
    setState(next);
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-password': password,
        },
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: 'err', text: data.error || 'Failed to save changes' });
        return;
      }
      setState(data.state);
      setMsg({ type: 'ok', text: 'Remote control state saved & live across all apps.' });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Network error' });
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerIntel = async () => {
    setRefreshingIntel(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/refresh-intel', {
        method: 'POST',
        headers: { 'x-admin-password': password },
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: 'err', text: data.error || 'Failed to trigger daily intel refresh' });
        return;
      }
      setMsg({ type: 'ok', text: data.message || 'Triggered Daily Intelligence workflow.' });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Trigger error' });
    } finally {
      setRefreshingIntel(false);
    }
  };

  const addAccessKey = () => {
    const cleaned = newKeyInput.trim();
    if (!cleaned || state.accessKeys.includes(cleaned)) return;
    setState((prev) => ({ ...prev, accessKeys: [...prev.accessKeys, cleaned] }));
    setNewKeyInput('');
  };

  const removeAccessKey = (key: string) => {
    setState((prev) => ({ ...prev, accessKeys: prev.accessKeys.filter((k) => k !== key) }));
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-[#F5F6F8] px-4 py-6 sm:py-10">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 text-xs font-medium text-[#CBD5E1]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to coremail.shop
          </button>
          <span className="text-xs font-bold uppercase tracking-wider text-[#F6DF92]">
            ZRC Browser Remote Control
          </span>
        </div>

        {msg && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center gap-2 ${
              msg.type === 'ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/40 bg-red-500/10 text-red-300'
            }`}
          >
            {msg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
            <span>{msg.text}</span>
          </div>
        )}

        {!authed ? (
          <form onSubmit={handleLogin} className="gold-glass rounded-2xl border border-white/12 p-6 max-w-md mx-auto space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#F6DF92]">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h1 className="text-sm font-bold">Owner Admin Login</h1>
                <p className="text-[11px] text-[#94A3B8]">Authenticated via ADMIN_PASSWORD on Vercel</p>
              </div>
            </div>
            <input
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter admin password..."
              className="w-full rounded-lg border border-white/15 bg-[#0E1118] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-gradient-to-r from-[#E5C158] to-[#C5932C] text-[#090B10] font-bold text-xs disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : 'Sign In to Control Panel'}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <section className="gold-glass rounded-2xl border border-white/12 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <Power className="w-4 h-4 text-[#F6DF92]" />
                    Global App Kill-Switch
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Instantly lock or enable every installed ZRC Browser desktop copy.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave({ appEnabled: !state.appEnabled })}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                    state.appEnabled
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-red-600 hover:bg-red-500 text-white'
                  }`}
                >
                  {state.appEnabled ? 'APP ENABLED (Click to Pause)' : 'APP PAUSED (Click to Enable)'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">Lock / Maintenance Message</label>
                  <input
                    value={state.lockMessage}
                    onChange={(e) => setState((prev) => ({ ...prev, lockMessage: e.target.value }))}
                    className="w-full rounded-lg border border-white/15 bg-[#0E1118] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">Minimum Required Version (Force Update)</label>
                  <input
                    value={state.minVersion}
                    onChange={(e) => setState((prev) => ({ ...prev, minVersion: e.target.value }))}
                    placeholder="1.7.0"
                    className="w-full rounded-lg border border-white/15 bg-[#0E1118] px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-[#CBD5E1] mb-1">Live Global Notice Banner (Optional)</label>
                <input
                  value={state.notice}
                  onChange={(e) => setState((prev) => ({ ...prev, notice: e.target.value }))}
                  placeholder="Leave empty to hide banner inside desktop app..."
                  className="w-full rounded-lg border border-white/15 bg-[#0E1118] px-3 py-2"
                />
              </div>
            </section>

            <section className="gold-glass rounded-2xl border border-white/12 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#F6DF92]" />
                    Per-Key Access Gate
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Require an access key to unlock ZRC Browser, and add or revoke individual user keys anytime.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.requireAccessKey}
                    onChange={(e) => setState((prev) => ({ ...prev, requireAccessKey: e.target.checked }))}
                    className="accent-[#D4AF37]"
                  />
                  Require Access Key
                </label>
              </div>

              <div className="flex gap-2 text-xs">
                <input
                  value={newKeyInput}
                  onChange={(e) => setNewKeyInput(e.target.value)}
                  placeholder="Add new access key (e.g. ZRC-USER-001)..."
                  className="flex-1 rounded-lg border border-white/15 bg-[#0E1118] px-3 py-2 font-mono"
                />
                <button
                  type="button"
                  onClick={addAccessKey}
                  className="px-3.5 py-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#F6DF92] font-semibold"
                >
                  Add Key
                </button>
              </div>

              {state.accessKeys.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {state.accessKeys.map((k) => (
                    <span
                      key={k}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/12 bg-white/5 text-xs font-mono"
                    >
                      {k}
                      <button
                        type="button"
                        onClick={() => removeAccessKey(k)}
                        aria-label={`Revoke ${k}`}
                        className="text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section className="gold-glass rounded-2xl border border-white/12 p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-bold text-[#F5F6F8]">Live Daily Fingerprint Intel</div>
                <div className="text-[#94A3B8] mt-0.5">
                  Build: <span className="font-mono text-[#F6DF92]">{intelInfo?.dailyBuildId ?? '—'}</span> · Chrome{' '}
                  <span className="font-mono">{intelInfo?.chromeVersion ?? '—'}</span> ·{' '}
                  {intelInfo?.templateCount ?? 0} templates
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={refreshingIntel}
                  onClick={() => void handleTriggerIntel()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingIntel ? 'animate-spin' : ''}`} />
                  Trigger Daily Refresh
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-[#E5C158] to-[#C5932C] text-[#090B10] text-xs font-bold disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Control Settings'}
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
