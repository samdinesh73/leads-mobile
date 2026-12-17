import type { LeadStatus } from '../types/crm';

export const STATUS_META: Record<
  LeadStatus,
  { label: string; bg: string; text: string; border: string; dot: string }
> = {
  NEW: {
    label: 'New',
    bg: '#F3F6FA',
    text: '#08306E',
    border: '#CBD5E1',
    dot: '#08306E',
  },
  FOLLOW_UP: {
    label: 'Follow-up',
    bg: '#FEFCE8',
    text: '#854D0E',
    border: '#FDE68A',
    dot: '#CA8A04',
  },
  INTERESTED: {
    label: 'Interested',
    bg: '#EFF6FF',
    text: '#1D4ED8',
    border: '#BFDBFE',
    dot: '#2563EB',
  },
  SITE_VISIT: {
    label: 'Meeting / Demo',
    bg: '#F0FDFA',
    text: '#115E59',
    border: '#99F6E4',
    dot: '#0D9488',
  },
  CLOSED: {
    label: 'Closed',
    bg: '#EDF7EF',
    text: '#16732D',
    border: '#C6E5CC',
    dot: '#16732D',
  },
  NOT_INTERESTED: {
    label: 'Not Interested',
    bg: '#F3F4F6',
    text: '#4B5563',
    border: '#D1D5DB',
    dot: '#6B7280',
  },
};

export function normalizePhoneTail(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function formatDurationSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = String(Math.floor(safe / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function formatShortDateTime(isoStr: string | null | undefined): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function isTodayIso(isoStr: string | null | undefined): boolean {
  if (!isoStr) return false;
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}
