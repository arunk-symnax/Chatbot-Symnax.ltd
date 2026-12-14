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

function wrapSymnaxEmail(title, bodyHtml) {
  return `
  <div style="font-family: 'Segoe UI', Arial, sans-serif; background:#f4f7fb; padding:24px; color:#111827;">
    <div style="max-width:600px; margin:0 auto; background:#ffffff; border-radius:12px; overflow:hidden; border:1px solid #e5e7eb;">
      <div style="background:#0B1221; padding:20px 24px; color:#ffffff;">
        <div style="font-size:20px; font-weight:700; letter-spacing:0.3px;">
          <span style="color:#00A8E8;">Sym</span>nax Analytics
        </div>
        <div style="font-size:12px; color:#94a3b8; margin-top:4px;">IT Asset & Laptop Support Portal</div>
      </div>
      <div style="padding:24px;">
        <h2 style="margin:0 0 14px; font-size:18px; color:#0f172a;">${title}</h2>
        ${bodyHtml}
      </div>
      <div style="background:#f8fafc; padding:16px 24px; border-top:1px solid #e5e7eb; font-size:12px; color:#64748b; line-height:1.6;">
        <strong>Symnax Analytics</strong><br/>
        Corporate & Legal: Building No. 1, Tansen Marg, New Delhi, India<br/>
        Business HQ: 203, Level-2, Tower 4, Assotech Business Cresterra, Noida Sector-135, UP - 201304<br/>
        Phone: +91 9971902001 | Web: www.symnax.com | Email: c.us@symnax.com
      </div>
    </div>
  </div>`;
}

async function logEmail({ type, toAddress, subject, ticketId = null, holderId = null, success, error = null }) {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('email_log').insert({
      type,
      to_address: toAddress,
      subject,
      ticket_id: ticketId,
      holder_id: holderId,
      success,
      error
    });
  } catch (logErr) {
    console.error('[email_log insert failed]', logErr.message);
  }
}

export async function sendEmail({ type, to, subject, html, ticketId = null, holderId = null }) {
  const mailer = getTransporter();
  if (!mailer) {
    const msg = env.smtp.mock
      ? 'SMTP_MOCK enabled (logged locally)'
      : 'SMTP credentials not configured in dashboard-backend/.env';
    console.info(`[Email skipped/mocked] To: ${to} | Subject: ${subject} | Reason: ${msg}`);
    await logEmail({
      type,
      toAddress: to,
      subject,
      ticketId,
      holderId,
      success: env.smtp.mock,
      error: env.smtp.mock ? null : msg
    });
    return { sent: env.smtp.mock, mocked: true, reason: msg };
  }

  try {
    await mailer.sendMail({
      from: env.smtp.from,
      to,
      subject,
      html
    });
    await logEmail({ type, toAddress: to, subject, ticketId, holderId, success: true });
    return { sent: true, mocked: false };
  } catch (err) {
    console.error('[sendEmail failed]', err.message);
    await logEmail({
      type,
      toAddress: to,
      subject,
      ticketId,
      holderId,
      success: false,
      error: err.message
    });
    return { sent: false, mocked: false, reason: err.message };
  }
}

export async function sendHolderWelcomeEmail(holder) {
  const subject = `Welcome to Symnax Analytics IT — Your Laptop Serial Number (${holder.laptop_serial_no})`;
  const html = wrapSymnaxEmail(
    'Your Company Laptop Has Been Registered',
    `
    <p>Hello <strong>${holder.username}</strong>,</p>
    <p>Your laptop assignment has been registered in the Symnax Analytics IT Knowledge Base. Please keep these details safe for future IT support requests:</p>
    <table style="width:100%; border-collapse:collapse; margin:16px 0; font-size:14px;">
      <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Employee ID</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${holder.employee_id}</td></tr>
      <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Laptop Name</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${holder.laptop_name || 'N/A'}</td></tr>
      <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Laptop Model</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${holder.laptop_model || 'N/A'}</td></tr>
      <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Laptop Serial No</strong></td><td style="padding:8px; border:1px solid #e5e7eb; font-weight:700; color:#0070F3;">${holder.laptop_serial_no}</td></tr>
    </table>
    <p>If you experience any hardware or software issues, open the Support Chatbot using your Employee ID and Laptop Serial Number.</p>
    `
  );
  return sendEmail({
    type: 'holder_added',
    to: holder.email,
    subject,
    html,
    holderId: holder.id
  });
}

export async function sendHolderLaptopDetailsEmail(holder) {
  const subject = `Your Laptop Information — ${holder.laptop_name || 'Laptop'} (${holder.laptop_serial_no})`;
  const html = wrapSymnaxEmail(
    'Your Assigned Laptop Details',
    `
    <p>Hello <strong>${holder.username}</strong>,</p>
    <p>Here are your assigned laptop details from Symnax Analytics IT Support:</p>
    <table style="width:100%; border-collapse:collapse; margin:16px 0; font-size:14px;">
      <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Employee ID</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${holder.employee_id}</td></tr>
      <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Laptop Name</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${holder.laptop_name || 'Company Laptop'}</td></tr>
      <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Model</strong></td><td style="padding:8px; border:1px solid #e5e7eb;">${holder.laptop_model || 'Standard Issue'}</td></tr>
      <tr><td style="padding:8px; border:1px solid #e5e7eb; background:#f8fafc;"><strong>Laptop Serial No</strong></td><td style="padding:8px; border:1px solid #e5e7eb; font-weight:700; color:#0070F3;">${holder.laptop_serial_no}</td></tr>
    </table>
    <p>Please reach out to IT at <strong>c.us@symnax.com</strong> or <strong>+91 9971902001</strong> if any information needs correction.</p>
    `
  );
  return sendEmail({
    type: 'laptop_details',
    to: holder.email,
    subject,
    html,
    holderId: holder.id
  });
}

