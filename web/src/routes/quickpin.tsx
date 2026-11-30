import QuickPinSettingsPage from '@/pages/settings/QuickPinSettingsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/quickpin')({
  component: QuickPinSettingsPage,
});
