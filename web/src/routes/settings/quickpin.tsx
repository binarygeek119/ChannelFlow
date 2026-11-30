import QuickPinSettingsPage from '@/pages/settings/QuickPinSettingsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/settings/quickpin')({
  component: QuickPinSettingsPage,
});
