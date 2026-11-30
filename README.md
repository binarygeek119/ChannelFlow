<p align="center">
  <img src="./web/public/channelflow-logo.png" alt="ChannelFlow" width="420">
</p>

<h1 align="center">ChannelFlow</h1>

<p align="center">Create live TV channels from your media, with ChannelFlow presets, weather/news overlays, and modern streaming integrations.</p>

<p align="center">
  <a href="https://github.com/binarygeek119/ChannelFlow/releases"><img src="https://img.shields.io/github/v/release/binarygeek119/ChannelFlow?style=flat&logo=github&color=lightseagreen" alt="GitHub Release"></a>
  <a href="https://github.com/binarygeek119/ChannelFlow/pkgs/container/channelflow"><img src="https://img.shields.io/badge/GHCR-channelflow-lightseagreen?style=flat&logo=docker" alt="GHCR"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Zlib-lightseagreen?style=flat" alt="License"></a>
</p>

---

## What is ChannelFlow?

ChannelFlow is a Tunarr-based live TV channel platform for building and streaming custom channels from Plex, Jellyfin, Emby, or local media. This v4 branch adds ChannelFlow branding, preset channels, plugin-style core integrations, and an ErsatzTV-next rendering pipeline.

Tune in through HDHomeRun-compatible clients, M3U/XMLTV IPTV players, or the web UI.

## Features

**Core Channel Platform (Tunarr-based)**

- Media sources: Plex, Jellyfin, Emby, and local libraries
- Channel lineup/editor, scheduling, filler, logos, and guide data
- HDHomeRun spoofing, M3U/XMLTV output, and browser playback
- Hardware-accelerated transcoding options

**ChannelFlow Additions**

- **Presets**: Create preset channels quickly, including dynamic WeatherStar preset (3000/4000 based on weather variant)
- **Quick Pin**: Pair/deliver M3U/XMLTV to [channelflow-pin-server](https://github.com/binarygeek119/channelflow-pin-server)
- **Weather**: WeatherStar settings, forecast/geo API, WeatherStar media assets
- **News (FlowWire)**: RSS/news settings, headline preview, FlowWire assets
- **AI**: Provider management for AI-powered features
- **CommercialBrainz**: Commercial metadata/sync settings integration
- **Emergency**: Emergency alert overlay settings and alert feed endpoint
- **Off Air**: Off-air slate/audio behavior and custom slate uploads
- **CommercialDetect**: ffmpeg blackdetect/silencedetect commercial break scanning API
- **ErsatzTV-next**: Default next-transcoding integration for channel rendering/streaming
- **yt-dlp**: Included in Docker image; setup scripts support non-Docker installs

## Quick Start (Docker)

```yaml
services:
  channelflow:
    image: ghcr.io/binarygeek119/channelflow:latest
    container_name: channelflow
    ports:
      - "8000:8000"
    environment:
      - TZ=America/New_York
    volumes:
      - ./channelflow-data:/config/tunarr
    restart: unless-stopped
```

```bash
docker compose up -d
```

Open `http://localhost:8000`.

## Development

```bash
corepack enable
pnpm install
pnpm turbo dev
```

- Backend: `http://localhost:8000`
- Frontend: `http://localhost:5173/web`

## Documentation

- [Tunarr Docs](https://tunarr.com/) (upstream platform documentation)
- [CONTRIBUTING.md](CONTRIBUTING.md)

## License

Released under the [Zlib License](LICENSE). ChannelFlow builds on [Tunarr](https://github.com/chrisbenincasa/tunarr).