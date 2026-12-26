import { z } from 'zod/v4';
import { BackupSettingsSchema } from './schemas/settingsSchemas.js';
import { ScheduleSchema } from './schemas/utilSchemas.js';
import { type TupleToUnion } from './util.js';

export const LogCategories = ['scheduling', 'streaming'] as const;

export const LogCategoriesSchema = z.enum([...LogCategories]);

export const LogLevels = [
  'silent',
  'fatal',
  'error',
  'warn',
  'info',
  'http',
  'debug',
  'http_out',
  'trace',
] as const;

export const LogLevelsSchema = z.enum([...LogLevels]);

export type LogLevel = TupleToUnion<typeof LogLevels>;

export const LogRollConfigSchema = z.object({
  enabled: z.boolean().default(true),
  maxFileSizeBytes: z.number().positive().optional(),
  rolledFileLimit: z.number().positive(),
  schedule: ScheduleSchema.optional(),
});

export type LogRollConfig = z.infer<typeof LogRollConfigSchema>;

// Rolls at midnight and keeps three rolled files, so about three days of logs.
// The size cap bounds disk use when verbose logging fills a file early.
export const defaultLogRollConfig = (): LogRollConfig => ({
  enabled: true,
  maxFileSizeBytes: 50 * 1024 * 1024,
  rolledFileLimit: 3,
  schedule: {
    type: 'every',
    increment: 1,
    unit: 'day',
    offsetMs: 0,
  },
});

export const LoggingSettingsSchema = z.object({
  logLevel: LogLevelsSchema,
  categoryLogLevel: z
    .partialRecord(LogCategoriesSchema, LogLevelsSchema.optional())
    .optional(),
  logsDirectory: z.string(),
  useEnvVarLevel: z.boolean().default(true),
  logRollConfig: LogRollConfigSchema.optional().default(defaultLogRollConfig),
});

export type LoggingSettings = z.infer<typeof LoggingSettingsSchema>;

export const SearchServerSettingsSchema = z.object({
  maxIndexingMemory: z.number().optional(),
  snapshotIntervalHours: z.number().default(4),
});

export const ServerSettingsSchema = z.object({
  port: z.number().min(1).max(65535).optional().default(8000),
  searchSettings: SearchServerSettingsSchema,
  localUrl: z.string().default('').describe('Local base URL for Live TV URLs'),
  publicUrl: z
    .string()
    .default('')
    .describe('Public base URL for Live TV URLs'),
});

export type ServerSettings = z.infer<typeof ServerSettingsSchema>;

export const DefaultServerSettings = {
  port: 8000,
  searchSettings: {
    snapshotIntervalHours: 4,
  },
  localUrl: '',
  publicUrl: '',
} satisfies ServerSettings;

export const QuickPinSettingsSchema = z.object({
  pinServerUrl: z
    .string()
    .default('https://channelflow.duckdns.org')
    .describe('Quick Pin relay server origin'),
  localUrl: z.string().default('').describe('Local base URL for Live TV URLs'),
  publicUrl: z
    .string()
    .default('')
    .describe('Public base URL for Live TV URLs'),
});

export type QuickPinSettings = z.infer<typeof QuickPinSettingsSchema>;

export const DefaultQuickPinSettings = {
  pinServerUrl: 'https://channelflow.duckdns.org',
  localUrl: '',
  publicUrl: '',
} satisfies QuickPinSettings;

export const WeatherSettingsSchema = z.object({
  weatherstarVariant: z.enum(['ws4kp']).default('ws4kp'),
  source: z.enum(['auto', 'us', 'world']).default('auto'),
  defaultLocation: z.string().default(''),
  units: z.enum(['us', 'si']).default('us'),
  autoWide169: z.boolean().default(true),
  screens: z
    .array(z.string())
    .default([
      'hazards',
      'current',
      'latest_observations',
      'hourly',
      'hourly_graph',
      'travel',
      'regional',
      'local',
      'extended',
      'almanac',
      'spc_outlook',
      'radar',
    ]),
  guideEnabled: z.boolean().default(true),
  guideBuildTime: z.string().default('00:05'),
  musicMode: z.enum(['none', 'musicPack', 'mediaSource']).default('none'),
  musicPackId: z.string().optional(),
  musicMediaSourceId: z.string().optional(),
  musicLibraryId: z.string().optional(),
  musicPath: z.string().optional(),
});

