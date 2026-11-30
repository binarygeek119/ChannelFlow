import WeatherPage from '@/pages/WeatherPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/weather')({
  component: WeatherPage,
});
