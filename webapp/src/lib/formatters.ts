export function truncateHash(hash: string, leading = 8, trailing = 4): string {
  if (hash.length <= leading + trailing + 3) {
    return hash;
  }
  return `${hash.slice(0, leading)}…${hash.slice(hash.length - trailing)}`;
}

export function formatPercent(ratio: number, decimals = 1): string {
  const clamped = Math.min(100, Math.max(0, ratio * 100));
  return `${clamped.toFixed(decimals)}%`;
}

export function formatDateTime(input: string | Date): string {
  const time = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(time.getTime())) {
    return "--";
  }
  const two = (v: number) => String(v).padStart(2, "0");
  return `${two(time.getDate())}/${two(time.getMonth() + 1)}/${time.getFullYear()} ${two(
    time.getHours()
  )}:${two(time.getMinutes())}`;
}

export function formatRelativeTime(input: string | Date, now = new Date()): string {
  const time = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(time.getTime())) {
    return "--";
  }
  const diffMs = now.getTime() - time.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) {
    return "Vừa xong";
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin} phút trước`;
  }
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) {
    return `${diffHour} giờ trước`;
  }
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) {
    return `${diffDay} ngày trước`;
  }
  return formatDateTime(time);
}

export function formatSpacedCode(code: string): string {
  return code.split("").join(" ");
}

export function estimateBpm(rppgScore: number): number {
  return Math.round(66 + rppgScore * 14);
}
