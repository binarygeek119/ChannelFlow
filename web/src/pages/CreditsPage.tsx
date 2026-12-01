import { Box, Link, Paper, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';

type CreditSection = {
  title: string;
  items: ReactNode[];
};

const CreditLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </Link>
);

const sections: CreditSection[] = [
  {
    title: 'Authors',
    items: [
      <>
        <CreditLink href="https://github.com/binarygeek119">binarygeek119</CreditLink> — author of{' '}
        <CreditLink href="https://github.com/binarygeek119/ChannelFlow">ChannelFlow</CreditLink>
      </>,
      <>
        <CreditLink href="https://github.com/chrisbenincasa">chrisbenincasa</CreditLink> — creator of{' '}
        <CreditLink href="https://github.com/chrisbenincasa/tunarr">Tunarr</CreditLink>, the base ChannelFlow is
        built on
      </>,
      <>
        <CreditLink href="https://github.com/netbymatt">netbymatt</CreditLink> —{' '}
        <CreditLink href="https://github.com/netbymatt/ws4kp">WeatherStar 4000+</CreditLink> and{' '}
        <CreditLink href="https://github.com/netbymatt/ws3kp">WeatherStar 3000+</CreditLink>
      </>,
      <>
        <CreditLink href="https://github.com/jasongdove">jasongdove</CreditLink> —{' '}
        <CreditLink href="https://github.com/ErsatzTV/next">ErsatzTV/next</CreditLink> and{' '}
        <CreditLink href="https://github.com/ErsatzTV/legacy">ErsatzTV/legacy</CreditLink>
      </>,
      <>
        <CreditLink href="https://github.com/liam8888999">liam8888999</CreditLink> —{' '}
        <CreditLink href="https://github.com/liam8888999/ErsatzTV-Filler">ErsatzTV-Filler</CreditLink>
      </>,
    ],
  },
  {
    title: 'ChannelFlow',
    items: [
      <>
        <CreditLink href="https://github.com/binarygeek119/ChannelFlow">ChannelFlow</CreditLink> — simulated live TV for Jellyfin, by binarygeek119
      </>,
      'Bundled channel bugs and guide icons, including FlowWire',
    ],
  },
  {
    title: 'Music and generated media',
    items: [
      <>
        <CreditLink href="https://incompetech.com/">Kevin MacLeod / incompetech</CreditLink> — background music
      </>,
      <>
        <CreditLink href="https://venice.ai/">Venice AI</CreditLink> — slappy&apos;s_toon_takeover video and Catherine_Wolfe.jpg
      </>,
      <>
        <CreditLink href="https://elevenlabs.io/">ElevenLabs</CreditLink> — slappy&apos;s_toon_takeover audio and weather alert sounds
      </>,
      <>
        <CreditLink href="https://www.solarsystemscope.com/">Solar System Scope</CreditLink> — the world map in the FlowWire news bulletin
      </>,
    ],
  },
  {
    title: 'Jellyfin',
    items: [
      <>
        <CreditLink href="https://jellyfin.org">Jellyfin</CreditLink> — media server, library, and Live TV tuner host
      </>,
      <>
        <CreditLink href="https://github.com/jellyfin/jellyfin-ffmpeg">jellyfin-ffmpeg</CreditLink> — FFmpeg build used for live encode (VAAPI, QSV, NVENC)
      </>,
    ],
  },
  {
    title: 'WeatherStar',
    items: [
      <>
        <CreditLink href="https://github.com/netbymatt/ws4kp">WeatherStar 4000+</CreditLink> by{' '}
        <CreditLink href="https://github.com/netbymatt">netbymatt</CreditLink> — look, fonts, backgrounds, and maps (MIT)
      </>,
      <>
        <CreditLink href="https://github.com/netbymatt/ws3kp">WeatherStar 3000+</CreditLink> by{' '}
        <CreditLink href="https://github.com/netbymatt">netbymatt</CreditLink> — 3000-style assets (MIT)
      </>,
      <>
        <CreditLink href="https://github.com/vbguyny/ws4kp">Original WeatherStar 4000+</CreditLink> by Mike Battaglia
      </>,
      <>
        <CreditLink href="https://twcclassics.com/">TWCClassics</CreditLink> — WeatherStar fonts and icon references
      </>,
      <>
        <CreditLink href="https://www.weather.gov/documentation/services-web-api">NOAA / National Weather Service</CreditLink> — forecasts, observations, and alerts
      </>,
    ],
  },
  {
    title: 'ErsatzTV',
    items: [
      <>
        <CreditLink href="https://github.com/jasongdove">jasongdove</CreditLink> — ErsatzTV
      </>,
      <>
        <CreditLink href="https://github.com/ErsatzTV/next">ErsatzTV/next</CreditLink> — ffpipeline capability-driven decoder selection
      </>,
      <>
        <CreditLink href="https://github.com/ErsatzTV/legacy">ErsatzTV/legacy</CreditLink> — original ErsatzTV server
      </>,
      <>
        <CreditLink href="https://github.com/liam8888999/ErsatzTV-Filler">ErsatzTV-Filler</CreditLink> by{' '}
        <CreditLink href="https://github.com/liam8888999">liam8888999</CreditLink> — weather, news, and offline filler
      </>,
    ],
  },
  {
    title: 'Playback and graphics',
    items: [
      <>
        <CreditLink href="https://ffmpeg.org">FFmpeg</CreditLink> — live MPEG-TS encode, overlays, and TTS mux
      </>,
      <>
        <CreditLink href="https://github.com/ErsatzTV/ErsatzTV-ffmpeg">ersatztv-ffmpeg</CreditLink> by{' '}
        <CreditLink href="https://github.com/jasongdove">jasongdove</CreditLink> — FFmpeg 8.1 build
      </>,
      <>
        <CreditLink href="https://github.com/jellyfin/jellyfin-ffmpeg">jellyfin-ffmpeg</CreditLink> by{' '}
        <CreditLink href="https://jellyfin.org">Jellyfin</CreditLink> — alternative FFmpeg build
      </>,
      <>
        <CreditLink href="https://github.com/mono/SkiaSharp">SkiaSharp</CreditLink> — in-process WeatherStar rendering
      </>,
    ],
  },
  {
    title: 'News, commercials, and AI',
    items: [
      'FlowWire news TTS may use Google Translate speech or the configured AI provider',
      <>
        <CreditLink href="https://platform.openai.com/docs/guides/text-to-speech#voice-options">OpenAI</CreditLink> and{' '}
        <CreditLink href="https://docs.venice.ai/models/text-to-speech">Venice</CreditLink> — optional lineup generation and speech
      </>,
      <>
        <CreditLink href="https://commercialbrainz.org/">CommercialBrainz</CreditLink> — optional YouTube commercial pool
      </>,
      <>
        <CreditLink href="https://github.com/yt-dlp/yt-dlp">yt-dlp</CreditLink> — YouTube commercial playback
      </>,
      <>
        <CreditLink href="https://sponsor.ajay.app/">SponsorBlock</CreditLink> — skip in-video sponsors during YouTube commercials
      </>,
    ],
  },
];

export default function CreditsPage() {
  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>
        Credits
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        ChannelFlow stands on work from these people and projects. Thank you.
      </Typography>
      <Stack gap={2}>
        {sections.map((section) => (
          <Paper key={section.title} sx={{ p: 2 }}>
            <Typography variant="h6" sx={{ mb: 1 }}>
              {section.title}
            </Typography>
            <Box component="ul" sx={{ m: 0, pl: 2 }}>
              {section.items.map((item, index) => (
                <Typography component="li" key={index} sx={{ mb: 0.5 }}>
                  {item}
                </Typography>
              ))}
            </Box>
          </Paper>
        ))}
      </Stack>
    </Box>
  );
}
