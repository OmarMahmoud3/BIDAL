import { triggerServerPushDispatch } from '@/features/notifications';
import { supabase } from '@/services';

import { CHAT_LIMITS } from '../constants';
import type {
  ChatMessageItem,
  ConversationHeaderInfo,
  ConversationListItem,
} from '../types';
import { validateMessageBody } from '../utils/chatHelpers';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getVerifiedUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.id) {
    return null;
  }
  return data.user.id;
}

interface ProfileRel {
  id: string;
  full_name: string;
  avatar_url: string | null;
}

function unwrapSingle<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

/**
 * Fetches all conversations where the authenticated user is a participant,
 * ordered by most recent activity (`last_message_at DESC`).
 * Exposes ONLY public non-PII fields of the other participant.
 */
export async function fetchUserConversations(): Promise<{
  ok: boolean;
  items: ConversationListItem[];
  errorMessage?: string;
}> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return {
      ok: false,
      items: [],
      errorMessage: 'يرجى تسجيل الدخول لعرض المحادثات.',
    };
  }

  const { data, error } = await supabase
    .from('conversations')
    .select(
      'id, listing_id, buyer_id, seller_id, last_message_at, listings(title), buyer:profiles!conversations_buyer_id_fkey(id, full_name, avatar_url), seller:profiles!conversations_seller_id_fkey(id, full_name, avatar_url), messages(body, created_at, sender_id, read_at)'
    )
    .order('last_message_at', { ascending: false });

  if (error) {
    return {
      ok: false,
      items: [],
      errorMessage: 'تعذر تحميل المحادثات حاليًا. تحقق من الاتصال وحاول مجددًا.',
    };
  }

  const items: ConversationListItem[] = (data ?? []).map((row) => {
    const isBuyer = row.buyer_id === userId;
    const buyerProfile = unwrapSingle(
      row.buyer as ProfileRel | ProfileRel[] | null
    );
    const sellerProfile = unwrapSingle(
      row.seller as ProfileRel | ProfileRel[] | null
    );
    const otherProfile = isBuyer ? sellerProfile : buyerProfile;
    const listingRel = unwrapSingle(
      row.listings as { title: string } | { title: string }[] | null
    );

    const msgs = Array.isArray(row.messages) ? row.messages : [];
    const sortedMsgs = [...msgs].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    const latest = sortedMsgs[0] ?? null;
    const unreadCount = msgs.filter(
      (m) => m.sender_id !== userId && m.read_at === null
    ).length;

    return {
      id: row.id,
      listingId: row.listing_id,
      listingTitle: listingRel?.title ?? 'إعلان على بِدَال',
      otherUser: {
        id: otherProfile?.id ?? (isBuyer ? row.seller_id : row.buyer_id),
        fullName: otherProfile?.full_name ?? 'طالب بِدَال',
        avatarUrl: otherProfile?.avatar_url ?? null,
      },
      lastMessageBody: latest?.body ?? null,
      lastMessageAt: latest?.created_at ?? row.last_message_at,
      unreadCount,
    };
  });

  return { ok: true, items };
}

