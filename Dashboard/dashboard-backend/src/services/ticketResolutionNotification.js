import { sendTicketResolutionEmail } from './emailService.js';

export async function notifyTicketResolved(supabase, ticketId) {
  const { data: ticket, error } = await supabase
    .from('tickets')
    .select(
      `
      id, ticket_number, raised_by_name, employee_id, laptop_serial_no, created_at, reraise_count,
      resolution_email_sent_at, resolution_email_claimed_at, status,
      laptop_holders ( email ),
      ticket_issues ( id, status, resolved_at, issue_categories ( label ) )
    `
    )
    .eq('id', ticketId)
    .maybeSingle();

  if (error) throw error;
  if (!ticket) throw new Error(`Ticket ${ticketId} not found after issue update`);
  if (ticket.status !== 'completed' || ticket.resolution_email_sent_at) {
    return { sent: false, skipped: true };
  }

  const toEmail = ticket.laptop_holders?.email;
  if (!toEmail) {
    return { sent: false, reason: 'No email address found for this ticket holder' };
  }

  if (ticket.reraise_count > 0) {
    const { data: reraises, error: reraisesError } = await supabase
      .from('ticket_reraises')
      .select('created_at, issue_ids')
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: false });
    if (reraisesError) throw reraisesError;
    ticket.ticket_reraises = reraises || [];
  } else {
    ticket.ticket_reraises = [];
  }

  const claimedAt = new Date().toISOString();
  const claimExpiresAt = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: claim, error: claimError } = await supabase
    .from('tickets')
    .update({ resolution_email_claimed_at: claimedAt })
    .eq('id', ticketId)
    .eq('status', 'completed')
    .is('resolution_email_sent_at', null)
    .or(`resolution_email_claimed_at.is.null,resolution_email_claimed_at.lt.${claimExpiresAt}`)
    .select('id')
    .maybeSingle();

  if (claimError) throw claimError;
  if (!claim) return { sent: false, skipped: true };

  let emailResult;
  try {
    emailResult = await sendTicketResolutionEmail({ ticket, toEmail });
  } catch (sendError) {
    const { error: releaseError } = await supabase
      .from('tickets')
      .update({ resolution_email_claimed_at: null })
      .eq('id', ticketId)
      .eq('resolution_email_claimed_at', claimedAt);
    if (releaseError) {
      console.error('[ticket resolution email] Could not release notification claim:', releaseError.message);
    }
    throw sendError;
  }

  if (emailResult.sent) {
    const { error: sentError } = await supabase
      .from('tickets')
      .update({
        resolution_email_sent_at: new Date().toISOString(),
        resolution_email_claimed_at: null
      })
      .eq('id', ticketId)
      .eq('resolution_email_claimed_at', claimedAt);
    if (sentError) {
      console.error('[ticket resolution email] Email sent, but completion could not be recorded:', sentError.message);
    }
  } else {
    const { error: releaseError } = await supabase
      .from('tickets')
      .update({ resolution_email_claimed_at: null })
      .eq('id', ticketId)
      .eq('resolution_email_claimed_at', claimedAt);
    if (releaseError) {
      console.error('[ticket resolution email] Could not release notification claim:', releaseError.message);
    }
  }

  return emailResult;
}
