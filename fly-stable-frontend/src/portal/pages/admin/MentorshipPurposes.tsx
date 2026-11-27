import { useState, type FormEvent } from 'react';
import { cn } from '../../lib/utils';
import { cmsApi, type MentorshipPurpose } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { InlineMessage, PageError, PageLoading } from '../../components/common/PageState';
import { Check, Empty, Field, SectionTitle, Toggle, actionButton, card, inputClass, primaryButton, rupees, useAction } from './adminUi';

type Draft = { name: string; description: string; price: string; is_active: boolean };

const toDraft = (purpose?: MentorshipPurpose): Draft => ({
  name: purpose?.name ?? '',
  description: purpose?.description ?? '',
  price: purpose ? String(Number(purpose.price)) : '',
  is_active: purpose?.is_active ?? true,
});

/** Shared checks for the create and edit forms; the server checks the same rules. */
const problem = (draft: Draft): string | null => {
  if (!draft.name.trim()) return 'Enter the purpose name.';
  if (!draft.description.trim()) return 'Enter a description.';
  const price = Number(draft.price);
  if (!draft.price.trim() || !Number.isFinite(price) || price <= 0) return 'Enter a price above ₹0.';
  if (!/^\d+(\.\d{1,2})?$/.test(draft.price.trim())) return 'Use at most two decimal places for the price.';
  return null;
};

/** Mentorship purposes students can book (name, description, price), and whether each is open. */
export default function MentorshipPurposes() {
  const purposes = useApi(cmsApi.purposes);
  const { busy, error, run } = useAction(purposes.reload);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div className="grid lg:grid-cols-[1fr_22rem] gap-6 items-start">
      <div className={cn(card, 'p-5')}>
        <SectionTitle>Mentorship purposes</SectionTitle>
        <p className="text-xs text-slate-500 -mt-2 mb-4">
          Students choose one of the active purposes when they book. Changing a price does not change bookings already made.
        </p>
        {error && <div className="mb-3"><InlineMessage tone="error">{error}</InlineMessage></div>}
        {purposes.loading && !purposes.data ? (
          <PageLoading />
        ) : purposes.error ? (
          <PageError error={purposes.error} onRetry={purposes.reload} />
        ) : (purposes.data ?? []).length === 0 ? (
          <Empty>No purposes yet. Add the first one.</Empty>
        ) : (
          <ul className="space-y-3">
            {(purposes.data ?? []).map((p) => (
              <li key={p.id} aria-label={p.name} className="border border-slate-100 rounded-xl p-4">
                {editing === p.id ? (
                  <PurposeForm
                    key={p.id}
                    title={`Edit ${p.name}`}
                    initial={toDraft(p)}
                    submitLabel="Save changes"
                    onCancel={() => setEditing(null)}
                    onSubmit={(draft) =>
                      cmsApi.updatePurpose(p.id, { name: draft.name.trim(), description: draft.description.trim(), price: draft.price.trim(), is_active: draft.is_active })
                    }
                    onSaved={() => {
                      setEditing(null);
                      purposes.reload();
                    }}
                  />
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="text-sm min-w-0">
                      <div className="font-black text-slate-900 break-words">
                        {p.name} <span className="text-slate-500 font-bold">· {rupees(p.price)}</span>
                      </div>
                      <p className="text-slate-500 whitespace-pre-line">{p.description}</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <Toggle
                        on={p.is_active}
                        onLabel="active"
                        offLabel="inactive"
                        title={p.is_active ? 'Hide from students' : 'Open for booking'}
                        disabled={busy === p.id}
                        onClick={() => run(p.id, () => cmsApi.updatePurpose(p.id, { is_active: !p.is_active }))}
                      />
                      <button type="button" onClick={() => setEditing(p.id)} className={cn(actionButton, 'border-slate-200 text-slate-600')}>
                        edit
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={cn(card, 'p-5')}>
        <PurposeForm title="New purpose" initial={toDraft()} submitLabel="Add purpose" onSubmit={(draft) => cmsApi.createPurpose({ ...draft, name: draft.name.trim(), description: draft.description.trim(), price: draft.price.trim() })} onSaved={purposes.reload} resetOnSave />
      </div>
    </div>
  );
}

function PurposeForm({
  title,
  initial,
  submitLabel,
  onSubmit,
  onSaved,
  onCancel,
  resetOnSave = false,
}: {
  title: string;
  initial: Draft;
  submitLabel: string;
  onSubmit: (draft: Draft) => Promise<unknown>;
  onSaved: () => void;
  onCancel?: () => void;
  resetOnSave?: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const [validation, setValidation] = useState<string | null>(null);
  const { busy, error, run } = useAction(onSaved);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const issue = problem(draft);
    setValidation(issue);
    if (issue) return;
    run('save', () => onSubmit(draft)).then((ok) => ok && resetOnSave && setDraft(initial));
  };

  return (
    <form onSubmit={submit} aria-label={title} className="space-y-3" noValidate>
      <SectionTitle>{title}</SectionTitle>
      {(validation || error) && <InlineMessage tone="error">{validation ?? error}</InlineMessage>}
      <Field label="Purpose name">
        <input className={inputClass} value={draft.name} maxLength={150} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Career Guidance" />
      </Field>
      <Field label="Description">
        <textarea
          className={cn(inputClass, 'min-h-24 font-normal')}
          value={draft.description}
          maxLength={2000}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          placeholder="Guidance about aviation career opportunities and career planning"
        />
      </Field>
      <Field label="Price (₹)">
        <input type="number" min={1} step="0.01" inputMode="decimal" className={inputClass} value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} placeholder="1500" />
      </Field>
      <Check label="Open for booking" checked={draft.is_active} onChange={(is_active) => setDraft({ ...draft, is_active })} />
      <div className="flex gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className={cn(actionButton, 'border-slate-200 text-slate-600 px-4')}>
            Cancel
          </button>
        )}
        <button className={cn(primaryButton, 'flex-1 py-3')} disabled={busy === 'save'}>
          {busy === 'save' ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
