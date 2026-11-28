import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';

export const dynamic = 'force-dynamic';

// Stops a subscription. It is kept, so its past invoices stay tracked as subscription money.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await query('UPDATE subscriptions SET active = false WHERE id = $1 RETURNING id', [id]);
  if (!row.length) return NextResponse.json({ error: 'Subscription not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
