import { env } from '../config/env.js';
import {
  checkEmployee,
  verifyHolder,
  getPendingIssues,
  getTicketForReraise,
  reraiseDashboardTicket,
  getCategories,
  getContacts
} from '../services/dashboardClient.js';
import {
  normalizeCode,
  formatRemaining,
  createStagedTicket,
  findActiveStagedTicket,
  appendIssuesToStagedTicket
} from '../services/stagingService.js';
import { updateSession } from '../services/sessionStore.js';

const BRANDS = ['Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'Apple', 'Other'];
const SEVERITIES = [
  { id: 'sev_high', label: "I can't work at all", value: 'high' },
  { id: 'sev_medium', label: 'Partly working', value: 'medium' },
  { id: 'sev_low', label: 'Minor issue', value: 'low' }
];

function menuReply(greetingText = 'What would you like to do?') {
  return {
    messages: [greetingText],
    buttons: [
      { id: 'menu_get_details', label: 'Get details' },
      { id: 'menu_create_new', label: 'Create new issue' },
      { id: 'menu_add_existing', label: 'Add in the existing issue' },
      { id: 'menu_reraise', label: 'Ticket reraise' }
    ],
    inputMode: 'buttons',
    placeholder: 'Choose an option above...'
  };
}

function formatContactsBlock(contacts) {
  return [
    `IT Contacts (${contacts.company_name || 'Symnax Analytics'}):`,
    `Phone: ${contacts.contact_phone || '+91 9971902001'}`,
    `Email: ${contacts.support_email || 'c.us@symnax.com'}`,
    `Hours: ${contacts.working_hours || 'Mon to Sat, 9:30 AM to 6:30 PM IST'}`
  ].join('\n');
}

function backToMenuBtn() {
  return { id: 'action_main_menu', label: 'Main menu' };
}

function severityLabel(val) {
  if (val === 'high') return 'High';
  if (val === 'medium') return 'Medium';
  return 'Low';
}

function formatKolkataDate(value) {
  if (!value) return 'date unavailable';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(new Date(value));
}

function formatReraiseWindow(days) {
  return `${days} day${days === 1 ? '' : 's'}`;
}

function reraiseSelectionReply(data, message = '') {
  const selection = data.reraiseTicket;
  const selectedIds = selection.selectedIssueIds || [];
  const pendingText = selection.pendingIssues.length
    ? `\nStill pending: ${selection.pendingIssues.join(', ')}`
    : '';
  const tooOldText = (selection.tooOldIssues || [])
    .map(
      (issue) =>
        `\nToo old to reraise: ${issue.categoryLabel} (resolved ${formatKolkataDate(issue.resolvedAt)})`
    )
    .join('');
  const buttons = selection.completedIssues.map((issue) => ({
    id: `reraise_toggle:${issue.id}`,
    label: `${issue.categoryLabel} - Reraise`,
    selected: selectedIds.includes(issue.id)
  }));
  if (selectedIds.length > 0) {
    buttons.push({ id: 'reraise_done', label: 'Done' });
  }
  buttons.push(backToMenuBtn());
  return {
    messages: [
      ...(message ? [message] : []),
      `Which resolved issues from ${selection.ticketNumber} would you like to reraise?${pendingText}${tooOldText}`
    ],
    buttons,
    inputMode: 'buttons'
  };
}

export async function getInitialGreeting() {
  return {
    messages: [
      "Hello! I'm the Symnax Analytics Laptop Support Assistant.\nI can help with problems on your company laptop.\nWhat would you like to do?"
    ],
    buttons: [
      { id: 'menu_get_details', label: 'Get details' },
      { id: 'menu_create_new', label: 'Create new issue' },
      { id: 'menu_add_existing', label: 'Add in the existing issue' },
      { id: 'menu_reraise', label: 'Ticket reraise' }
    ],
    inputMode: 'buttons',
    placeholder: 'Choose an option above...'
  };
}

export async function processUserMessage(session, { text = '', buttonId = '' }) {
  const input = String(text || '').trim();
  const action = String(buttonId || '').trim();

  // Global navigation shortcuts
  if (action === 'action_main_menu' || input.toLowerCase() === 'main menu') {
    await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });
    return menuReply('How can I help you next?');
  }

  if (action === 'action_done_bye') {
    const name = session.data?.raisedByName || '';
    await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });
    return {
      messages: [`Thank you${name ? `, ${name}` : ''}. Have a great day!`],
      buttons: [backToMenuBtn()],
      inputMode: 'buttons',
      placeholder: 'Click Main menu to start another request'
    };
  }

  let flow = session.flow || 'menu';
  let step = session.step || 'start';
  let data = { ...(session.data || {}) };
  let retryCount = session.retry_count || 0;

  // Main menu selection
  if (flow === 'menu' || step === 'start') {
    if (action === 'menu_get_details' || input.toLowerCase() === 'get details') {
      flow = 'get_details';
      step = 'ask_employee_id';
      data = {};
      retryCount = 0;
    } else if (action === 'menu_create_new' || input.toLowerCase() === 'create new issue') {
      flow = 'create_new';
      step = 'ask_employee_id';
      data = { draftIssues: [] };
      retryCount = 0;
    } else if (action === 'menu_add_existing' || input.toLowerCase() === 'add in the existing issue') {
      flow = 'add_existing';
      step = 'ask_employee_id';
      data = { draftIssues: [] };
      retryCount = 0;
    } else if (
      action === 'menu_reraise' ||
      ['ticket reraise', 'reraise'].includes(input.toLowerCase())
    ) {
      flow = 'reraise';
      step = 'ask_employee_id';
      data = {};
      retryCount = 0;
    } else {
      return menuReply("Sorry, I didn't understand. Please choose one of the options.");
    }

    await updateSession(session.session_id, { flow, step, data, retry_count: 0 });
    return {
      messages: ['Please enter your Employee ID.'],
      buttons: [backToMenuBtn()],
      inputMode: 'text',
      placeholder: 'e.g. EMP1042'
    };
  }

  if (step === 'reraise_expired') {
    if (action === 'menu_create_new' || input.toLowerCase() === 'create new issue') {
      data.draftIssues = [];
      const activeStaged = await findActiveStagedTicket(data.employeeId, data.serialNo);
      if (activeStaged) {
        data.activeStaged = {
          id: activeStaged.id,
          referenceCode: activeStaged.reference_code,
          existingCategories: activeStaged.issues.map((issue) =>
            issue.category_code.toLowerCase()
          ),
          priority: activeStaged.priority,
          issues: activeStaged.issues,
          remainingSeconds: activeStaged.remainingSeconds
        };
        await updateSession(session.session_id, {
          flow: 'create_new',
          step: 'confirm_staged_choice',
          data,
          retry_count: 0
        });
        return {
          messages: [
            `You already have an open request (${activeStaged.reference_code}) with ${formatRemaining(activeStaged.remainingSeconds)} left.\nWould you like to add to it or create a separate one?`
          ],
          buttons: [
            { id: 'choice_add_to_it', label: 'Add to it' },
            { id: 'choice_create_separate', label: 'Create a separate one' },
            backToMenuBtn()
          ],
          inputMode: 'buttons'
        };
      }

      await updateSession(session.session_id, {
        flow: 'create_new',
        step: 'confirm_name',
        data,
        retry_count: 0
      });
      return {
        messages: [`Is your name ${data.raisedByName}?`],
        buttons: [
          { id: 'name_yes', label: 'Yes' },
          { id: 'name_change', label: 'No, change it' },
          backToMenuBtn()
        ],
        inputMode: 'buttons'
      };
    }

    return {
      messages: [
        `The time period for reraising this ticket has ended. Tickets can only be reraised within ${formatReraiseWindow(data.reraiseWindowDays)} of being resolved. Please create a new issue now.`
      ],
      buttons: [
        { id: 'menu_create_new', label: 'Create new issue' },
        backToMenuBtn()
      ],
      inputMode: 'buttons'
    };
  }

  // Step: Ask Employee ID (shared across all flows)
  if (step === 'ask_employee_id') {
    if (action === 'action_try_again') {
      return {
        messages: ['Please enter your Employee ID.'],
        buttons: [backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'e.g. EMP1042'
      };
    }

    const empId = normalizeCode(input);
    if (!empId) {
      return {
        messages: ['Please enter a valid Employee ID.'],
        buttons: [backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'e.g. EMP1042'
      };
    }

    let checkRes;
    try {
      checkRes = await checkEmployee(empId);
    } catch {
      const contacts = await getContacts();
      return {
        messages: [
          `Unable to verify Employee ID right now because the IT server is unreachable.\n\n${formatContactsBlock(contacts)}`
        ],
        buttons: [backToMenuBtn()],
        inputMode: 'buttons'
      };
    }

    if (!checkRes.exists) {
      const nextRetry = retryCount + 1;
      if (nextRetry >= 3) {
        const contacts = await getContacts();
        await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });
        return {
          messages: [
            `I'm sorry, I still could not find that Employee ID. Please contact our IT team directly:\n\n${formatContactsBlock(contacts)}`
          ],
          buttons: [backToMenuBtn()],
          inputMode: 'buttons'
        };
      }
      await updateSession(session.session_id, { retry_count: nextRetry });
      return {
        messages: ['Wrong employee ID. I could not find it in our records. Please check and enter it again.'],
        buttons: [{ id: 'action_try_again', label: 'Try again' }, backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'Re-enter Employee ID...'
      };
    }

    data.employeeId = empId;
    data.holderName = checkRes.name;
    await updateSession(session.session_id, { flow, step: 'ask_serial', data, retry_count: 0 });
    return {
      messages: [
        'Thank you. Please enter your laptop serial number.\n(You can find it on the sticker under your laptop.)'
      ],
      buttons: [backToMenuBtn()],
      inputMode: 'text',
      placeholder: 'e.g. DL5420X9A1'
    };
  }

  // Step: Ask Laptop Serial No (shared across all flows)
  if (step === 'ask_serial') {
    if (action === 'action_try_again') {
      return {
        messages: ['Please enter your laptop serial number.'],
        buttons: [backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'e.g. DL5420X9A1'
      };
    }

    const serial = normalizeCode(input);
    if (!serial) {
      return {
        messages: ['Please enter a valid laptop serial number.'],
        buttons: [backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'e.g. DL5420X9A1'
      };
    }

    let verifyRes;
    try {
      verifyRes = await verifyHolder(data.employeeId, serial);
    } catch {
      const contacts = await getContacts();
      return {
        messages: [`System error while verifying serial number.\n\n${formatContactsBlock(contacts)}`],
        buttons: [backToMenuBtn()],
        inputMode: 'buttons'
      };
    }

    if (!verifyRes.valid) {
      const nextRetry = retryCount + 1;
      if (nextRetry >= 3) {
        const contacts = await getContacts();
        await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });
        return {
          messages: [
            `I still could not match that serial number to your Employee ID. Please contact IT directly:\n\n${formatContactsBlock(contacts)}`
          ],
          buttons: [backToMenuBtn()],
          inputMode: 'buttons'
        };
      }
      await updateSession(session.session_id, { retry_count: nextRetry });
      return {
        messages: [
          'I could not find a laptop with that serial number for your Employee ID. Please check the sticker and try again.'
        ],
        buttons: [{ id: 'action_try_again', label: 'Try again' }, backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'Re-enter serial number...'
      };
    }

    data.serialNo = verifyRes.holder.laptop_serial_no;
    data.raisedByName = verifyRes.holder.username;
    data.defaultBrand = verifyRes.holder.laptop_name || '';
    data.defaultModel = verifyRes.holder.laptop_model || '';

    if (flow === 'reraise') {
      await updateSession(session.session_id, {
        flow,
        step: 'ask_reraise_ticket',
        data,
        retry_count: 0
      });
      return {
        messages: ['Which ticket number do you want to reraise?'],
        buttons: [backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'e.g. TKT-20261213-0004'
      };
    }

    // FLOW 1: GET DETAILS
    if (flow === 'get_details') {
      const [pendingRes, activeStaged] = await Promise.all([
        getPendingIssues(data.employeeId, data.serialNo).catch(() => ({ tickets: [] })),
        findActiveStagedTicket(data.employeeId, data.serialNo).catch(() => null)
      ]);

      const lines = [];
      if (activeStaged) {
        const left = formatRemaining(activeStaged.remainingSeconds);
        lines.push(`Pending Request (${activeStaged.reference_code}) — Being sent to IT in ${left}:`);
        activeStaged.issues.forEach((iss, i) => {
          lines.push(`  ${i + 1}. ${iss.category_code.toUpperCase()} — ${iss.description}`);
        });
        lines.push('');
      }

      const tickets = pendingRes.tickets || [];
      if (tickets.length > 0) {
        lines.push('Here are your pending issues on the IT Dashboard:\n');
        for (const t of tickets) {
          const dt = new Date(t.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
          lines.push(`Ticket ${t.ticketNumber} (raised ${dt}, Priority: ${severityLabel(t.priority)})`);
          t.issues.forEach((iss, idx) => {
            lines.push(`  ${idx + 1}. ${iss.categoryLabel} — Pending\n     ${iss.description}`);
          });
          lines.push('');
        }
        lines.push('Issues that IT has already completed are not shown.');
      }

      await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });

      if (lines.length === 0) {
        return {
          messages: ['You have no pending issues for this laptop.'],
          buttons: [{ id: 'menu_create_new', label: 'Create new issue' }, backToMenuBtn()],
          inputMode: 'buttons'
        };
      }

      return {
        messages: [lines.join('\n')],
        buttons: [backToMenuBtn(), { id: 'action_done_bye', label: "No, that's all" }],
        inputMode: 'buttons'
      };
    }

    // FLOW 3: ADD IN THE EXISTING ISSUE
    if (flow === 'add_existing') {
      const activeStaged = await findActiveStagedTicket(data.employeeId, data.serialNo);
      if (!activeStaged) {
        await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });
        return {
          messages: [
            `I could not find an open request for this laptop.\nRequests can be changed for ${env.stagingMinutes} minutes after they are created. Previous requests have already been sent to the IT team.\nTo report another problem, please create a new issue.`
          ],
          buttons: [
            { id: 'menu_create_new', label: 'Create new issue' },
            { id: 'menu_get_details', label: 'Get details' },
            backToMenuBtn()
          ],
          inputMode: 'buttons'
        };
      }

      data.stagedId = activeStaged.id;
      data.referenceCode = activeStaged.reference_code;
      data.existingCategories = activeStaged.issues.map((i) => i.category_code.toLowerCase());
      data.priority = activeStaged.priority;
      data.draftIssues = [];

      const categories = await getCategories();
      const remainingCategories = categories.filter(
        (c) => !data.existingCategories.includes(c.code.toLowerCase())
      );

      if (remainingCategories.length === 0) {
        await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });
        return {
          messages: [
            `Your open request (${activeStaged.reference_code}) already includes all available issue categories.`
          ],
          buttons: [backToMenuBtn()],
          inputMode: 'buttons'
        };
      }

      const currentSummary = activeStaged.issues
        .map((iss, idx) => `  ${idx + 1}. ${iss.category_code.toUpperCase()}: ${iss.description}`)
        .join('\n');

      await updateSession(session.session_id, { flow, step: 'issue_pick_category', data, retry_count: 0 });
      return {
        messages: [
          `I found your open request (${activeStaged.reference_code}).\nYou can add to it for ${formatRemaining(activeStaged.remainingSeconds)} more.\n\nCurrent issues:\n${currentSummary}\n\nWhich other problem would you like to add?`
        ],
        buttons: [
          ...remainingCategories.map((c) => ({ id: `cat_${c.code}`, label: c.label })),
          backToMenuBtn()
        ],
        inputMode: 'buttons'
      };
    }

    // FLOW 2: CREATE NEW ISSUE — Check if active staged request already exists (Spec R8)
    const activeStaged = await findActiveStagedTicket(data.employeeId, data.serialNo);
    if (activeStaged) {
      data.activeStaged = {
        id: activeStaged.id,
        referenceCode: activeStaged.reference_code,
        existingCategories: activeStaged.issues.map((i) => i.category_code.toLowerCase()),
        priority: activeStaged.priority,
        issues: activeStaged.issues,
        remainingSeconds: activeStaged.remainingSeconds
      };
      await updateSession(session.session_id, { flow, step: 'confirm_staged_choice', data, retry_count: 0 });
      return {
        messages: [
          `You already have an open request (${activeStaged.reference_code}) with ${formatRemaining(activeStaged.remainingSeconds)} left.\nWould you like to add to it or create a separate one?`
        ],
        buttons: [
          { id: 'choice_add_to_it', label: 'Add to it' },
          { id: 'choice_create_separate', label: 'Create a separate one' },
          backToMenuBtn()
        ],
        inputMode: 'buttons'
      };
    }

    await updateSession(session.session_id, { flow, step: 'confirm_name', data, retry_count: 0 });
    return {
      messages: [`Is your name ${data.raisedByName}?`],
      buttons: [
        { id: 'name_yes', label: 'Yes' },
        { id: 'name_change', label: 'No, change it' },
        backToMenuBtn()
      ],
      inputMode: 'buttons'
    };
  }

  if (step === 'ask_reraise_ticket') {
    if (action === 'action_try_again') {
      return {
        messages: ['Which ticket number do you want to reraise?'],
        buttons: [backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'e.g. TKT-20261213-0004'
      };
    }

    const ticketNumber = input.toUpperCase();
    let ticket;
    try {
      if (!/^TKT-\d{8}-\d{4}$/.test(ticketNumber)) {
        const error = new Error('Invalid ticket number');
        error.statusCode = 404;
        throw error;
      }
      const lookup = await getTicketForReraise(data.employeeId, data.serialNo, ticketNumber);
      ticket = { ...lookup.ticket, issues: lookup.issues || [] };
    } catch (err) {
      if (!err.statusCode || err.statusCode >= 500) {
        const contacts = await getContacts();
        await updateSession(session.session_id, {
          flow: 'menu',
          step: 'start',
          data: {},
          retry_count: 0
        });
        return {
          messages: [
            `I cannot look up that ticket right now because the IT system is unavailable.\n\n${formatContactsBlock(contacts)}`
          ],
          buttons: [backToMenuBtn()],
          inputMode: 'buttons'
        };
      }

      const nextRetry = retryCount + 1;
      if (nextRetry >= 3) {
        const contacts = await getContacts();
        await updateSession(session.session_id, {
          flow: 'menu',
          step: 'start',
          data: {},
          retry_count: 0
        });
        return {
          messages: [
            `I could not find that ticket for your verified Employee ID and laptop serial number. Please contact IT directly:\n\n${formatContactsBlock(contacts)}`
          ],
          buttons: [backToMenuBtn()],
          inputMode: 'buttons'
        };
      }
      await updateSession(session.session_id, { retry_count: nextRetry });
      return {
        messages: [
          'I could not find that ticket for your verified Employee ID and laptop serial number. Check the ticket number and try again.'
        ],
        buttons: [{ id: 'action_try_again', label: 'Try again' }, backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'e.g. TKT-20261213-0004'
      };
    }

    const issues = ticket.issues || [];
    const resolvedIssues = issues.filter((issue) => issue.status === 'completed');
    const pendingIssues = issues
      .filter((issue) => issue.status === 'pending')
      .map((issue) => issue.categoryLabel);
    if (resolvedIssues.length === 0) {
      await updateSession(session.session_id, {
        flow: 'menu',
        step: 'start',
        data: {},
        retry_count: 0
      });
      return {
        messages: ['This ticket has not been resolved yet, so it cannot be reraised.'],
        buttons: [backToMenuBtn()],
        inputMode: 'buttons'
      };
    }

    const completedIssues = resolvedIssues
      .filter((issue) => issue.reraiseEligible)
      .map((issue) => ({
        id: Number(issue.id),
        categoryLabel: issue.categoryLabel,
        resolvedAt: issue.resolvedAt
      }));
    const tooOldIssues = resolvedIssues
      .filter((issue) => !issue.reraiseEligible)
      .map((issue) => ({
        categoryLabel: issue.categoryLabel,
        resolvedAt: issue.resolvedAt
      }));
    if (!ticket.reraiseEligible || completedIssues.length === 0) {
      data.reraiseWindowDays = ticket.reraiseWindowDays;
      await updateSession(session.session_id, {
        flow: 'reraise',
        step: 'reraise_expired',
        data,
        retry_count: 0
      });
      return {
        messages: [
          `The time period for reraising this ticket has ended. Tickets can only be reraised within ${formatReraiseWindow(ticket.reraiseWindowDays)} of being resolved. Please create a new issue now.`
        ],
        buttons: [
          { id: 'menu_create_new', label: 'Create new issue' },
          backToMenuBtn()
        ],
        inputMode: 'buttons'
      };
    }

    data.reraiseTicket = {
      ticketNumber: ticket.ticketNumber,
      completedIssues,
      pendingIssues,
      tooOldIssues,
      selectedIssueIds: []
    };
    data.reraiseWindowDays = ticket.reraiseWindowDays;
    await updateSession(session.session_id, {
      flow: 'reraise',
      step: 'reraise_select_issues',
      data,
      retry_count: 0
    });
    return reraiseSelectionReply(data);
  }

  if (step === 'reraise_select_issues') {
    if (action.startsWith('reraise_toggle:')) {
      const issueId = Number(action.slice('reraise_toggle:'.length));
      const availableIds = data.reraiseTicket.completedIssues.map((issue) => issue.id);
      if (!availableIds.includes(issueId)) {
        return reraiseSelectionReply(data, 'Please choose a resolved issue from this ticket.');
      }
      const selectedIds = data.reraiseTicket.selectedIssueIds || [];
      data.reraiseTicket.selectedIssueIds = selectedIds.includes(issueId)
        ? selectedIds.filter((id) => id !== issueId)
        : [...selectedIds, issueId];
      await updateSession(session.session_id, { data });
      return reraiseSelectionReply(data);
    }

    if (action === 'reraise_done') {
      if (!data.reraiseTicket.selectedIssueIds?.length) {
        return reraiseSelectionReply(data, 'Select at least one resolved issue before pressing Done.');
      }
      await updateSession(session.session_id, { step: 'reraise_reason', data });
      return {
        messages: ['Please tell us why you are raising this ticket again.'],
        buttons: [backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'Enter 5 to 500 characters...'
      };
    }

    return reraiseSelectionReply(data);
  }

  if (step === 'reraise_reason') {
    const reason = input.trim();
    if (reason.length < 5 || reason.length > 500) {
      return {
        messages: ['Please enter a reason between 5 and 500 characters.'],
        buttons: [backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'Enter 5 to 500 characters...'
      };
    }
    data.reraiseReason = reason;
    await updateSession(session.session_id, { step: 'reraise_confirm', data });
    const selectedIssues = data.reraiseTicket.completedIssues.filter((issue) =>
      data.reraiseTicket.selectedIssueIds.includes(issue.id)
    );
    return {
      messages: [
        `Please confirm reraising ${data.reraiseTicket.ticketNumber} for:\n${selectedIssues
          .map((issue) => `- ${issue.categoryLabel}`)
          .join('\n')}\n\nReason: ${reason}`
      ],
      buttons: [
        { id: 'reraise_submit', label: 'Submit' },
        { id: 'reraise_change_issues', label: 'Change issues' },
        backToMenuBtn()
      ],
      inputMode: 'buttons'
    };
  }

  if (step === 'reraise_confirm') {
    if (action === 'reraise_change_issues') {
      delete data.reraiseReason;
      await updateSession(session.session_id, { step: 'reraise_select_issues', data });
      return reraiseSelectionReply(data, 'Choose the resolved issues to reraise.');
    }

    if (action === 'reraise_submit') {
      if (data.reraiseCompleted) {
        return {
          messages: [data.reraiseCompleted],
          buttons: [backToMenuBtn()],
          inputMode: 'buttons'
        };
      }

      const contacts = await getContacts();
      try {
        const result = await reraiseDashboardTicket({
          ticketNumber: data.reraiseTicket.ticketNumber,
          employeeId: data.employeeId,
          serial: data.serialNo,
          issueIds: data.reraiseTicket.selectedIssueIds,
          reason: data.reraiseReason
        });
        const issueNames = result.reraisedIssues.map((issue) => issue.categoryLabel);
        const confirmation = `Your ticket ${result.ticketNumber} has been reraised for: ${issueNames.join(', ')}. Our IT team will look into it again.\n\n${formatContactsBlock(contacts)}`;
        await updateSession(session.session_id, {
          flow: 'menu',
          step: 'start',
          data: { reraiseCompleted: confirmation },
          retry_count: 0
        });
        return {
          messages: [confirmation],
          buttons: [backToMenuBtn()],
          inputMode: 'buttons'
        };
      } catch (err) {
        if (err.statusCode === 409) {
          await updateSession(session.session_id, {
            flow: 'reraise',
            step: 'reraise_expired',
            data,
            retry_count: 0
          });
          return {
            messages: [err.message],
            buttons: [
              { id: 'menu_create_new', label: 'Create new issue' },
              backToMenuBtn()
            ],
            inputMode: 'buttons'
          };
        }

        await updateSession(session.session_id, {
          flow: 'menu',
          step: 'start',
          data: {},
          retry_count: 0
        });
        return {
          messages: [
            `The ticket reraise could not be completed because the IT system is unavailable. Please contact IT directly.\n\n${formatContactsBlock(contacts)}`
          ],
          buttons: [backToMenuBtn()],
          inputMode: 'buttons'
        };
      }
    }
  }

  // Step: Spec R8 choice if active staged request exists during Create new issue
  if (step === 'confirm_staged_choice') {
    if (action === 'choice_add_to_it') {
      const st = data.activeStaged;
      const fresh = await findActiveStagedTicket(data.employeeId, data.serialNo);
      if (!fresh) {
        // Expired in the meantime -> proceed to create a new one
        await updateSession(session.session_id, { flow: 'create_new', step: 'confirm_name', data, retry_count: 0 });
        return {
          messages: [`That window just closed, so let's create a new request. Is your name ${data.raisedByName}?`],
          buttons: [
            { id: 'name_yes', label: 'Yes' },
            { id: 'name_change', label: 'No, change it' },
            backToMenuBtn()
          ],
          inputMode: 'buttons'
        };
      }

      data.stagedId = fresh.id;
      data.referenceCode = fresh.reference_code;
      data.existingCategories = fresh.issues.map((i) => i.category_code.toLowerCase());
      data.priority = fresh.priority;
      data.draftIssues = [];
      const categories = await getCategories();
      const remaining = categories.filter((c) => !data.existingCategories.includes(c.code.toLowerCase()));

      await updateSession(session.session_id, {
        flow: 'add_existing',
        step: 'issue_pick_category',
        data,
        retry_count: 0
      });

      return {
        messages: [
          `Adding to request ${st.referenceCode} (${formatRemaining(fresh.remainingSeconds)} left). Which problem would you like to add?`
        ],
        buttons: [...remaining.map((c) => ({ id: `cat_${c.code}`, label: c.label })), backToMenuBtn()],
        inputMode: 'buttons'
      };
    }

    if (action === 'choice_create_separate') {
      delete data.activeStaged;
      await updateSession(session.session_id, { flow: 'create_new', step: 'confirm_name', data, retry_count: 0 });
      return {
        messages: [`Is your name ${data.raisedByName}?`],
        buttons: [
          { id: 'name_yes', label: 'Yes' },
          { id: 'name_change', label: 'No, change it' },
          backToMenuBtn()
        ],
        inputMode: 'buttons'
      };
    }

    return {
      messages: ['Please choose [Add to it] or [Create a separate one].'],
      buttons: [
        { id: 'choice_add_to_it', label: 'Add to it' },
        { id: 'choice_create_separate', label: 'Create a separate one' },
        backToMenuBtn()
      ],
      inputMode: 'buttons'
    };
  }

  // Step: Confirm or Edit Name
  if (step === 'confirm_name') {
    if (action === 'name_yes') {
      await updateSession(session.session_id, { step: 'ask_phone', data });
      return {
        messages: ['What is your phone number? (optional)'],
        buttons: [{ id: 'phone_skip', label: 'Skip' }, backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'e.g. 9876543210 or click Skip'
      };
    }
    if (action === 'name_change') {
      await updateSession(session.session_id, { step: 'enter_name', data });
      return {
        messages: ['Please type your full name:'],
        buttons: [backToMenuBtn()],
        inputMode: 'text',
        placeholder: 'Enter your full name...'
      };
    }
    return {
      messages: [`Is your name ${data.raisedByName}?`],
      buttons: [
        { id: 'name_yes', label: 'Yes' },
        { id: 'name_change', label: 'No, change it' },
        backToMenuBtn()
      ],
      inputMode: 'buttons'
    };
  }

  if (step === 'enter_name') {
    if (input.length < 2) {
      return {
        messages: ['Please enter a valid name (at least 2 characters).'],
        buttons: [backToMenuBtn()],
        inputMode: 'text'
      };
    }
    data.raisedByName = input;
    await updateSession(session.session_id, { step: 'ask_phone', data });
    return {
      messages: ['What is your phone number? (optional)'],
      buttons: [{ id: 'phone_skip', label: 'Skip' }, backToMenuBtn()],
      inputMode: 'text',
      placeholder: 'e.g. 9876543210 or click Skip'
    };
  }

  if (step === 'ask_phone') {
    if (action === 'phone_skip') {
      data.phone = null;
    } else if (input) {
      data.phone = input;
    } else {
      return {
        messages: ['Please enter your phone number or press Skip.'],
        buttons: [{ id: 'phone_skip', label: 'Skip' }, backToMenuBtn()],
        inputMode: 'text'
      };
    }

    await updateSession(session.session_id, { step: 'ask_brand', data });
    return {
      messages: ['Which brand is your laptop?'],
      buttons: [...BRANDS.map((b) => ({ id: `brand_${b}`, label: b })), backToMenuBtn()],
      inputMode: 'buttons'
    };
  }

  if (step === 'ask_brand') {
    let brand = '';
    if (action.startsWith('brand_')) {
      brand = action.replace('brand_', '');
    } else if (input) {
      brand = input;
    } else {
      return {
        messages: ['Please choose your laptop brand:'],
        buttons: [...BRANDS.map((b) => ({ id: `brand_${b}`, label: b })), backToMenuBtn()],
        inputMode: 'buttons'
      };
    }
    data.brand = brand;
    await updateSession(session.session_id, { step: 'ask_model', data });
    return {
      messages: ['What is the model name? (shown on the sticker under your laptop)'],
      buttons: [backToMenuBtn()],
      inputMode: 'text',
      placeholder: data.defaultModel ? `e.g. ${data.defaultModel}` : 'e.g. Latitude 5420'
    };
  }

  if (step === 'ask_model') {
    if (!input) {
      return {
        messages: ['Please enter the laptop model name.'],
        buttons: [backToMenuBtn()],
        inputMode: 'text'
      };
    }
    data.model = input;
    await updateSession(session.session_id, { step: 'ask_severity', data });
    return {
      messages: ['How serious is the problem?'],
      buttons: [...SEVERITIES.map((s) => ({ id: s.id, label: s.label })), backToMenuBtn()],
      inputMode: 'buttons'
    };
  }

  if (step === 'ask_severity') {
    const picked = SEVERITIES.find((s) => s.id === action || s.label.toLowerCase() === input.toLowerCase());
    if (!picked) {
      return {
        messages: ['Please select how serious the problem is:'],
        buttons: [...SEVERITIES.map((s) => ({ id: s.id, label: s.label })), backToMenuBtn()],
        inputMode: 'buttons'
      };
    }
    data.priority = picked.value;

    const categories = await getCategories();
    await updateSession(session.session_id, { step: 'issue_pick_category', data });
    return {
      messages: ['What problem are you facing? Pick one:'],
      buttons: [...categories.map((c) => ({ id: `cat_${c.code}`, label: c.label })), backToMenuBtn()],
      inputMode: 'buttons'
    };
  }

  // ISSUE LOOP: Pick Category
  if (step === 'issue_pick_category') {
    if (action === 'issue_done') {
      if (!data.draftIssues || data.draftIssues.length === 0) {
        return {
          messages: ['Please pick at least one problem before pressing Done.'],
          buttons: [backToMenuBtn()],
          inputMode: 'buttons'
        };
      }
      await updateSession(session.session_id, { step: 'confirm_summary', data });
      return buildSummaryResponse(flow, data);
    }

    const categories = await getCategories();
    const chosenCodes = [
      ...(data.existingCategories || []),
      ...(data.draftIssues || []).map((d) => d.categoryCode.toLowerCase())
    ];
    const available = categories.filter((c) => !chosenCodes.includes(c.code.toLowerCase()));

    const selectedCode = action.startsWith('cat_') ? action.replace('cat_', '').toLowerCase() : '';
    const matched = available.find(
      (c) => c.code.toLowerCase() === selectedCode || c.label.toLowerCase() === input.toLowerCase()
    );

    if (!matched) {
      const buttons = available.map((c) => ({ id: `cat_${c.code}`, label: c.label }));
      if (data.draftIssues?.length > 0) buttons.push({ id: 'issue_done', label: 'Done, no more issues' });
      buttons.push(backToMenuBtn());
      return {
        messages: ['Please choose an issue category from the buttons below:'],
        buttons,
        inputMode: 'buttons'
      };
    }

    data.currentCategory = { code: matched.code, label: matched.label };
    await updateSession(session.session_id, { step: 'issue_describe', data });
    return {
      messages: [`Please describe the ${matched.label} problem.`],
      buttons: [backToMenuBtn()],
      inputMode: 'text',
      placeholder: `Describe your ${matched.label} issue...`
    };
  }

  // ISSUE LOOP: Describe Issue
  if (step === 'issue_describe') {
    if (input.length < 3) {
      return {
        messages: [`Please provide a brief description of the ${data.currentCategory?.label || 'laptop'} problem.`],
        buttons: [backToMenuBtn()],
        inputMode: 'text'
      };
    }

    const draftIssues = [...(data.draftIssues || [])];
    draftIssues.push({
      categoryCode: data.currentCategory.code,
      categoryLabel: data.currentCategory.label,
      description: input
    });
    data.draftIssues = draftIssues;
    delete data.currentCategory;

    const categories = await getCategories();
    const chosenCodes = [
      ...(data.existingCategories || []),
      ...draftIssues.map((d) => d.categoryCode.toLowerCase())
    ];
    const remaining = categories.filter((c) => !chosenCodes.includes(c.code.toLowerCase()));

    if (remaining.length === 0) {
      await updateSession(session.session_id, { step: 'confirm_summary', data });
      return buildSummaryResponse(flow, data);
    }

    await updateSession(session.session_id, { step: 'issue_pick_category', data });
    return {
      messages: ['Got it. Do you have another problem? Pick one, or press Done.'],
      buttons: [
        ...remaining.map((c) => ({ id: `cat_${c.code}`, label: c.label })),
        { id: 'issue_done', label: 'Done, no more issues' },
        backToMenuBtn()
      ],
      inputMode: 'buttons'
    };
  }

  // Step: Summary & Submit (Spec R12: nothing saved unless [Submit] is pressed)
  if (step === 'confirm_summary') {
    if (action === 'submit_cancel') {
      await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });
      return menuReply('Request cancelled. Nothing was submitted. What would you like to do?');
    }

    if (action === 'submit_edit') {
      if (flow === 'add_existing') {
        data.draftIssues = [];
        const categories = await getCategories();
        const remaining = categories.filter(
          (c) => !(data.existingCategories || []).includes(c.code.toLowerCase())
        );
        await updateSession(session.session_id, { step: 'issue_pick_category', data });
        return {
          messages: ['Let us re-enter the issues to add. Pick a problem:'],
          buttons: [...remaining.map((c) => ({ id: `cat_${c.code}`, label: c.label })), backToMenuBtn()],
          inputMode: 'buttons'
        };
      }
      data.draftIssues = [];
      await updateSession(session.session_id, { step: 'confirm_name', data });
      return {
        messages: [`Let's update your details. Is your name ${data.raisedByName}?`],
        buttons: [
          { id: 'name_yes', label: 'Yes' },
          { id: 'name_change', label: 'No, change it' },
          backToMenuBtn()
        ],
        inputMode: 'buttons'
      };
    }

    if (action === 'submit_confirm') {
      const contacts = await getContacts();

      if (flow === 'add_existing') {
        const result = await appendIssuesToStagedTicket(
          data.stagedId,
          data.priority,
          data.draftIssues.map((d) => ({ categoryCode: d.categoryCode, description: d.description }))
        );

        await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });

        if (!result?.ok) {
          return {
            messages: [
              'Sorry, the time to add has ended and your request has already been sent to the IT team. Please create a new issue if needed.'
            ],
            buttons: [{ id: 'menu_create_new', label: 'Create new issue' }, backToMenuBtn()],
            inputMode: 'buttons'
          };
        }

        const remSec = Math.max(
          0,
          Math.floor((new Date(result.expires_at).getTime() - Date.now()) / 1000)
        );
        return {
          messages: [
            `Added to request ${data.referenceCode}.\nIt will be sent to the IT team in about ${formatRemaining(remSec)}.\n\n${formatContactsBlock(contacts)}`
          ],
          buttons: [backToMenuBtn(), { id: 'action_done_bye', label: "No, that's all" }],
          inputMode: 'buttons'
        };
      }

      // Create staged ticket in Chatbot DB (5-minute holding window)
      const staged = await createStagedTicket({
        employeeId: data.employeeId,
        serialNo: data.serialNo,
        raisedByName: data.raisedByName,
        phone: data.phone,
        brand: data.brand,
        model: data.model,
        priority: data.priority,
        issues: data.draftIssues
      });

      const savedName = data.raisedByName;
      await updateSession(session.session_id, {
        flow: 'menu',
        step: 'start',
        data: { raisedByName: savedName },
        retry_count: 0
      });

      return {
        messages: [
          `Your issue has been registered.\nReference: ${staged.reference_code}\n\nYou can still add more problems to it for the next ${env.stagingMinutes} minutes (choose "Add in the existing issue" with your Employee ID and laptop serial number). After that it is sent to the IT team.\n\n${formatContactsBlock(contacts)}\n\nIs there anything else I can help you with?`
        ],
        buttons: [backToMenuBtn(), { id: 'action_done_bye', label: "No, that's all" }],
        inputMode: 'buttons'
      };
    }

    return buildSummaryResponse(flow, data);
  }

  // Fallback reset
  await updateSession(session.session_id, { flow: 'menu', step: 'start', data: {}, retry_count: 0 });
  return menuReply();
}

function buildSummaryResponse(flow, data) {
  const issuesText = (data.draftIssues || [])
    .map((iss, idx) => `  ${idx + 1}. ${iss.categoryLabel}: ${iss.description}`)
    .join('\n');

  if (flow === 'add_existing') {
    return {
      messages: [
        `Summary of what will be added to ${data.referenceCode}:\n${issuesText}\n\nSubmit these additions?`
      ],
      buttons: [
        { id: 'submit_confirm', label: 'Submit' },
        { id: 'submit_edit', label: 'Edit' },
        { id: 'submit_cancel', label: 'Cancel' }
      ],
      inputMode: 'buttons'
    };
  }

  return {
    messages: [
      `Summary:\n  Name: ${data.raisedByName}\n  Employee ID: ${data.employeeId}\n  Laptop: ${data.brand} ${data.model} (${data.serialNo})\n  Priority: ${severityLabel(data.priority)}\n\nIssues:\n${issuesText}\n\nIs everything correct?`
    ],
    buttons: [
      { id: 'submit_confirm', label: 'Submit' },
      { id: 'submit_edit', label: 'Edit' },
      { id: 'submit_cancel', label: 'Cancel' }
    ],
    inputMode: 'buttons'
  };
}
