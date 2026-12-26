import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/features/auth';
import { supabase } from '@/services';
import { isValidUuid } from '@/utils';

import { CHAT_LIMITS } from '../constants';
import {
  fetchConversationHeader,
  fetchConversationMessages,
  markConversationMessagesRead,
  sendConversationMessage,
} from '../services/chatService';
import type {
  ChatMessageItem,
  ConversationHeaderInfo,
  RealtimeConnectionState,
} from '../types';
import {
  sortAndDedupeMessages,
  validateMessageBody,
} from '../utils/chatHelpers';
import { createChatRealtimeSubscription } from '../utils/chatRealtimeSubscription';

export function useConversationChat(conversationId: string) {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [header, setHeader] = useState<ConversationHeaderInfo | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [connectionState, setConnectionState] =
    useState<RealtimeConnectionState>('connecting');

  const lastSendTimestampRef = useRef(0);

  // Initial load & conversationId switch reload
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!conversationId || !isValidUuid(conversationId) || !userId) {
        if (!cancelled) {
          setHeader(null);
          setMessages([]);
          setNotFound(true);
          setIsLoading(false);
        }
        return;
      }

      const [headerRes, msgsRes] = await Promise.all([
        fetchConversationHeader(conversationId),
        fetchConversationMessages(conversationId),
      ]);

      if (cancelled) return;

      if (!headerRes.ok) {
        setHeader(null);
        setMessages([]);
        setNotFound(Boolean(headerRes.notFound));
        setErrorMessage(headerRes.errorMessage ?? 'تعذر فتح المحادثة.');
        setIsLoading(false);
        return;
      }

      setNotFound(false);
      setHeader(headerRes.data ?? null);
      if (msgsRes.ok) {
        setMessages(sortAndDedupeMessages(msgsRes.items));
        setErrorMessage(null);
      } else {
        setErrorMessage(msgsRes.errorMessage ?? 'تعذر تحميل الرسائل.');
      }

      setIsLoading(false);
      void markConversationMessagesRead(conversationId);
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [conversationId, userId]);

  // Supabase Realtime subscription (isolated unique channel per lifecycle; RLS-filtered server-side)
  useEffect(() => {
    if (!conversationId || !isValidUuid(conversationId) || !userId || notFound) {
      return;
    }

    const subscription = createChatRealtimeSubscription({
      client: supabase,
      conversationId,
      userId,
      onMessageInsert: (incoming) => {
        setMessages((prev) => sortAndDedupeMessages([...prev, incoming]));

        if (!incoming.isMine) {
          void markConversationMessagesRead(conversationId);
        }
      },
      onMessageReadUpdate: (messageId, readAt) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, readAt } : m))
        );
      },
      onConnectionStateChange: (nextState) => {
        setConnectionState(nextState);
      },
    });

    return () => {
      void subscription.cleanup();
    };
  }, [conversationId, userId, notFound]);

  const sendMessage = useCallback(
    async (rawBody: string, retryLocalId?: string): Promise<boolean> => {
      if (!userId || isSending) return false;

      setSendError(null);
      const validation = validateMessageBody(rawBody);
      if (!validation.ok) {
        setSendError(validation.errorMessage ?? 'الرسالة غير صالحة.');
        return false;
      }

      const now = Date.now();
      if (now - lastSendTimestampRef.current < CHAT_LIMITS.minSendIntervalMs) {
        setSendError('يرجى الانتظار لحظة قبل إرسال رسالة أخرى.');
        return false;
      }

      lastSendTimestampRef.current = now;
      const tempId = retryLocalId ?? `local-${now}`;

      const optimisticMsg: ChatMessageItem = {
        id: tempId,
        conversationId,
        senderId: userId,
        body: validation.trimmed,
        readAt: null,
        createdAt: new Date().toISOString(),
        isMine: true,
        deliveryStatus: 'sending',
      };

      setMessages((prev) =>
        sortAndDedupeMessages([
          ...prev.filter((m) => m.id !== tempId),
          optimisticMsg,
        ])
      );
      setIsSending(true);

      try {
        const res = await sendConversationMessage(
          conversationId,
          validation.trimmed
        );

        if (!res.ok || !res.data) {
          setSendError(res.errorMessage ?? 'تعذر إرسال الرسالة.');
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempId ? { ...m, deliveryStatus: 'failed' } : m
            )
          );
          return false;
        }

        const confirmed = res.data;
        setMessages((prev) =>
          sortAndDedupeMessages([
            ...prev.filter((m) => m.id !== tempId),
            confirmed,
          ])
        );
        return true;
      } finally {
        setIsSending(false);
      }
    },
    [conversationId, userId, isSending]
  );

  const reload = useCallback(async () => {
    if (!conversationId || !isValidUuid(conversationId) || !userId) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [headerRes, msgsRes] = await Promise.all([
        fetchConversationHeader(conversationId),
        fetchConversationMessages(conversationId),
      ]);
      if (headerRes.ok && headerRes.data) {
        setHeader(headerRes.data);
      }
      if (msgsRes.ok) {
        setMessages(sortAndDedupeMessages(msgsRes.items));
      } else {
        setErrorMessage(msgsRes.errorMessage ?? 'تعذر تحميل الرسائل.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [conversationId, userId]);

  return {
    header,
    messages,
    isLoading,
    notFound,
    errorMessage,
    sendError,
    isSending,
    connectionState,
    sendMessage,
    reload,
  };
}
