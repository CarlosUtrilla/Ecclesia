import LibraryPanel from './panels/library'
import SchedulePanel from './panels/schedule'
import LivePanels from './panels/items-on-live'
import LiveScreens from './panels/live-screens'
import { ScheduleProvider } from '@/contexts/ScheduleContext'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/ui/resizable'
import { ThemesSidePanel } from './panels/library/themesSidePanel'
import AppMenubar from './components/AppMenubar'

type GroupLayout = Record<string, number>

// Paneles como tarjetas sobre el fondo tintado, con un canal fino (6 px) entre ellos que sirve
// de asa de redimensionado. Denso a propósito: el aire está en la superficie, no en el hueco.
const PANEL_CARD =
  'overflow-hidden rounded-xl border border-border bg-card shadow-tarjeta'
const GUTTER_H = 'w-1.5 bg-transparent after:w-1.5 hover:bg-primary/20 data-[separator=active]:bg-primary/30'
const GUTTER_V =
  '!h-1.5 !w-full bg-transparent hover:bg-primary/20 data-[separator=active]:bg-primary/30'

const MAIN_LAYOUT_VERTICAL_KEY = 'main-layout-vertical-v2'
const MAIN_LAYOUT_HORIZONTAL_KEY = 'main-layout-horizontal-v2'
const LIBRARY_LAYOUT_HORIZONTAL_KEY = 'library-layout-horizontal-v2'

const DEFAULT_VERTICAL_LAYOUT: GroupLayout = {
  'main-top': 65,
  'main-library': 35
}

const DEFAULT_HORIZONTAL_LAYOUT: GroupLayout = {
  'main-schedule': 20,
  'main-live': 60,
  'main-screens': 20
}

const DEFAULT_LIBRARY_HORIZONTAL_LAYOUT: GroupLayout = {
  'library-themes': 15,
  'library-content': 85
}

function readLayout(key: string, fallback: GroupLayout): GroupLayout {
  const raw = localStorage.getItem(key)
  if (!raw) return fallback

  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fallback
    }

    const entries = Object.entries(parsed as Record<string, unknown>)
    if (entries.length === 0) {
      return fallback
    }

    const normalized: GroupLayout = {}
    for (const [panelId, size] of entries) {
      if (typeof size !== 'number' || Number.isNaN(size)) {
        return fallback
      }
      normalized[panelId] = size
    }

    return {
      ...fallback,
      ...normalized
    }
  } catch {
    return fallback
  }
}

function persistLayout(key: string, layout: GroupLayout) {
  localStorage.setItem(key, JSON.stringify(layout))
}

export default function MainRoute() {
  const defaultVerticalLayout = readLayout(MAIN_LAYOUT_VERTICAL_KEY, DEFAULT_VERTICAL_LAYOUT)
  const defaultHorizontalLayout = readLayout(MAIN_LAYOUT_HORIZONTAL_KEY, DEFAULT_HORIZONTAL_LAYOUT)

  return (
    <ScheduleProvider>
      <div className="flex h-full flex-col">
        <AppMenubar />
        <div className="flex-1 min-h-0 p-1.5">
          <ResizablePanelGroup
            id="main-group-vertical"
            direction="vertical"
            defaultLayout={defaultVerticalLayout}
            onLayoutChanged={(layout) => persistLayout(MAIN_LAYOUT_VERTICAL_KEY, layout)}
          >
        <ResizablePanel id="main-top" defaultSize={65} minSize={'50%'}>
          <ResizablePanelGroup
            id="main-group-horizontal"
            direction="horizontal"
            defaultLayout={defaultHorizontalLayout}
            onLayoutChanged={(layout) => persistLayout(MAIN_LAYOUT_HORIZONTAL_KEY, layout)}
          >
            <ResizablePanel
              id="main-schedule"
              defaultSize={20}
              minSize={'18%'}
              maxSize={'30%'}
              className={PANEL_CARD}
            >
              <SchedulePanel />
            </ResizablePanel>
            <ResizableHandle className={GUTTER_H} />
            <ResizablePanel id="main-live" defaultSize={60} minSize={'30%'} className={PANEL_CARD}>
              <LivePanels />
            </ResizablePanel>
            <ResizableHandle className={GUTTER_H} />
            <ResizablePanel
              id="main-screens"
              defaultSize={20}
              minSize={'18%'}
              maxSize={'30%'}
              className={PANEL_CARD}
            >
              <LiveScreens />
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
        <ResizableHandle className={GUTTER_V} />
        <ResizablePanel id="main-library" defaultSize={35} minSize={'25%'}>
          <ResizablePanelGroup
            id="library-group-horizontal"
            direction="horizontal"
            defaultLayout={DEFAULT_LIBRARY_HORIZONTAL_LAYOUT}
            onLayoutChange={(layout) => persistLayout(LIBRARY_LAYOUT_HORIZONTAL_KEY, layout)}
          >
            <ResizablePanel
              id="library-themes"
              defaultSize={25}
              minSize={'10%'}
              maxSize={'25%'}
              className={PANEL_CARD}
            >
              <ThemesSidePanel />
            </ResizablePanel>
            <ResizableHandle className={GUTTER_H} />
            <ResizablePanel
              id="library-content"
              defaultSize={75}
              minSize={'75%'}
              maxSize={'90%'}
              className={PANEL_CARD}
            >
              <LibraryPanel />
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      </div>
    </ScheduleProvider>
  )
}