export async function sendTicketStatusEmail({ ticket, toEmail, template, customMessage }) {
  let heading = 'Update on Your Support Ticket';
  let messageBody = '';

  if (template === 'working') {
    heading = `We Are Working on Ticket ${ticket.ticket_number}`;
    messageBody = `<p>Our IT Support team is actively investigating your reported laptop issues for serial number <strong>${ticket.laptop_serial_no}</strong>. We will notify you as soon as the work is completed.</p>`;
  } else if (template === 'resolved') {
    heading = `Your Ticket ${ticket.ticket_number} Has Been Resolved`;
    messageBody = `<p>All reported issues on your laptop (Serial No: <strong>${ticket.laptop_serial_no}</strong>) under ticket <strong>${ticket.ticket_number}</strong> have been marked as completed by our IT team.</p>`;
  } else {
    heading = `Update Regarding Ticket ${ticket.ticket_number}`;
    messageBody = `<p>${String(customMessage || '').replace(/\n/g, '<br/>')}</p>`;
  }

  const subject = `[Symnax IT] ${heading}`;
  const html = wrapSymnaxEmail(
    heading,
    `
    <p>Hello <strong>${ticket.raised_by_name}</strong>,</p>
    ${messageBody}
    <p style="margin-top:16px; font-size:13px; color:#475569;">
      <strong>Ticket Number:</strong> ${ticket.ticket_number}<br/>
      <strong>Employee ID:</strong> ${ticket.employee_id}<br/>
      <strong>Current Status:</strong> ${String(ticket.status).toUpperCase()}
    </p>
    `
  );

  return sendEmail({
    type: 'status_update',
    to: toEmail,
    subject,
    html,
    ticketId: ticket.id
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendTicketResolutionEmail({ ticket, toEmail }) {
  const formatIndiaDate = (value) => {
    if (!value || !Number.isFinite(new Date(value).getTime())) return 'date unavailable';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).format(new Date(value));
  };
  const createdDate = formatIndiaDate(ticket.created_at);
  const completedIssues = (ticket.ticket_issues || []).filter(
    (issue) => issue.status === 'completed'
  );
  const completedCategories = [
    ...new Set(completedIssues.map((issue) => issue.issue_categories?.label || 'Other'))
  ];
  const pendingCategories = [
    ...new Set(
      (ticket.ticket_issues || [])
        .filter((issue) => issue.status === 'pending')
        .map((issue) => issue.issue_categories?.label || 'Other')
    )
  ];
  const windowMs = env.reraiseWindowDays * 24 * 60 * 60 * 1000;
  const reraises = ticket.ticket_reraises || [];
  const issueResolutionDetails = completedIssues
    .map((issue) => {
      const label = issue.issue_categories?.label || 'Other';
      const resolvedAt = issue.resolved_at;
      const resolvedAtMs = resolvedAt ? new Date(resolvedAt).getTime() : NaN;
      const matchingReraise = reraises.find(
        (reraise) =>
          Number.isFinite(resolvedAtMs) &&
          new Date(reraise.created_at).getTime() <= resolvedAtMs &&
          (reraise.issue_ids || []).some((id) => String(id) === String(issue.id))
      );
      const resolutionText = Number.isFinite(resolvedAtMs)
        ? `Resolved${matchingReraise ? ' again' : ''} on ${formatIndiaDate(resolvedAt)}`
        : 'Resolution date unavailable';
      const deadlineText = Number.isFinite(resolvedAtMs)
        ? `Reraise open until ${formatIndiaDate(new Date(resolvedAtMs + windowMs))}`
        : `You may reraise this issue within ${env.reraiseWindowDays} days of resolution`;
      const reraiseText = matchingReraise
        ? `Reraised on ${formatIndiaDate(matchingReraise.created_at)}. `
        : '';
      return `<li><strong>${escapeHtml(label)}</strong> — ${reraiseText}${resolutionText}. ${deadlineText}.</li>`;
    })
    .join('');
  const categoryList = (items) =>
    items.length ? items.map(escapeHtml).join(', ') : 'None';
  const heading = `All Issues Resolved — Ticket ${escapeHtml(ticket.ticket_number)}`;
  const html = wrapSymnaxEmail(
    heading,
    `
    <p>Hello <strong>${escapeHtml(ticket.raised_by_name)}</strong>,</p>
    <p>Our IT Support team has completed all reported issues for your laptop. Your ticket is now resolved.</p>
    <p>You may reraise each resolved issue within ${env.reraiseWindowDays} days of its resolution.</p>
    <p style="font-size:13px; color:#475569;">
      <strong>Ticket Number:</strong> ${escapeHtml(ticket.ticket_number)}<br/>
      <strong>Issue Created:</strong> ${escapeHtml(createdDate)}<br/>
      <strong>Completed Categories:</strong> ${categoryList(completedCategories)}<br/>
      <strong>Pending Categories:</strong> ${categoryList(pendingCategories)}
    </p>
    <ul style="font-size:13px; color:#475569; line-height:1.7;">
      ${issueResolutionDetails}
    </ul>
    `
  );
  const subject = `[Symnax IT] All issues resolved — ${ticket.ticket_number}`;
  return sendEmail({
    type: 'status_update',
    to: toEmail,
    subject,
    html,
    ticketId: ticket.id
  });
}
