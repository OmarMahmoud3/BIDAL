import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/features/auth';
import { supabase } from '@/services';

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

  // Initial load of conversation header + messages
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!conversationId || !userId) {
        if (!cancelled) {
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
        setNotFound(Boolean(headerRes.notFound));
        setErrorMessage(headerRes.errorMessage ?? 'تعذر فتح المحادثة.');
        setIsLoading(false);
        return;
      }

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

  // Supabase Realtime subscription (RLS-filtered server-side per participant JWT)
  useEffect(() => {
    if (!conversationId || !userId || notFound) return;

    const channel = supabase
      .channel(`chat:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as {
            id: string;
            conversation_id: string;
            sender_id: string;
            body: string;
            read_at: string | null;
            created_at: string;
          };

          const incoming: ChatMessageItem = {
            id: row.id,
            conversationId: row.conversation_id,
            senderId: row.sender_id,
            body: row.body,
            readAt: row.read_at,
            createdAt: row.created_at,
            isMine: row.sender_id === userId,
            deliveryStatus: 'sent',
          };

          setMessages((prev) => sortAndDedupeMessages([...prev, incoming]));

          if (row.sender_id !== userId) {
            void markConversationMessagesRead(conversationId);
          }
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
          const row = payload.new as { id: string; read_at: string | null };
          setMessages((prev) =>
            prev.map((m) =>
              m.id === row.id ? { ...m, readAt: row.read_at } : m
            )
          );
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setConnectionState('connected');
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          setConnectionState('reconnecting');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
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
    if (!conversationId || !userId) return;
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
