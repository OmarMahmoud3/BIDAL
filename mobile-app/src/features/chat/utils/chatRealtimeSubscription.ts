import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

import type { ChatMessageItem, RealtimeConnectionState } from '../types';

export interface RealtimeMessageInsertPayload {
  new: {
    id: string;
    conversation_id: string;
    sender_id: string;
    body: string;
    read_at: string | null;
    created_at: string;
  };
}

export interface RealtimeMessageUpdatePayload {
  new: {
    id: string;
    read_at: string | null;
  };
}

export interface ChatRealtimeClientLike {
  channel: (topic: string) => RealtimeChannel;
  removeChannel: (channel: RealtimeChannel) => Promise<unknown>;
}

export interface CreateChatRealtimeSubscriptionOptions {
  client: Pick<SupabaseClient, 'channel' | 'removeChannel'> | ChatRealtimeClientLike;
  conversationId: string;
  userId: string;
  onMessageInsert: (message: ChatMessageItem) => void;
  onMessageReadUpdate: (messageId: string, readAt: string | null) => void;
  onConnectionStateChange: (state: RealtimeConnectionState) => void;
}

export interface ChatRealtimeSubscriptionHandle {
  topic: string;
  channel: RealtimeChannel;
  cleanup: () => Promise<void>;
}

let subscriptionSequence = 0;

/**
 * Generates a unique Realtime channel topic per subscription cycle.
 *
 * Why: `@supabase/realtime-js`'s `RealtimeClient.channel(topic)` reuses any
 * existing channel with the same topic while `removeChannel()` is still
 * asynchronously unsubscribing. A unique per-cycle topic guarantees that:
 * 1. Every `.on('postgres_changes', ...)` listener is attached BEFORE `.subscribe()`
 *    on a fresh channel instance (never throwing "cannot add postgres_changes callbacks after subscribe()").
 * 2. An async cleanup from a previous mount/Strict Mode cycle can never tear down
 *    the active channel of a newer subscription cycle.
 */
export function buildUniqueChatChannelTopic(conversationId: string): string {
  subscriptionSequence += 1;
  return `chat:${conversationId}:${subscriptionSequence}`;
}

/**
 * Creates a self-contained, race-free Supabase Realtime subscription for a conversation.
 * Registers all `postgres_changes` callbacks strictly before `.subscribe()`, guards all
 * callbacks against stale/disposed cycles, and safely removes the channel on cleanup.
 */
export function createChatRealtimeSubscription(
  options: CreateChatRealtimeSubscriptionOptions
): ChatRealtimeSubscriptionHandle {
  const {
    client,
    conversationId,
    userId,
    onMessageInsert,
    onMessageReadUpdate,
    onConnectionStateChange,
  } = options;

  let isDisposed = false;
  let cleanupPromise: Promise<void> | null = null;

  const topic = buildUniqueChatChannelTopic(conversationId);
  const channel = client.channel(topic);

  // Register ALL postgres_changes listeners strictly BEFORE calling .subscribe()
  channel
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        if (isDisposed) return;

        const row = (payload as unknown as RealtimeMessageInsertPayload).new;
        if (!row || row.conversation_id !== conversationId) return;

        onMessageInsert({
          id: row.id,
          conversationId: row.conversation_id,
          senderId: row.sender_id,
          body: row.body,
          readAt: row.read_at,
          createdAt: row.created_at,
          isMine: row.sender_id === userId,
          deliveryStatus: 'sent',
        });
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        if (isDisposed) return;

        const row = (payload as unknown as RealtimeMessageUpdatePayload).new;
        if (!row?.id) return;

        onMessageReadUpdate(row.id, row.read_at ?? null);
      }
    )
    .subscribe((status) => {
      if (isDisposed) return;

      if (status === 'SUBSCRIBED') {
        onConnectionStateChange('connected');
      } else if (
        status === 'CHANNEL_ERROR' ||
        status === 'TIMED_OUT' ||
        status === 'CLOSED'
      ) {
        // Reflect degraded state without triggering manual re-subscribe loops;
        // Supabase Realtime's socket client manages backoff reconnection.
        onConnectionStateChange('reconnecting');
      }
    });

  const cleanup = (): Promise<void> => {
    if (cleanupPromise) return cleanupPromise;
    isDisposed = true;
    cleanupPromise = Promise.resolve(client.removeChannel(channel))
      .then(() => undefined)
      .catch(() => undefined);
    return cleanupPromise;
  };

  return {
    topic,
    channel,
    cleanup,
  };
}
