import { CHAT_LIMITS } from '../constants';
import type { ChatMessageItem } from '../types';

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

export function validateMessageBody(raw: string): {
  ok: boolean;
  trimmed: string;
  errorMessage?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      trimmed: '',
      errorMessage: 'لا يمكن إرسال رسالة فارغة.',
    };
  }
  if (trimmed.length > CHAT_LIMITS.maxMessageLength) {
    return {
      ok: false,
      trimmed,
      errorMessage: `طول الرسالة يجب ألا يتجاوز ${CHAT_LIMITS.maxMessageLength} حرف.`,
    };
  }
  return { ok: true, trimmed };
}

export function formatChatTimeAr(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return 'الآن';
  if (diffMin < 60) return `منذ ${diffMin} د`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  return `${date.getDate()} ${ARABIC_MONTHS[date.getMonth()] ?? ''}`;
}

export function sortAndDedupeMessages(
  messages: ChatMessageItem[]
): ChatMessageItem[] {
  const byId = new Map<string, ChatMessageItem>();
  for (const msg of messages) {
    byId.set(msg.id, msg);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const timeDiff =
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
}
