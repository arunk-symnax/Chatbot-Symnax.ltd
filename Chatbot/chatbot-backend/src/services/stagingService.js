import crypto from 'crypto';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';

export function normalizeCode(val) {
  return String(val || '').trim().toUpperCase();
}

export function formatRemaining(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  if (mins > 0 && secs > 0) return `${mins} minute${mins > 1 ? 's' : ''} ${secs} second${secs > 1 ? 's' : ''}`;
  if (mins > 0) return `${mins} minute${mins > 1 ? 's' : ''}`;
  return `${secs} second${secs !== 1 ? 's' : ''}`;
}

export function generateReferenceCode() {
  return `REQ-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

export async function createStagedTicket({
  employeeId,
  serialNo,
  raisedByName,
  phone,
  brand,
  model,
  priority,
  issues
}) {
  const supabase = getSupabaseAdmin();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.stagingMinutes * 60 * 1000);
  const referenceCode = generateReferenceCode();

  const { data: staged, error: ticketErr } = await supabase
    .from('staged_tickets')
    .insert({
      reference_code: referenceCode,
      employee_id: normalizeCode(employeeId),
      serial_no: normalizeCode(serialNo),
      raised_by_name: raisedByName,
      phone: phone || null,
      brand: brand || null,
      model: model || null,
      priority,
      created_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      sent: false
    })
    .select('*')
    .single();

  if (ticketErr) throw ticketErr;

  const issueRows = issues.map((iss) => ({
    staged_ticket_id: staged.id,
    category_code: iss.categoryCode.toLowerCase(),
    description: iss.description
  }));

  const { error: issErr } = await supabase.from('staged_issues').insert(issueRows);
  if (issErr) throw issErr;

  return {
    ...staged,
    issues: issueRows,
    remainingSeconds: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))
  };
}

export async function findActiveStagedTicket(employeeId, serialNo) {
  const supabase = getSupabaseAdmin();
  const cleanEmp = normalizeCode(employeeId);
  const cleanSerial = normalizeCode(serialNo);

  const { data, error } = await supabase
    .from('staged_tickets')
    .select('*, staged_issues ( id, category_code, description, created_at )')
    .eq('employee_id', cleanEmp)
    .eq('serial_no', cleanSerial)
    .eq('sent', false)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const remainingSeconds = Math.max(
    0,
    Math.floor((new Date(data.expires_at).getTime() - Date.now()) / 1000)
  );
  if (remainingSeconds <= 0) return null;

  return {
    ...data,
    issues: data.staged_issues || [],
    remainingSeconds
  };
}

export async function appendIssuesToStagedTicket(stagedId, priority, issues) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc('append_staged_issues_atomic', {
    p_staged_id: stagedId,
    p_priority: priority,
    p_issues: issues
  });

  if (error) throw error;
  return data;
}
