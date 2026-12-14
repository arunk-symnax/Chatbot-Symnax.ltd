import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { apiRequest } from './lib/api.js';
import { supabase } from './lib/supabase.js';
import { useAutoHideScrollbar } from './hooks/useAutoHideScrollbar.js';
import Sidebar from './components/layout/Sidebar.jsx';
import ToastContainer from './components/Toast.jsx';
import LoginPage from './pages/LoginPage.jsx';
import KnowledgeBasePage from './pages/KnowledgeBasePage.jsx';
import TicketsPage from './pages/TicketsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import AdminPanelPage from './pages/AdminPanelPage.jsx';

function DashboardShell() {
  const { itUser, loading } = useAuth();
  useAutoHideScrollbar(null, true);
  const [activePage, setActivePage] = useState('tickets');
  const [stats, setStats] = useState({ pending: 0, completed: 0, totalHolders: 0 });
  const [toasts, setToasts] = useState([]);
  const [realtimeTick, setRealtimeTick] = useState(0);
  const [newTicketCount, setNewTicketCount] = useState(0);
  const observedTicketCountRef = useRef(null);
  const ticketCountCheckInFlightRef = useRef(false);
  const pendingRealtimeTicketInsertsRef = useRef(0);

  useEffect(() => {
    if (itUser) {
      setActivePage(itUser.role === 'admin' ? 'admin-panel' : 'tickets');
    }
  }, [itUser?.id, itUser?.role]);

  const addToast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshStats = useCallback(async () => {
    if (!itUser) return;
    try {
      const res = await apiRequest('/api/stats');
      setStats(res);
    } catch {}
  }, [itUser]);

  const checkForNewTickets = useCallback(async (ticketInserted = false) => {
    if (ticketCountCheckInFlightRef.current) {
      if (ticketInserted) pendingRealtimeTicketInsertsRef.current += 1;
      return;
    }
    ticketCountCheckInFlightRef.current = true;
    try {
      const response = await apiRequest('/api/tickets/counts');
      const currentTotal = Number(response.all);
      if (!Number.isFinite(currentTotal)) {
        throw new Error('Ticket count response was invalid');
      }

      const realtimeInserts =
        pendingRealtimeTicketInsertsRef.current + (ticketInserted ? 1 : 0);
      pendingRealtimeTicketInsertsRef.current = 0;
      const previousTotal = observedTicketCountRef.current;
      observedTicketCountRef.current = currentTotal;
      if (previousTotal === null) {
        if (realtimeInserts > 0) {
          setNewTicketCount((count) => count + realtimeInserts);
        }
        return;
      }
      const totalIncrease = Math.max(0, currentTotal - previousTotal, realtimeInserts);
      if (totalIncrease > 0) {
        setNewTicketCount((count) => count + totalIncrease);
      }
    } catch (err) {
      if (ticketInserted) pendingRealtimeTicketInsertsRef.current += 1;
      console.error('Unable to check for new ticket notifications:', err);
    } finally {
      ticketCountCheckInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!itUser) return;
    refreshStats();

    let disposed = false;
    let channel = null;
    let countPoll;

    async function startTicketUpdates() {
      await checkForNewTickets();
      if (disposed) return;

      countPoll = window.setInterval(() => checkForNewTickets(), 10000);
      if (!supabase) return;

      channel = supabase
        .channel('symnax-dashboard-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, (payload) => {
          if (payload.eventType === 'INSERT') checkForNewTickets(true);
          refreshStats();
          setRealtimeTick((tick) => tick + 1);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_issues' }, () => {
          refreshStats();
          setRealtimeTick((tick) => tick + 1);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'laptop_holders' }, () => {
          refreshStats();
          setRealtimeTick((tick) => tick + 1);
        })
        .subscribe((status, error) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.error('Dashboard Supabase Realtime subscription failed:', error || status);
          }
        });
    }

    startTicketUpdates();
    return () => {
      disposed = true;
      window.clearInterval(countPoll);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [itUser, refreshStats, checkForNewTickets]);

  const openTicketNotifications = useCallback(() => {
    setNewTicketCount(0);
    setActivePage('tickets');
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 text-sm">
        Loading Symnax Analytics IT Portal...
      </div>
    );
  }

  if (!itUser) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />
      <main className="flex-1 min-w-0 p-4 sm:p-8 pt-14 lg:pt-8 max-w-7xl mx-auto w-full">
        {activePage === 'knowledge-base' && (
          <KnowledgeBasePage
            stats={stats}
            onRefreshStats={refreshStats}
            addToast={addToast}
            newTicketCount={newTicketCount}
            onOpenTicketNotifications={openTicketNotifications}
          />
        )}
        {activePage === 'tickets' && (
          <TicketsPage
            onRefreshStats={refreshStats}
            addToast={addToast}
            realtimeTick={realtimeTick}
          />
        )}
        {activePage === 'settings' && <SettingsPage addToast={addToast} />}
        {activePage === 'admin-panel' && itUser?.role === 'admin' && (
          <AdminPanelPage addToast={addToast} />
        )}
      </main>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <DashboardShell />
      </AuthProvider>
    </ThemeProvider>
  );
}
