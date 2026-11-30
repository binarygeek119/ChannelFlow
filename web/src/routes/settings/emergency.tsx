import EmergencySettingsPage from '@/pages/settings/EmergencySettingsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/settings/emergency')({
  component: EmergencySettingsPage,
});
