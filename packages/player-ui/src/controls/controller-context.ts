import { createContext, use } from 'react'
export type ControllerPositionPreset = 'top' | 'default' | 'bottom' | 'reset'

interface ControllerPositionContextValue {
  moveToPreset: (preset: ControllerPositionPreset) => void
}

export const ControllerPositionContext = createContext<ControllerPositionContextValue | null>(null)

export const useControllerPosition = () => {
  const context = use(ControllerPositionContext)
  if (!context) throw new Error('useControllerPosition 必须在 FloatingController 中使用')
  return context
}
