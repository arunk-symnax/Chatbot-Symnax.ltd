import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock,
  CheckCircle2,
  Users,
  SlidersHorizontal,
  UserPlus,
  CheckSquare,
  Trash2,
  Upload,
  Search,
  Mail,
  Pencil,
  X,
  AlertTriangle,
  Download,
  Bell,
  Moon,
  Sun
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { downloadCsv } from '../lib/csv.js';
import { useAutoHideScrollbar } from '../hooks/useAutoHideScrollbar.js';
import { useTheme } from '../context/ThemeContext.jsx';

function IconTooltipButton({ label, onClick, active = false, danger = false, disabled = false, children }) {
  return (
    <div className="relative group">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        className={`p-2.5 rounded-xl border transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
          active
            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
            : danger
              ? 'bg-white dark:bg-slate-900 text-red-600 border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/40'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        {children}
      </button>
      <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium shadow-lg z-20">
        {label}
      </div>
    </div>
  );
}

export default function KnowledgeBasePage({
  stats,
  onRefreshStats,
  addToast,
  newTicketCount,
  onOpenTicketNotifications
}) {
  const { theme, toggleTheme } = useTheme();
  const holderTableRef = useRef(null);
  useAutoHideScrollbar(holderTableRef);
  const [holders, setHolders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Retractable Action Bar + Select Mode (off by default, no checkboxes shown by default)
  const [actionBarOpen, setActionBarOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  // Slide-over Add / Edit Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingHolder, setEditingHolder] = useState(null);
  const [form, setForm] = useState({
    username: '',
    employeeId: '',
    laptopSerialNo: '',
    laptopName: 'Dell Latitude',
    laptopModel: '',
    email: '',
    notifyHolder: false
  });
  const [saving, setSaving] = useState(false);

  // CSV Import Modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(
    'username,employeeId,laptopSerialNo,laptopName,laptopModel,email\nJohn Doe,EMP1099,DL9988AA11,Dell Latitude,5430,john.doe@symnax.com'
  );

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState(null); // { mode: 'single'|'bulk', holder?, ids? }
  const [deleting, setDeleting] = useState(false);
  const [sendingEmailId, setSendingEmailId] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  async function loadHolders() {
    setLoading(true);
    try {
      const res = await apiRequest(
        `/api/holders?q=${encodeURIComponent(debouncedSearch)}&limit=100`
      );
      setHolders(res.holders || []);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function exportHolders() {
    setExporting(true);
    try {
      const allHolders = [];
      let page = 1;
      let total = 0;
      do {
        const res = await apiRequest(
          `/api/holders?q=${encodeURIComponent(debouncedSearch)}&page=${page}&limit=100`
        );
        const pageHolders = res.holders || [];
        if (pageHolders.length === 0 && allHolders.length < (res.total || 0)) {
          throw new Error('Could not export all holders. Check the Supabase row limit and try again.');
        }
        allHolders.push(...pageHolders);
        total = res.total || 0;
        page += 1;
      } while (allHolders.length < total);

      downloadCsv(
        'laptop-holders.csv',
        ['Username', 'Employee ID', 'Laptop Serial No', 'Laptop Name', 'Laptop Model', 'Email', 'Created At'],
        allHolders.map((holder) => [
          holder.username,
          holder.employee_id,
          holder.laptop_serial_no,
          holder.laptop_name,
          holder.laptop_model,
          holder.email,
          holder.created_at
        ])
      );
      addToast(`Exported ${allHolders.length} laptop holder(s)`);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    loadHolders();
  }, [debouncedSearch]);

  // Toggle Select Mode ON/OFF
  function toggleSelectMode() {
    setSelectMode((prev) => {
      if (prev) setSelectedIds([]);
      return !prev;
    });
  }

  function toggleRowSelect(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function openAddDrawer() {
    setEditingHolder(null);
    setForm({
      username: '',
      employeeId: '',
      laptopSerialNo: '',
      laptopName: 'Dell Latitude',
      laptopModel: '',
      email: '',
      notifyHolder: false
    });
    setDrawerOpen(true);
  }

  function openEditDrawer(holder) {
    setEditingHolder(holder);
    setForm({
      username: holder.username,
      employeeId: holder.employee_id,
      laptopSerialNo: holder.laptop_serial_no,
      laptopName: holder.laptop_name || '',
      laptopModel: holder.laptop_model || '',
      email: holder.email,
      notifyHolder: false
    });
    setDrawerOpen(true);
  }

  async function handleSaveHolder(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingHolder) {
        await apiRequest(`/api/holders/${editingHolder.id}`, {
          method: 'PUT',
          body: JSON.stringify(form)
        });
        addToast('Laptop holder updated');
      } else {
        const res = await apiRequest('/api/holders', {
          method: 'POST',
          body: JSON.stringify(form)
        });
        addToast(
          res.emailResult?.sent
            ? 'Laptop holder added & welcome email sent with serial number'
            : 'Laptop holder added (check SMTP settings for email delivery)'
        );
      }
      setDrawerOpen(false);
      await Promise.all([loadHolders(), onRefreshStats()]);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSendLaptopEmail(holder) {
    setSendingEmailId(holder.id);
    try {
      const res = await apiRequest(`/api/holders/${holder.id}/send-laptop-email`, {
        method: 'POST'
      });
      setHolders((current) =>
        current.map((item) =>
          item.id === holder.id
            ? { ...item, laptop_email_status: res.emailResult?.sent ? 'sent' : 'failed' }
            : item
        )
      );
      addToast(
        res.emailResult?.sent
          ? `Laptop details (Name, Model, Serial No) emailed to ${holder.email}`
          : `Email logged for ${holder.email} (${res.emailResult?.reason || 'SMTP not configured'})`,
        res.emailResult?.sent ? 'success' : 'info'
      );
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSendingEmailId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.mode === 'single') {
        const res = await apiRequest(`/api/holders/${deleteTarget.holder.id}`, {
          method: 'DELETE'
        });
        addToast(
          `Deleted holder and ${res.deletedTickets || 0} related ticket(s)`
        );
      } else {
        const res = await apiRequest('/api/holders/bulk-delete', {
          method: 'POST',
          body: JSON.stringify({ ids: deleteTarget.ids })
        });
        setSelectedIds([]);
        setSelectMode(false);
        addToast(
          `Deleted ${res.deletedHolders} holder(s) and ${res.deletedTickets || 0} related ticket(s)`
        );
      }
      setDeleteTarget(null);
      await Promise.all([loadHolders(), onRefreshStats()]);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleCsvImport(e) {
    e.preventDefault();
    try {
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        addToast('Please include a header row and at least one holder row', 'error');
        return;
      }
      const dataLines = lines[0].toLowerCase().includes('serial') ? lines.slice(1) : lines;
      const parsed = dataLines.map((line) => {
        const [username, employeeId, laptopSerialNo, laptopName, laptopModel, email] = line
          .split(',')
          .map((c) => c.trim());
        return { username, employeeId, laptopSerialNo, laptopName, laptopModel, email };
      });
      const res = await apiRequest('/api/holders/import', {
        method: 'POST',
        body: JSON.stringify({ holders: parsed })
      });
      addToast(`Imported ${res.importedCount} laptop holder(s)`);
      setCsvOpen(false);
      await Promise.all([loadHolders(), onRefreshStats()]);
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Symnax Analytics / Knowledge Base
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Knowledge Base <span className="text-sm font-normal text-slate-400">• Laptop Holders</span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenTicketNotifications}
            title={newTicketCount > 0 ? `${newTicketCount} new ticket(s)` : 'Open tickets'}
            aria-label={
              newTicketCount > 0
                ? `Open tickets, ${newTicketCount} new ticket(s)`
                : 'Open tickets'
            }
            className="relative p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Bell className="w-5 h-5" />
            {newTicketCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                {newTicketCount > 99 ? '99+' : newTicketCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Real-time 3-Card Overview Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Pending Tickets
            </div>
            <div className="text-2xl font-bold text-red-500 mt-1">{stats.pending ?? 0}</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Completed Tickets
            </div>
            <div className="text-2xl font-bold text-emerald-400 mt-1">{stats.completed ?? 0}</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total Holders
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{stats.totalHolders ?? 0}</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Retractable Action Bar Trigger + Panel (between Overview Row and Table) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActionBarOpen((v) => !v)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${
              actionBarOpen
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Action Bar</span>
          </button>

          <div className="flex flex-wrap items-center justify-end gap-3 ml-auto">
            {selectMode && selectedIds.length > 0 && (
              <div className="text-xs font-medium text-blue-600 dark:text-cyan-400">
                {selectedIds.length} holder{selectedIds.length > 1 ? 's' : ''} selected
              </div>
            )}
            <button
              type="button"
              onClick={exportHolders}
              disabled={exporting}
              className="liquid-fill-button inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
            </button>
          </div>
        </div>

        {actionBarOpen && (
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
            {/* Icon-only buttons with hover tooltips */}
            <div className="flex items-center gap-2.5">
              <IconTooltipButton label="Add Holder" onClick={openAddDrawer}>
                <UserPlus className="w-4 h-4" />
              </IconTooltipButton>

              <IconTooltipButton
                label={selectMode ? 'Turn Off Select' : 'Select Rows'}
                onClick={toggleSelectMode}
                active={selectMode}
              >
                <CheckSquare className="w-4 h-4" />
              </IconTooltipButton>

              <IconTooltipButton
                label="Delete Selected"
                danger
                disabled={!selectMode || selectedIds.length === 0}
                onClick={() => setDeleteTarget({ mode: 'bulk', ids: selectedIds })}
              >
                <Trash2 className="w-4 h-4" />
              </IconTooltipButton>

              <IconTooltipButton label="Import CSV" onClick={() => setCsvOpen(true)}>
                <Upload className="w-4 h-4" />
              </IconTooltipButton>
            </div>

            {/* Search bar */}
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, employee ID, serial, model..."
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Laptop Holder Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div
          ref={holderTableRef}
          className="knowledge-base-table-scroll overflow-x-auto overflow-y-auto scrollbar-auto-hide"
        >
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/95 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <tr>
                {selectMode && <th className="py-3.5 pl-4 pr-2 w-10">Sel</th>}
                <th className="py-3.5 px-4">Username</th>
                <th className="py-3.5 px-4">Employee ID</th>
                <th className="py-3.5 px-4">Laptop Serial No</th>
                <th className="py-3.5 px-4">Laptop Name / Model</th>
                <th className="py-3.5 px-4 text-center">Email</th>
                <th className="py-3.5 px-4">Created</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={selectMode ? 8 : 7} className="py-12 text-center text-slate-400">
                    Loading laptop holders...
                  </td>
                </tr>
              ) : holders.length === 0 ? (
                <tr>
                  <td colSpan={selectMode ? 8 : 7} className="py-12 text-center text-slate-400">
                    No laptop holders found. Click <strong>Action Bar → Add Holder</strong> to add one.
                  </td>
                </tr>
              ) : (
                holders.map((h) => {
                  const isSelected = selectedIds.includes(h.id);
                  return (
                    <tr
                      key={h.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                        isSelected ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                      }`}
                    >
                      {selectMode && (
                        <td className="py-3 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRowSelect(h.id)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                        {h.username}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-600 dark:text-cyan-400">
                        {h.employee_id}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {h.laptop_serial_no}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {h.laptop_name || 'Laptop'} {h.laptop_model ? `(${h.laptop_model})` : ''}
                      </td>
                      {/* Email icon ONLY: shows email on hover, clicks to send laptop info */}
                      <td className="py-3 px-4 text-center">
                        <div className="relative inline-block group">
                          <button
                            type="button"
                            onClick={() => handleSendLaptopEmail(h)}
                            disabled={sendingEmailId === h.id}
                            aria-label={`Email laptop details to ${h.email}${
                              h.laptop_email_status === 'failed' ? ' (previous attempt failed)' : ''
                            }`}
                            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/50 dark:hover:text-cyan-400 transition-colors disabled:opacity-50"
                          >
                            <Mail className="w-4 h-4" />
                          </button>
                          {h.laptop_email_status === 'failed' && (
                            <span
                              className="absolute right-0 top-1/2 w-2.5 h-2.5 -translate-y-1/2 translate-x-1/2 rounded-full border-2 border-white bg-amber-400 dark:border-slate-900"
                              title="Email was not sent"
                              aria-label="Email was not sent"
                            />
                          )}
                          <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] shadow-lg z-20">
                            {h.email} (Click to email laptop info)
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {new Date(h.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditDrawer(h)}
                            title="Edit holder"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ mode: 'single', holder: h })}
                            title="Delete holder & all related tickets"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Slide-Over Drawer */}
      {drawerOpen && (
        createPortal(
        <div className="fixed inset-0 z-[60] flex h-[100dvh] w-screen justify-end bg-slate-950/40 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 h-[100dvh] max-h-[100dvh] shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {editingHolder ? 'Update Laptop Holder' : 'Add Laptop Holder'}
              </h2>
              <button
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveHolder} className="p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                  Username
                </label>
                <input
                  required
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                  Employee ID
                </label>
                <input
                  required
                  value={form.employeeId}
                  onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                  placeholder="e.g. EMP1042"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                  Laptop Serial No
                </label>
                <input
                  required
                  value={form.laptopSerialNo}
                  onChange={(e) => setForm({ ...form, laptopSerialNo: e.target.value })}
                  placeholder="e.g. DL5420X9A1"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm uppercase"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                    Laptop Name / Brand
                  </label>
                  <input
                    value={form.laptopName}
                    onChange={(e) => setForm({ ...form, laptopName: e.target.value })}
                    placeholder="Dell Latitude"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                    Laptop Model
                  </label>
                  <input
                    value={form.laptopModel}
                    onChange={(e) => setForm({ ...form, laptopModel: e.target.value })}
                    placeholder="5420"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                  Email Address
                </label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="employee@symnax.com"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              {editingHolder && (
                <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 pt-1">
                  <input
                    type="checkbox"
                    checked={form.notifyHolder}
                    onChange={(e) => setForm({ ...form, notifyHolder: e.target.checked })}
                  />
                  <span>Email updated laptop details to holder</span>
                </label>
              )}
              <div className="pt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingHolder ? 'Save Changes' : 'Insert & Email Serial'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
        )
      )}

      {/* CSV Import Modal */}
      {csvOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Import Laptop Holders (CSV)</h3>
              <button onClick={() => setCsvOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Columns: <code>username,employeeId,laptopSerialNo,laptopName,laptopModel,email</code>
            </p>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setCsvOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleCsvImport}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold"
              >
                Import Rows
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Cascade Delete Warning Alert */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-100 dark:bg-red-950 text-red-600">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Confirm Permanent Deletion
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                  {deleteTarget.mode === 'single' ? (
                    <>
                      All tickets related to{' '}
                      <strong>{deleteTarget.holder.username}</strong> (Laptop Serial No:{' '}
                      <code className="font-mono font-semibold">
                        {deleteTarget.holder.laptop_serial_no}
                      </code>
                      ) will also be permanently deleted along with the laptop holder record.
                    </>
                  ) : (
                    <>
                      All tickets related to the{' '}
                      <strong>{deleteTarget.ids.length} selected laptop holder(s)</strong> will
                      also be permanently deleted along with their records.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'OK, Delete Both'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
