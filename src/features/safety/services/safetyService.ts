import { supabase } from '@/services';

import type {
  BlockedUserEntry,
  SafetyServiceResult,
  SubmitReportInput,
} from '../types';

async function getVerifiedUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.id) {
    return null;
  }
  return data.user.id;
}

/**
 * Submits a safety report for a listing, user, or conversation.
 * - Derives reporter_id strictly from verified auth user.
 * - Enforces status = 'open' (users cannot alter report status).
 * - Server-side trigger prevents duplicate/spam reporting.
 */
export async function submitSafetyReport(
  input: SubmitReportInput
): Promise<SafetyServiceResult> {
  const reporterId = await getVerifiedUserId();
  if (!reporterId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول أولًا لإرسال بلاغ.',
    };
  }

  if (
    !input.targetListingId &&
    !input.targetUserId &&
    !input.targetConversationId
  ) {
    return {
      ok: false,
      errorMessage: 'يرجى تحديد الهدف المراد الإبلاغ عنه.',
    };
  }

  if (input.targetUserId && input.targetUserId === reporterId) {
    return {
      ok: false,
      errorMessage: 'لا يمكنك الإبلاغ عن حسابك الشخصي.',
    };
  }

  const trimmedDetails = (input.details ?? '').trim();

  const { error } = await supabase.from('reports').insert({
    reporter_id: reporterId,
    target_listing_id: input.targetListingId ?? null,
    target_user_id: input.targetUserId ?? null,
    target_conversation_id: input.targetConversationId ?? null,
    reason: input.reason,
    details: trimmedDetails.length > 0 ? trimmedDetails.slice(0, 1000) : null,
    status: 'open',
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('duplicate report')) {
      return {
        ok: false,
        errorMessage: 'لقد أرسلت بلاغًا مشابهًا بالفعل مؤخرًا وهو قيد المراجعة.',
      };
    }
    if (msg.includes('rate limit')) {
      return {
        ok: false,
        errorMessage:
          'تم الوصول للحد المؤقت للبلاغات. يرجى المحاولة مرة أخرى لاحقًا.',
      };
    }
    return {
      ok: false,
      errorMessage: 'تعذر إرسال البلاغ حاليًا. يرجى المحاولة مرة أخرى.',
    };
  }

  return { ok: true };
}

/**
 * Blocks a user at the database level (`public.user_blocks`).
 * Immediately enforces bidirectional hiding of listings, conversations, and messages via RLS.
 */
export async function blockUser(
  targetUserId: string
): Promise<SafetyServiceResult> {
  const blockerId = await getVerifiedUserId();
  if (!blockerId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول أولًا لحظر المستخدم.',
    };
  }

  if (blockerId === targetUserId) {
    return {
      ok: false,
      errorMessage: 'لا يمكنك حظر حسابك الشخصي.',
    };
  }

  const { error } = await supabase.from('user_blocks').insert({
    blocker_id: blockerId,
    blocked_id: targetUserId,
  });

  if (error) {
    if (error.code === '23505') {
      return { ok: true };
    }
    return {
      ok: false,
      errorMessage: 'تعذر حظر المستخدم حاليًا. يرجى المحاولة مرة أخرى.',
    };
  }

  return { ok: true };
}

/**
 * Unblocks a previously blocked user (only the blocker can delete their own block row under RLS).
 */
export async function unblockUser(
  targetUserId: string
): Promise<SafetyServiceResult> {
  const blockerId = await getVerifiedUserId();
  if (!blockerId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول أولًا لإلغاء الحظر.',
    };
  }

  const { error } = await supabase
    .from('user_blocks')
    .delete()
    .eq('blocker_id', blockerId)
    .eq('blocked_id', targetUserId);

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر إلغاء الحظر حاليًا. يرجى المحاولة مرة أخرى.',
    };
  }

  return { ok: true };
}

export async function fetchBlockedUsers(): Promise<
  SafetyServiceResult<BlockedUserEntry[]>
> {
  const blockerId = await getVerifiedUserId();
  if (!blockerId) {
    return {
      ok: false,
      errorMessage: 'يرجى تسجيل الدخول لعرض قائمة المحظورين.',
    };
  }

  const { data, error } = await supabase
    .from('user_blocks')
    .select(
      'blocked_id, created_at, blocked:profiles!user_blocks_blocked_id_fkey(id, full_name, avatar_url)'
    )
    .eq('blocker_id', blockerId)
    .order('created_at', { ascending: false });

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل قائمة المستخدمين المحظورين.',
    };
  }

  const entries: BlockedUserEntry[] = (data ?? []).map((row) => {
    const profileRel = Array.isArray(row.blocked)
      ? row.blocked[0]
      : row.blocked;
    return {
      blockedId: row.blocked_id,
      blockedAt: row.created_at,
      fullName: profileRel?.full_name ?? 'مستخدم بِدَال',
      avatarUrl: profileRel?.avatar_url ?? null,
    };
  });

  return { ok: true, data: entries };
}
