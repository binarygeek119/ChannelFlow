import OffAirSettingsPage from '@/pages/settings/OffAirSettingsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/settings/offair')({
  component: OffAirSettingsPage,
});
