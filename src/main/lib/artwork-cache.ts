import { join } from 'node:path'
import { reportMainOperationalError } from '@main/telemetry/operational-errors'
import { app, session } from 'electron'
import { ArtworkCache } from './library-artwork'

let cache: ArtworkCache | undefined
export function artworkCache() {
  return (cache ??= new ArtworkCache(
    join(app.getPath('userData'), 'artwork-cache', 'v1'),
    (src, init) => session.defaultSession.fetch(String(src), init),
    (error) => reportMainOperationalError('player', 'library.artwork_cache', error, true),
  ))
}
