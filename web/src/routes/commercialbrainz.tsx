import CommercialBrainzPage from '@/pages/CommercialBrainzPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/commercialbrainz')({
  component: CommercialBrainzPage,
});