export type WeatherSettings = z.infer<typeof WeatherSettingsSchema>;

export const DefaultWeatherSettings = {
  weatherstarVariant: 'ws4kp',
  source: 'auto',
  defaultLocation: '',
  units: 'us',
  autoWide169: true,
  screens: [
    'hazards',
    'current',
    'latest_observations',
    'hourly',
    'hourly_graph',
    'travel',
    'regional',
    'local',
    'extended',
    'almanac',
    'spc_outlook',
    'radar',
  ],
  guideEnabled: true,
  guideBuildTime: '00:05',
  musicMode: 'none',
} satisfies WeatherSettings;

export const NewsFeedSchema = z.object({
  url: z.string(),
  enabled: z.boolean().default(true),
});

export const NewsSettingsSchema = z.object({
  header: z.string().default('FlowWire News'),
  feeds: z.array(NewsFeedSchema).default([
    { url: 'https://feeds.bbci.co.uk/news/rss.xml', enabled: true },
    { url: 'https://feeds.npr.org/1001/rss.xml', enabled: true },
    { url: 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', enabled: true },
  ]),
  refreshMinutes: z.number().int().min(1).default(10),
  articleCount: z.number().int().min(1).default(8),
  ttsVoice: z.string().default('en-US'),
  ttsEngine: z.enum(['ai', 'google']).default('ai'),
  anchorIntro: z.string().default(''),
  anchorOutro: z.string().default(''),
  use24Hour: z.boolean().default(false),
  ttsEnabled: z.boolean().default(true),
  aiRewrite: z.boolean().default(false),
  showHeader: z.boolean().default(true),
  headlinesOnly: z.boolean().default(false),
  noMusic: z.boolean().default(false),
  bulletinEnabled: z.boolean().default(true),
  minimumNewStories: z.number().int().min(1).default(1),
  bulletinTimes: z.string().default('6,10,14,18,20,22'),
  bulletinMarks: z.array(z.string()).default([]),
});

export type NewsSettings = z.infer<typeof NewsSettingsSchema>;

export const DefaultNewsSettings = {
  header: 'FlowWire News',
  feeds: [
    { url: 'https://feeds.bbci.co.uk/news/rss.xml', enabled: true },
    { url: 'https://feeds.npr.org/1001/rss.xml', enabled: true },
    { url: 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', enabled: true },
  ],
  refreshMinutes: 10,
  articleCount: 8,
  ttsVoice: 'en-US',
  ttsEngine: 'ai',
  anchorIntro: '',
  anchorOutro: '',
  use24Hour: false,
  ttsEnabled: true,
  aiRewrite: false,
  showHeader: true,
  headlinesOnly: false,
  noMusic: false,
  bulletinEnabled: true,
  minimumNewStories: 1,
  bulletinTimes: '6,10,14,18,20,22',
  bulletinMarks: [],
} satisfies NewsSettings;

export const AiProviderSettingsSchema = z.object({
  id: z.string(),
  name: z.string().default(''),
  baseUrl: z.string().default('https://api.openai.com/v1'),
  apiKey: z.string().default(''),
  model: z.string().default('gpt-4o-mini'),
  visionModel: z.string().nullish(),
  ttsModel: z.string().nullish(),
  ttsVoice: z.string().nullish(),
  temperature: z.number().default(0.7),
  enabled: z.boolean().default(true),
  priority: z.number().int().default(0),
  ollama: z.boolean().default(false),
});

export type AiProviderSettings = z.infer<typeof AiProviderSettingsSchema>;

export const AiSettingsSchema = z.object({
  providers: z.array(AiProviderSettingsSchema).default([]),
});

export type AiSettings = z.infer<typeof AiSettingsSchema>;

export const DefaultAiSettings = {
  providers: [],
} satisfies AiSettings;

export const NextTranscodingSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  baseUrl: z.string().nullish(),
  resolverBaseUrl: z.string().nullish(),
  resolverToken: z.string().nullish(),
  nextConfigFolder: z.string().default('/config/next'),
  hlsOutputFolder: z.string().default('/tmp/next-hls'),
});

