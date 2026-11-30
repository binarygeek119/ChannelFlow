import CreditsPage from '@/pages/CreditsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/credits')({
  component: CreditsPage,
});
