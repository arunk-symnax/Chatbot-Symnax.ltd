import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';

let transporter = null;

function getTransporter() {
  if (env.smtp.mock) return null;
  if (!env.smtp.host || !env.smtp.user || !env.smtp.pass) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass
      }
    });
  }
  return transporter;
}

export async function sendFallbackTicketEmail({ referenceCode, payload, errorReason }) {
  const subject = `[URGENT - DASHBOARD API DOWN] Laptop Issue ${referenceCode} — ${payload.raisedByName} (${payload.employeeId})`;
  const issuesRows = (payload.issues || [])
    .map(
      (iss, idx) =>
        `<tr>
          <td style="padding:8px; border:1px solid #e5e7eb;">${idx + 1}</td>
          <td style="padding:8px; border:1px solid #e5e7eb;"><strong>${iss.categoryCode}</strong></td>
          <td style="padding:8px; border:1px solid #e5e7eb;">${iss.description}</td>
        </tr>`
    )
    .join('');

  const html = `
  <div style="font-family:'Segoe UI',Arial,sans-serif; background:#f8fafc; padding:24px; color:#111827;">
    <div style="max-width:640px; margin:0 auto; background:#ffffff; border-radius:12px; border:2px solid #dc2626; overflow:hidden;">
      <div style="background:#991b1b; color:#ffffff; padding:18px 24px;">
        <div style="font-size:18px; font-weight:700;">Symnax Analytics — Chatbot API Fallback Alert</div>
        <div style="font-size:13px; opacity:0.9; margin-top:4px;">Dashboard API was unreachable. Customer issue delivered directly to IT & queued for dashboard sync.</div>
      </div>
      <div style="padding:24px;">
        <p style="margin-top:0;"><strong>Reference Code:</strong> ${referenceCode}<br/>
        <strong>API Failure Reason:</strong> ${errorReason}</p>
        <table style="width:100%; border-collapse:collapse; margin:16px 0; font-size:14px;">
          <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Customer Name</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${payload.raisedByName}</td></tr>
          <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Employee ID</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${payload.employeeId}</td></tr>
          <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Phone</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${payload.phone || 'Not provided'}</td></tr>
          <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Laptop Serial No</strong></td><td style="padding:8px; border:1px solid #e5e7eb;"><strong>${payload.serialNo}</strong></td></tr>
          <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Brand / Model</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${payload.brand || ''} ${payload.model || ''}</td></tr>
          <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Priority</strong></td><td style="padding:8px; border:1px solid #e5e7eb; text-transform:uppercase; font-weight:700;">${payload.priority}</td></tr>
        </table>
        <h3 style="margin:18px 0 8px; font-size:15px;">Reported Issues</h3>
        <table style="width:100%; border-collapse:collapse; font-size:14px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:8px; border:1px solid #e5e7eb; text-align:left;">#</th>
              <th style="padding:8px; border:1px solid #e5e7eb; text-align:left;">Category</th>
              <th style="padding:8px; border:1px solid #e5e7eb; text-align:left;">Description</th>
            </tr>
          </thead>
          <tbody>${issuesRows}</tbody>
        </table>
        <p style="margin-top:18px; font-size:12px; color:#475569;">
          Note: Also queued in <code>pending_deliveries</code> with idempotency key <code>${payload.idempotencyKey}</code> so it will auto-appear on the dashboard once the API is back online.
        </p>
      </div>
    </div>
  </div>`;

  const mailer = getTransporter();
  let success = false;
  let errorMsg = null;

  if (!mailer) {
    errorMsg = env.smtp.mock ? null : 'SMTP not configured in chatbot-backend/.env';
    success = env.smtp.mock;
    console.warn(`[IT Fallback Email ${env.smtp.mock ? 'Mocked' : 'Skipped'}] To: ${env.itFallbackEmail} | ${subject}`);
  } else {
    try {
      await mailer.sendMail({
        from: env.smtp.from,
        to: env.itFallbackEmail,
        subject,
        html
      });
      success = true;
    } catch (err) {
      errorMsg = err.message;
      console.error('[IT Fallback Email Failed]', err.message);
    }
  }

  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('email_log').insert({
      type: 'it_fallback',
      to_address: env.itFallbackEmail,
      subject,
      success,
      error: errorMsg
    });
  } catch (logErr) {
    console.error('[email_log insert failed]', logErr.message);
  }

  return { success, error: errorMsg };
}
