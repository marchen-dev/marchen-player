import type { InputAudioTrack } from 'mediabunny'
import type { HevcDiagnostics } from '../hevc-decoder'
import type { DownmixLayout } from './audio-downmix'
import type { CompatReply, CompatRequest } from './protocol'
import { RemoteMediaError } from '@marchen/shared/media/remote'
import { AudioProbe } from '@renderer/services/player-runtime/audio-probe'
import { defaultAudioTrackLabel } from '@renderer/services/player-runtime/audio-track-label'
import {
  ALL_FORMATS,
  AudioSampleSink,
  BlobSource,
  CustomSource,
  Input,
  registerDecoder,
  VideoSampleSink,
} from 'mediabunny'
import { DecodeRate, observeVideoDecoder } from '../decode-rate'
import { createHevcDecoder } from '../hevc-decoder'
import { KeyframeReader } from '../preview/keyframe-reader'
import { openRangeSource } from '../range-source'
import { audioBlocks } from './audio-blocks'
import { resolveDownmixLayout } from './audio-downmix'
import { decoderLimits } from './decoder-limits'
import { VideoReader } from './video-reader'

let input: Input | undefined
let audioProbe: AudioProbe | undefined
let keys: KeyframeReader | undefined
let video: VideoReader | undefined
const decoderErrors = new WeakSet<object>()
let audioSink: ReturnType<typeof audioSource> | undefined
let audio: ReturnType<typeof audioBlocks> | undefined
let generation = 0
let diagnostics: HevcDiagnostics | undefined
let positioning = Promise.resolve()
let selectedAudioTrackId: number | undefined
let decodedFrames = 0
let collectingDecodeRate = true
const decodeRate = new DecodeRate()
const onDecoded = () => {
  decodedFrames++
}
if (typeof VideoDecoder !== 'undefined')
  globalThis.VideoDecoder = observeVideoDecoder(VideoDecoder, onDecoded, decoderErrors)
const send = (reply: CompatReply, transfer: Transferable[] = []) =>
  globalThis.postMessage(reply, { transfer })

// 独立于取帧/渲染发布，缓冲中的提前解码也会计入；Worker 终止时自动清理。
setInterval(() => {
  send({
    id: 0,
    generation,
    type: 'decode-stats',
    fps: collectingDecodeRate ? decodeRate.sample(decodedFrames) : undefined,
  })
}, 250)

// 扩展内嵌 WASM，按选中的编码加载。模块由 Worker 缓存，上游注册函数可重复调用。
async function loadAudioDecoder(codec: string | null) {
  if (codec === 'ac3' || codec === 'eac3') {
    const { registerAc3Decoder } = await import('@mediabunny/ac3')
    registerAc3Decoder()
  } else if (codec === 'dts') {
    const { registerDtsDecoder } = await import('@mediabunny/dts')
    registerDtsDecoder()
  } else if (codec === 'truehd') {
    const { registerTrueHdDecoder } = await import('@mediabunny/truehd')
    registerTrueHdDecoder()
  }
}

async function prepareAudioDecoder(track: InputAudioTrack) {
  const codec = await track.getCodec()
  await loadAudioDecoder(codec)
  const layout = await resolveDownmixLayout(track, codec)
  return audioSource(track, codec === 'truehd', layout)
}

function audioSource(track: InputAudioTrack, trueHd: boolean, layout?: DownmixLayout) {
  const sink = new AudioSampleSink(track)
  return (time: number) => audioBlocks(sink.samples(time), trueHd, layout)
}

function seek(time: number, token: number, audioOnly = false) {
  const next = positioning
    .catch(() => {})
    .then(async () => {
      if (token !== generation) return
      const previousAudio = audio
      audio = undefined
      await Promise.all([audioOnly ? undefined : video?.reset(), previousAudio?.return?.()])
      if (token !== generation) return
      if (!audioOnly) {
        decodeRate.reset()
        decodedFrames = 0
        video?.seek(time)
      }
      audio = audioSink?.(time)
    })
  positioning = next
  return next
}