export async function fetchConversationHeader(conversationId: string): Promise<{
  ok: boolean;
  data?: ConversationHeaderInfo;
  notFound?: boolean;
  errorMessage?: string;
}> {
  if (!UUID_REGEX.test(conversationId)) {
    return { ok: false, notFound: true, errorMessage: 'رابط المحادثة غير صالح.' };
  }

  const userId = await getVerifiedUserId();
  if (!userId) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول لعرض المحادثة.' };
  }

  const { data: row, error } = await supabase
    .from('conversations')
    .select(
      'id, listing_id, buyer_id, seller_id, listings(title), buyer:profiles!conversations_buyer_id_fkey(id, full_name, avatar_url), seller:profiles!conversations_seller_id_fkey(id, full_name, avatar_url)'
    )
    .eq('id', conversationId)
    .maybeSingle();

  if (error) {
    return { ok: false, errorMessage: 'تعذر تحميل بيانات المحادثة.' };
  }

  if (!row) {
    return {
      ok: false,
      notFound: true,
      errorMessage: 'هذه المحادثة غير موجودة أو لا تملك صلاحية الوصول إليها.',
    };
  }

  const isBuyer = row.buyer_id === userId;
  const buyerProfile = unwrapSingle(
    row.buyer as ProfileRel | ProfileRel[] | null
  );
  const sellerProfile = unwrapSingle(
    row.seller as ProfileRel | ProfileRel[] | null
  );
  const otherProfile = isBuyer ? sellerProfile : buyerProfile;
  const listingRel = unwrapSingle(
    row.listings as { title: string } | { title: string }[] | null
  );

  return {
    ok: true,
    data: {
      id: row.id,
      listingId: row.listing_id,
      listingTitle: listingRel?.title ?? 'إعلان على بِدَال',
      otherUser: {
        id: otherProfile?.id ?? (isBuyer ? row.seller_id : row.buyer_id),
        fullName: otherProfile?.full_name ?? 'طالب بِدَال',
        avatarUrl: otherProfile?.avatar_url ?? null,
      },
    },
  };
}

export async function fetchConversationMessages(
  conversationId: string
): Promise<{
  ok: boolean;
  items: ChatMessageItem[];
  errorMessage?: string;
}> {
  const userId = await getVerifiedUserId();
  if (!userId) {
    return { ok: false, items: [], errorMessage: 'يرجى تسجيل الدخول.' };
  }

  const { data, error } = await supabase
    .from('messages')
    .select('id, conversation_id, sender_id, body, read_at, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(CHAT_LIMITS.messagesPageSize);

  if (error) {
    return {
      ok: false,
      items: [],
      errorMessage: 'تعذر تحميل الرسائل السابقة.',
    };
  }

  const items: ChatMessageItem[] = (data ?? []).map((m) => ({
    id: m.id,
    conversationId: m.conversation_id,
    senderId: m.sender_id,
    body: m.body,
    readAt: m.read_at,
    createdAt: m.created_at,
    isMine: m.sender_id === userId,
    deliveryStatus: 'sent',
  }));

  return { ok: true, items };
}

/**
 * Sends a text message deriving `sender_id` strictly from verified Supabase Auth user.
 * Enforces non-empty body, max length, RLS participation check, and DB rate limiting.
 */
export async function sendConversationMessage(
  conversationId: string,
  rawBody: string
): Promise<{
  ok: boolean;
  data?: ChatMessageItem;
  errorMessage?: string;
}> {
  const check = validateMessageBody(rawBody);
  if (!check.ok) {
    return { ok: false, errorMessage: check.errorMessage };
  }

  const userId = await getVerifiedUserId();
  if (!userId) {
    return { ok: false, errorMessage: 'انتهت الجلسة. يرجى تسجيل الدخول.' };
  }

  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: userId,
      body: check.trimmed,
    })
    .select('id, conversation_id, sender_id, body, read_at, created_at')
    .single();

  if (error || !data) {
    const isRateLimited = error?.message
      ?.toLowerCase()
      .includes('rate limit');
    return {
      ok: false,
      errorMessage: isRateLimited
        ? 'أرسلت عدة رسائل بسرعة. يرجى الانتظار قليلًا ثم المحاولة.'
        : 'تعذر إرسال الرسالة. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.',
    };
  }

  triggerServerPushDispatch('message', data.id);

  return {
    ok: true,
    data: {
      id: data.id,
      conversationId: data.conversation_id,
      senderId: data.sender_id,
      body: data.body,
      readAt: data.read_at,
      createdAt: data.created_at,
      isMine: true,
      deliveryStatus: 'sent',
    },
  };
}

/**
 * Marks unread messages from the other participant as read (`read_at = now()`).
 * Enforced by RLS `messages_update_recipient_read` + `trg_messages_immutable_fields`.
 */
export async function markConversationMessagesRead(
  conversationId: string
): Promise<void> {
  const userId = await getVerifiedUserId();
  if (!userId) return;

  await supabase
    .from('messages')
    .update({ read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .neq('sender_id', userId)
    .is('read_at', null);
}
