'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormDialog, useCloseDialog } from '@/components/ui/form-dialog';
import { Field } from '@/components/Field';

function Fields({ projectId }: { projectId: string }) {
  const router = useRouter();
  const close = useCloseDialog();
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ name: '', amount: '', frequency: 'monthly', start_date: today });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const res = await fetch('/api/subscriptions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, project_id: projectId }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error || 'Something went wrong.');
    router.refresh();
    if (data.failed?.length) return setError(`Subscription saved, but: ${data.failed[0].error} It will be tried again by the daily job.`);
    close();
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Name" span2>
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Hosting & support" className="input" autoFocus />
      </Field>
      <Field label="Amount (₹)">
        <input type="number" min={0} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="input font-mono" />
      </Field>
      <Field label="Billed">
        <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className="input">
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
      </Field>
      <Field label="First invoice date" span2>
        <input type="date" min={today} value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="input" />
      </Field>
      <p className="col-span-2 text-[12px] text-muted">
        Each invoice is created and emailed to the client automatically.{form.start_date <= today ? ' The first one goes out as soon as you save.' : ''}
      </p>
      {error && <div className="col-span-2 text-neg text-sm">{error}</div>}
      <Button onClick={save} disabled={busy || !form.name.trim() || !(Number(form.amount) > 0)} className="col-span-2 justify-self-end">
        {busy ? 'Saving…' : 'Add subscription'}
      </Button>
    </div>
  );
}

export function AddSubscription({ projectId }: { projectId: string }) {
  return (
    <FormDialog variant="outline" size="sm" trigger={<><Plus size={13} /> Add subscription</>} title="Add subscription" description="A repeating fee on top of the project budget.">
      <Fields projectId={projectId} />
    </FormDialog>
  );
}

export function StopSubscription({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function stop() {
    if (!window.confirm(`Stop "${name}"? No more invoices will be created. Existing invoices stay.`)) return;
    setBusy(true);
    const res = await fetch(`/api/subscriptions/${id}`, { method: 'DELETE' });
    setBusy(false);
    if (!res.ok) return window.alert('Could not stop the subscription.');
    router.refresh();
  }
  return (
    <Button variant="ghost" size="sm" onClick={stop} disabled={busy}>
      Stop
    </Button>
  );
}
