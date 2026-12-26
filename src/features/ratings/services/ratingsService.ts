import { triggerServerPushDispatch } from '@/features/notifications';
import { supabase } from '@/services/supabase';
import { isValidUuid } from '@/utils';
import {
  RATING_LIMITS,
  type ConversationTransactionInfo,
  type ConversationTransactionState,
  type SellerRatingItem,
  type SellerRatingSummary,
  type TransactionStatus,
} from '../types';

export interface RatingsActionResult<T = void> {
  ok: boolean;
  data?: T;
  errorMessage?: string;
}

function mapRatingsError(message: string | undefined, code?: string): string {
  const lower = (message ?? '').toLowerCase();
  if (code === '23505' || lower.includes('duplicate key')) {
    if (lower.includes('seller_ratings')) {
      return 'تم تقييم هذه العملية مسبقًا. يمكنك تعديل تقييمك الحالي فقط.';
    }
    return 'توجد عملية تأكيد مفتوحة أو مكتملة بالفعل لهذا الإعلان.';
  }
  if (lower.includes('blocked')) {
    return 'لا يمكن إتمام العملية لوجود حظر بين الطرفين.';
  }
  if (lower.includes('only the buyer can confirm')) {
    return 'المشتري فقط يمكنه تأكيد استلام وإتمام العملية.';
  }
  if (lower.includes('only the listing seller')) {
    return 'صاحب الإعلان فقط يمكنه بدء تأكيد العملية.';
  }
  if (lower.includes('not available for a new transaction')) {
    return 'هذا الإعلان غير متاح لبدء عملية جديدة حاليًا.';
  }
  if (lower.includes('only allowed for completed transactions')) {
    return 'لا يمكن التقييم إلا بعد تأكيد إتمام العملية من الطرفين.';
  }
  if (lower.includes('only the author can edit')) {
    return 'يمكن لصاحب التقييم فقط تعديل تقييمه.';
  }
  if (code === '42501' || lower.includes('row-level security')) {
    return 'لا تملك صلاحية تنفيذ هذا الإجراء.';
  }
  return 'حدث خطأ أثناء تنفيذ العملية. يرجى المحاولة مرة أخرى.';
}

function validateRatingInput(
  rating: number,
  comment?: string
): string | null {
  if (
    !Number.isInteger(rating) ||
    rating < RATING_LIMITS.minStars ||
    rating > RATING_LIMITS.maxStars
  ) {
    return 'يرجى اختيار تقييم صحيح من نجمة واحدة إلى 5 نجوم.';
  }
  const trimmed = (comment ?? '').trim();
  if (trimmed.length > RATING_LIMITS.maxCommentLength) {
    return `التعليق يجب ألا يتجاوز ${RATING_LIMITS.maxCommentLength} حرفًا.`;
  }
  return null;
}

export async function fetchConversationTransactionState(
  conversationId: string
): Promise<RatingsActionResult<ConversationTransactionState>> {
  if (!isValidUuid(conversationId)) {
    return { ok: false, errorMessage: 'معرّف المحادثة غير صالح.' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول أولًا.' };
  }

  const { data: conv, error: convError } = await supabase
    .from('conversations')
    .select('id, listing_id, seller_id, buyer_id')
    .eq('id', conversationId)
    .maybeSingle();

  if (convError || !conv) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل بيانات العملية لهذه المحادثة.',
    };
  }

  const currentUserRole: 'seller' | 'buyer' | null =
    conv.seller_id === user.id
      ? 'seller'
      : conv.buyer_id === user.id
        ? 'buyer'
        : null;

  const [{ data: listing }, { data: txRows, error: txError }] =
    await Promise.all([
      supabase
        .from('listings')
        .select('id, title, status')
        .eq('id', conv.listing_id)
        .maybeSingle(),
      supabase
        .from('transactions')
        .select(
          'id, listing_id, conversation_id, seller_id, buyer_id, transaction_type, status, seller_confirmed_at, buyer_confirmed_at, completed_at'
        )
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(1),
    ]);

  if (txError) {
    return {
      ok: false,
      errorMessage: mapRatingsError(txError.message, txError.code),
    };
  }

  const latest = txRows?.[0];
  const transaction: ConversationTransactionInfo | null = latest
    ? {
        id: latest.id,
        listingId: latest.listing_id,
        conversationId: latest.conversation_id,
        sellerId: latest.seller_id,
        buyerId: latest.buyer_id,
        transactionType: latest.transaction_type as
          | 'sale'
          | 'exchange'
          | 'free',
        status: latest.status as TransactionStatus,
        sellerConfirmedAt: latest.seller_confirmed_at,
        buyerConfirmedAt: latest.buyer_confirmed_at,
        completedAt: latest.completed_at,
      }
    : null;

  let existingRating: SellerRatingItem | null = null;

  if (transaction && transaction.status === 'completed') {
    const { data: ratingRow } = await supabase
      .from('seller_ratings')
      .select(
        'id, transaction_id, listing_id, seller_id, rater_id, rating, comment, created_at, updated_at'
      )
      .eq('transaction_id', transaction.id)
      .maybeSingle();

    if (ratingRow) {
      existingRating = {
        id: ratingRow.id,
        transactionId: ratingRow.transaction_id,
        listingId: ratingRow.listing_id,
        listingTitle: listing?.title ?? 'إعلان',
        sellerId: ratingRow.seller_id,
        raterId: ratingRow.rater_id,
        raterName: 'أنت',
        raterAvatarUrl: null,
        rating: ratingRow.rating,
        comment: ratingRow.comment,
        createdAt: ratingRow.created_at,
        updatedAt: ratingRow.updated_at,
      };
    }
  }

  return {
    ok: true,
    data: {
      transaction,
      existingRating,
      currentUserRole,
      listingStatus: listing?.status ?? null,
      listingId: conv.listing_id,
      sellerId: conv.seller_id,
      buyerId: conv.buyer_id,
    },
  };
}

