import type { Torrent, TorrentOptions } from 'webtorrent'
import type { EngineRequest, EngineResponse, EngineStats } from './engine-port'
import { DOWNLOAD_LIMITS } from '@marchen-dev/shared/downloads'
import { encodeUserError, errorToText, UserError } from '@marchen-dev/shared/errors'
import MemoryStore from 'memory-chunk-store'
import WebTorrent from 'webtorrent'
import { DOWNLOAD_FAILURE_FALLBACK } from './engine-port'
import { fileProgress } from './file-progress'
import { validateMagnet, validateMetadata } from './metadata'
import { safeTaskPath } from './paths'
import { peerDetails } from './peer-details'

const port = process.parentPort!
const client = new WebTorrent({ utp: false })
const torrents = new Map<string, Torrent>()
const failures = new WeakMap<Torrent, number>()
let generation = ''
const send = (message: EngineResponse) => port.postMessage(message)
const stop = async (id: string) => {
  const torrent = torrents.get(id)
  torrents.delete(id)
  if (torrent && !(torrent as Torrent & { destroyed: boolean }).destroyed)
    await new Promise<void>((resolve, reject) =>
      client.remove(torrent, { destroyStore: false }, (error) =>
        error ? reject(error) : resolve(),
      ),
    )
}
function stats(id: string, t: Torrent): EngineStats {
  // 完成与可播放只认 bitfield 确认的分片；界面进度另算在下分片已收到的部分，
  // 稀有优先会让数据分散在大量未收齐的分片里，只看确认字节会长时间显示 0%。
  const internal = t as Torrent & {
    bitfield: { get: (index: number) => boolean }
    pieces: Array<{ length: number; missing: number } | null>
  }
  const view = {
    pieceLength: t.pieceLength,
    length: t.length,
    verified: (index: number) => internal.bitfield.get(index),
    received: (index: number) => {
      const piece = internal.pieces[index]
      return piece ? piece.length - piece.missing : 0
    },
  }
  return {
    id,
    files: t.files.map((file, index) => {
      const progress = fileProgress(file, view)
      return { index, ...progress, complete: progress.verifiedBytes === file.length }
    }),
    receivedBytes: t.received,
    hashFailures: failures.get(t) ?? 0,
    downloadSpeed: t.downloadSpeed,
    peers: t.numPeers,
  }
}
client.on('error', () => {
  for (const id of torrents.keys())
    send({
      generation,
      stats: {
        id,
        files: [],
        downloadSpeed: 0,
        peers: 0,
        error: encodeUserError({ code: 'downloads.engine', message: '下载引擎错误，请重试' }),
      },
    })
})
port.on('message', async ({ data }: { data: EngineRequest }) => {
  generation = data.generation
  const { command, requestId } = data
  try {
    if (command.kind === 'prepare' || command.kind === 'start') {
      const input = command.kind === 'prepare' ? command.input : command.metadata
      if (typeof input !== 'string') validateMetadata(input)
      const source = typeof input === 'string' ? validateMagnet(input) : Buffer.from(input)
      if (command.kind === 'start') {
        const b = await import('parse-torrent')
        const parsed = await b.default(Buffer.from(command.metadata))
        for (const file of parsed.files ?? []) await safeTaskPath(command.directory, file.path)
      }
      await stop(command.id)
      const draft = command.kind === 'prepare'
      const options: TorrentOptions = {
        deselect: true,
        strategy: 'rarest',
        ...(draft
          ? { store: MemoryStore as TorrentOptions['store'] }
          : { path: command.directory }),
      }
      const t = client.add(source, options)
      torrents.set(command.id, t)
      // 引擎收到字节不等于校验通过；只传失败计数，不记录节点或资源地址。
      t.on('warning', (warning) => {
        if (
          /^Piece \d+ failed verification$/.test(
            typeof warning === 'string' ? warning : warning.message,
          )
        )
          failures.set(t, (failures.get(t) ?? 0) + 1)
      })
      t.on('error', () =>
        send({
          generation,
          stats: {
            id: command.id,
            files: [],
            downloadSpeed: 0,
            peers: 0,
            error: encodeUserError({
              code: 'downloads.transfer_failed',
              message: '下载失败，请检查目录、空间或网络后重试',
            }),
          },
        }),
      )
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () =>
            reject(new UserError('downloads.timeout', '获取种子信息或检查已下载文件超时，请重试')),
          draft ? DOWNLOAD_LIMITS.metadataMs : 10 * 60 * 1000,
        )
        t.once('ready', () => {
          clearTimeout(timer)
          resolve()
        })
        t.once('error', () => {
          clearTimeout(timer)
          reject(new UserError('downloads.engine', '下载引擎无法打开任务'))
        })
        t.once('close', () => {
          clearTimeout(timer)
          reject(new UserError('downloads.cancelled', '任务已取消'))
        })
      })
      validateMetadata(t.torrentFile)
      if (draft) {
        const value = {
          draft: {
            id: command.id,
            infoHash: t.infoHash,
            name: t.name,
            files: t.files.map((f, index) => ({ index, path: f.path, size: f.length })),
          },
          metadata: t.torrentFile,
        }
        await stop(command.id)
        send({ generation, requestId, ok: true, value })
      } else {
        for (const index of command.selected) {
          if (!t.files[index]) throw new Error('所选文件不存在')
          t.files[index].select()
        }
        send({ generation, stats: stats(command.id, t) })
        send({ generation, requestId, ok: true })
      }
    } else if (command.kind === 'peers') {
      const torrent = torrents.get(command.id)
      send({ generation, requestId, ok: true, value: torrent?.ready ? peerDetails(torrent) : [] })
    } else if (command.kind === 'stop') {
      await stop(command.id)
      send({ generation, requestId, ok: true })
    } else if (command.kind === 'limit') {
      client.throttleUpload(command.bytes)
      send({ generation, requestId, ok: true })
    } else {
      clearInterval(timer)
      await new Promise<void>((resolve, reject) =>
        client.destroy((error) => (error ? reject(error) : resolve())),
      )
      send({ generation, requestId, ok: true })
      process.exit(0)
    }
  } catch (error) {
    if ('id' in command && command.kind !== 'peers') await stop(command.id).catch(() => {})
    send({
      generation,
      requestId,
      ok: false,
      // 子进程与主进程之间只能传文字，错误码编码在文字里，主进程用 errorFromText 还原
      message: errorToText(error, DOWNLOAD_FAILURE_FALLBACK),
    })
  }
})
const timer = setInterval(() => {
  for (const [id, torrent] of torrents)
    if (torrent.ready && !(torrent as Torrent & { destroyed: boolean }).destroyed)
      send({ generation, stats: stats(id, torrent) })
}, 500)
