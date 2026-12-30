import { atom } from 'jotai'

export const desktopUpdateAtom = atom<
  import('@marchen-dev/shared/types/update').DesktopUpdateState | null
>(null)
