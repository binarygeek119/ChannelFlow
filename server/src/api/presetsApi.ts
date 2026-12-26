import { z } from 'zod/v4';
import { v4 } from 'uuid';
import dayjs from 'dayjs';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import type { SaveableChannel } from '@tunarr/types';

type Preset = {
  id: string;
  legacy: number;
  subchannel: number;
  name: string;
  category: string;
  description: string;
  logo: string;
};

const PRESETS: Preset[] = [
  {
    id: 'channelflow-flashback',
    legacy: 119.0,
    subchannel: 119.1,
    name: 'FlashBack TV',
    category: 'TV Shows',
    description: '1970–2009 TV and movies (first-episode year for series)',
    logo: 'logos/Shows/FlashBack_TV.png',
  },
  {
    id: 'channelflow-retro',
    legacy: 120.0,
    subchannel: 119.2,
    name: 'Retro TV',
    category: 'TV Shows',
    description: '1910–1969 TV and movies (first-episode year for series)',
    logo: 'logos/Shows/Retro_TV.png',
  },
  {
    id: 'channelflow-open-swim',
    legacy: 121.0,
    subchannel: 119.3,
    name: '[OpenSwim]',
    category: 'TV Shows',
    description:
      'Nick, Disney, Fox Kids, and Cartoon Network style kids TV/movies; any year; TV-PG max',
    logo: 'logos/Shows/[open_swim].png',
  },
  {
    id: 'channelflow-reality',
    legacy: 135.0,
    subchannel: 124.1,
    name: 'Flip Television',
    category: 'TV Shows',
    description: 'Reality TV themed shows and movies',
    logo: 'logos/Shows/Flip_Television.png',
  },
  {
    id: 'channelflow-past-tense-news',
    legacy: 137.0,
    subchannel: 124.3,
    name: 'Past Tense News',
    category: 'News',
    description: 'Home movies treated as live breaking news',
    logo: 'logos/News/Past_Tense_News.png',
  },
  {
    id: 'channelflow-crime',
    legacy: 136.0,
    subchannel: 124.2,
    name: 'Cops And Robbers',
    category: 'TV Shows',
    description: 'Crime and cop themed TV shows and movies (genre or plot)',
    logo: 'logos/Shows/cops_and_robbers.png',
  },
  {
    id: 'channelflow-comedy',
    legacy: 138.0,
    subchannel: 124.4,
    name: 'Slappy',
    category: 'TV Shows',
    description:
      "Fox network clone: comedy TV and movies with Friday 5–8pm Slappy's Toon Takeover",
    logo: 'logos/Shows/Slappy.png',
  },
  {
    id: 'channelflow-game-shows',
    legacy: 146.0,
    subchannel: 126.1,
    name: 'Winning',
    category: 'TV Shows',
    description: 'Game shows channel',
    logo: 'logos/Shows/winning.png',
  },
  {
    id: 'channelflow-education',
    legacy: 147.0,
    subchannel: 126.2,
    name: 'GET LEARNEDED',
    category: 'TV Shows',
    description: 'Educational TV shows and movies',
    logo: 'logos/Shows/GET_LEARNEDED.png',
  },
  {
    id: 'channelflow-youtube',
    legacy: 148.0,
    subchannel: 126.3,
    name: 'YouTube TV',
    category: 'TV Shows',
    description: 'Content from the Jellyfin TV library curated for YouTube',
    logo: 'logos/Shows/YouTube_TV.png',
  },
  {
    id: 'channelflow-creature',
    legacy: 203.0,
    subchannel: 203.1,
    name: 'Creature Double Feature',
    category: 'Movies',
    description: 'Creature and monster movies and TV (genre, plot, or tags)',
    logo: 'logos/Movies/Creature_Double_Feature.png',
  },
  {
    id: 'channelflow-hero',
    legacy: 204.0,
    subchannel: 203.2,
    name: 'Hero TV',
    category: 'Movies',
    description:
      'Anyone who saves or protects people — heroes, rescuers, and champions',
    logo: 'logos/Movies/Hero_TV.png',
  },
  {
    id: 'channelflow-funny',
    legacy: 205.0,
    subchannel: 203.3,
    name: "That's Funny",
    category: 'Movies',
    description: 'Stand-up comedy movies and shows',
    logo: "logos/Movies/That's_Funny.png",
  },
  {
    id: 'channelflow-parody',
    legacy: 312.0,
    subchannel: 312.1,
    name: 'The Parody Channel',
    category: 'Music Videos',
    description: 'Parody music videos',
    logo: 'logos/Music Videos Channels/The-Parody-Channel.png',
  },
  {
    id: 'channelflow-rap',
    legacy: 313.0,
    subchannel: 312.2,
    name: 'Rap On Tap',
    category: 'Music Videos',
    description: 'Rap and hip hop music videos',
    logo: 'logos/Music Videos Channels/Rap-On-Tap.png',
  },
  {
    id: 'channelflow-music-video',
    legacy: 314.0,
    subchannel: 312.3,
    name: 'HeadPhone Jack',
    category: 'Music Videos',
    description: 'All other music videos',
    logo: 'logos/Music Videos Channels/HeadPhone_Jack.png',
  },
  {
    id: 'channelflow-weatherstar',
    legacy: 124.0,
    subchannel: 119.6,
    name: 'WeatherStar 4000+',
    category: 'TV Shows',
    description: 'Live WeatherStar 4000+ weather channel',
    logo: 'logos/Weather/WeatherStar4000.png',
  },
  {
    id: 'channelflow-flowwire',
    legacy: 139.0,
    subchannel: 124.5,
    name: 'FlowWire News',
    category: 'News',
    description: 'FlowWire news channel with headlines and bulletins',
    logo: 'logos/News/FlowWire.png',
  },
];

