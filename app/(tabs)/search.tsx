import {
  EmptyState,
  ScreenContainer,
  ScreenHeader,
} from '@/components';

export default function SearchScreen() {
  return (
    <ScreenContainer scrollable>
      <ScreenHeader
        title="البحث"
        subtitle="ابحث عن الكتب والأدوات الدراسية حسب الجامعة أو المادة"
      />
      <EmptyState
        badgeLabel="قريبًا"
        title="البحث والتصفية"
        description="سيتم تنفيذ محرك البحث والفلاتر الدراسية في المرحلة المخصصة لذلك."
      />
    </ScreenContainer>
  );
}
