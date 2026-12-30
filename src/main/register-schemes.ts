import { MARCHEN_PROTOCOL } from '@marchen-dev/shared/constants/protocol'
import { protocol } from 'electron'

/** Electron 要求自定义 scheme 在 app ready 前同步声明，不能等待异步 instrumentation。 */
protocol.registerSchemesAsPrivileged([
  {
    scheme: MARCHEN_PROTOCOL,
    privileges: {
      bypassCSP: false,
      stream: true,
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
])
