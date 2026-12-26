export interface ChatParticipantPublic {
  id: string;
  fullName: string;
  avatarUrl: string | null;
}

export interface ConversationListItem {
  id: string;
  listingId: string;
  listingTitle: string;
  otherUser: ChatParticipantPublic;
  lastMessageBody: string | null;
  lastMessageAt: string;
  unreadCount: number;
}

export interface ConversationHeaderInfo {
  id: string;
  listingId: string;
  listingTitle: string;
  otherUser: ChatParticipantPublic;
}

export type MessageDeliveryStatus = 'sent' | 'sending' | 'failed';

export interface ChatMessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  readAt: string | null;
  createdAt: string;
  isMine: boolean;
  deliveryStatus: MessageDeliveryStatus;
}

export type RealtimeConnectionState = 'connecting' | 'connected' | 'reconnecting';