export async function initiateConversationTransaction(
  conversationId: string
): Promise<RatingsActionResult<ConversationTransactionInfo>> {
  if (!isValidUuid(conversationId)) {
    return { ok: false, errorMessage: 'معرّف المحادثة غير صالح.' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول أولًا.' };
  }

  const { data: conv, error: convError } = await supabase
    .from('conversations')
    .select('id, listing_id, seller_id, buyer_id')
    .eq('id', conversationId)
    .maybeSingle();

  if (convError || !conv) {
    return { ok: false, errorMessage: 'تعذر العثور على المحادثة.' };
  }

  if (conv.seller_id !== user.id) {
    return {
      ok: false,
      errorMessage: 'صاحب الإعلان فقط يمكنه بدء تأكيد العملية.',
    };
  }

  const { data: listing } = await supabase
    .from('listings')
    .select('listing_mode')
    .eq('id', conv.listing_id)
    .maybeSingle();

  const txType =
    listing?.listing_mode === 'exchange' || listing?.listing_mode === 'free'
      ? listing.listing_mode
      : 'sale';

  const { data, error } = await supabase
    .from('transactions')
    .insert({
      conversation_id: conv.id,
      listing_id: conv.listing_id,
      seller_id: user.id,
      buyer_id: conv.buyer_id,
      transaction_type: txType,
      status: 'pending_buyer_confirmation',
    })
    .select(
      'id, listing_id, conversation_id, seller_id, buyer_id, transaction_type, status, seller_confirmed_at, buyer_confirmed_at, completed_at'
    )
    .single();

  if (error || !data) {
    return {
      ok: false,
      errorMessage: mapRatingsError(error?.message, error?.code),
    };
  }

  triggerServerPushDispatch('transaction', data.id);

  return {
    ok: true,
    data: {
      id: data.id,
      listingId: data.listing_id,
      conversationId: data.conversation_id,
      sellerId: data.seller_id,
      buyerId: data.buyer_id,
      transactionType: data.transaction_type as 'sale' | 'exchange' | 'free',
      status: data.status as TransactionStatus,
      sellerConfirmedAt: data.seller_confirmed_at,
      buyerConfirmedAt: data.buyer_confirmed_at,
      completedAt: data.completed_at,
    },
  };
}

export async function confirmConversationTransaction(
  transactionId: string
): Promise<RatingsActionResult> {
  if (!isValidUuid(transactionId)) {
    return { ok: false, errorMessage: 'معرّف العملية غير صالح.' };
  }

  const { error } = await supabase
    .from('transactions')
    .update({ status: 'completed' })
    .eq('id', transactionId);

  if (error) {
    return {
      ok: false,
      errorMessage: mapRatingsError(error.message, error.code),
    };
  }

  triggerServerPushDispatch('transaction', transactionId);
  return { ok: true };
}

export async function cancelConversationTransaction(
  transactionId: string
): Promise<RatingsActionResult> {
  if (!isValidUuid(transactionId)) {
    return { ok: false, errorMessage: 'معرّف العملية غير صالح.' };
  }

  const { error } = await supabase
    .from('transactions')
    .update({ status: 'cancelled' })
    .eq('id', transactionId);

  if (error) {
    return {
      ok: false,
      errorMessage: mapRatingsError(error.message, error.code),
    };
  }

  return { ok: true };
}

export async function submitSellerRating(input: {
  transactionId: string;
  listingId: string;
  sellerId: string;
  rating: number;
  comment?: string;
}): Promise<RatingsActionResult> {
  if (
    !isValidUuid(input.transactionId) ||
    !isValidUuid(input.listingId) ||
    !isValidUuid(input.sellerId)
  ) {
    return { ok: false, errorMessage: 'بيانات العملية المرتبطة بالتقييم غير صالحة.' };
  }

  const validationError = validateRatingInput(input.rating, input.comment);
  if (validationError) {
    return { ok: false, errorMessage: validationError };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول لتقييم البائع.' };
  }

  if (user.id === input.sellerId) {
    return { ok: false, errorMessage: 'لا يمكنك تقييم نفسك.' };
  }

  const cleanComment = (input.comment ?? '').trim();

  const { error } = await supabase.from('seller_ratings').insert({
    transaction_id: input.transactionId,
    listing_id: input.listingId,
    seller_id: input.sellerId,
    rater_id: user.id,
    rating: input.rating,
    comment: cleanComment.length > 0 ? cleanComment : null,
  });

  if (error) {
    return {
      ok: false,
      errorMessage: mapRatingsError(error.message, error.code),
    };
  }

  return { ok: true };
}

export async function updateOwnSellerRating(
  ratingId: string,
  input: { rating: number; comment?: string }
): Promise<RatingsActionResult> {
  if (!isValidUuid(ratingId)) {
    return { ok: false, errorMessage: 'معرّف التقييم غير صالح.' };
  }

  const validationError = validateRatingInput(input.rating, input.comment);
  if (validationError) {
    return { ok: false, errorMessage: validationError };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorMessage: 'يرجى تسجيل الدخول لتعديل التقييم.' };
  }

  const cleanComment = (input.comment ?? '').trim();

  const { data, error } = await supabase
    .from('seller_ratings')
    .update({
      rating: input.rating,
      comment: cleanComment.length > 0 ? cleanComment : null,
    })
    .eq('id', ratingId)
    .eq('rater_id', user.id)
    .select('id');

  if (error) {
    return {
      ok: false,
      errorMessage: mapRatingsError(error.message, error.code),
    };
  }

  if (!data || data.length === 0) {
    return {
      ok: false,
      errorMessage: 'لا تملك صلاحية تعديل هذا التقييم.',
    };
  }

  return { ok: true };
}

