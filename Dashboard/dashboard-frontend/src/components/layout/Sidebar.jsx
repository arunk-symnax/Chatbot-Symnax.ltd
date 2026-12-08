import React, { useState } from 'react';
import {
  FolderKanban,
  Ticket,
  Settings,
  ShieldCheck,
  BookOpen,
  HelpCircle,
  LogOut,
  Menu,
  X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { UserGuideModal, SupportModal } from '../help/HelpModals.jsx';

export default function Sidebar({ activePage, onNavigate, ticketCounts }) {
  const { itUser, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);

  const navItems = [
    { id: 'knowledge-base', label: 'Knowledge Base', icon: FolderKanban },
    { id: 'tickets', label: 'Tickets', icon: Ticket, showBadges: true },
    { id: 'settings', label: 'Settings', icon: Settings },
    ...(itUser?.role === 'admin'
      ? [{ id: 'admin-panel', label: 'Admin Panel', icon: ShieldCheck }]
      : [])
  ];

  const handleNav = (id) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 w-64 select-none">
      {/* Brand Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/symnax-logo.png"
            alt="Symnax Analytics"
            className="h-9 w-auto object-contain rounded bg-white p-0.5"
          />
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white leading-none">
              Symnax
            </div>
            <div className="text-[11px] font-medium text-blue-600 dark:text-cyan-400">
              Analytics IT
            </div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
          className="lg:hidden p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                active
                  ? 'bg-slate-900 text-white dark:bg-slate-700 shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </span>

              {item.showBadges && (
                <span className="flex items-center gap-1" title="Pending / Completed tickets">
                  <span
                    className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold bg-red-500 text-white"
                    title="Pending tickets"
                  >
                    {ticketCounts?.pending ?? 0}
                  </span>
                  <span
                    className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold bg-emerald-800 text-white"
                    title="Completed tickets"
                  >
                    {ticketCounts?.completed ?? 0}
                  </span>
                </span>
              )}

            </button>
          );
        })}
      </nav>

      {/* Bottom Side Panel (HELP -> User Guide & Support + User Strip) */}
      <div className="mt-auto border-t border-slate-200 dark:border-slate-800 px-3 py-4 space-y-3 bg-slate-50/70 dark:bg-slate-900/80">
        <div>
          <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            HELP
          </div>
          <div className="space-y-1">
            <button
              onClick={() => setGuideOpen(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
            >
              <BookOpen className="w-4 h-4 text-slate-500" />
              <span>User Guide</span>
            </button>
            <button
              onClick={() => setSupportOpen(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
            >
              <HelpCircle className="w-4 h-4 text-slate-500" />
              <span>Support</span>
            </button>
          </div>
        </div>

        {/* Logged-in IT Staff Strip */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between px-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {itUser?.full_name || 'IT Support'}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {itUser?.role === 'admin' ? 'Admin' : 'IT Agent'}
            </div>
          </div>
          <button
            onClick={signOut}
            title="Sign out"
            className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      <UserGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <SupportModal open={supportOpen} onClose={() => setSupportOpen(false)} />
    </div>
  );

  return (
    <>
      {/* Mobile trigger */}
      <button
        onClick={() => setMobileOpen(true)}
        aria-expanded={mobileOpen}
        className="lg:hidden fixed top-3 left-3 z-40 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow"
        aria-label="Open menu"
      >
        <Menu className="w-5 h-5" />
      </button>

      {/* Desktop sidebar */}
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <button
            type="button"
            className="fixed inset-0 cursor-default bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