export type NextTranscodingSettings = z.infer<
  typeof NextTranscodingSettingsSchema
>;

export const DefaultNextTranscodingSettings = {
  enabled: true,
  baseUrl: null,
  resolverBaseUrl: null,
  resolverToken: null,
  nextConfigFolder: '/config/next',
  hlsOutputFolder: '/tmp/next-hls',
} satisfies NextTranscodingSettings;

export const CommercialBrainzSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  baseUrl: z.string().default('https://commercialbrainz.org'),
  apiToken: z.string().default(''),
  maxSyncResults: z.number().int().min(1).max(500).default(500),
  minYear: z.number().int().nullish(),
  maxYear: z.number().int().nullish(),
  decades: z.array(z.number().int()).default([]),
  brands: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  excludeTags: z.array(z.string()).default([]),
  genres: z.array(z.string()).default([]),
  networks: z.array(z.string()).default([]),
  channelNames: z.array(z.string()).default([]),
  allowSpoof: z.boolean().default(true),
  allowFake: z.boolean().default(true),
  allowReal: z.boolean().default(true),
  allowAiEnhanced: z.boolean().default(true),
  allowLateNight: z.boolean().default(true),
  allowAdultRated: z.boolean().default(false),
  allowBanned: z.boolean().default(false),
});

export type CommercialBrainzSettings = z.infer<
  typeof CommercialBrainzSettingsSchema
>;

export const DefaultCommercialBrainzSettings = {
  enabled: true,
  baseUrl: 'https://commercialbrainz.org',
  apiToken: '',
  maxSyncResults: 500,
  minYear: null,
  maxYear: null,
  decades: [],
  brands: [],
  tags: [],
  excludeTags: [],
  genres: [],
  networks: [],
  channelNames: [],
  allowSpoof: true,
  allowFake: true,
  allowReal: true,
  allowAiEnhanced: true,
  allowLateNight: true,
  allowAdultRated: false,
  allowBanned: false,
} satisfies CommercialBrainzSettings;

export const MediaScannerSettingsSchema = z.object({
  enabled: z.boolean().default(false),
});

export type MediaScannerSettings = z.infer<typeof MediaScannerSettingsSchema>;

export const DefaultMediaScannerSettings = {
  enabled: false,
} satisfies MediaScannerSettings;

export const CommercialDetectSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  writeChaptersToFiles: z.boolean().default(true),
  applyToMovies: z.boolean().default(true),
  applyToTvShows: z.boolean().default(true),
  silenceDb: z.number().default(-40),
  silenceMinSeconds: z.number().default(0.3),
  blackPixThreshold: z.number().default(0.1),
  blackPictureRatio: z.number().default(0.95),
  blackMinFrames: z.number().int().default(6),
  confidencePercent: z.number().int().default(70),
  minGapSeconds: z.number().int().default(480),
});

export type CommercialDetectSettings = z.infer<typeof CommercialDetectSettingsSchema>;

export const DefaultCommercialDetectSettings = {
  enabled: false,
  writeChaptersToFiles: true,
  applyToMovies: true,
  applyToTvShows: true,
  silenceDb: -40,
  silenceMinSeconds: 0.3,
  blackPixThreshold: 0.1,
  blackPictureRatio: 0.95,
  blackMinFrames: 6,
  confidencePercent: 70,
  minGapSeconds: 480,
} satisfies CommercialDetectSettings;

