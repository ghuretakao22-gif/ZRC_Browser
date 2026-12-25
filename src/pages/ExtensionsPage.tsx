import { useState } from 'react';
import { CheckSquare, FolderPlus, Puzzle, Trash2 } from 'lucide-react';
import { ExtensionView, ProfileView } from '../../electron/shared/types';

interface ExtensionsPageProps {
  extensions: ExtensionView[];
  profiles: ProfileView[];
  onAddExtension: () => Promise<void>;
  onToggleExtension: (id: string, enabled: boolean) => Promise<void>;
  onDeleteExtension: (id: string) => Promise<void>;
  onAssignToProfiles: (extensionId: string, profileIds: string[]) => Promise<void>;
}

export function ExtensionsPage({
  extensions,
  profiles,
  onAddExtension,
  onToggleExtension,
  onDeleteExtension,
  onAssignToProfiles,
}: ExtensionsPageProps) {
  const [selectedProfileIds, setSelectedProfileIds] = useState<Set<string>>(new Set());

  const toggleProfile = (id: string) => {
    setSelectedProfileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Extension Manager</h2>
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            Load unpacked Chrome extensions (manifest.json) into selected or all browser profiles
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onAddExtension()}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 text-xs font-semibold"
        >
          <FolderPlus className="w-4 h-4" />
          Add Unpacked Extension
        </button>
      </div>

      {profiles.length > 0 && (
        <section className="rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold">
              Target Profiles for Assignment ({selectedProfileIds.size} selected)
            </span>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSelectedProfileIds(new Set(profiles.map((p) => p.id)))}
                className="text-[#9A6E14] dark:text-[#E5C158] hover:underline font-medium"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setSelectedProfileIds(new Set())}
                className="text-[#6B7280] hover:underline"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto">
            {profiles.map((p) => (
              <label
                key={p.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
                  selectedProfileIds.has(p.id)
                    ? 'border-[#C5932C] bg-[#FBF7EC] dark:bg-[#C5932C]/20 text-[#9A6E14] dark:text-[#E5C158]'
                    : 'border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selectedProfileIds.has(p.id)}
                  onChange={() => toggleProfile(p.id)}
                  className="accent-[#C5932C]"
                />
                <span>{p.name}</span>
              </label>
            ))}
          </div>
        </section>
      )}

      {extensions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] p-12 text-center text-xs text-[#6B7280]">
          No user extensions loaded yet. Click <strong>Add Unpacked Extension</strong> and select a folder containing{' '}
          <code>manifest.json</code>.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {extensions.map((ext) => (
            <div
              key={ext.id}
              className="rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                {ext.iconDataUrl ? (
                  <img src={ext.iconDataUrl} alt="" className="w-10 h-10 rounded-md object-contain bg-[#F7F8FA] dark:bg-white/6 p-1" />
                ) : (
                  <div className="w-10 h-10 rounded-md bg-[#FBF7EC] dark:bg-[#C5932C]/20 flex items-center justify-center text-[#9A6E14] dark:text-[#E5C158] shrink-0">
                    <Puzzle className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold truncate">{ext.name}</h3>
                    <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[#F7F8FA] dark:bg-white/6">
                      v{ext.version}
                    </span>
                  </div>
                  {ext.description && (
                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-1 line-clamp-2">
                      {ext.description}
                    </p>
                  )}
                  <div className="text-[11px] font-mono text-[#6B7280] truncate mt-1.5" title={ext.path}>
                    {ext.path}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ext.enabled}
                    onChange={(e) => void onToggleExtension(ext.id, e.target.checked)}
                    className="accent-[#C5932C]"
                  />
                  <span className={ext.enabled ? 'text-[#15803D] dark:text-[#4ADE80] font-semibold' : 'text-[#6B7280]'}>
                    {ext.enabled ? 'Enabled' : 'Disabled'}
                  </span>
                  <span className="text-[#6B7280]">({ext.assignedProfileIds.length} profiles)</span>
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={selectedProfileIds.size === 0}
                    onClick={() => void onAssignToProfiles(ext.id, Array.from(selectedProfileIds))}
                    className="px-2.5 py-1 rounded border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] hover:bg-[#F7F8FA] dark:hover:bg-white/8 disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <CheckSquare className="w-3 h-3" />
                    Assign Selected
                  </button>
                  <button
                    type="button"
                    disabled={profiles.length === 0}
                    onClick={() =>
                      void onAssignToProfiles(
                        ext.id,
                        profiles.map((p) => p.id)
                      )
                    }
                    className="px-2.5 py-1 rounded bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 font-medium"
                  >
                    Install to All
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteExtension(ext.id)}
                    title="Remove extension"
                    className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-500/20 text-[#B91C1C]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
