export type ExpiryStatus = "expired" | "critical" | "warning" | "safe";
export type WarrantyKind = "return" | "reversal" | "warranty" | "manufacturer";

export function addCalendarMonths(date: Date, months: number): Date {
  const day = date.getUTCDate();
  const result = new Date(date);
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export function getDeadlines(purchaseDate: Date, options?: {
  returnDays?: number;
  manufacturerWarrantyMonths?: number;
}): Record<WarrantyKind, Date | null> {
  return {
    return: options?.returnDays === undefined
      ? null
      : new Date(purchaseDate.getTime() + options.returnDays * 86_400_000),
    reversal: addCalendarMonths(purchaseDate, 12),
    warranty: addCalendarMonths(purchaseDate, 24),
    manufacturer: options?.manufacturerWarrantyMonths === undefined
      ? null
      : addCalendarMonths(purchaseDate, options.manufacturerWarrantyMonths)
  };
}

export function classifyExpiry(deadline: Date | string, now = new Date()): ExpiryStatus {
  const expires = typeof deadline === "string" ? new Date(deadline) : deadline;
  const days = Math.ceil((expires.getTime() - now.getTime()) / 86_400_000);
  if (!Number.isFinite(days) || days < 0) return "expired";
  if (days <= 14) return "critical";
  if (days <= 60) return "warning";
  return "safe";
}

export function daysRemaining(deadline: Date | string, now = new Date()): number {
  const expires = typeof deadline === "string" ? new Date(deadline) : deadline;
  const expiryDay = Date.UTC(expires.getUTCFullYear(), expires.getUTCMonth(), expires.getUTCDate());
  const currentDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((expiryDay - currentDay) / 86_400_000);
}
