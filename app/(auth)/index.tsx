import {
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '@/components';
import { APP_CONFIG } from '@/constants';

export default function AuthPlaceholderScreen() {
  return (
    <ScreenContainer scrollable>
      <ScreenHeader
        title={APP_CONFIG.arabicName}
        subtitle="بوابة حسابات الطلاب"
      />
      <EmptyState
        badgeLabel="قريبًا"
        badgeTone="primary"
        title="تسجيل الدخول وإنشاء الحساب"
        description="هيكل مسار المصادقة جاهز، وسيتم بناء شاشات الدخول والتسجيل في المرحلة القادمة."
      />
    </ScreenContainer>
  );
}
