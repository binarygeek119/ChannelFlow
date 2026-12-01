import MusicPacksSettingsPage from '@/pages/settings/MusicPacksSettingsPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/settings/music-packs')({
  component: MusicPacksSettingsPage,
});