globalThis.onmessage = async ({ data: request }: MessageEvent<CompatRequest>) => {
  const token = { id: request.id, generation: request.generation }
  try {
    if (request.type === 'open') {
      generation = request.generation
      input?.dispose()
      const descriptor = request.source
      const maxCacheSize = decoderLimits(descriptor, request.videoOnly).cacheBytes
      audioProbe?.cancel()
      if (descriptor.kind === 'file') {
        const file = descriptor.file
        audioProbe = new AudioProbe(
          {
            size: file.size,
            read: async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer()),
          },
          false,
        )
      }
      const source =
        descriptor.kind === 'file'
          ? new BlobSource(descriptor.file, { maxCacheSize })
          : await (async () => {
              // 内部远程租约仍保留网络错误语义，避免误触发解码回退。
              const networkRead = async <T>(action: () => Promise<T>): Promise<T> => {
                try {
                  return await action()
                } catch (error) {
                  if (descriptor.remote)
                    throw new RemoteMediaError('access', '视频读取失败，请重试或更换链接')
                  throw error
                }
              }
              const range = await networkRead(() => openRangeSource(descriptor.url))
              audioProbe = new AudioProbe(range, Boolean(descriptor.remote))
              return new CustomSource({
                getSize: () => range.size,
                // 远程读取不能沿用逐小块读取的默认策略；顺序解码应提前合并网络请求。
                prefetchProfile: descriptor.remote ? 'network' : 'none',
                read: (s, e) => networkRead(() => range.read(s, e)),
                dispose: () => {
                  if ('close' in range && typeof range.close === 'function') range.close()
                },
                // 后台预读没有调用者；失败交由下一次实际读取重试并报告。
                handleUnhandledError: () => {},
                maxCacheSize,
              })
            })()
      input = new Input({ formats: ALL_FORMATS, source })
      const videoTrack = await input.getPrimaryVideoTrack()
      const audioTracks = request.videoOnly ? [] : await input.getAudioTracks()
      let audioTrack = request.videoOnly
        ? undefined
        : request.audioTrackId === undefined
          ? await input.getPrimaryAudioTrack()
          : audioTracks.find((track) => track.id === request.audioTrackId)
      if (!videoTrack) throw new Error('未找到可播放视频轨')
      if (request.audioTrackId !== undefined && !audioTrack) throw new Error('指定音轨不存在')
      const config = await videoTrack.getDecoderConfig()
      if (!config) throw new Error('视频编码不支持')
      const native =
        typeof VideoDecoder !== 'undefined' &&
        (await VideoDecoder.isConfigSupported(config)
          .then((r) => Boolean(r.supported))
          .catch(() => false))
      const software = request.forceSoftware || !native
      const codec = await videoTrack.getCodec()
      const threads = crossOriginIsolated ? 4 : 1
      const enableSoftware = () => {
        decodeRate.reset()
        decodedFrames = 0
        registerDecoder(
          createHevcDecoder({
            assetBase: request.assetBase,
            threads,
            shouldDecode: () => true,
            onDecoded,
            onDiagnostics: (value) => {
              diagnostics = value
            },
          }),
        )
      }
      if (software) {
        if (codec !== 'hevc') throw new Error('当前视频编码没有可用解码器')
        enableSoftware()
      }
      const descriptions = await Promise.all(
        audioTracks.map(async (track) => ({
          id: track.id,
          label: (await track.getName()) || defaultAudioTrackLabel(track.number),
          language: await track.getLanguageCode(),
          codec: await track.getCodec(),
          channels: await track.getNumberOfChannels(),
          default: (await track.getDisposition()).default,
        })),
      )
      // 开播不扫描未选中的音轨。选中轨为空或读取超限时，才按语言和默认标记探测备选轨。
      const videoStart = await videoTrack.getFirstTimestampOrNull()
      if (audioTrack && audioProbe && descriptions.length > 1) {
        const fallback = await audioProbe.forPlayback(descriptions, audioTrack.id)
        if (fallback !== undefined) audioTrack = audioTracks.find((track) => track.id === fallback)
      }
      if (audioTrack && descriptions.length === 1 && (videoStart ?? 0) > 0)
        await audioProbe?.check(audioTrack.id)
      const audioStart = audioTrack ? audioProbe?.timestamp(audioTrack.id) : undefined
      const first = Math.min(videoStart ?? Infinity, audioStart ?? Infinity)
      const activeTracks = audioTrack ? [videoTrack, audioTrack] : [videoTrack]
      selectedAudioTrackId = audioTrack?.id
      if (request.videoOnly)
        keys = new KeyframeReader(
          videoTrack,
          config,
          software,
          request.assetBase,
          descriptor.kind === 'url' && !!descriptor.remote,
        )
      video = new VideoReader(
        new VideoSampleSink(videoTrack),
        decoderErrors,
        !software && codec === 'hevc' ? enableSoftware : undefined,
      )
      audioSink =
        audioTrack && audioStart !== null ? await prepareAudioDecoder(audioTrack) : undefined
      send({
        ...token,
        type: 'ready',
        startTime: Number.isFinite(first) ? Math.max(0, first) : 0,
        duration:
          (await input.getDurationFromMetadata(activeTracks)) ??
          (await input.computeDuration([videoTrack])),
        width: await videoTrack.getDisplayWidth(),
        height: await videoTrack.getDisplayHeight(),
        videoCodec: codec,
        hasAudio: Boolean(audioTrack),
        selectedAudioTrackId,
        audioTracks: descriptions.map((track) => ({
          ...track,
          empty: audioProbe?.timestamp(track.id) === null,
        })),
        backend: software ? 'hevc-wasm' : 'webcodecs',
        threads: software ? threads : 0,
      })
    } else if (request.type === 'prepare-audio') {
      const track = (await input?.getAudioTracks())?.find(
        (item) => item.id === request.audioTrackId,
      )
      if (!track || !audioProbe) throw new Error('指定音轨不存在')
      const status = await audioProbe.check(track.id)
      if (status === 'present') await loadAudioDecoder(await track.getCodec())
      send({ ...token, type: 'audio-prepared', status })
    } else if (request.type === 'seek-audio') {
      // 不切换整条媒体的 generation，保留在途视频请求。和完整跳转共用串行定位队列。
      await seek(request.time, request.generation, true)
      if (generation === request.generation) send({ ...token, type: 'seeked' })
    } else if (request.type === 'seek') {
      generation = request.generation
      collectingDecodeRate = false
      if (request.audioTrackId !== undefined && request.audioTrackId !== selectedAudioTrackId) {
        const track = (await input?.getAudioTracks())?.find(
          (track) => track.id === request.audioTrackId,
        )
        if (!track) throw new Error('指定音轨不存在')
        const source = await prepareAudioDecoder(track)
        if (generation !== request.generation) return
        audioSink = source
        selectedAudioTrackId = track.id
      }
      if (generation !== request.generation) return
      await seek(request.time, request.generation)
      if (generation === request.generation) {
        collectingDecodeRate = true
        send({ ...token, type: 'seeked' })
      }
    } else if (request.type === 'keyframe') {
      if (!keys) throw new Error('预览尚未初始化')
      const result = await keys.read(request.time, request.cachedTime)
      send({ ...token, type: 'video', ...result }, result.frame ? [result.frame] : [])
    } else if (request.type === 'video') {
      if (!video) throw new Error('视频解码器尚未就绪')
      const { sample, dropped } = await video.readFrame(
        () => generation === request.generation,
        request.mediaTime,
      )
      if (request.single) {
        try {
          await video.reset()
        } catch (error) {
          sample?.close()
          throw error
        }
      }
      if (generation !== request.generation) {
        sample?.close()
        return
      }
      if (!sample) {
        send({ ...token, type: 'video', frame: null, timestamp: 0, duration: 0, rotation: 0 })
        return
      }
      try {
        const frame = sample.toVideoFrame()
        send(
          {
            ...token,
            type: 'video',
            frame,
            rotation: sample.rotation,
            diagnostics,
            dropped,
            timestamp: sample.timestamp,
            duration: sample.duration,
          },
          [frame],
        )
      } finally {
        sample.close()
      }
    } else if (request.type === 'audio') {
      const block = (await audio?.next())?.value
      if (generation !== request.generation) return
      if (!block) {
        send({ ...token, type: 'audio', planes: [], sampleRate: 0, timestamp: 0, duration: 0 })
        return
      }
      send(
        { ...token, type: 'audio', ...block },
        block.planes.map((plane) => plane.buffer),
      )
    }
  } catch (error) {
    send({
      ...token,
      type: 'error',
      network: error instanceof RemoteMediaError,
      // eslint-disable-next-line marchen/no-hardcoded-ui-text -- Worker 里的内部错误说明，不是界面文字
      message: error instanceof Error ? error.message : '媒体 Worker 失败',
    })
  }
}
