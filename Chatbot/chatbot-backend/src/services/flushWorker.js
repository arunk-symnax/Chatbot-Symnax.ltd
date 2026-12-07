import { env, isSupabaseConfigured } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { createDashboardTicketWithRetry } from './dashboardClient.js';
import { sendFallbackTicketEmail } from './fallbackMailer.js';

let isRunning = false;
let intervalHandle = null;

function buildTicketPayload(staged) {
  return {
    employeeId: staged.employee_id,
    serialNo: staged.serial_no,
    raisedByName: staged.raised_by_name,
    phone: staged.phone || null,
    brand: staged.brand || null,
    model: staged.model || null,
    priority: staged.priority,
    issues: (staged.staged_issues || []).map((i) => ({
      categoryCode: i.category_code,
      description: i.description
    })),
    idempotencyKey: staged.id
  };
}

export async function runFlushCycle() {
  if (isRunning || !isSupabaseConfigured()) return;
  isRunning = true;

  try {
    const supabase = getSupabaseAdmin();
    const nowIso = new Date().toISOString();

    // 1. Flush expired staged tickets -> dashboard-backend
    const { data: dueTickets, error: dueErr } = await supabase
      .from('staged_tickets')
      .select('*, staged_issues ( category_code, description )')
      .eq('sent', false)
      .lte('expires_at', nowIso)
      .order('created_at', { ascending: true })
      .limit(20);

    if (dueErr) throw dueErr;

    for (const staged of dueTickets || []) {
      const payload = buildTicketPayload(staged);
      if (payload.issues.length === 0) {
        await supabase.from('staged_tickets').update({ sent: true, sent_at: nowIso }).eq('id', staged.id);
        continue;
      }

      try {
        const res = await createDashboardTicketWithRetry(payload);
        await supabase
          .from('staged_tickets')
          .update({
            sent: true,
            sent_at: new Date().toISOString(),
            dashboard_ticket_id: res.ticket?.id || null,
            dashboard_ticket_number: res.ticket?.ticket_number || null
          })
          .eq('id', staged.id);
        console.log(`[Flush] Staged ${staged.reference_code} -> Dashboard ${res.ticket?.ticket_number}`);
      } catch (err) {
        console.error(`[Flush Failed] ${staged.reference_code}:`, err.message);

        // Queue in pending_deliveries & send urgent IT fallback email once
        const { data: existingPending } = await supabase
          .from('pending_deliveries')
          .select('*')
          .eq('idempotency_key', staged.id)
          .maybeSingle();

        let alreadyEmailed = existingPending?.emailed || false;
        if (!alreadyEmailed) {
          const mailRes = await sendFallbackTicketEmail({
            referenceCode: staged.reference_code,
            payload,
            errorReason: err.message
          });
          alreadyEmailed = mailRes.success;
        }

        await supabase.from('pending_deliveries').upsert(
          {
            idempotency_key: staged.id,
            staged_ticket_id: staged.id,
            payload,
            attempts: (existingPending?.attempts || 0) + 1,
            last_error: err.message,
            emailed: alreadyEmailed
          },
          { onConflict: 'idempotency_key' }
        );

        // Mark staged as sent so pending_deliveries owns retries from here
        await supabase
          .from('staged_tickets')
          .update({ sent: true, sent_at: new Date().toISOString() })
          .eq('id', staged.id);
      }
    }

    // 2. Retry unresolved pending_deliveries
    const { data: pendingRows, error: pendErr } = await supabase
      .from('pending_deliveries')
      .select('*')
      .is('resolved_at', null)
      .order('created_at', { ascending: true })
      .limit(20);

    if (pendErr) throw pendErr;

    for (const row of pendingRows || []) {
      try {
        const res = await createDashboardTicketWithRetry(row.payload);
        await supabase
          .from('pending_deliveries')
          .update({ resolved_at: new Date().toISOString(), last_error: null })
          .eq('id', row.id);

        if (row.staged_ticket_id) {
          await supabase
            .from('staged_tickets')
            .update({
              dashboard_ticket_id: res.ticket?.id || null,
              dashboard_ticket_number: res.ticket?.ticket_number || null
            })
            .eq('id', row.staged_ticket_id);
        }
        console.log(`[Retry Worker] Recovered pending delivery ${row.idempotency_key}`);
      } catch (retryErr) {
        await supabase
          .from('pending_deliveries')
          .update({
            attempts: row.attempts + 1,
            last_error: retryErr.message
          })
          .eq('id', row.id);
      }
    }
  } catch (err) {
    console.error('[FlushWorker cycle error]', err.message);
  } finally {
    isRunning = false;
  }
}

export function startFlushWorker() {
  if (intervalHandle) return;
  const ms = Math.max(5, env.flushIntervalSeconds) * 1000;
  intervalHandle = setInterval(runFlushCycle, ms);
  console.log(`[FlushWorker] Started (every ${env.flushIntervalSeconds}s, STAGING_MINUTES=${env.stagingMinutes})`);
}

export function stopFlushWorker() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
