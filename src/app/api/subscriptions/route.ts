import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne } from '@/lib/db';
import { appUrl } from '@/lib/email';
import { hasEmail, runSubscriptions } from '@/lib/subscriptions';

export const dynamic = 'force-dynamic';

// Adds a subscription. If it starts today, its first invoice is made (and emailed) straight away.
export async function POST(req: NextRequest) {
  const { project_id, name, amount, frequency, start_date } = await req.json();
  const value = Math.round(Number(amount) * 100) / 100;
  if (!name?.trim()) return NextResponse.json({ error: 'Give the subscription a name.' }, { status: 400 });
  if (!(value > 0)) return NextResponse.json({ error: 'Enter an amount above zero.' }, { status: 400 });
  if (!['monthly', 'yearly'].includes(frequency)) return NextResponse.json({ error: 'Choose monthly or yearly.' }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start_date ?? '')) return NextResponse.json({ error: 'Choose the first billing date.' }, { status: 400 });
  // A past date would create and email a backlog of invoices at once.
  const check = await queryOne<{ ok: boolean }>('SELECT $1::date >= current_date AS ok', [start_date]);
  if (!check?.ok) return NextResponse.json({ error: 'The first billing date cannot be in the past.' }, { status: 400 });
  if (!(await hasEmail(project_id))) return NextResponse.json({ error: 'Add the client’s email first, so invoices can be sent.' }, { status: 400 });
  const row = await query<{ id: string }>('INSERT INTO subscriptions (project_id, name, amount, frequency, start_date) VALUES ($1, $2, $3, $4, $5) RETURNING id', [project_id, name.trim(), value, frequency, start_date]);
  const run = await runSubscriptions(appUrl(req.nextUrl.origin), row[0].id);
  return NextResponse.json({ id: row[0].id, ...run }, { status: 201 });
}
