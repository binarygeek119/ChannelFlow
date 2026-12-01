import CommercialDetectSettingsPage from '@/pages/settings/CommercialDetectSettingsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/settings/commercial-detect')({
  component: CommercialDetectSettingsPage,
});
