import type { Metadata } from 'next';
import { PortalApp } from '@/portal/PortalApp';

export const metadata: Metadata = { title: 'Student Profile' };

export default function AdminStudentPage() {
  return <PortalApp />;
}
