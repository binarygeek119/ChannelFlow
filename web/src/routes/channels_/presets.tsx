import PresetsPage from '@/pages/channels/PresetsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/channels_/presets')({
  component: PresetsPage,
});
