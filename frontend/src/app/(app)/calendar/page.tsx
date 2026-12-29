import type { Metadata } from 'next';
import { CalendarView } from '@/features/calendar/calendar-view';

export const metadata: Metadata = {
  title: 'Company Calendar',
  description: 'Company-wide schedule for leave requests, payroll cutoffs, invoices, and project tasks',
};

export default function CalendarPage() {
  return <CalendarView />;
}
