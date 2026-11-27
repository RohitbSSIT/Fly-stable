import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, type AdminStudentFilters, type AssessmentType } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { assessmentTypes, assessmentTypeName } from '../../lib/assessmentTypes';
import { NotificationError, statusLabel } from '../../components/notifications/Notifications';
import { Empty, Field, Pagination, SectionTitle, StatusBadge, TableLoading, card, inputClass, primaryButton } from './adminUi';

const PAGE_SIZE = 20;
const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const headers = ['Student ID', 'Student name', 'Email address', 'Mobile number', 'Registration date', 'Account status', 'Subscription status', 'Latest rental', 'Assessment activity', 'Details'];
const sortOptions = [
  ['created_at', 'Registration date'], ['name', 'Student name'], ['email', 'Email'],
  ['phone', 'Phone'], ['status', 'Account status'], ['student_id', 'Student ID'],
] as const;

const labelOptions = (values: string[]) => values.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>);
const shortDate = (value: string | null) => value ? day.format(new Date(value)) : '—';

export default function StudentDetails() {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<AdminStudentFilters>({ sort_by: 'created_at', sort_order: 'desc' });
  const [applied, setApplied] = useState({ search: '', filters });
  const [page, setPage] = useState(0);
  const [validation, setValidation] = useState('');
  const students = useApi(() => adminApi.students(applied.search, page * PAGE_SIZE, PAGE_SIZE + 1, applied.filters), [applied, page]);
  const setFilter = <Key extends keyof AdminStudentFilters>(key: Key, value: AdminStudentFilters[Key]) => setFilters((current) => ({ ...current, [key]: value || undefined }));

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (filters.registered_from && filters.registered_to && filters.registered_from > filters.registered_to) {
      setValidation('Registration end date must be on or after the start date.');
      return;
    }
    setValidation('');
    setPage(0);
    setApplied({ search: search.trim(), filters });
  };

  return <section className={`${card} p-4 sm:p-6`}>
    <SectionTitle>Student Information</SectionTitle>
    <form onSubmit={apply} aria-label="Filter students" className="mb-5 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Search students"><input className={inputClass} type="search" maxLength={100} placeholder="Student ID, name, email or phone" value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
        <Field label="Registered from"><input className={inputClass} type="date" value={filters.registered_from ?? ''} onChange={(event) => setFilter('registered_from', event.target.value)} /></Field>
        <Field label="Registered to"><input className={inputClass} type="date" value={filters.registered_to ?? ''} onChange={(event) => setFilter('registered_to', event.target.value)} /></Field>
        <Field label="Account status"><select className={inputClass} value={filters.account_status ?? ''} onChange={(event) => setFilter('account_status', event.target.value)}>
          <option value="">All account statuses</option>{labelOptions(['active', 'inactive', 'suspended'])}
        </select></Field>
        <Field label="Subscription status"><select className={inputClass} value={filters.subscription_status ?? ''} onChange={(event) => setFilter('subscription_status', event.target.value)}>
          <option value="">All subscription statuses</option>{labelOptions(['active', 'upcoming', 'expired', 'cancelled', 'none'])}
        </select></Field>
        <Field label="Rental status"><select className={inputClass} value={filters.rental_status ?? ''} onChange={(event) => setFilter('rental_status', event.target.value)}>
          <option value="">All rental statuses</option>{labelOptions(['confirmed', 'shipped', 'returned', 'pending', 'none'])}
        </select></Field>
        <Field label="Assessment activity"><select className={inputClass} value={filters.assessment_activity ?? ''} onChange={(event) => setFilter('assessment_activity', event.target.value)}>
          <option value="">All activity</option><option value="any">Any attempt</option><option value="none">No attempts</option>{labelOptions(['in_progress', 'completed'])}
        </select></Field>
        <Field label="Assessment type"><select className={inputClass} value={filters.assessment_type ?? ''} onChange={(event) => setFilter('assessment_type', event.target.value as AssessmentType)}>
          <option value="">All assessment types</option>{assessmentTypes.map((type) => <option key={type} value={type}>{assessmentTypeName(type)}</option>)}
        </select></Field>
        <Field label="Sort by"><select className={inputClass} value={filters.sort_by} onChange={(event) => setFilter('sort_by', event.target.value as AdminStudentFilters['sort_by'])}>
          {sortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
        <Field label="Sort order"><select className={inputClass} value={filters.sort_order} onChange={(event) => setFilter('sort_order', event.target.value as AdminStudentFilters['sort_order'])}>
          <option value="desc">Descending</option><option value="asc">Ascending</option>
        </select></Field>
      </div>
      {validation && <p role="alert" className="text-sm text-red-800">{validation}</p>}
      <button type="submit" className={primaryButton}>Apply filters</button>
    </form>
    {students.error ? <NotificationError error={students.error} onRetry={students.reload} />
      : students.loading ? <TableLoading label="Loading students" />
      : <>
        {students.data?.length ? <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Registered students">
          <table className="w-full min-w-[1080px] text-left text-sm">
            <thead className="text-xs text-slate-600"><tr>{headers.map((label) => <th key={label} scope="col" className="px-2 py-3">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {students.data.slice(0, PAGE_SIZE).map((student) => <tr key={student.id}>
                <td className="max-w-40 break-all px-2 py-3 font-mono text-xs">{student.student_id ?? student.id}</td>
                <th scope="row" className="px-2 py-3 font-semibold">{student.name}</th>
                <td className="break-all px-2 py-3">{student.email}</td>
                <td className="whitespace-nowrap px-2 py-3">{student.phone}</td>
                <td className="whitespace-nowrap px-2 py-3">{shortDate(student.created_at)}</td>
                <td className="px-2 py-3"><StatusBadge status={student.status} /></td>
                <td className="px-2 py-3">{student.subscription_status ? <StatusBadge status={student.subscription_status} /> : 'Unavailable'}</td>
                <td className="px-2 py-3">{student.latest_rental_status ? <StatusBadge status={student.latest_rental_status} /> : '—'}</td>
                <td className="px-2 py-3"><p>{student.assessment_attempts == null ? 'Unavailable' : `${student.assessment_attempts} attempts`}</p><p className="text-xs text-slate-500">{shortDate(student.last_assessment_at)}</p></td>
                <td className="whitespace-nowrap px-2 py-3"><Link to={`/admin/students/${encodeURIComponent(student.id)}`} aria-label={`View details for ${student.name}`} className="font-semibold text-blue-800 hover:underline">View details</Link></td>
              </tr>)}
            </tbody>
          </table>
        </div> : <Empty>No students match your filters.</Empty>}
        <Pagination page={page} hasNext={(students.data?.length ?? 0) > PAGE_SIZE} onPage={setPage} />
      </>}
  </section>;
}