function formatNumber(n: number): string {
  return n % 1 === 0 ? `${Math.trunc(n)}` : `${n}`;
}

function presetNumber(p: Preset, mode: string): number {
  return mode === 'modern' ? p.subchannel : p.legacy;
}

function presetAiConfig(presetId: string): SaveableChannel['aiConfig'] {
  const base = {
    enabled: false,
    kinds: ['movie', 'series', 'episode'],
    genres: [] as string[],
    tags: [] as string[],
    horizonDays: 7,
    slotMinutes: 30,
    specialEntries: [],
    openSwimAlternation: false,
    alternationBlockHours: 2,
    alternationKindsA: ['movie'],
    alternationKindsB: ['series', 'episode'],
    sourceRestrictionKinds: [] as string[],
    timeOfDayBlocks: [],
    rerunDetection: true,
    releaseYears: '',
  };

  switch (presetId) {
    case 'channelflow-flashback':
      return { ...base, releaseYears: '1970-2009' };
    case 'channelflow-retro':
      return { ...base, releaseYears: '1910-1969' };
    case 'channelflow-open-swim':
      return {
        ...base,
        kinds: ['series', 'episode', 'movie'],
        tags: ['kids', 'animation'],
      };
    case 'channelflow-reality':
      return { ...base, genres: ['reality'] };
    case 'channelflow-crime':
      return { ...base, genres: ['crime'], tags: ['cop', 'police'] };
    case 'channelflow-comedy':
      return { ...base, genres: ['comedy'] };
    case 'channelflow-game-shows':
      return { ...base, genres: ['game show'], kinds: ['series', 'episode'] };
    case 'channelflow-education':
      return { ...base, genres: ['documentary', 'educational'] };
    case 'channelflow-creature':
      return {
        ...base,
        genres: ['horror', 'science fiction'],
        tags: ['creature', 'monster'],
      };
    case 'channelflow-hero':
      return { ...base, tags: ['hero', 'superhero'] };
    case 'channelflow-funny':
      return { ...base, genres: ['comedy'], tags: ['stand-up'] };
    case 'channelflow-parody':
      return { ...base, kinds: ['music_video'], tags: ['parody'] };
    case 'channelflow-rap':
      return { ...base, kinds: ['music_video'], genres: ['rap', 'hip hop'] };
    case 'channelflow-music-video':
      return { ...base, kinds: ['music_video'] };
    case 'channelflow-flowwire':
    case 'channelflow-past-tense-news':
    case 'channelflow-weatherstar':
    case 'channelflow-youtube':
    default:
      return base;
  }
}

