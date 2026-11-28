import { query, queryOne, withTransaction } from './db';
import { emailConfigured } from './email';
import { getInvoiceProfile, newShareToken, nextInvoiceNumber } from './invoice';
import { sendInvoiceMail } from './invoiceMail';
import { NEXT_DATE_SQL } from './subscriptionSql';

// Makes the invoice for one due period. The row lock means two runs at once can't bill the same period twice.
async function billOnePeriod(subscriptionId: string): Promise<boolean> {
  const [number, profile] = await Promise.all([nextInvoiceNumber(), getInvoiceProfile()]);
  return withTransaction(async (db) => {
    const sub = (
      await db.query(
        `SELECT s.name, s.amount, s.frequency, s.project_id, ${NEXT_DATE_SQL} AS period FROM subscriptions s
         WHERE s.id = $1 AND s.active AND ${NEXT_DATE_SQL} <= current_date FOR UPDATE`,
        [subscriptionId]
      )
    ).rows[0];
    if (!sub) return false;
    const c = (
      await db.query(
        `SELECT p.client_id, p.service_line, cl.name, cl.contact_name, cl.contact_email, cl.contact_phone, cl.billing_address, cl.gstin, COALESCE(cl.payment_terms_days, 30) AS days
         FROM projects p LEFT JOIN clients cl ON cl.id = p.client_id WHERE p.id = $1`,
        [sub.project_id]
      )
    ).rows[0];
    const items = [{ description: `${sub.name} (${sub.frequency} subscription from ${sub.period})`, qty: 1, rate: Number(sub.amount) }];
    const billTo = { name: c.name ?? c.service_line, contact_name: c.contact_name ?? '', email: c.contact_email ?? '', phone: c.contact_phone ?? '', address: c.billing_address ?? '', gstin: c.gstin ?? '' };
    await db.query(
      `INSERT INTO invoices (number, client_id, project_id, subscription_id, amount, issue_date, due_date, status, share_token, items, terms_label, payment_terms, terms, bill_to)
       VALUES ($1, $2, $3, $4, $5, current_date, current_date + $6::int, 'due', $7, $8, $9, $10, $11, $12)`,
      [number, c.client_id, sub.project_id, subscriptionId, sub.amount, c.days, newShareToken(), JSON.stringify(items), profile.default_terms_label, profile.default_payment_terms, profile.default_terms, JSON.stringify(billTo)]
    );
    await db.query('UPDATE subscriptions SET periods_billed = periods_billed + 1 WHERE id = $1', [subscriptionId]);
    return true;
  });
}

// Creates every invoice that has fallen due, then emails any subscription invoice that has not gone out yet.
// A failed email is retried on the next run. Pass an id to run just one subscription.
export async function runSubscriptions(baseUrl: string | null, onlyId?: string) {
  const due = await query<{ id: string }>(`SELECT s.id FROM subscriptions s WHERE s.active AND ${NEXT_DATE_SQL} <= current_date AND ($1::uuid IS NULL OR s.id = $1)`, [onlyId ?? null]);
  let created = 0;
  const failed: { id: string; error: string }[] = [];
  for (const { id } of due) {
    try {
      // Catches up if the daily job missed some periods.
      while (await billOnePeriod(id)) created++;
    } catch (e: any) {
      failed.push({ id, error: String(e?.message ?? e) });
    }
  }
  let emailed = 0;
  if (baseUrl && emailConfigured()) {
    const unsent = await query<{ id: string }>(
      `SELECT iv.id FROM invoices iv JOIN subscriptions s ON s.id = iv.subscription_id
       WHERE s.active AND iv.status IN ('due','overdue') AND iv.emailed_at IS NULL AND NOT iv.reminders_paused
         AND COALESCE(iv.bill_to->>'email', '') <> '' AND ($1::uuid IS NULL OR s.id = $1)`,
      [onlyId ?? null]
    );
    for (const { id } of unsent) {
      const res = await sendInvoiceMail(id, { kind: 'invoice', baseUrl });
      if (res.ok) emailed++;
      else failed.push({ id, error: res.error });
    }
  }
  return { created, emailed, failed };
}

export async function hasEmail(projectId: string) {
  return !!(await queryOne(`SELECT 1 FROM projects p JOIN clients cl ON cl.id = p.client_id WHERE p.id = $1 AND COALESCE(cl.contact_email, '') <> ''`, [projectId]));
}
