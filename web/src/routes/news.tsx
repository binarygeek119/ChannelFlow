import NewsPage from '@/pages/NewsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/news')({
  component: NewsPage,
});
