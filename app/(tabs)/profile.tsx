import {
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '@/components';

export default function ProfileScreen() {
  return (
    <ScreenContainer scrollable>
      <ScreenHeader
        title="حسابي"
        subtitle="ملف الطالب وإعلاناته وإعدادات التطبيق"
      />
      <EmptyState
        badgeLabel="قريبًا"
        title="الملف الشخصي"
        description="سيتم ربط ملف الطالب وإدارة الحساب بعد تنفيذ مرحلة المصادقة."
      />
    </ScreenContainer>
  );
}
