export { isVideoFile, VIDEO_EXTENSIONS, VIDEO_FILE_ACCEPT } from './formats'

export type {
  DurableMediaIdentity,
  DurableMediaSource,
  ElectronDurableMediaSource,
  PersistentMediaSource,
  ProviderMediaSource,
  RemoteMediaSource,
  SampleMediaSource,
  SerializableDurableMediaSource,
  WebDurableMediaSource,
} from './source'

export {
  isRemoteKind,
  isSampleHash,
  isSampleKind,
  isStreamedKind,
  PROVIDER_HISTORY_PREFIX,
  providerHistoryKey,
  SAMPLE_HASH_PREFIX,
  sampleHash,
} from './source'

export type {
  SubtitleErrorOptions,
  SubtitleFailureDetail,
  SubtitleFailureReason,
} from './subtitle-errors'
export { getSubtitleFailureReason, SubtitleError } from './subtitle-errors'
