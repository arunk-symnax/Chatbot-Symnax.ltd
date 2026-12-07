import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  BookOpen,
  HelpCircle,
  Phone,
  Mail,
  Globe,
  MapPin,
  Building2,
  Activity,
  RefreshCw
} from 'lucide-react';
import { CHATBOT_API_BASE, fetchServiceHealth } from '../../lib/api.js';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

export function UserGuideModal({ open, onClose }) {
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-semibold">Symnax IT Portal — User Guide</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto space-y-5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          <section>
            <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
              1. Knowledge Base (Laptop Holders)
            </h3>
            <p>
              Manage company employees and their assigned laptops. Click the <strong>Action Bar</strong> button between the live overview cards and the table to reveal icon actions:
            </p>
            <ul className="list-disc pl-5 mt-1.5 space-y-1">
              <li><strong>Add Holder:</strong> Registers a new employee + serial number and emails their welcome serial details.</li>
              <li><strong>Select:</strong> Toggles row checkboxes on/off so you can delete multiple holders cleanly.</li>
              <li><strong>Email Icon (in table):</strong> Hover to preview the email address; click to send full laptop details (Laptop Name, Model, Serial No) directly to the employee.</li>
              <li><strong>Delete:</strong> Permanently removes both the holder record and all associated tickets after confirmation.</li>
            </ul>
          </section>

          <section>
            <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
              2. Tickets & 5-Minute Chatbot Holding Window
            </h3>
            <p>
              Employees submit issues through the Symnax Laptop Support Chatbot. New issues stay in the chatbot&apos;s staging area for <strong>5 minutes</strong> (so the employee can append extra problems) before flushing to this dashboard. Multiple tickets per laptop are supported.
            </p>
            <ul className="list-disc pl-5 mt-1.5 space-y-1">
              <li><strong>Status Colors:</strong> Tickets show a <strong>Red dot</strong> while Pending. A ticket turns <strong>Dark Green (Completed)</strong> only when every single issue inside it is marked Completed.</li>
              <li><strong>Side Panel:</strong> Click the left status ribbon or <strong>three dots (•••)</strong> on any ticket card to inspect descriptions and update each issue&apos;s status.</li>
              <li><strong>Advanced Filter:</strong> Click the funnel icon on the top right to multi-select Issue Categories, Priority, and Status.</li>
            </ul>
          </section>

          <section>
            <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
              3. API Failure Email Fallback
            </h3>
            <p>
              If the Dashboard Backend goes offline, the Chatbot Backend retries 3 times, queues the ticket in Supabase <code>pending_deliveries</code>, and immediately emails full customer &amp; issue details to <strong>c.us@symnax.com</strong> so zero tickets are lost.
            </p>
          </section>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function SupportModal({ open, onClose }) {
  const [health, setHealth] = useState({ dashboard: null, chatbot: null, checking: false });

  async function checkAll() {
    setHealth((prev) => ({ ...prev, checking: true }));
    const [d, c] = await Promise.all([
      fetchServiceHealth(API_BASE),
      fetchServiceHealth(CHATBOT_API_BASE)
    ]);
    setHealth({ dashboard: d, chatbot: c, checking: false });
  }

  useEffect(() => {
    if (open) checkAll();
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-semibold">Symnax Analytics — Support</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-sm">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
                <Activity className="w-4 h-4 text-blue-600" />
                Live System Health
              </span>
              <button
                onClick={checkAll}
                className="text-xs flex items-center gap-1 text-blue-600 hover:underline"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${health.checking ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Dashboard Backend</div>
                <div className={`font-semibold mt-0.5 ${health.dashboard?.online ? 'text-emerald-600' : 'text-red-600'}`}>
                  {health.dashboard?.online ? '● Online' : '● Offline'}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500">Chatbot Backend</div>
                <div className={`font-semibold mt-0.5 ${health.chatbot?.online ? 'text-emerald-600' : 'text-red-600'}`}>
                  {health.chatbot?.online ? '● Online' : '● Offline'}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3 text-slate-700 dark:text-slate-300">
            <div className="flex items-start gap-3">
              <Building2 className="w-4 h-4 text-cyan-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-slate-900 dark:text-white">Corporate &amp; Legal</div>
                <div>Building No. 1, Tansen Marg, New Delhi, India</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-cyan-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-slate-900 dark:text-white">Business Headquarters</div>
                <div>203, Level-2, Tower 4, Assotech Business Cresterra, Noida Sector-135, Uttar Pradesh, India - 201304</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Phone className="w-4 h-4 text-cyan-600 shrink-0" />
              <span>+91 9971902001</span>
            </div>
            <div className="flex items-center gap-3">
              <Globe className="w-4 h-4 text-cyan-600 shrink-0" />
              <span>www.symnax.com</span>
            </div>
            <div className="flex items-center gap-3">
              <Mail className="w-4 h-4 text-cyan-600 shrink-0" />
              <a href="mailto:c.us@symnax.com" className="text-blue-600 hover:underline">
                c.us@symnax.com
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
