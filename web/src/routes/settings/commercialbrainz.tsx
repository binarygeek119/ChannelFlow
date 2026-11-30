import CommercialBrainzSettingsPage from '@/pages/settings/CommercialBrainzSettingsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/settings/commercialbrainz')({
  component: CommercialBrainzSettingsPage,
});