export async function fetchSellerRatingSummary(
  sellerId: string
): Promise<RatingsActionResult<SellerRatingSummary>> {
  if (!isValidUuid(sellerId)) {
    return { ok: false, errorMessage: 'معرّف البائع غير صالح.' };
  }

  const { data, error } = await supabase
    .from('seller_rating_summaries')
    .select('seller_id, average_rating, ratings_count')
    .eq('seller_id', sellerId)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل ملخص التقييمات.',
    };
  }

  return {
    ok: true,
    data: {
      sellerId,
      averageRating: data?.average_rating ?? 0,
      ratingsCount: data?.ratings_count ?? 0,
    },
  };
}

export async function fetchSellerRatingsList(
  sellerId: string
): Promise<RatingsActionResult<{ summary: SellerRatingSummary; items: SellerRatingItem[] }>> {
  if (!isValidUuid(sellerId)) {
    return { ok: false, errorMessage: 'معرّف البائع غير صالح.' };
  }

  const [summaryRes, ratingsRes] = await Promise.all([
    fetchSellerRatingSummary(sellerId),
    supabase
      .from('seller_ratings')
      .select(
        'id, transaction_id, listing_id, seller_id, rater_id, rating, comment, created_at, updated_at'
      )
      .eq('seller_id', sellerId)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  if (ratingsRes.error) {
    return {
      ok: false,
      errorMessage: 'تعذر تحميل قائمة التقييمات.',
    };
  }

  const rows = ratingsRes.data ?? [];
  const raterIds = Array.from(new Set(rows.map((r) => r.rater_id)));
  const listingIds = Array.from(new Set(rows.map((r) => r.listing_id)));

  const [profilesRes, listingsRes] = await Promise.all([
    raterIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, full_name, avatar_url')
          .in('id', raterIds)
      : Promise.resolve({ data: [], error: null }),
    listingIds.length > 0
      ? supabase.from('listings').select('id, title').in('id', listingIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const profileMap = new Map<
    string,
    { fullName: string; avatarUrl: string | null }
  >();
  for (const p of profilesRes.data ?? []) {
    profileMap.set(p.id, {
      fullName: p.full_name,
      avatarUrl: p.avatar_url,
    });
  }

  const listingMap = new Map<string, string>();
  for (const l of listingsRes.data ?? []) {
    listingMap.set(l.id, l.title);
  }

  const items: SellerRatingItem[] = rows.map((row) => {
    const rater = profileMap.get(row.rater_id);
    return {
      id: row.id,
      transactionId: row.transaction_id,
      listingId: row.listing_id,
      listingTitle: listingMap.get(row.listing_id) ?? 'إعلان في بِدَال',
      sellerId: row.seller_id,
      raterId: row.rater_id,
      raterName: rater?.fullName ?? 'طالب بِدَال',
      raterAvatarUrl: rater?.avatarUrl ?? null,
      rating: row.rating,
      comment: row.comment,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });

  const summary: SellerRatingSummary = summaryRes.data ?? {
    sellerId,
    averageRating:
      items.length > 0
        ? Math.round(
            (items.reduce((sum, item) => sum + item.rating, 0) / items.length) *
              10
          ) / 10
        : 0,
    ratingsCount: items.length,
  };

  return {
    ok: true,
    data: { summary, items },
  };
}