export const EmergencySettingsSchema = z.object({
  alertDisplay: z.enum(['off', 'cutin', 'ticker']).default('off'),
  cutinIntervalMinutes: z.number().int().min(1).max(180).default(15),
  cutinDurationSeconds: z.number().int().min(5).max(120).default(20),
  location: z.string().default(''),
  source: z.enum(['auto', 'us', 'world']).default('auto'),
});

export type EmergencySettings = z.infer<typeof EmergencySettingsSchema>;

export const DefaultEmergencySettings = {
  alertDisplay: 'off',
  cutinIntervalMinutes: 15,
  cutinDurationSeconds: 20,
  location: '',
  source: 'auto',
} satisfies EmergencySettings;

export const OffAirSettingsSchema = z.object({
  displayMode: z.enum(['slate_image', 'color_bars', 'static']).default('slate_image'),
  slateVariant: z.enum(['usa', 'international']).default('usa'),
  audioMode: z.enum(['background_music', 'white_noise', 'silence', 'beep_tone']).default('background_music'),
  musicSource: z.enum(['all_music_libraries', 'named_library', 'local_packs']).default('all_music_libraries'),
  musicLibraryName: z.string().default(''),
  musicLibraryId: z.string().default(''),
});

export type OffAirSettings = z.infer<typeof OffAirSettingsSchema>;

export const DefaultOffAirSettings = {
  displayMode: 'slate_image',
  slateVariant: 'usa',
  audioMode: 'background_music',
  musicSource: 'all_music_libraries',
  musicLibraryName: '',
  musicLibraryId: '',
} satisfies OffAirSettings;

export const AppAuthSettingsSchema = z.object({
  // SHA-256 hash of the app password (empty string = no password set)
  passwordHash: z.string().default(''),
  // Session token expiry in hours
  sessionExpiryHours: z.number().int().min(1).max(720).default(24),
});

export type AppAuthSettings = z.infer<typeof AppAuthSettingsSchema>;

export const DefaultAppAuthSettings = {
  passwordHash: '',
  sessionExpiryHours: 24,
} satisfies AppAuthSettings;

export const RemoteStreamToolsSettingsSchema = z.object({
  streamlinkExecutablePath: z.string().optional(),
  ytDlpExecutablePath: z.string().optional(),
});

export type RemoteStreamToolsSettings = z.infer<
  typeof RemoteStreamToolsSettingsSchema
>;

export const SystemSettingsSchema = z.object({
  backup: BackupSettingsSchema,
  logging: LoggingSettingsSchema,
  server: ServerSettingsSchema.default(DefaultServerSettings),
  quickPin: QuickPinSettingsSchema.default(DefaultQuickPinSettings),
  weather: WeatherSettingsSchema.default(DefaultWeatherSettings),
  news: NewsSettingsSchema.default(DefaultNewsSettings),
  ai: AiSettingsSchema.default(DefaultAiSettings),
  nextTranscoding: NextTranscodingSettingsSchema.default(
    DefaultNextTranscodingSettings,
  ),
  commercialBrainz: CommercialBrainzSettingsSchema.default(
    DefaultCommercialBrainzSettings,
  ),
  commercialDetect: CommercialDetectSettingsSchema.default(
    DefaultCommercialDetectSettings,
  ),
  mediaScanner: MediaScannerSettingsSchema.default(DefaultMediaScannerSettings),
  emergency: EmergencySettingsSchema.default(DefaultEmergencySettings),
  offAir: OffAirSettingsSchema.default(DefaultOffAirSettings),
  appAuth: AppAuthSettingsSchema.default(DefaultAppAuthSettings),
  remoteStreamTools: RemoteStreamToolsSettingsSchema.optional(),
});

export type SystemSettings = z.infer<typeof SystemSettingsSchema>;
