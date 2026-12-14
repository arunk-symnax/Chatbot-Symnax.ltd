import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  List,
  LayoutGrid,
  Filter,
  Mail,
  MoreHorizontal,
  X,
  Send,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  CheckSquare,
  Trash2,
  RotateCcw
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { downloadCsv } from '../lib/csv.js';
import { useAutoHideScrollbar } from '../hooks/useAutoHideScrollbar.js';

const laptopBrandOptions = ['Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'Apple', 'Other'];

function PriorityBadge({ priority }) {
  const p = String(priority || 'low').toLowerCase();
  if (p === 'high') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300">
        <span className="w-2.5 h-2.5 rounded-sm bg-red-600" />
        High
      </span>
    );
  }
  if (p === 'medium') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
        <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
        Medium
      </span>
    );
  }
  // Low = Light Green per user specification
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
      Low
    </span>
  );
}

function TicketStatusPill({ status }) {
  const isCompleted = status === 'completed';
  // Pending = Red dot; Completed = Dark Green ONLY when all issues inside are completed
  return (
    <span
      className={`inline-flex items-center gap-2 text-xs font-semibold ${
        isCompleted
          ? 'text-emerald-800 dark:text-emerald-400'
          : 'text-red-600 dark:text-red-400'
      }`}
    >
      <span
        className={`w-2.5 h-2.5 rounded-full ${
          isCompleted ? 'bg-emerald-800 dark:bg-emerald-500' : 'bg-red-500'
        }`}
      />
      {isCompleted ? 'Completed' : 'Pending'}
    </span>
  );
}

