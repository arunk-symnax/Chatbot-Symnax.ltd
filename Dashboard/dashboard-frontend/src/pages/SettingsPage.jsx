import React, { useEffect, useState } from 'react';
import {
  Building2,
  Users,
  Plug,
  Palette,
  Phone,
  Mail,
  Globe,
  Clock,
  Pencil,
  Sun,
  Moon,
  Plus,
  RefreshCw,
  Send,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { apiRequest, CHATBOT_API_BASE, fetchServiceHealth } from '../lib/api.js';
import { useTheme } from '../context/ThemeContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

export default function SettingsPage({ addToast }) {
  const { theme, setTheme } = useTheme();
  const { itUser } = useAuth();
  const isAdmin = itUser?.role === 'admin';

  const [tab, setTab] = useState('organization');
  const [org, setOrg] = useState({
    company_name: 'Symnax Analytics',
    tagline: 'Intelligent Analytics & Enterprise IT Operations',
    corporate_address: 'Building No. 1, Tansen Marg, New Delhi, India',
    hq_address:
      '203, Level-2, Tower 4, Assotech Business Cresterra, Noida Sector-135, Uttar Pradesh, India - 201304',
    contact_phone: '+91 9971902001',
    website: 'www.symnax.com',
    support_email: 'c.us@symnax.com',
    working_hours: 'Mon to Sat, 9:30 AM to 6:30 PM IST',
    timezone: 'Asia/Kolkata'
  });
  const [editingOrg, setEditingOrg] = useState(false);

  const [users, setUsers] = useState([]);
  const [newUser, setNewUser] = useState({ fullName: '', email: '', password: '', role: 'agent' });

  const [categories, setCategories] = useState([]);
  const [newCat, setNewCat] = useState({ code: '', label: '' });

  const [health, setHealth] = useState({ dashboard: null, chatbot: null });
  const [pendingDeliveries, setPendingDeliveries] = useState([]);
  const [emailLogs, setEmailLogs] = useState([]);

  async function loadAll() {
    try {
      const [sRes, uRes, cRes, pRes, eRes, dH, cH] = await Promise.all([
        apiRequest('/api/settings'),
        apiRequest('/api/settings/users'),
        apiRequest('/api/settings/categories'),
        apiRequest('/api/settings/pending-deliveries'),
        apiRequest('/api/settings/email-logs'),
        fetchServiceHealth(API_BASE),
        fetchServiceHealth(CHATBOT_API_BASE)
      ]);
      if (sRes.settings) setOrg(sRes.settings);
      setUsers(uRes.users || []);
      setCategories(cRes.categories || []);
      setPendingDeliveries(pRes.deliveries || []);
      setEmailLogs(eRes.logs || []);
      setHealth({ dashboard: dH, chatbot: cH });
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveOrg(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(org)
      });
      setOrg(res.settings);
      setEditingOrg(false);
      addToast('Organization details updated & synced to Chatbot');
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  async function handleAddUser(e) {
    e.preventDefault();
    try {
      await apiRequest('/api/settings/users', {
        method: 'POST',
        body: JSON.stringify(newUser)
      });
      setNewUser({ fullName: '', email: '', password: '', role: 'agent' });
      addToast('IT staff account created in Supabase Auth');
      loadAll();
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  async function toggleUserActive(u) {
    try {
      await apiRequest(`/api/settings/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active })
      });
      addToast(`User ${u.is_active ? 'deactivated' : 'activated'}`);
      loadAll();
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  async function handleAddCategory(e) {
    e.preventDefault();
    try {
      await apiRequest('/api/settings/categories', {
        method: 'POST',
        body: JSON.stringify(newCat)
      });
      setNewCat({ code: '', label: '' });
      addToast('Issue category added');
      loadAll();
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  async function toggleCategory(c) {
    try {
      await apiRequest(`/api/settings/categories/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !c.is_active })
      });
      loadAll();
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  async function triggerChatbotFlush() {
    try {
      const res = await fetch(`${CHATBOT_API_BASE}/api/chat/flush-now`, { method: 'POST' });
      if (!res.ok) throw new Error('Chatbot backend unreachable');
      addToast('Chatbot flush & retry cycle executed');
      loadAll();
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  async function sendTestEmail() {
    try {
      const res = await apiRequest('/api/settings/test-email', { method: 'POST', body: '{}' });
      addToast(
        res.result?.sent ? 'Test email sent!' : `Logged: ${res.result?.reason}`,
        res.result?.sent ? 'success' : 'info'
      );
      loadAll();
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  const tabs = [
    { id: 'organization', label: 'Organization', icon: Building2 },
    { id: 'users', label: 'User & Permissions', icon: Users },
    { id: 'integration', label: 'Integration & API', icon: Plug },
    { id: 'appearance', label: 'Appearance & Preferences', icon: Palette }
  ];

  return (
    <div className="space-y-6">
      {/* Header matching Settings screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Settings
          </h1>
          <div className="text-xs text-slate-500 mt-0.5">
            Symnax Analytics • Enterprise IT Operations
          </div>
        </div>
        <button
          onClick={loadAll}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Status
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
                active
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ORGANIZATION */}
      {tab === 'organization' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Organization Details
            </h2>
            {isAdmin && (
              <button
                onClick={() => setEditingOrg((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Pencil className="w-3.5 h-3.5" />
                {editingOrg ? 'Cancel Edit' : 'Edit Details'}
              </button>
            )}
          </div>

          {editingOrg ? (
            <form
              onSubmit={saveOrg}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Company Name</label>
                <input
                  value={org.company_name}
                  onChange={(e) => setOrg({ ...org, company_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Tagline</label>
                <input
                  value={org.tagline}
                  onChange={(e) => setOrg({ ...org, tagline: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Contact Phone</label>
                <input
                  value={org.contact_phone}
                  onChange={(e) => setOrg({ ...org, contact_phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Support Email</label>
                <input
                  value={org.support_email}
                  onChange={(e) => setOrg({ ...org, support_email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Website</label>
                <input
                  value={org.website}
                  onChange={(e) => setOrg({ ...org, website: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Working Hours</label>
                <input
                  value={org.working_hours}
                  onChange={(e) => setOrg({ ...org, working_hours: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Corporate &amp; Legal Address
                </label>
                <input
                  value={org.corporate_address}
                  onChange={(e) => setOrg({ ...org, corporate_address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Business Headquarters
                </label>
                <input
                  value={org.hq_address}
                  onChange={(e) => setOrg({ ...org, hq_address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="md:col-span-2 flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold"
                >
                  Save Organization Details
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Left Card: Company Profile */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center p-1.5">
                    <img
                      src="/symnax-logo.png"
                      alt="Symnax Analytics"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div>
                    <div className="text-base font-bold text-slate-900 dark:text-white">
                      {org.company_name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">{org.tagline}</div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                    Contact Information
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <div className="text-xs text-slate-400 flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" /> Phone
                      </div>
                      <div className="font-medium mt-0.5">{org.contact_phone}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400 flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5" /> Email Address
                      </div>
                      <div className="font-medium mt-0.5">{org.support_email}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400 flex items-center gap-1">
                        <Globe className="w-3.5 h-3.5" /> Website
                      </div>
                      <div className="font-medium mt-0.5">{org.website}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-400 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> Working Hours ({org.timezone})
                      </div>
                      <div className="font-medium mt-0.5">{org.working_hours}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Card: Business Address */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
                <div className="text-base font-bold text-slate-900 dark:text-white">
                  Business Address
                </div>

                <div className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-4 text-sm">
                  <div>
                    <div className="text-xs font-semibold text-slate-400">Corporate &amp; Legal</div>
                    <div className="font-medium text-slate-800 dark:text-slate-200 mt-1">
                      {org.corporate_address}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700">
                    <div className="text-xs font-semibold text-slate-400">Business Headquarters</div>
                    <div className="font-medium text-slate-800 dark:text-slate-200 mt-1">
                      {org.hq_address}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: USER & PERMISSIONS */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
              Authorized IT Staff (Supabase Auth)
            </div>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-medium">{u.full_name}</td>
                    <td className="py-3 px-4 text-slate-500">{u.email}</td>
                    <td className="py-3 px-4 uppercase text-xs font-semibold">{u.role}</td>
                    <td className="py-3 px-4">
                      <button
                        disabled={!isAdmin || u.email === itUser?.email}
                        onClick={() => toggleUserActive(u)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          u.is_active
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {u.is_active ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isAdmin && (
            <form
              onSubmit={handleAddUser}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3.5 h-fit"
            >
              <div className="font-semibold text-sm">Invite / Add IT Staff</div>
              <input
                required
                placeholder="Full Name"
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
                className="w-full py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold"
              >
                Create IT Account
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: INTEGRATION & API */}
      {tab === 'integration' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">Dashboard Backend</div>
              <div className="mt-1 font-bold flex items-center gap-2">
                {health.dashboard?.online ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-600" />
                )}
                {health.dashboard?.online ? 'Online' : 'Offline'}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                DB: {health.dashboard?.databaseConnected ? 'Supabase Connected' : 'Not Connected'}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">Chatbot Backend (5-min Window)</div>
              <div className="mt-1 font-bold flex items-center gap-2">
                {health.chatbot?.online ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-600" />
                )}
                {health.chatbot?.online ? 'Online' : 'Offline'}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Window: {health.chatbot?.stagingMinutes ?? 5} min • Bridge:{' '}
                {health.chatbot?.dashboardReachable ? 'Connected' : 'Fallback Active'}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
              <div className="text-xs text-slate-400">Operations</div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={triggerChatbotFlush}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold"
                >
                  Flush / Retry Now
                </button>
                <button
                  onClick={sendTestEmail}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  <Send className="w-3.5 h-3.5" /> Test Email
                </button>
              </div>
            </div>
          </div>

          {/* Pending Deliveries Fallback Queue */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold">
              Chatbot Fallback Delivery Queue ({pendingDeliveries.filter((d) => !d.resolved_at).length} pending)
            </h3>
            {pendingDeliveries.length === 0 ? (
              <div className="text-xs text-slate-400">No fallback deliveries recorded.</div>
            ) : (
              <div className="space-y-2 text-xs">
                {pendingDeliveries.slice(0, 10).map((d) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex flex-wrap justify-between gap-2"
                  >
                    <span>
                      <strong>{d.payload?.raisedByName}</strong> ({d.payload?.employeeId}) •{' '}
                      {d.payload?.serialNo}
                    </span>
                    <span className={d.resolved_at ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                      {d.resolved_at ? 'Synced to Dashboard' : `Queued (Attempts: ${d.attempts})`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Email Logs */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold">Recent Email Logs</h3>
            {emailLogs.length === 0 ? (
              <div className="text-xs text-slate-400">No emails logged yet.</div>
            ) : (
              <div className="space-y-1.5 text-xs">
                {emailLogs.slice(0, 10).map((l) => (
                  <div key={l.id} className="flex justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="truncate">
                      <span className="font-mono uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 mr-2">
                        {l.type}
                      </span>
                      {l.to_address} — {l.subject}
                    </span>
                    <span className={l.success ? 'text-emerald-600 shrink-0' : 'text-red-500 shrink-0'}>
                      {l.success ? 'Sent' : l.error || 'Failed'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: APPEARANCE & PREFERENCES */}
      {tab === 'appearance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Light / Dark Mode */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold">Theme Mode</h3>
            <p className="text-xs text-slate-500">
              Saved in browser storage and applied before first paint to prevent flashing.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`p-4 rounded-xl border flex items-center gap-3 text-sm font-semibold transition-all ${
                  theme === 'light'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <Sun className="w-5 h-5" /> Light Mode
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`p-4 rounded-xl border flex items-center gap-3 text-sm font-semibold transition-all ${
                  theme === 'dark'
                    ? 'border-blue-500 bg-blue-950/50 text-cyan-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <Moon className="w-5 h-5" /> Dark Mode
              </button>
            </div>
          </div>

          {/* Dynamic Issue Categories */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold">Issue Categories (Synced to Chatbot)</h3>
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                required
                placeholder="code (e.g. audio)"
                value={newCat.code}
                onChange={(e) => setNewCat({ ...newCat, code: e.target.value })}
                className="w-32 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                required
                placeholder="Label (e.g. Speakers / Audio)"
                value={newCat.label}
                onChange={(e) => setNewCat({ ...newCat, label: e.target.value })}
                className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <button
                  key={c.id}
                  onClick={() => toggleCategory(c)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${
                    c.is_active
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-slate-100 text-slate-400 border-slate-200 line-through dark:bg-slate-800'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
