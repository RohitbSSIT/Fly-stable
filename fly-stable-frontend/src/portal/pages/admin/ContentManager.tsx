import { useState, type FormEvent } from 'react';
import { ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { cmsApi, type AdminBook, type AdminContentBlock, type AdminModule, type AdminPart, type AdminSubject, type ContentType } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { InlineMessage, PageError, PageLoading } from '../../components/common/PageState';
import { Check, Empty, Field, SectionTitle, Toggle, actionButton, card, inputClass, primaryButton, useAction } from './adminUi';

/**
 * Library content: subjects → books → book content, with optional parts and chapters (backend "modules").
 * A book can hold content directly; both books and chapters have Free/Paid access settings.
 */
export default function ContentManager() {
  const [subject, setSubject] = useState<AdminSubject | null>(null);
  const [book, setBook] = useState<AdminBook | null>(null);
  const [module, setModule] = useState<AdminModule | null>(null);

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-3 gap-6">
        <Subjects
          selected={subject}
          onSelect={(s) => {
            setSubject(s);
            setBook(null);
            setModule(null);
          }}
        />
        {subject ? (
          <Books
            key={subject.id}
            subject={subject}
            selected={book}
            onSelect={(b) => {
              setBook(b);
              setModule(null);
            }}
          />
        ) : (
          <Placeholder text="Select a subject to manage its books." />
        )}
        {book ? <Modules key={book.id} book={book} selected={module} onSelect={setModule} /> : <Placeholder text="Select a book to manage its content and chapters." />}
      </div>
      {module ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <ContentBlocks key={`blocks-${module.id}`} parent={{ kind: 'chapter', id: module.id, title: module.title }} />
          <StudyMaterials key={`materials-${module.id}`} module={module} />
        </div>
      ) : book ? (
        // No chapter selected: the book's own content, shown to students as soon as they open the book.
        <ContentBlocks key={`book-${book.id}`} parent={{ kind: 'book', id: book.id, title: book.name }} />
      ) : null}
    </div>
  );
}

function Placeholder({ text }: { text: string }) {
  return <div className={cn(card, 'p-6 text-sm text-slate-400 flex items-center justify-center min-h-40')}>{text}</div>;
}

function ListItem({ active, onClick, title, meta }: { active: boolean; onClick: () => void; title: string; meta: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active}
      className={cn(
        'w-full flex items-center justify-between gap-3 text-left px-3 py-2.5 rounded-xl border transition-all',
        active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-100 hover:border-slate-300'
      )}
    >
      <span className="min-w-0">
        <span className="block text-sm font-bold truncate">{title}</span>
        <span className={cn('block text-[10px] font-black uppercase tracking-widest', active ? 'text-slate-300' : 'text-slate-400')}>{meta}</span>
      </span>
      <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
    </button>
  );
}

