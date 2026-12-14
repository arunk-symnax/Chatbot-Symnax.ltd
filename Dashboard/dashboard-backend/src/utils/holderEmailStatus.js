export function attachLatestHolderEmailStatus(holders, emailLogs) {
  const latestStatusByHolder = new Map();

  for (const log of emailLogs) {
    const current = latestStatusByHolder.get(log.holder_id);
    const logTime = Date.parse(log.sent_at);
    const currentTime = current ? Date.parse(current.sent_at) : -Infinity;
    if (
      !current ||
      logTime > currentTime ||
      (logTime === currentTime && Number(log.id) > Number(current.id))
    ) {
      latestStatusByHolder.set(log.holder_id, log);
    }
  }

  return holders.map((holder) => {
    const latestLog = latestStatusByHolder.get(holder.id);
    return {
      ...holder,
      laptop_email_status: latestLog ? (latestLog.success ? 'sent' : 'failed') : null
    };
  });
}
