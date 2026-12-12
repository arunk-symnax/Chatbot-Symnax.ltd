import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Users,
  UserCheck,
  UserX,
  UserPlus,
  Trash2,
  AlertTriangle,
  RefreshCw
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAutoHideScrollbar } from '../hooks/useAutoHideScrollbar.js';

export default function AdminPanelPage({ addToast }) {
  const usersTableRef = useRef(null);
  useAutoHideScrollbar(usersTableRef);
  const { itUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newUser, setNewUser] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'agent'
  });
  const [userToDelete, setUserToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function loadUsers() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/settings/users');
      setUsers(res.users || []);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleAddUser(e) {
    e.preventDefault();
    setCreating(true);
    try {
      await apiRequest('/api/settings/users', {
        method: 'POST',
        body: JSON.stringify(newUser)
      });
      setNewUser({ fullName: '', email: '', password: '', role: 'agent' });
      addToast('IT user account created and stored in Supabase');
      loadUsers();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  }

  async function toggleUserActive(u) {
    try {
      await apiRequest(`/api/settings/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active })
      });
      addToast(
        `${u.full_name} is now ${u.is_active ? 'Deactivated' : 'Active'} in Supabase`
      );
      loadUsers();
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  async function changeUserRole(u, nextRole) {
    try {
      await apiRequest(`/api/settings/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole })
      });
      addToast(`Updated ${u.full_name}'s role to ${nextRole.toUpperCase()}`);
      loadUsers();
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  async function confirmDeleteUser() {
    if (!userToDelete) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/settings/users/${userToDelete.id}`, {
        method: 'DELETE'
      });
      addToast(`Deleted ${userToDelete.full_name} from Supabase`);
      setUserToDelete(null);
      loadUsers();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  }

  const activeCount = users.filter((u) => u.is_active).length;
  const inactiveCount = users.length - activeCount;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Symnax Analytics / Admin Panel
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5 flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-blue-600" />
            Admin Panel{' '}
            <span className="text-sm font-normal text-slate-400">• IT User Access Control</span>
          </h1>
        </div>
        <button
          type="button"
          onClick={loadUsers}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Users
        </button>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total IT Users
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {users.length}
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Accounts
            </div>
            <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
              {activeCount}
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Deactivated
            </div>
            <div className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1">
              {inactiveCount}
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 flex items-center justify-center">
            <UserX className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Users Table + Create IT User Form */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="font-semibold text-sm text-slate-900 dark:text-white">
              IT Staff &amp; Admins (Synced with Supabase)
            </span>
            <span className="text-xs text-slate-400">
              Click status pill to activate or deactivate
            </span>
          </div>

          <div
            ref={usersTableRef}
            className="dashboard-table-scroll overflow-x-auto overflow-y-auto scrollbar-auto-hide"
          >
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      Loading IT users...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No IT users found.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isSelf = u.id === itUser?.id || u.email === itUser?.email;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                          {u.full_name}
                          {isSelf && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-semibold">
                              You
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-500">{u.email}</td>
                        <td className="py-3 px-4">
                          {isSelf ? (
                            <span className="uppercase text-xs font-semibold">{u.role}</span>
                          ) : (
                            <select
                              value={u.role}
                              onChange={(e) => changeUserRole(u, e.target.value)}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold uppercase"
                            >
                              <option value="agent">Agent</option>
                              <option value="admin">Admin</option>
                            </select>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => toggleUserActive(u)}
                            title={
                              isSelf
                                ? 'Cannot deactivate your own Admin account'
                                : `Click to ${u.is_active ? 'deactivate' : 'activate'} ${u.full_name}`
                            }
                            className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors disabled:opacity-60 ${
                              u.is_active
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950 dark:text-emerald-300'
                                : 'bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-950/60 dark:text-red-300'
                            }`}
                          >
                            {u.is_active ? 'Active' : 'Deactivated'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => setUserToDelete(u)}
                            title={
                              isSelf
                                ? 'Cannot delete your own Admin account'
                                : `Delete ${u.full_name}`
                            }
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Create IT Staff Form */}
        <form
          onSubmit={handleAddUser}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3.5 h-fit shadow-sm"
        >
          <div className="font-semibold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
            <UserPlus className="w-4 h-4 text-blue-600" />
            Add IT User (Supabase Auth)
          </div>
          <p className="text-xs text-slate-500">
            Creates the login in Supabase Auth and stores the user&apos;s name, role, and active status in <code>it_users</code>.
          </p>
          <input
            required
            placeholder="Full Name (e.g. Damini)"
            value={newUser.fullName}
            onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
          <input
            required
            type="email"
            placeholder="IT Email"
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
          <input
            required
            minLength={8}
            type="password"
            placeholder="Password (min 8 chars)"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
          <select
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          >
            <option value="agent">IT Agent</option>
            <option value="admin">Admin</option>
          </select>
          <button
            type="submit"
            disabled={creating}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            {creating ? 'Creating...' : 'Create IT Account'}
          </button>
        </form>
      </div>

      {/* Delete IT User Confirmation Modal */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-100 dark:bg-red-950 text-red-600">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Delete IT User Account
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                  Are you sure you want to permanently delete{' '}
                  <strong>{userToDelete.full_name}</strong> ({userToDelete.email}) from{' '}
                  <strong>it_users</strong> and <strong>Supabase Auth</strong>?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteUser}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete IT User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
