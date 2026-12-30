import type { MediaView } from '@marchen-dev/player'
import type { DurableMediaSource } from '@marchen-dev/shared/media'
import { Media } from '@marchen-dev/player'
import { openPlaybackResource } from '@renderer/services/player-runtime/platform/media-resource'
import { assetsBaseURL, toMediaInput } from '../platform/sdk-source'

export interface FrameRequest {
  source: DurableMediaSource
  time: number
  rotation?: 0 | 90 | 180 | 270
  maxWidth?: number
  signal?: AbortSignal
}

export async function openFrameSource(source: DurableMediaSource, signal: AbortSignal) {
  const resource = await openPlaybackResource(source, signal)
  try {
    const media = await Media.open(toMediaInput(source, resource, false), {
      signal,
      assetsBaseURL: assetsBaseURL(),
    })
    if (signal.aborted) {
      await media.close()
      signal.throwIfAborted()
    }
    return media
  } catch (error) {
    resource.close()
    throw error
  }
}

export async function thumbnail(
  media: MediaView,
  request: FrameRequest,
  mode: 'keyframe' | 'exact',
) {
  const { signal, rotation, time, maxWidth } = request
  const blob = await media.getThumbnail({ signal, rotation, time, width: maxWidth, mode })
  signal?.throwIfAborted()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function captureMediaFrame(request: FrameRequest) {
  const session = await openFrameSource(
    request.source,
    request.signal ?? new AbortController().signal,
  )
  try {
    return await thumbnail(session, request, 'exact')
  } finally {
    await session.close()
  }
}
