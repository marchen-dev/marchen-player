import type { MediaAudioTrack } from '@marchen/playback-core'
import type { AudioAvailability } from '../../player-runtime/audio-probe'
import type { HevcDiagnostics } from '../hevc-decoder'

export type CompatSource =
  { kind: 'file'; file: File } | { kind: 'url'; url: string; remote?: boolean }
export type CompatRequest = { id: number; generation: number } & (
  | {
      type: 'open'
      source: CompatSource
      assetBase: string
      forceSoftware?: boolean
      videoOnly?: boolean
      audioTrackId?: number
    }
  | { type: 'prepare-audio'; audioTrackId: number }
  | { type: 'seek'; time: number; audioTrackId?: number }
  | { type: 'seek-audio'; time: number }
  | { type: 'video'; mediaTime?: number; single?: boolean }
  | { type: 'keyframe'; time: number; cachedTime?: number }
  | { type: 'audio' }
)
export type CompatReply = { id: number; generation: number } & (
  | { type: 'decode-stats'; fps?: number }
  | {
      type: 'ready'
      startTime: number
      duration: number
      width: number
      height: number
      videoCodec: string | null
      hasAudio: boolean
      audioTracks: MediaAudioTrack[]
      selectedAudioTrackId?: number
      backend: 'webcodecs' | 'hevc-wasm'
      threads: number
    }
  | {
      type: 'video'
      frame: VideoFrame | null
      timestamp: number
      duration: number
      rotation: number
      diagnostics?: HevcDiagnostics
      dropped?: number
    }
  | {
      type: 'audio'
      limitedFrames?: number
      planes: Float32Array<ArrayBuffer>[]
      sampleRate: number
      timestamp: number
      duration: number
    }
  | { type: 'audio-prepared'; status: AudioAvailability }
  | { type: 'seeked' }
  | { type: 'error'; message: string; network?: boolean }
)
