import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { UserRole, UserRoleDoc } from '../types';
import { createManagedAuthAccount } from '../lib/firebase';
import { assignUserRole, deleteUserRole, listUserRoles } from '../lib/firestoreService';
import { InlineSmartSpinner } from './SmartLoader';

interface UserRolesModalProps {
  open: boolean;
  adminUid: string;
  onClose: () => void;
  onToast: (message: string, type: 'success' | 'error') => void;
}

const PROVIDERS_URL =
  'https://console.firebase.google.com/project/gen-lang-client-0961011473/authentication/providers';

export function UserRolesModal({ open, adminUid, onClose, onToast }: UserRolesModalProps) {
  const [tab, setTab] = useState<'create' | 'link'>('create');
  const [roles, setRoles] = useState<UserRoleDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [needsProviderEnable, setNeedsProviderEnable] = useState(false);

  // Create account form
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('viewer');

  // Link existing UID form
  const [targetUid, setTargetUid] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkRole, setLinkRole] = useState<UserRole>('viewer');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listUserRoles();
      setRoles(list);
    } catch {
      onToast('Could not load role assignments.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    if (open) {
      setFormError('');
      setNeedsProviderEnable(false);
      void load();
    }
  }, [open, load]);

  if (!open) return null;

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setNeedsProviderEnable(false);

    const cleanUser = newUsername.trim().toLowerCase();
    if (!cleanUser || !/^[a-z0-9._@-]{3,64}$/.test(cleanUser)) {
      setFormError('Username must be 3–64 characters using letters, numbers, dots, underscores, or hyphens.');
      return;
    }
    if (newPassword.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      const created = await createManagedAuthAccount(cleanUser, newPassword);
      await assignUserRole({
        adminUid,
        targetUid: created.uid,
        username: created.normalizedUsername,
        label: newLabel.trim() || (newRole === 'admin' ? 'Campus Admin' : 'Read-Only Viewer'),
        role: newRole,
      });
      setNewUsername('');
      setNewPassword('');
      setNewLabel('');
      setNewRole('viewer');
      await load();
      onToast(
        `Created ${newRole === 'admin' ? 'Admin' : 'View-Only'} account "${created.normalizedUsername}" in database.`,
        'success'
      );
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/operation-not-allowed') {
        setNeedsProviderEnable(true);
        setFormError('Enable Email/Password sign-in once in Firebase Console, then retry.');
      } else if (code === 'auth/email-already-in-use') {
        setFormError('That username already exists. Choose a different username or link its UID.');
      } else if (code === 'auth/weak-password') {
        setFormError('Password must be at least 6 characters.');
      } else if (code === 'auth/invalid-email') {
        setFormError('Please enter a valid username or email address.');
      } else {
        setFormError('Failed to create user account. Please try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleLinkUid = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setNeedsProviderEnable(false);

    const cleanUid = targetUid.trim();
    if (!cleanUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) {
      setFormError('Please enter a valid Firebase Auth User UID.');
      return;
    }
    setSaving(true);
    try {
      await assignUserRole({
        adminUid,
        targetUid: cleanUid,
        label: linkLabel.trim() || (linkRole === 'admin' ? 'Campus Admin' : 'Read-Only Viewer'),
        role: linkRole,
      });
      setTargetUid('');
      setLinkLabel('');
      setLinkRole('viewer');
      await load();
      onToast(`Assigned ${linkRole === 'admin' ? 'Admin' : 'Viewer'} access.`, 'success');
    } catch {
      setFormError('Failed to save role assignment.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRole = async (entry: UserRoleDoc) => {
    const nextRole: UserRole = entry.role === 'admin' ? 'viewer' : 'admin';
    setUpdatingUid(entry.uid);
    try {
      await assignUserRole({
        adminUid,
        targetUid: entry.uid,
        username: entry.username,
        label: entry.label,
        role: nextRole,
      });
      await load();
      onToast(
        `Updated "${entry.label}" to ${nextRole === 'admin' ? 'Admin' : 'View Only'}.`,
        'success'
      );
    } catch {
      onToast('Failed to update role.', 'error');
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleRemove = async (entry: UserRoleDoc) => {
    setUpdatingUid(entry.uid);
    try {
      await deleteUserRole(entry.uid);
      await load();
      onToast(`Removed database access for "${entry.label}".`, 'success');
    } catch {
      onToast('Failed to remove role.', 'error');
    } finally {
      setUpdatingUid(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#1e3a5f]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Access &amp; Users</h2>
              <p className="text-xs text-slate-500">
                Create and manage Admin or View-Only accounts stored in Firebase
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
          {/* Tabs */}
          <div className="flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setFormError('');
                setNeedsProviderEnable(false);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                tab === 'create' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Create User Account
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('link');
                setFormError('');
                setNeedsProviderEnable(false);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                tab === 'link' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              Link Existing UID
            </button>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
              {needsProviderEnable && (
                <a
                  href={PROVIDERS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#1e3a5f] hover:underline pl-6"
                >
                  Open Firebase Sign-in Method settings
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {tab === 'create' ? (
            <form
              onSubmit={handleCreateAccount}
              className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4"
              autoComplete="off"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="Enter new username"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Password (min 6 chars)
                  </label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Set account password"
                      className="w-full pl-3 pr-9 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      required
                      minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((p) => !p)}
                      className="p-1 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2"
                      tabIndex={-1}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                    >
                      {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Display Label
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="e.g., Campus Coordinator"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Access Level
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="viewer">Viewer (Read-Only)</option>
                    <option value="admin">Admin (Full Access)</option>
                  </select>
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Passwords are secured directly by Firebase Authentication and never saved in Firestore tables.
              </p>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] disabled:opacity-60"
                >
                  {saving ? <InlineSmartSpinner size="xs" label="Creating account..." /> : 'Create Account'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLinkUid} className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Firebase Auth User UID
                </label>
                <input
                  type="text"
                  value={targetUid}
                  onChange={(e) => setTargetUid(e.target.value)}
                  placeholder="Paste UID from Firebase Authentication"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                  required
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Display Label
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    placeholder="e.g., Campus Coordinator"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Access Level
                  </label>
                  <select
                    value={linkRole}
                    onChange={(e) => setLinkRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="viewer">Viewer (Read-Only)</option>
                    <option value="admin">Admin (Full Access)</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4b] disabled:opacity-60"
                >
                  {saving ? <InlineSmartSpinner size="xs" label="Saving..." /> : 'Save Role'}
                </button>
              </div>
            </form>
          )}

          {/* Stored Database Roles */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-800">Active Database Users ({roles.length})</div>
            </div>
            {loading ? (
              <div className="py-6 flex justify-center text-xs text-slate-500">
                <InlineSmartSpinner size="sm" label="Loading database users..." />
              </div>
            ) : roles.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                No additional user accounts added yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {roles.map((r) => {
                  const busy = updatingUid === r.uid;
                  return (
                    <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-3 bg-white">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {r.label || 'Campus User'}
                          {r.username && (
                            <span className="ml-2 font-mono font-normal text-slate-500">
                              @{r.username}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">{r.uid}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleRole(r)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                            r.role === 'admin'
                              ? 'bg-sky-50 border-sky-200 text-[#1e3a5f] hover:bg-sky-100'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                          title="Click to switch between Admin and View Only"
                        >
                          {r.role === 'admin' ? 'Admin' : 'View Only'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRemove(r)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                          title="Revoke access"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