export default function TicketsPage({ onRefreshStats, addToast, realtimeTick }) {
  const ticketListRef = useRef(null);
  useAutoHideScrollbar(ticketListRef);
  const [tickets, setTickets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all'); // All / Pending / Completed / Reraised
  const [ticketMenuSelection, setTicketMenuSelection] = useState('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [viewMode, setViewMode] = useState('list'); // list | grid
  const [sortOrder, setSortOrder] = useState('newest'); // newest | oldest | priority_desc
  const [page, setPage] = useState(1);
  const [filteredCount, setFilteredCount] = useState(0);

  // Multiselect Advanced Filter
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedPriorities, setSelectedPriorities] = useState([]);
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [expandedFilterSections, setExpandedFilterSections] = useState({
    categories: true,
    brands: true,
    priorities: true,
    statuses: true
  });

  // Bulk ticket actions
  const [selectMode, setSelectMode] = useState(false);
  const [selectedTicketIds, setSelectedTicketIds] = useState(() => new Set());
  const [bulkCategoryCodes, setBulkCategoryCodes] = useState([]);
  const [bulkStatusLoading, setBulkStatusLoading] = useState(false);
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // Side Panel (right slide-over)
  const [activeTicket, setActiveTicket] = useState(null);
  const [activeActivity, setActiveActivity] = useState([]);
  const [activityExpanded, setActivityExpanded] = useState(true);
  const [updatingIssueId, setUpdatingIssueId] = useState(null);

  // Email Dialog
  const [emailTicket, setEmailTicket] = useState(null);
  const [emailTemplate, setEmailTemplate] = useState('working');
  const [customMessage, setCustomMessage] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    apiRequest('/api/categories')
      .then((res) => setCategories(res.categories || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setBulkCategoryCodes(
      selectedCategories.length > 0
        ? [...selectedCategories]
        : categories.map((category) => category.code)
    );
  }, [selectedCategories, categories]);

  async function loadTickets() {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        q: debouncedSearch,
        sort: sortOrder,
        page: String(page),
        limit: '10'
      });
      if (selectedCategories.length > 0) params.set('categories', selectedCategories.join(','));
      if (selectedPriorities.length > 0) params.set('priorities', selectedPriorities.join(','));
      if (selectedStatuses.length > 0) params.set('statuses', selectedStatuses.join(','));
      if (selectedBrands.length > 0) params.set('brands', selectedBrands.join(','));

      const res = await apiRequest(`/api/tickets?${params.toString()}`);
      setTickets(res.tickets || []);
      setFilteredCount(res.filteredCount ?? 0);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function exportTickets() {
    setExporting(true);
    try {
      const selectedIds = [...selectedTicketIds];
      const allTickets = [];
      let page = 1;
      let total = 0;
      do {
        const params = new URLSearchParams({
          status: statusFilter,
          q: debouncedSearch,
          sort: sortOrder,
          page: String(page),
          limit: '100'
        });
        if (selectedIds.length > 0) {
          params.set('ids', selectedIds.join(','));
        } else {
          if (selectedCategories.length > 0) params.set('categories', selectedCategories.join(','));
          if (selectedPriorities.length > 0) params.set('priorities', selectedPriorities.join(','));
          if (selectedStatuses.length > 0) params.set('statuses', selectedStatuses.join(','));
          if (selectedBrands.length > 0) params.set('brands', selectedBrands.join(','));
        }

        const res = await apiRequest(`/api/tickets?${params.toString()}`);
        const pageTickets = res.tickets || [];
        if (pageTickets.length === 0 && allTickets.length < (res.filteredCount || 0)) {
          throw new Error('Could not export all tickets. Check the Supabase row limit and try again.');
        }
        allTickets.push(...pageTickets);
        total = res.filteredCount || 0;
        page += 1;
      } while (allTickets.length < total);

      downloadCsv(
        'tickets.csv',
        [
          'Ticket Number',
          'Employee ID',
          'Raised By',
          'Laptop Serial No',
          'Laptop Brand',
          'Laptop Model',
          'Priority',
          'Status',
          'Categories',
          'Issue Descriptions',
          'Created At',
          'Completed At',
          'Holder Email'
        ],
        allTickets.map((ticket) => [
          ticket.ticket_number,
          ticket.employee_id,
          ticket.raised_by_name,
          ticket.laptop_serial_no,
          ticket.laptop_brand,
          ticket.laptop_model,
          ticket.priority,
          ticket.status,
          ticket.categories?.join('; '),
          ticket.issues?.map((issue) => `${issue.category_label}: ${issue.description}`).join('; '),
          ticket.created_at,
          ticket.completed_at,
          ticket.holder_email
        ])
      );
      addToast(
        selectedIds.length > 0
          ? `Exported ${allTickets.length} selected ticket(s)`
          : `Exported ${allTickets.length} ticket(s)`
      );
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    loadTickets();
  }, [
    statusFilter,
    debouncedSearch,
    sortOrder,
    page,
    selectedCategories,
    selectedPriorities,
    selectedStatuses,
    selectedBrands,
    realtimeTick
  ]);

  async function openSidePanel(ticketId) {
    try {
      const res = await apiRequest(`/api/tickets/${ticketId}`);
      setActiveTicket(res.ticket);
      setActiveActivity(res.activity || []);
    } catch (err) {
      addToast(err.message, 'error');
    }
  }

  async function handleIssueStatusChange(ticketId, issueId, newStatus) {
    setUpdatingIssueId(issueId);
    try {
      const res = await apiRequest(`/api/tickets/${ticketId}/issues/${issueId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus })
      });
      setActiveTicket(res.ticket);
      addToast(
        res.ticket.status === 'completed'
          ? `All issues resolved! Ticket ${res.ticket.ticket_number} is now Completed`
          : `Issue status updated to ${newStatus}`
      );
      if (res.resolutionEmail && !res.resolutionEmail.sent && !res.resolutionEmail.skipped) {
        addToast(
          `Ticket resolved, but the notification email was not sent: ${res.resolutionEmail.reason}`,
          'error'
        );
      }
      await Promise.all([loadTickets(), onRefreshStats()]);
      openSidePanel(ticketId);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setUpdatingIssueId(null);
    }
  }

  async function handleSendEmail(e) {
    e.preventDefault();
    if (!emailTicket) return;
    setSendingEmail(true);
    try {
      const res = await apiRequest(`/api/tickets/${emailTicket.id}/email`, {
        method: 'POST',
        body: JSON.stringify({
          template: emailTemplate,
          customMessage: emailTemplate === 'custom' ? customMessage : undefined
        })
      });
      addToast(
        res.emailResult?.sent
          ? `Email sent to ${emailTicket.holder_email}`
          : `Email logged (${res.emailResult?.reason || 'SMTP not configured'})`,
        res.emailResult?.sent ? 'success' : 'info'
      );
      setEmailTicket(null);
      setCustomMessage('');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSendingEmail(false);
    }
  }

  function toggleMulti(list, setter, val) {
    setPage(1);
    setter(list.includes(val) ? list.filter((v) => v !== val) : [...list, val]);
  }

  function clearAdvancedFilters() {
    setSelectedCategories([]);
    setSelectedPriorities([]);
    setSelectedStatuses([]);
    setSelectedBrands([]);
    setPage(1);
  }

  function toggleFilterSection(section) {
    setExpandedFilterSections((current) => ({
      ...current,
      [section]: !current[section]
    }));
  }

  function toggleSelectMode() {
    if (selectMode) {
      setSelectedTicketIds(new Set());
      setDeleteConfirmOpen(false);
    }
    setSelectMode(!selectMode);
  }

  function toggleTicketSelection(ticketId) {
    const next = new Set(selectedTicketIds);
    if (next.has(ticketId)) {
      next.delete(ticketId);
    } else {
      if (next.size >= 200) {
        addToast('You can select up to 200 tickets at a time', 'error');
        return;
      }
      next.add(ticketId);
    }
    setSelectedTicketIds(next);
  }

  function togglePageSelection() {
    const pageIds = tickets.map((ticket) => ticket.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedTicketIds.has(id));
    const next = new Set(selectedTicketIds);
    if (allSelected) {
      pageIds.forEach((id) => next.delete(id));
    } else {
      const additions = pageIds.filter((id) => !next.has(id));
      const allowedAdditions = additions.slice(0, Math.max(0, 200 - next.size));
      allowedAdditions.forEach((id) => next.add(id));
      if (allowedAdditions.length < additions.length) {
        addToast('You can select up to 200 tickets at a time', 'error');
      }
    }
    setSelectedTicketIds(next);
  }

  function toggleBulkCategory(code) {
    setBulkCategoryCodes((current) =>
      current.includes(code) ? current.filter((value) => value !== code) : [...current, code]
    );
  }

  async function handleBulkStatusChange(status) {
    if (bulkStatusLoading || selectedTicketIds.size === 0 || bulkCategoryCodes.length === 0) return;
    setBulkStatusLoading(true);
    try {
      const response = await apiRequest('/api/tickets/bulk/status', {
        method: 'POST',
        body: JSON.stringify({
          ticketIds: [...selectedTicketIds],
          categoryCodes: bulkCategoryCodes,
          status
        })
      });

      const failedIds = response.failedTicketIds || [];
      const failedSet = new Set(failedIds);
      setSelectedTicketIds(failedSet);
      if (response.failedTickets > 0) {
        addToast(`${response.updatedTickets} updated, ${response.failedTickets} failed`, 'error');
      } else {
        addToast(
          `Updated ${response.updatedIssues} issue(s) in ${response.updatedTickets} ticket(s)`
        );
        if (response.skippedTickets > 0) {
          addToast(`Skipped ${response.skippedTickets} ticket(s) with no matching issues`, 'info');
        }
      }
      if (response.emailFailures?.length) {
        addToast(`${response.emailFailures.length} resolution email(s) could not be sent`, 'error');
      }

      const refreshes = [loadTickets()];
      if (onRefreshStats) refreshes.push(onRefreshStats());
      await Promise.all(refreshes);
      if (activeTicket) {
        await openSidePanel(activeTicket.id);
      }
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBulkStatusLoading(false);
    }
  }

  async function handleBulkDelete() {
    if (bulkDeleteLoading || selectedTicketIds.size === 0) return;
    setBulkDeleteLoading(true);
    try {
      const requestedIds = [...selectedTicketIds];
      const response = await apiRequest('/api/tickets/bulk', {
        method: 'DELETE',
        body: JSON.stringify({ ticketIds: requestedIds })
      });
      const deletedIds = new Set(response.deletedTicketIds || []);
      const failedIds = requestedIds.filter((id) => !deletedIds.has(id));

      if (activeTicket && deletedIds.has(activeTicket.id)) {
        setActiveTicket(null);
        setActiveActivity([]);
      }
      setSelectedTicketIds(new Set(failedIds));
      setDeleteConfirmOpen(false);
      if (failedIds.length > 0) {
        addToast(`${response.deleted} deleted, ${failedIds.length} failed`, 'error');
      } else {
        addToast(`Deleted ${response.deleted} ticket(s)`);
      }
      const refreshes = [loadTickets()];
      if (onRefreshStats) refreshes.push(onRefreshStats());
      await Promise.all(refreshes);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBulkDeleteLoading(false);
    }
  }

  const activeAdvancedCount =
    selectedCategories.length +
    selectedBrands.length +
    selectedPriorities.length +
    selectedStatuses.length;
  const bulkCategories =
    selectedCategories.length > 0
      ? categories.filter((category) => selectedCategories.includes(category.code))
      : categories;

  const totalPages = Math.max(1, Math.ceil(filteredCount / 10));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Symnax Analytics / Tickets
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Tickets <span className="text-sm font-normal text-slate-400">• IT Support</span>
          </h1>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={exportTickets}
          disabled={exporting}
          className="liquid-fill-button inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
        </button>
      </div>

      {/* Filter Bar + Extreme Right Icons matching DeskIt Screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3 relative">
        {/* Left: All Tickets Dropdown + Dynamic Round Count Badge */}
        <div className="flex items-center gap-2.5">
          <select
            value={ticketMenuSelection}
            onChange={(event) => {
              const selection = event.target.value;
              setTicketMenuSelection(selection);
              if (['newest', 'oldest', 'priority_desc'].includes(selection)) {
                setSortOrder(selection);
              } else {
                setStatusFilter(selection);
              }
              setPage(1);
            }}
            className="ticket-status-filter bg-transparent font-semibold text-base text-slate-900 dark:text-white border-b-2 border-slate-900 dark:border-white pb-1 pr-2 focus:outline-none cursor-pointer"
          >
            <option value="all">
              All Tickets
            </option>
            <option value="pending">
              Pending
            </option>
            <option value="completed">
              Completed
            </option>
            <option value="reraised">Reraised</option>
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="priority_desc">Priority</option>
          </select>
          <span
            className="inline-flex items-center justify-center min-w-[26px] h-6 px-2 rounded-full text-xs font-bold bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
            title="Matching tickets count"
          >
            {filteredCount}
          </span>
        </div>

        {/* Extreme Right: Search + View Toggles + Advanced Filter Funnel + Sort */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, name, serial..."
              className="pl-9 pr-3 py-1.5 w-48 sm:w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setViewMode('list')}
            title="List view"
            className={`p-2 rounded-xl border transition-colors ${
              viewMode === 'list'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <List className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setViewMode('grid')}
            title="Grid view"
            className={`p-2 rounded-xl border transition-colors ${
              viewMode === 'grid'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>

          {/* Advanced Multiselect Filter Funnel */}
          <button
            type="button"
            onClick={() => setFilterOpen((v) => !v)}
            title="Advanced Filter"
            className={`relative p-2 rounded-xl border transition-colors ${
              filterOpen || activeAdvancedCount > 0
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Filter className="w-4 h-4" />
            {activeAdvancedCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                {activeAdvancedCount}
              </span>
            )}
          </button>

          {selectMode && (
            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(true)}
              disabled={selectedTicketIds.size === 0 || bulkDeleteLoading || bulkStatusLoading}
              title="Delete selected tickets"
              className="p-2 rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (!selectMode) setFilterOpen(false);
              toggleSelectMode();
            }}
            disabled={bulkStatusLoading || bulkDeleteLoading}
            title={selectMode ? 'Exit select mode' : 'Select tickets'}
            aria-pressed={selectMode}
            className={`relative p-2 rounded-xl border transition-colors disabled:opacity-50 ${
              selectMode
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-700 dark:border-slate-600'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <CheckSquare className="w-4 h-4" />
            {selectedTicketIds.size > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                {selectedTicketIds.size}
              </span>
            )}
          </button>

        </div>

        {/* Advanced Multi-Select Dropdown Panel */}
        {filterOpen && (
          <div className="absolute right-0 top-12 z-30 w-full sm:w-[440px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Advanced Multi-Select Filter
              </h3>
              <button
                onClick={() => setFilterOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Issue Categories (Multi-select) */}
            <div>
              <button
                type="button"
                onClick={() => toggleFilterSection('categories')}
                aria-expanded={expandedFilterSections.categories}
                aria-controls="ticket-filter-categories"
                className="w-full flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2"
              >
                Issue Categories
                {expandedFilterSections.categories ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {expandedFilterSections.categories && (
                <div id="ticket-filter-categories" className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => {
                    const active = selectedCategories.includes(cat.code);
                    return (
                      <button
                        key={cat.code}
                        type="button"
                        onClick={() =>
                          toggleMulti(selectedCategories, setSelectedCategories, cat.code)
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Laptop Brands (Multi-select) */}
            <div>
              <button
                type="button"
                onClick={() => toggleFilterSection('brands')}
                aria-expanded={expandedFilterSections.brands}
                aria-controls="ticket-filter-brands"
                className="w-full flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2"
              >
                Laptop Brands
                {expandedFilterSections.brands ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {expandedFilterSections.brands && (
                <div id="ticket-filter-brands" className="flex flex-wrap gap-1.5">
                  {laptopBrandOptions.map((brand) => {
                    const active = selectedBrands.includes(brand);
                    return (
                      <button
                        key={brand}
                        type="button"
                        onClick={() => toggleMulti(selectedBrands, setSelectedBrands, brand)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {brand}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Priority (Multi-select) */}
            <div>
              <button
                type="button"
                onClick={() => toggleFilterSection('priorities')}
                aria-expanded={expandedFilterSections.priorities}
                aria-controls="ticket-filter-priorities"
                className="w-full flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2"
              >
                Priority
                {expandedFilterSections.priorities ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {expandedFilterSections.priorities && (
                <div id="ticket-filter-priorities" className="flex gap-2">
                  {['low', 'medium', 'high'].map((p) => {
                    const active = selectedPriorities.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => toggleMulti(selectedPriorities, setSelectedPriorities, p)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize border ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Status (Multi-select) */}
            <div>
              <button
                type="button"
                onClick={() => toggleFilterSection('statuses')}
                aria-expanded={expandedFilterSections.statuses}
                aria-controls="ticket-filter-statuses"
                className="w-full flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2"
              >
                Ticket Status
                {expandedFilterSections.statuses ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {expandedFilterSections.statuses && (
                <div id="ticket-filter-statuses" className="flex gap-2">
                  {[
                    { value: 'pending', label: 'Pending' },
                    { value: 'completed', label: 'Completed' },
                    { value: 'reraise_expired', label: '7 days up' }
                  ].map(({ value, label }) => {
                    const active = selectedStatuses.includes(value);
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() =>
                          toggleMulti(selectedStatuses, setSelectedStatuses, value)
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize border ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={clearAdvancedFilters}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                Reset all
              </button>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold"
              >
                Done ({filteredCount})
              </button>
            </div>
          </div>
        )}

        {selectMode && !filterOpen && (
          <div className="absolute right-0 top-12 z-40 w-full sm:w-[390px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Selected: {selectedTicketIds.size} ticket(s)
              </h3>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tickets.length > 0 && tickets.every((ticket) => selectedTicketIds.has(ticket.id))}
                  onChange={togglePageSelection}
                  disabled={tickets.length === 0 || bulkStatusLoading || bulkDeleteLoading}
                  className="accent-slate-900 dark:accent-white"
                />
                Select all on this page
              </label>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Issue categories
              </div>
              <div className="max-h-36 overflow-y-auto space-y-2">
                {bulkCategories.map((category) => (
                  <label
                    key={category.code}
                    className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={bulkCategoryCodes.includes(category.code)}
                      onChange={() => toggleBulkCategory(category.code)}
                      disabled={bulkStatusLoading || bulkDeleteLoading}
                      className="accent-slate-900 dark:accent-white"
                    />
                    {category.label}
                  </label>
                ))}
                {bulkCategories.length === 0 && (
                  <p className="text-xs text-slate-400">No issue categories are available.</p>
                )}
              </div>
            </div>

            <div className="flex gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => handleBulkStatusChange('pending')}
                disabled={
                  selectedTicketIds.size === 0 ||
                  bulkCategoryCodes.length === 0 ||
                  bulkStatusLoading ||
                  bulkDeleteLoading
                }
                className="flex-1 px-3 py-2 rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 text-xs font-semibold disabled:opacity-40"
              >
                {bulkStatusLoading ? 'Updating...' : 'Do-pending'}
              </button>
              <button
                type="button"
                onClick={() => handleBulkStatusChange('completed')}
                disabled={
                  selectedTicketIds.size === 0 ||
                  bulkCategoryCodes.length === 0 ||
                  bulkStatusLoading ||
                  bulkDeleteLoading
                }
                className="flex-1 px-3 py-2 rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 text-xs font-semibold disabled:opacity-40"
              >
                {bulkStatusLoading ? 'Updating...' : 'Do-completed'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tickets List / Grid */}
      {loading ? (
        <div className="py-16 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
          Loading tickets...
        </div>
      ) : tickets.length === 0 ? (
        <div className="py-16 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
          No tickets match your current filters.
        </div>
      ) : (
        <div
          ref={ticketListRef}
          className={
            `tickets-scroll-region overflow-y-auto scrollbar-auto-hide pr-1 ${
              viewMode === 'grid'
                ? 'grid grid-cols-1 md:grid-cols-2 gap-4'
                : 'space-y-3.5'
            }`
          }
        >
          {tickets.map((t) => {
            const isCompleted = t.status === 'completed';
            return (
              <div
                key={t.id}
                className="relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex"
              >
                {selectMode && (
                  <input
                    type="checkbox"
                    checked={selectedTicketIds.has(t.id)}
                    onChange={() => toggleTicketSelection(t.id)}
                    onClick={(event) => event.stopPropagation()}
                    aria-label={`Select ticket ${t.ticket_number}`}
                    className="absolute top-4 left-4 z-10 h-4 w-4 accent-slate-900 dark:accent-white"
                  />
                )}
                {/* Clickable Left Status Ribbon: Dark Green ONLY when all issues completed */}
                <button
                  type="button"
                  onClick={() => openSidePanel(t.id)}
                  title="Click to inspect ticket issues"
                  className={`w-2 shrink-0 transition-colors cursor-pointer ${
                    isCompleted
                      ? 'bg-emerald-800 hover:bg-emerald-900'
                      : 'bg-red-500 hover:bg-red-600'
                  }`}
                />

                <div className={`flex-1 p-4 sm:p-5 space-y-3 ${selectMode ? 'pl-12' : ''}`}>
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-cyan-500 text-white font-bold text-sm flex items-center justify-center shrink-0">
                        {t.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-blue-600 dark:text-cyan-400">
                            {t.employee_id}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {t.categories?.join(', ') || 'Laptop Issue'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            {new Date(t.created_at).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric'
                            })}
                          </span>
                          <span className="font-mono">{t.ticket_number}</span>
                          <span>SN: {t.laptop_serial_no}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {Number(t.reraise_count) > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-xs font-semibold">
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reraised{Number(t.reraise_count) > 1 ? ` x${t.reraise_count}` : ''}
                        </span>
                      )}
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium">
                        IT Support
                      </span>
                    </div>
                  </div>

                  {/* Bottom Columns matching DeskIt Ticket Card */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-3 items-center text-sm">
                    <div>
                      <div className="text-[11px] text-slate-400">Raised by</div>
                      <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {t.raised_by_name}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-400 mb-0.5">Priority</div>
                      <PriorityBadge priority={t.priority} />
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-400 mb-0.5">Ticket Status</div>
                      <TicketStatusPill status={t.status} />
                    </div>

                    <div className="flex items-center justify-end sm:justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEmailTicket(t);
                          setEmailTemplate('working');
                        }}
                        title="Email employee"
                        className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/50 transition-colors"
                      >
                        <Mail className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => openSidePanel(t.id)}
                        title="Open ticket issues panel"
                        className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                      >
                        <MoreHorizontal className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
          <span>
            Page {page} of {totalPages} ({filteredCount} tickets)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Right-Hand Slide-Over Side Panel */}
      {activeTicket && (
        createPortal(
        <div className="fixed inset-0 z-[60] flex h-[100dvh] w-screen justify-end bg-slate-950/40 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 h-[100dvh] max-h-[100dvh] shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {activeTicket.raised_by_name}
                </h2>
                <div className="text-xs text-slate-500 font-mono">
                  {activeTicket.ticket_number} • {activeTicket.employee_id} •{' '}
                  {activeTicket.laptop_serial_no}
                </div>
              </div>
              <button
                onClick={() => setActiveTicket(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-5">
              {/* Read-only summary */}
              <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
                <div>
                  <div className="text-slate-400">Priority</div>
                  <div className="mt-1">
                    <PriorityBadge priority={activeTicket.priority} />
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Ticket Status</div>
                  <div className="mt-1.5">
                    <TicketStatusPill status={activeTicket.status} />
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Laptop</div>
                  <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                    {activeTicket.laptop_brand || 'N/A'} {activeTicket.laptop_model || ''}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Phone</div>
                  <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                    {activeTicket.contact_phone || 'Not provided'}
                  </div>
                </div>
              </div>

              {Number(activeTicket.reraise_count) > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    Reraised ({activeTicket.reraise_count})
                  </h3>
                  {(activeTicket.reraises || []).map((reraise) => (
                    <div
                      key={reraise.id}
                      className="p-4 rounded-xl border border-amber-200 bg-amber-50/70 dark:border-amber-900/70 dark:bg-amber-950/20"
                    >
                      <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        {new Date(reraise.createdAt).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short'
                        })}
                      </div>
                      <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                        {reraise.reason}
                      </p>
                      <div className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                        Issues:{' '}
                        {(reraise.issues || [])
                          .map((issue) => (typeof issue === 'string' ? issue : issue.categoryLabel))
                          .filter(Boolean)
                          .join(', ') || 'No issue labels available'}
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {/* Issues list — ONLY status dropdown is editable */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Reported Issues ({activeTicket.issues?.length || 0})
                </h3>
                {(activeTicket.issues || []).map((iss) => {
                  const issDone = iss.status === 'completed';
                  const wasReraised = !issDone && (activeTicket.reraises || []).some((reraise) =>
                    (reraise.issueIds || []).some((issueId) => String(issueId) === String(iss.id))
                  );
                  return (
                    <div
                      key={iss.id}
                      className={`p-4 rounded-xl border transition-colors ${
                        issDone
                          ? 'border-emerald-700/40 bg-emerald-50/50 dark:bg-emerald-950/20'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                issDone ? 'bg-emerald-700' : 'bg-red-500'
                              }`}
                            />
                            {iss.category_label}
                            {wasReraised && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                Reraised
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
                            &ldquo;{iss.description}&rdquo;
                          </p>
                        </div>
                        <select
                          value={iss.status}
                          disabled={updatingIssueId === iss.id}
                          onChange={(e) =>
                            handleIssueStatusChange(activeTicket.id, iss.id, e.target.value)
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border focus:outline-none cursor-pointer ${
                            issDone
                              ? 'bg-emerald-800 text-white border-emerald-800'
                              : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800'
                          }`}
                        >
                          <option value="pending" className="bg-white text-slate-900">
                            Pending
                          </option>
                          <option value="completed" className="bg-white text-slate-900">
                            Completed
                          </option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Activity Audit Log */}
              {activeActivity.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setActivityExpanded((expanded) => !expanded)}
                    aria-expanded={activityExpanded}
                    aria-controls="ticket-activity-timeline"
                    className="w-full flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" /> Activity Timeline
                    </span>
                    {activityExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {activityExpanded && (
                    <div id="ticket-activity-timeline" className="space-y-2 mt-2">
                      {activeActivity.map((act) => (
                        <div key={act.id} className="text-xs text-slate-500 flex justify-between gap-2">
                          <span>
                            <strong className="text-slate-700 dark:text-slate-300">
                              {act.actor_name}:
                            </strong>{' '}
                            {act.action}
                          </span>
                          <span className="shrink-0">
                            {new Date(act.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
        )
      )}

      {deleteConfirmOpen && selectMode && (
        <div className="fixed inset-0 z-[80] bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-red-50 dark:bg-red-950/50 p-2 text-red-600 dark:text-red-400">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 id="bulk-delete-title" className="text-lg font-bold text-slate-900 dark:text-white">
                  Delete {selectedTicketIds.size} ticket(s)?
                </h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  This also deletes all their issues and cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(false)}
                disabled={bulkDeleteLoading}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBulkDelete}
                disabled={bulkDeleteLoading || selectedTicketIds.size === 0}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {bulkDeleteLoading ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email Employee Dialog */}
      {emailTicket && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSendEmail}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Email Employee</h3>
              <button type="button" onClick={() => setEmailTicket(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-slate-500">
              To: <strong>{emailTicket.holder_email || 'No email on record'}</strong> •{' '}
              {emailTicket.ticket_number}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase text-slate-500">
                Message Template
              </label>
              <select
                value={emailTemplate}
                onChange={(e) => setEmailTemplate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="working">We are working on your issue</option>
                <option value="resolved">Your issue has been resolved</option>
                <option value="custom">Custom message</option>
              </select>
            </div>

            {emailTemplate === 'custom' && (
              <textarea
                required
                rows={4}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder="Write a custom update for the employee..."
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEmailTicket(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingEmail || !emailTicket.holder_email}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {sendingEmail ? 'Sending...' : 'Send Email'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
