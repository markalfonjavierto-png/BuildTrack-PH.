export function formatPHP(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  return `₱${num.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDatePH(isoDate?: string | null): string {
  if (!isoDate) return '-';
  const clean = String(isoDate).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function todayManilaISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
}

export function addDaysISO(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function statusTextClass(status: string): string {
  switch (status) {
    case 'Completed':
    case 'Fully Paid':
    case 'Approved':
    case 'Converted':
    case 'active':
    case 'paid':
    case 'Resolved':
      return 'text-emerald-700 font-semibold';
    case 'Ongoing':
    case 'Sent':
    case 'On Track':
    case 'In Progress':
    case 'trialing':
      return 'text-blue-800 font-semibold';
    case 'On Hold':
    case 'Partially Paid':
    case 'Planning':
    case 'Pending':
    case 'Draft':
    case 'Open':
      return 'text-amber-700 font-semibold';
    case 'Overdue':
    case 'Delayed':
    case 'Cancelled':
    case 'Declined':
    case 'suspended':
    case 'expired':
      return 'text-red-700 font-semibold';
    default:
      return 'text-slate-600 font-medium';
  }
}

export function formatFileSize(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
