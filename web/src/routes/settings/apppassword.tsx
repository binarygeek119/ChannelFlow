import AppPasswordSettingsPage from '@/pages/settings/AppPasswordSettingsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/settings/apppassword')({
  component: AppPasswordSettingsPage,
});