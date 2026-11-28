export function normalizeMobile(input: string): string {
  const trimmed = input.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) return `+${digits}`;
  if (trimmed.startsWith('00')) return `+${digits.slice(2)}`;
  return `+${digits}`;
}

export function normalizeChatId(input: string): string {
  return input.trim().replace(/^@+/, '').toLowerCase();
}

export function makeDirectKey(userAId: string, userBId: string): string {
  return [userAId, userBId].sort().join(':');
}

export function orderUserPair(userAId: string, userBId: string): [string, string] {
  return userAId < userBId ? [userAId, userBId] : [userBId, userAId];
}