function Subjects({ selected, onSelect }: { selected: AdminSubject | null; onSelect: (s: AdminSubject) => void }) {
  const subjects = useApi(cmsApi.subjects);
  const { busy, error, run } = useAction(subjects.reload);
  const [form, setForm] = useState({ name: '', code: '' });

  const create = (e: FormEvent) => {
    e.preventDefault();
    run('new', () => cmsApi.createSubject({ name: form.name.trim(), code: form.code.trim().toUpperCase(), description: null })).then(
      (ok) => ok && setForm({ name: '', code: '' })
    );
  };

  return (
    <div className={cn(card, 'p-5')}>
      <SectionTitle>Subjects</SectionTitle>
      {error && <div className="mb-3"><InlineMessage tone="error">{error}</InlineMessage></div>}
      {subjects.loading && !subjects.data ? (
        <PageLoading />
      ) : subjects.error ? (
        <PageError error={subjects.error} onRetry={subjects.reload} />
      ) : (
        <div className="space-y-2 mb-5">
          {(subjects.data ?? []).length === 0 && <Empty>No subjects yet.</Empty>}
          {(subjects.data ?? []).map((s) => (
            <div key={s.id} className="space-y-1.5">
              <ListItem active={selected?.id === s.id} onClick={() => onSelect(s)} title={s.name} meta={`${s.code}${s.is_active ? '' : ' · inactive'}`} />
              {selected?.id === s.id && (
                <div className="flex flex-wrap gap-2 pl-1">
                  <Toggle
                    on={s.is_active}
                    onLabel="active"
                    offLabel="inactive"
                    disabled={busy === s.id}
                    onClick={() => run(s.id, () => cmsApi.updateSubject(s.id, { is_active: !s.is_active }))}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <form onSubmit={create} className="space-y-3 border-t border-slate-100 pt-4">
        <div className="grid grid-cols-3 gap-2">
          <Field label="New subject" className="col-span-2">
            <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Air Navigation" required minLength={2} />
          </Field>
          <Field label="Code">
            <input className={inputClass} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="NAV" required maxLength={20} />
          </Field>
        </div>
        <div className="flex items-center justify-end">
          <button className={primaryButton} disabled={busy === 'new' || !form.name.trim() || !form.code.trim()}>Add subject</button>
        </div>
      </form>
    </div>
  );
}


function Books({ subject, selected, onSelect }: { subject: AdminSubject; selected: AdminBook | null; onSelect: (b: AdminBook) => void }) {
  const books = useApi(() => cmsApi.books(subject.id), [subject.id]);
  const { busy, error, run } = useAction(books.reload);
  const [form, setForm] = useState({ name: '', is_free: false });


  return (
    <div className={cn(card, 'p-5')}>
      <SectionTitle>
        Books · {subject.name}
      </SectionTitle>
      {error && <div className="mb-3"><InlineMessage tone="error">{error}</InlineMessage></div>}
      {books.loading && !books.data ? (
        <PageLoading />
      ) : books.error ? (
        <PageError error={books.error} onRetry={books.reload} />
      ) : (
        <div className="space-y-2 mb-5">
          {(books.data ?? []).length === 0 && <Empty>No books yet.</Empty>}
          {(books.data ?? []).map((b) => (
            <div key={b.id} className="space-y-1.5">
              <ListItem
                active={selected?.id === b.id}
                onClick={() => onSelect(b)}
                title={b.name}
                meta={`${b.is_active ? 'active' : 'inactive'} · ${b.is_free ? 'free' : 'paid'}`}
              />
              {selected?.id === b.id && (
                <div className="pl-1">
                  <Toggle
                    on={b.is_active}
                    onLabel="active"
                    offLabel="inactive"
                    disabled={busy === b.id}
                    onClick={() => run(b.id, () => cmsApi.updateBook(b.id, { is_active: !b.is_active }).then(onSelect))}
                  />
                  {selected?.id === b.id && (
                    <BookEditor
                      key={`${selected.id}-${selected.name}-${selected.is_free}`}
                      book={selected}
                      busy={busy === selected.id}
                      onSave={(changes) => run(selected.id, () => cmsApi.updateBook(selected.id, changes).then(onSelect))}
                    />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run('new', () => cmsApi.createBook(subject.id, {
            name: form.name.trim(),
            description: null,
            is_free: form.is_free,
          })).then((ok) => ok && setForm({ name: '', is_free: false }));
        }}
        aria-label="Add book"
        className="space-y-3 border-t border-slate-100 pt-4"
      >
        <Field label="New book">
          <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Oxford ATPL Navigation" required minLength={2} />
        </Field>
        <div className="flex items-center justify-between gap-2">
          <Check label="Free book" checked={form.is_free} onChange={(is_free) => setForm({ ...form, is_free })} />
          <button className={primaryButton} disabled={busy === 'new' || form.name.trim().length < 2}>Add</button>
        </div>
      </form>
    </div>
  );
}

function BookEditor({ book, busy, onSave }: {
  book: AdminBook;
  busy: boolean;
  onSave: (changes: Pick<AdminBook, 'name' | 'is_free'>) => void;
}) {
  const [form, setForm] = useState({ name: book.name, is_free: book.is_free });
  const valid = form.name.trim().length >= 2;

  return (
    <form
      aria-label={`Edit book ${book.name}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave({ name: form.name.trim(), is_free: form.is_free });
      }}
      className="space-y-3 border border-slate-200 rounded-xl p-3 mt-3 bg-slate-50/50"
    >
      <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Edit book</div>
      <Field label="Book name">
        <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
      </Field>
      <div className="flex items-center justify-between gap-2">
        <Check label="Free book" checked={form.is_free} onChange={(is_free) => setForm({ ...form, is_free })} />
        <button className={primaryButton} disabled={busy || !valid}>{busy ? 'Saving…' : 'Save book'}</button>
      </div>
    </form>
  );
}

function Modules({ book, selected, onSelect }: { book: AdminBook; selected: AdminModule | null; onSelect: (m: AdminModule | null) => void }) {
  const modules = useApi(() => cmsApi.modules(book.id), [book.id]);
  const parts = useApi(() => cmsApi.parts(book.id), [book.id]);
  const { busy, error, run } = useAction(modules.reload);
  const [form, setForm] = useState({ title: '', part_id: '', is_free: false, is_published: true });
  const partList = parts.data ?? [];
  const partTitle = (id: string | null) => partList.find((p) => p.id === id)?.title;
  // The selected module as saved now (the list is reloaded after every change).
  const current = selected ? (modules.data ?? []).find((m) => m.id === selected.id) ?? selected : null;

  return (
    <div className={cn(card, 'p-5')}>
      <SectionTitle>Chapters · {book.name}</SectionTitle>
      <Parts book={book} parts={parts.data} loading={parts.loading} error={parts.error} reload={() => {
          parts.reload();
          modules.reload();
        }} />
      {error && <div className="mb-3"><InlineMessage tone="error">{error}</InlineMessage></div>}
      {modules.loading && !modules.data ? (
        <PageLoading />
      ) : modules.error ? (
        <PageError error={modules.error} onRetry={modules.reload} />
      ) : (
        <div className="space-y-2 mb-5 max-h-112 overflow-y-auto pr-1">
          <ListItem active={!current} onClick={() => onSelect(null)} title="Book content" meta="directly in the book · no chapter needed" />
          {(modules.data ?? []).length === 0 && <Empty>No chapters yet (optional).</Empty>}
          {(modules.data ?? []).map((m) => (
            <ListItem
              key={m.id}
              active={current?.id === m.id}
              onClick={() => onSelect(m)}
              title={m.title}
              meta={[partTitle(m.part_id) ?? 'no part', m.is_published ? 'published' : 'draft', m.is_free ? 'free' : 'paid'].join(' · ')}
            />
          ))}
        </div>
      )}
      {current && (
        <ModuleEditor
          // A new key after each save resets the form to the saved values.
          key={`${current.id}-${current.title}-${current.part_id}-${current.display_order}-${current.is_free}-${current.is_published}`}
          module={current}
          parts={partList}
          busy={busy === current.id}
          onSave={(changes) => run(current.id, () => cmsApi.updateModule(current.id, changes).then(onSelect))}
          onDelete={() => {
            if (window.confirm(`Delete the chapter "${current.title}"?`)) run(current.id, () => cmsApi.deleteModule(current.id)).then((ok) => ok && onSelect(null));
          }}
        />
      )}
      <form
        aria-label="Add chapter"
        onSubmit={(e) => {
          e.preventDefault();
          run('new', () =>
            cmsApi.createModule(book.id, {
              title: form.title.trim(),
              description: null,
              part_id: form.part_id || null,
              display_order: (modules.data ?? []).length,
              is_free: form.is_free,
              is_published: form.is_published,
            })
          ).then((ok) => ok && setForm({ ...form, title: '' }));
        }}
        className="space-y-3 border-t border-slate-100 pt-4"
      >
        <Field label="New chapter (optional)">
          <input className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="The Earth" required minLength={2} />
        </Field>
        {partList.length > 0 && (
          <Field label="Part (optional)">
            <select className={inputClass} value={form.part_id} onChange={(e) => setForm({ ...form, part_id: e.target.value })}>
              <option value="">Directly under the book</option>
              {partList.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </Field>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-4">
            <Check label="Free" checked={form.is_free} onChange={(is_free) => setForm({ ...form, is_free })} />
            <Check label="Published" checked={form.is_published} onChange={(is_published) => setForm({ ...form, is_published })} />
          </div>
          <button className={primaryButton} disabled={busy === 'new' || form.title.trim().length < 2}>Add chapter</button>
        </div>
      </form>
    </div>
  );
}

/** Edit a chapter; every field starts from the saved chapter. */
function ModuleEditor({ module, parts, busy, onSave, onDelete }: {
  module: AdminModule;
  parts: AdminPart[];
  busy: boolean;
  onSave: (changes: Pick<AdminModule, 'title' | 'part_id' | 'display_order' | 'is_free' | 'is_published'>) => void;
  onDelete: () => void;
}) {
  const [form, setForm] = useState({
    title: module.title,
    part_id: module.part_id ?? '',
    display_order: String(module.display_order),
    is_free: module.is_free,
    is_published: module.is_published,
  });
  const order = Number(form.display_order);
  const valid = form.title.trim().length >= 2 && Number.isInteger(order) && order >= 0;
  return (
    <form
      aria-label={`Edit chapter ${module.title}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onSave({ title: form.title.trim(), part_id: form.part_id || null, display_order: order, is_free: form.is_free, is_published: form.is_published });
      }}
      className="space-y-3 border border-slate-200 rounded-xl p-3 mb-5 bg-slate-50/50"
    >
      <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Edit chapter</div>
      <Field label="Title">
        <input className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Part" className="col-span-2">
          <select className={inputClass} value={form.part_id} onChange={(e) => setForm({ ...form, part_id: e.target.value })}>
            <option value="">Directly under the book</option>
            {parts.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </select>
        </Field>
        <Field label="Order">
          <input className={inputClass} type="number" min={0} step={1} value={form.display_order} onChange={(e) => setForm({ ...form, display_order: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-4">
          <Check label="Free chapter" checked={form.is_free} onChange={(is_free) => setForm({ ...form, is_free })} />
          <Check label="Published" checked={form.is_published} onChange={(is_published) => setForm({ ...form, is_published })} />
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onDelete} className={cn(actionButton, 'border-red-200 text-red-600')}>
            delete
          </button>
          <button className={primaryButton} disabled={busy || !valid}>
            {busy ? 'Saving…' : 'Save chapter'}
          </button>
        </div>
      </div>
    </form>
  );
}

/** Optional parts of a book: add, rename, reorder and remove (chapters move under the book). */
function Parts({ book, parts, loading, error: loadError, reload }: {
  book: AdminBook;
  parts: AdminPart[] | null;
  loading: boolean;
  error: Error | null;
  reload: () => void;
}) {
  const { busy, error, run } = useAction(reload);
  const [title, setTitle] = useState('');
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const list = parts ?? [];

  return (
    <div className="mb-5 border border-slate-100 rounded-xl p-3 space-y-2">
      <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Parts (optional)</div>
      {error && <InlineMessage tone="error">{error}</InlineMessage>}
      {loading && !parts ? (
        <PageLoading />
      ) : loadError ? (
        <InlineMessage tone="error">{loadError.message}</InlineMessage>
      ) : list.length === 0 ? (
        <p className="text-xs text-slate-400">No parts: chapters sit directly under the book.</p>
      ) : (
        <ul className="space-y-1.5">
          {list.map((p, index) => (
            <li key={p.id} className="flex items-center gap-2">
              {editing?.id === p.id ? (
                <form
                  className="flex flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(p.id, () => cmsApi.updatePart(p.id, { title: editing.title.trim() })).then((ok) => ok && setEditing(null));
                  }}
                >
                  <input aria-label={`Rename ${p.title}`} className={inputClass} value={editing.title} onChange={(e) => setEditing({ id: p.id, title: e.target.value })} required minLength={1} />
                  <button className={primaryButton} disabled={busy === p.id || !editing.title.trim()}>Save</button>
                  <button type="button" className={cn(actionButton, 'border-slate-200')} onClick={() => setEditing(null)}>Cancel</button>
                </form>
              ) : (
                <>
                  <span className="flex-1 text-sm font-bold text-slate-800 truncate">{p.title}</span>
                  <button
                    type="button"
                    aria-label={`Move ${p.title} up`}
                    disabled={index === 0 || busy !== null}
                    className={cn(actionButton, 'border-slate-200')}
                    onClick={() =>
                      run(p.id, async () => {
                        // Store the new order as positions, so equal orders cannot tie.
                        const ordered = [...list];
                        [ordered[index - 1], ordered[index]] = [ordered[index], ordered[index - 1]];
                        await Promise.all(ordered.map((part, i) => (part.display_order === i ? null : cmsApi.updatePart(part.id, { display_order: i }))));
                      })
                    }
                  >
                    ↑
                  </button>
                  <button type="button" className={cn(actionButton, 'border-slate-200')} onClick={() => setEditing({ id: p.id, title: p.title })}>
                    rename
                  </button>
                  <button
                    type="button"
                    disabled={busy === p.id}
                    className={cn(actionButton, 'border-red-200 text-red-600')}
                    onClick={() => {
                      if (window.confirm(`Remove the part "${p.title}"? Its chapters stay and move directly under the book.`)) run(p.id, () => cmsApi.deletePart(p.id));
                    }}
                  >
                    remove
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        aria-label="Add part"
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run('new', () => cmsApi.createPart(book.id, { title: title.trim(), display_order: list.length })).then((ok) => ok && setTitle(''));
        }}
      >
        <Field label="New part" className="flex-1">
          <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Part 1 · Airframe" required />
        </Field>
        <button className={primaryButton} disabled={busy === 'new' || !title.trim()}>Add part</button>
      </form>
    </div>
  );
}

const CONTENT_TYPES: ContentType[] = ['text', 'pdf', 'image', 'video'];

/** Where content blocks live: a chapter, or directly in a book (no part or chapter needed). */
type BlockParent = { kind: 'chapter' | 'book'; id: string; title: string };

/** The text a block shows, and the fields it is saved in, by type. */
const blockBody = (block: Pick<AdminContentBlock, 'content_type' | 'content_text' | 'file_url' | 'external_url'>) =>
  block.content_type === 'text' ? block.content_text ?? '' : block.content_type === 'video' ? block.external_url ?? '' : block.file_url ?? '';
const bodyFields = (contentType: ContentType, body: string) => ({
  content_text: contentType === 'text' ? body : null,
  file_url: contentType !== 'text' && contentType !== 'video' ? body : null,
  external_url: contentType === 'video' ? body : null,
});

function ContentBlocks({ parent }: { parent: BlockParent }) {
  const blocks = useApi(() => (parent.kind === 'book' ? cmsApi.bookBlocks(parent.id) : cmsApi.blocks(parent.id)), [parent.kind, parent.id]);
  const { busy, error, run } = useAction(blocks.reload);
  const empty = { content_type: 'text' as ContentType, title: '', body: '' };
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const isText = form.content_type === 'text';

  const create = (e: FormEvent) => {
    e.preventDefault();
    const body = form.body.trim();
    const add = (block: Parameters<typeof cmsApi.createBlock>[1]) =>
      parent.kind === 'book' ? cmsApi.createBookBlock(parent.id, block) : cmsApi.createBlock(parent.id, block);
    run('new', () =>
      add({
        content_type: form.content_type,
        title: form.title.trim() || null,
        ...bodyFields(form.content_type, body),
        display_order: (blocks.data ?? []).length,
        is_published: true,
      })
    ).then((ok) => ok && setForm(empty));
  };

  return (
    <div className={cn(card, 'p-5')}>
      <SectionTitle>{parent.kind === 'book' ? 'Book content' : 'Chapter content'} · {parent.title}</SectionTitle>
      {parent.kind === 'book' && (
        <p className="mb-3 text-xs text-slate-500">Shown as soon as a student opens the book. Parts and chapters are optional.</p>
      )}
      {error && <div className="mb-3"><InlineMessage tone="error">{error}</InlineMessage></div>}
      {blocks.loading && !blocks.data ? (
        <PageLoading />
      ) : blocks.error ? (
        <PageError error={blocks.error} onRetry={blocks.reload} />
      ) : (
        <div className="space-y-2 mb-5">
          {(blocks.data ?? []).length === 0 && <Empty>No content yet.</Empty>}
          {(blocks.data ?? []).map((b) => editing === b.id ? (
            <BlockEditor
              key={b.id}
              block={b}
              busy={busy === b.id}
              onCancel={() => setEditing(null)}
              onSave={(changes) => run(b.id, () => cmsApi.updateBlock(b.id, changes)).then((ok) => ok && setEditing(null))}
            />
          ) : (
            <div key={b.id} className="border border-slate-100 rounded-xl p-3 flex items-start justify-between gap-3">
              <div className="min-w-0 text-sm">
                <div className="font-bold text-slate-900 truncate">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mr-2">{b.content_type}</span>
                  {b.title || 'Untitled'}
                </div>
                <div className="text-xs text-slate-500 line-clamp-2 break-all">{b.content_text || b.file_url || b.external_url}</div>
              </div>
              <div className="flex gap-2 shrink-0">
                <Toggle on={b.is_published} onLabel="live" offLabel="draft" disabled={busy === b.id} onClick={() => run(b.id, () => cmsApi.updateBlock(b.id, { is_published: !b.is_published }))} />
                <button type="button" aria-label="Edit content" disabled={busy === b.id} onClick={() => setEditing(b.id)} className={actionButton}>
                  <Pencil className="w-3 h-3" />
                </button>
                <button type="button" aria-label="Delete content" disabled={busy === b.id} onClick={() => run(b.id, () => cmsApi.deleteBlock(b.id))} className={cn(actionButton, 'border-red-200 text-red-600')}>
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <form onSubmit={create} className="space-y-3 border-t border-slate-100 pt-4">
        <div className="grid grid-cols-3 gap-2">
          <Field label="Type">
            <select className={inputClass} value={form.content_type} onChange={(e) => setForm({ ...form, content_type: e.target.value as ContentType })}>
              {CONTENT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Title" className="col-span-2">
            <input className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Optional" />
          </Field>
        </div>
        <Field label={isText ? 'Text (Markdown)' : form.content_type === 'video' ? 'Video URL' : 'File URL'}>
          {isText ? (
            <textarea className={cn(inputClass, 'min-h-28 font-normal')} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required />
          ) : (
            <input type="url" className={inputClass} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="https://" required />
          )}
        </Field>
        <div className="flex justify-end">
          <button className={primaryButton} disabled={busy === 'new' || !form.body.trim()}>Add content</button>
        </div>
      </form>
    </div>
  );
}

/** Edit a content block's title and body in place; it stays in its chapter or book. */
function BlockEditor({ block, busy, onSave, onCancel }: {
  block: AdminContentBlock;
  busy: boolean;
  onSave: (changes: Partial<AdminContentBlock>) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(block.title ?? '');
  const [body, setBody] = useState(blockBody(block));
  const isText = block.content_type === 'text';
  return (
    <form
      aria-label={`Edit ${block.title || 'content'}`}
      className="border border-slate-200 rounded-xl p-3 space-y-2 bg-slate-50/50"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ title: title.trim() || null, ...bodyFields(block.content_type as ContentType, body.trim()) });
      }}
    >
      <Field label="Title">
        <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional" />
      </Field>
      <Field label={isText ? 'Text (Markdown)' : block.content_type === 'video' ? 'Video URL' : 'File URL'}>
        {isText ? (
          <textarea className={cn(inputClass, 'min-h-28 font-normal')} value={body} onChange={(e) => setBody(e.target.value)} required />
        ) : (
          <input type="url" className={inputClass} value={body} onChange={(e) => setBody(e.target.value)} required />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <button type="button" className={cn(actionButton, 'border-slate-200')} onClick={onCancel}>Cancel</button>
        <button className={primaryButton} disabled={busy || !body.trim()}>{busy ? 'Saving…' : 'Save content'}</button>
      </div>
    </form>
  );
}

function StudyMaterials({ module }: { module: AdminModule }) {
  const materials = useApi(() => cmsApi.materials(module.id), [module.id]);
  const { busy, error, run } = useAction(materials.reload);
  const empty = { title: '', content_type: 'pdf', file_url: '', is_free: false };
  const [form, setForm] = useState(empty);

  return (
    <div className={cn(card, 'p-5')}>
      <SectionTitle>Study materials · {module.title}</SectionTitle>
      {error && <div className="mb-3"><InlineMessage tone="error">{error}</InlineMessage></div>}
      {materials.loading && !materials.data ? (
        <PageLoading />
      ) : materials.error ? (
        <PageError error={materials.error} onRetry={materials.reload} />
      ) : (
        <div className="space-y-2 mb-5">
          {(materials.data ?? []).length === 0 && <Empty>No study materials yet.</Empty>}
          {(materials.data ?? []).map((m) => (
            <div key={m.id} className="border border-slate-100 rounded-xl p-3 flex items-start justify-between gap-3">
              <div className="min-w-0 text-sm">
                <div className="font-bold text-slate-900 truncate">{m.title}</div>
                <div className="text-xs text-slate-500 break-all">
                  {m.content_type} · {m.file_url || 'text'}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0 justify-end">
                <Toggle on={m.is_free} onLabel="free" offLabel="paid" disabled={busy === m.id} onClick={() => run(m.id, () => cmsApi.updateMaterial(m.id, { is_free: !m.is_free }))} />
                <Toggle on={m.is_published} onLabel="live" offLabel="draft" disabled={busy === m.id} onClick={() => run(m.id, () => cmsApi.updateMaterial(m.id, { is_published: !m.is_published }))} />
                <button type="button" aria-label="Delete material" disabled={busy === m.id} onClick={() => run(m.id, () => cmsApi.deleteMaterial(m.id))} className={cn(actionButton, 'border-red-200 text-red-600')}>
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run('new', () =>
            cmsApi.createMaterial(module.id, {
              title: form.title.trim(),
              content_type: form.content_type,
              file_url: form.file_url.trim(),
              is_free: form.is_free,
              is_published: true,
              display_order: (materials.data ?? []).length,
            })
          ).then((ok) => ok && setForm(empty));
        }}
        className="space-y-3 border-t border-slate-100 pt-4"
      >
        <div className="grid grid-cols-3 gap-2">
          <Field label="Title" className="col-span-2">
            <input className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} />
          </Field>
          <Field label="Type">
            <select className={inputClass} value={form.content_type} onChange={(e) => setForm({ ...form, content_type: e.target.value })}>
              {['pdf', 'image', 'video'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="File URL">
          <input type="url" className={inputClass} value={form.file_url} onChange={(e) => setForm({ ...form, file_url: e.target.value })} placeholder="https://" required />
        </Field>
        <div className="flex items-center justify-between">
          <Check label="Free sample" checked={form.is_free} onChange={(is_free) => setForm({ ...form, is_free })} />
          <button className={primaryButton} disabled={busy === 'new' || form.title.trim().length < 2 || !form.file_url.trim()}>Add material</button>
        </div>
      </form>
    </div>
  );
}
