import {
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '@/components';

export default function ChatScreen() {
  return (
    <ScreenContainer scrollable>
      <ScreenHeader
        title="المحادثات"
        subtitle="تواصل مباشر مع الطلاب لتنسيق التبادل أو الاستلام"
      />
      <EmptyState
        badgeLabel="قريبًا"
        title="لا توجد محادثات حاليًا"
        description="سيتم تنفيذ المحادثات الفورية عبر Supabase Realtime في المرحلة القادمة."
      />
    </ScreenContainer>
  );
}
