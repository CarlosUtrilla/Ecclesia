import NewDisplayConected from '@/screens/new-display-connected'
import type { ScreenRol } from '@ecclesia/api'
import { DisplayInfo } from 'electron/main/displayManager/displayType'
import { createContext, PropsWithChildren, useContext, useEffect, useRef, useState } from 'react'
import { Api } from '@ecclesia/queries'
export interface DisplayWithUsage extends DisplayInfo {
  inUse: boolean
  type: ScreenRol | null
  aspectRatioCss: string
}

export type IDisplaysContext = {
  displays: DisplayWithUsage[]
  refresh: () => void
  mainDisplay: DisplayWithUsage | null
}
const DisplaysContext = createContext({} as IDisplaysContext)

// La ventana principal es la unica que carga la ruta raiz ('' o '#/'); el resto de
// ventanas (live-screen, stage-screen, editores, ajustes...) siempre llevan hash.
// La gestion de pantallas solo debe vivir ahi.
const isMainWindow = (): boolean => {
  const route = window.location.hash.replace(/^#/, '')
  return route === '' || route === '/'
}

export const DisplaysProvider = ({ children }: PropsWithChildren) => {
  const [openNewDisplay, setOpenNewDisplay] = useState(false)
  const [displays, setDisplays] = useState<DisplayWithUsage[]>([])
  const [mainDisplay, setMainDisplay] = useState<DisplayWithUsage | null>(null)
  const hasExecuted = useRef(false)

  const fetchDisplays = async () => {
    try {
      const displayInfo = await window.displayAPI.getDisplays()
      const savedDisplays = (await Api.fetch.selectedScreens.getAllSelectedScreens()) || []

      // Comprobar si alguna de las pantallas del sistema no esta guardada o configurada
      const screenInUse = displayInfo.filter((display) =>
        savedDisplays.find((sd) => sd.screenId === display.id)
      )
      if (screenInUse.length !== displayInfo.length && isMainWindow()) {
        console.log('Some displays are not configured in selected screens')
        // Abrir la gestión de displays (el main la dirige a la ventana principal)
        window.displayAPI.showNewDisplayConnected()
      }
      const liveScreens: DisplayWithUsage[] = screenInUse
        .map((display) => {
          const savedDisplay = savedDisplays.find((sd) => sd.screenId === display.id)
          const type = savedDisplay ? savedDisplay.rol : null
          const inUse = type !== null
          const aspectRatioCss = `${display.bounds.width} / ${display.bounds.height}`
          return {
            ...display,
            inUse,
            type,
            aspectRatioCss
          }
        })
        .filter((d) => d.type !== null && d.inUse !== false)
      setDisplays(liveScreens)
      const mainDisplay = displayInfo.find((d) => d.isMain) || displayInfo[0]
      setMainDisplay({
        ...mainDisplay,
        inUse: true,
        type: null,
        aspectRatioCss: `${mainDisplay.bounds.width} / ${mainDisplay.bounds.height}`
      })
    } catch (err) {
      console.error('Error fetching displays:', err)
    }
  }

  useEffect(() => {
    // Evitar doble ejecución (React 18 Strict Mode)
    if (hasExecuted.current) return

    hasExecuted.current = true

    const unsuscribe = window.electron.ipcRenderer.on('display-update', () => {
      fetchDisplays()
    })

    fetchDisplays()

    return () => {
      unsuscribe()
    }
  }, [])

  // Función para refrescar la lista de pantallas
  const refresh = () => {
    fetchDisplays()
  }
  useEffect(() => {
    // Listener para abrir el dialog manualmente desde Electron.
    // Solo la ventana principal lo monta: en live-screen/stage-screen el diálogo
    // taparía la proyección.
    if (!isMainWindow()) return

    const unsub = window.electron.ipcRenderer.on('open-new-display-connected', () => {
      setOpenNewDisplay(true)
    })
    return () => {
      unsub()
    }
  }, [])

  return (
    <DisplaysContext.Provider value={{ displays, refresh, mainDisplay }}>
      {isMainWindow() && (
        <NewDisplayConected
          open={openNewDisplay}
          onOpenChange={setOpenNewDisplay}
          onSaved={fetchDisplays}
        />
      )}
      {children}
    </DisplaysContext.Provider>
  )
}

export const useDisplays = () => {
  const ctx = useContext(DisplaysContext)
  return ctx
}
