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
  const activePageRef = useRef(activePage);
  const [stats, setStats] = useState({ pending: 0, completed: 0, totalHolders: 0 });
  const [toasts, setToasts] = useState([]);
  const [realtimeTick, setRealtimeTick] = useState(0);
  const [newTicketCount, setNewTicketCount] = useState(0);

  useEffect(() => {
    activePageRef.current = activePage;
    if (activePage === 'tickets') setNewTicketCount(0);
  }, [activePage]);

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

  useEffect(() => {
    if (!itUser) return;
    refreshStats();

    // Supabase Realtime live updates for tickets, ticket_issues, and laptop_holders
    if (!supabase) return;
    const channel = supabase
      .channel('symnax-dashboard-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, (payload) => {
        if (payload.eventType === 'INSERT' && activePageRef.current !== 'tickets') {
          setNewTicketCount((count) => count + 1);
        }
        refreshStats();
        setRealtimeTick((t) => t + 1);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_issues' }, () => {
        refreshStats();
        setRealtimeTick((t) => t + 1);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'laptop_holders' }, () => {
        refreshStats();
        setRealtimeTick((t) => t + 1);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [itUser, refreshStats]);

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
