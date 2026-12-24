import {
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '@/components';

export default function FavoritesScreen() {
  return (
    <ScreenContainer scrollable>
      <ScreenHeader
        title="المفضلة"
        subtitle="الإعلانات التي حفظتها للرجوع إليها لاحقًا"
      />
      <EmptyState
        badgeLabel="قريبًا"
        title="قائمة المفضلة فارغة"
        description="سيتم تفعيل حفظ الإعلانات ومتابعتها في المراحل القادمة."
      />
    </ScreenContainer>
  );
}
