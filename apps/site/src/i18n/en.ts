import type { SiteMessages } from '.'

/** 官网文案（English）。术语与应用一致：danmaku 不加 s，番剧 anime，剧集 episode */
export default {
  meta: {
    title: 'Marchen · Local anime player with danmaku',
    description:
      'Drop in a local anime episode and Marchen matches its danmaku from DanDanPlay automatically. Plays MKV, HEVC, Dolby TrueHD and embedded subtitles on macOS, Windows, Linux and the web.',
  },
  nav: {
    features: 'Features',
    download: 'Download',
    changelog: 'Changelog',
    language: '简体中文',
    github: 'GitHub',
  },
  site: {
    home: 'Home',
    preview: 'Enlarge screenshot of {title}',
    playback: 'Danmaku playback',
    more: 'Other downloads',
    close: 'Close',
    issues: 'Report an issue',
    slogan: 'An anime player with danmaku',
    intro: 'Drop in a local episode to match danmaku automatically.',
    webLink: 'Open web player',
    headline: 'Watch together, even on your own',
    lead: 'Open an episode to match danmaku automatically. Even years later, you can feel the excitement of watching with the original crowd.',
    libraryTitle: 'Your anime, all in order',
    library: 'Library',
    sources: 'Media Sources',
    downloads: 'Downloads',
    libraryText:
      'Marchen groups episodes by series and saves your progress. Open your library to pick up where you left off.',
    sourcesText:
      'Browse and play videos from Jellyfin, Emby or WebDAV with automatic danmaku matching.',
    downloadsText:
      'Add a direct link, magnet link or torrent file. Manage downloads in the desktop app and play them when they’re ready.',
    formats: 'More time for anime',
    formatsText:
      'If native playback can’t handle a codec, Marchen tries its compatibility engine. Switch audio tracks and choose embedded or external subtitles.',
    video: 'Video',
    audio: 'Audio tracks',
    subtitles: 'Subtitles',
    webTitle: 'Watch in your browser',
    webText:
      'No installation needed. Open Marchen in a desktop browser and drop in a video to match danmaku.',
    replay: 'Replay demo',
    matching: 'Matching danmaku…',
    free: 'Free and open source',
    community:
      'Marchen is licensed under AGPL-3.0. Report an issue, suggest a feature or contribute code.',
    join: 'Join our QQ group',
  },
  hero: {
    desktopDownload: 'Download for desktop',
    downloadFor: 'Download for {os}',
  },
  demo: {
    // 仅用于官网离线演示，不发送到弹幕接口。
    lines: [
      'This song!!',
      'HERE IT COMES!',
      'Still crying',
      'What a shot',
      'Headphones on',
      'Finally, this episode!',
      'So cute!!',
      'Back for a rewatch',
      'Foreshadowing?!',
      'Where it all began',
      'Imagine this live',
      'One more time!',
      'That lighting…',
      'I’m dying lol',
      'I could watch this forever',
      'Night, everyone',
      'I wanna learn guitar',
      'Ohhh now I get it',
      'Next episode when?',
      'EVERYBODY SING!',
    ],
    watch: 'Play a sample anime',
    pause: 'Pause danmaku',
    resume: 'Resume danmaku',
    loading: 'Opening the sample episode…',
    failed: 'Couldn’t connect to the player. Retry or open the web player.',
    retry: 'Retry',
    blocked: 'Blocked “{text}”',
  },
  footer: {
    license: 'Open source under AGPL-3.0',
    qqGroup: 'QQ group',
  },
} satisfies SiteMessages
