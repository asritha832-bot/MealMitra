import { BarChart3 } from 'lucide-react';
import { Card, EmptyState } from '../ui';

export function ChartPlaceholder({
  title,
  description,
  emptyTitle = 'No chart data yet',
  emptyDescription = 'Real visualisations will appear here once records are connected from Supabase and the future ML backend.',
}: {
  title: string;
  description: string;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  return (
    <Card title={title} description={description}>
      <EmptyState
        icon={<BarChart3 className="h-5 w-5" />}
        title={emptyTitle}
        description={emptyDescription}
      />
    </Card>
  );
}