function defaultNewChannel(
  num: number,
  name: string,
  transcodeConfigId: string,
  iconPath: string,
  presetId?: string,
): SaveableChannel {
  return {
    id: v4(),
    name,
    number: num,
    startTime: +dayjs().startOf('minute'),
    duration: 0,
    icon: {
      duration: 0,
      path: iconPath,
      position: 'bottom-right',
      width: 0,
    },
    watermark: {
      enabled: true,
      position: 'bottom-right',
      width: 14,
      horizontalMargin: 5,
      verticalMargin: 3,
      duration: 0,
      opacity: 100,
    },
    guideMinimumDuration: 30000,
    fillerRepeatCooldown: 30000,
    groupTitle: 'ChannelFlow',
    stealth: false,
    disableFillerOverlay: false,
    offline: {
      mode: 'pic',
      picture: '',
      soundtrack: '',
    },
    onDemand: {
      enabled: false,
    },
    streamMode: 'hls',
    transcodeConfigId,
    subtitlesEnabled: false,
    useEtvNext: false,
    aiConfig: presetId ? presetAiConfig(presetId) : presetAiConfig('default'),
  };
}

export const presetsApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get(
    '/presets',
    {
      schema: {
        tags: ['Presets'],
        querystring: z.object({
          mode: z.enum(['retro', 'modern']).optional().default('retro'),
        }),
      },
    },
    async (req, res) => {
      const mode = req.query.mode ?? 'retro';
      const channels = await req.serverCtx.channelDB.getAllChannels();
      const existingNumbers = new Set(channels.map((c) => c.number));

      const presets = PRESETS.map((p) => {
        const number = presetNumber(p, mode);
        let name = p.name;
        let description = p.description;
        let logo = p.logo;
        if (p.id === 'channelflow-weatherstar') {
          name = 'WeatherStar 4000+';
          description = 'Live WeatherStar 4000+ weather channel';
          logo = 'logos/Weather/WeatherStar4000.png';
        }
        return {
          id: p.id,
          number: formatNumber(number),
          retro: formatNumber(p.legacy),
          modern: formatNumber(p.subchannel),
          name,
          category: p.category,
          description,
          logo,
          exists: existingNumbers.has(number),
        };
      });

      return res.send({
        mode,
        presets,
        note: 'Presets are a quick start — channels can also be added on the Channels page.',
      });
    },
  );

  fastify.post(
    '/presets/:id/create',
    {
      schema: {
        tags: ['Presets'],
        params: z.object({ id: z.string() }),
        body: z.object({
          mode: z.enum(['retro', 'modern']).optional().default('retro'),
        }),
        response: {
          201: z.object({
            id: z.string(),
            name: z.string(),
            number: z.number(),
          }),
          400: z.object({ error: z.string() }),
          404: z.object({ error: z.string() }),
        },
      },
    },
    async (req, res) => {
      const preset = PRESETS.find((p) => p.id === req.params.id);
      if (!preset) {
        return res.status(404).send({ error: 'Preset not found' });
      }

      const mode = req.body.mode ?? 'retro';
      const number = presetNumber(preset, mode);
      const presetName =
        preset.id === 'channelflow-weatherstar'
          ? 'WeatherStar 4000+'
          : preset.name;
      const presetLogo =
        preset.id === 'channelflow-weatherstar'
          ? 'logos/Weather/WeatherStar4000.png'
          : preset.logo;

      const channels = await req.serverCtx.channelDB.getAllChannels();
      if (channels.some((c) => c.number === number)) {
        return res.status(400).send({
          error: `Channel number ${formatNumber(number)} already exists`,
        });
      }

      const configs = await req.serverCtx.transcodeConfigDB.getAll();
      const defaultConfig = configs.find((c) => c.isDefault) ?? configs[0];
      if (!defaultConfig) {
        return res.status(400).send({ error: 'No transcode config available' });
      }

      const channel = defaultNewChannel(
        number,
        presetName,
        defaultConfig.uuid,
        `/web/${presetLogo}`,
        preset.id,
      );
      if (
        preset.id === 'channelflow-weatherstar' ||
        preset.id === 'channelflow-flowwire'
      ) {
        channel.onDemand = { enabled: true };
        channel.stealth = false;
      }
      await req.serverCtx.channelDB.saveChannel(channel);
      await req.serverCtx.m3uService.regenerateCache();

      return res
        .status(201)
        .send({ id: channel.id, name: channel.name, number: channel.number });
    },
  );
  await Promise.resolve();
};
