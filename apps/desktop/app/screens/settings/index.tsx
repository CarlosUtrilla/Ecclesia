import { useState, useEffect } from 'react'
import { Button } from '@/ui/button'
import {
  Brush,
  CloudCog,
  ImagePlay,
  Info,
  MonitorUp,
  Palette,
  Settings,
  Sparkles,
  X
} from 'lucide-react'
import CanvaSettingsSection from './components/canvaSettingsSection'
import ColorSettingsSection from './components/colorSettingsSection'
import SyncSettingsSection from './components/syncSettingsSection'
import LogoFallbackSection from './components/logoFallbackSection'
import AboutSection from './components/aboutSection'
import RemoteControl from './components/remoteControl'
import AISettingsSection from './components/aiSettingsSection'

type SettingsSection =
  | ''
  | 'colors'
  | 'sync'
  | 'logoFallback'
  | 'about'
  | 'remoteControlMode'
  | 'ai'
  | 'canva'

export default function SettingsScreen() {
  const [activeSection, setActiveSection] = useState<SettingsSection>(() => {
    const hash = window.location.hash
    const queryIdx = hash.indexOf('?')
    if (queryIdx !== -1) {
      const params = new URLSearchParams(hash.slice(queryIdx))
      const section = params.get('section')
      if (section && ['colors', 'sync', 'logoFallback', 'about', 'remoteControlMode', 'ai', 'canva'].includes(section)) {
        return section as SettingsSection
      }
    }
    return 'colors'
  })

  useEffect(() => {
    const handler = (_e: Electron.IpcRendererEvent, section: string) => {
      if (['colors', 'sync', 'logoFallback', 'about', 'remoteControlMode', 'ai', 'canva'].includes(section)) {
        setActiveSection(section as SettingsSection)
      }
    }
    window.electron.ipcRenderer.on('settings-navigate-section', handler)
    return () => {
      window.electron.ipcRenderer.removeListener('settings-navigate-section', handler)
    }
  }, [])

  return (
    <div className="h-screen bg-background text-foreground flex">
      <aside className="w-64 border-r bg-muted/20 p-3 flex flex-col gap-2">
        <div className="px-2 py-1.5 text-sm font-semibold flex items-center gap-2">
          <Settings className="size-4" /> Ajustes
        </div>

        <Button
          variant={activeSection === 'colors' ? 'secondary' : 'ghost'}
          className="justify-start"
          onClick={() => setActiveSection('colors')}
        >
          <Palette className="size-4" /> Tema de colores
        </Button>

        <Button
          variant={activeSection === 'sync' ? 'secondary' : 'ghost'}
          className="justify-start"
          onClick={() => setActiveSection('sync')}
        >
          <CloudCog className="size-4" /> Sincronización
        </Button>

        <Button
          variant={activeSection === 'logoFallback' ? 'secondary' : 'ghost'}
          className="justify-start"
          onClick={() => setActiveSection('logoFallback')}
        >
          <ImagePlay className="size-4" /> Logo / Pantalla de fondo
        </Button>

        <Button
          variant={activeSection === 'remoteControlMode' ? 'secondary' : 'ghost'}
          className="justify-start"
          onClick={() => setActiveSection('remoteControlMode')}
        >
          <MonitorUp className="size-4" /> Modo control remoto
        </Button>

        <Button
          variant={activeSection === 'ai' ? 'secondary' : 'ghost'}
          className="justify-start"
          onClick={() => setActiveSection('ai')}
        >
          <Sparkles className="size-4" /> Asistente IA
        </Button>

        <Button
          variant={activeSection === 'canva' ? 'secondary' : 'ghost'}
          className="justify-start"
          onClick={() => setActiveSection('canva')}
        >
          <Brush className="size-4" /> Canva
        </Button>

        <Button
          variant={activeSection === 'about' ? 'secondary' : 'ghost'}
          className="justify-start"
          onClick={() => setActiveSection('about')}
        >
          <Info className="size-4" /> Acerca de
        </Button>

        <div className="mt-auto">
          <Button
            className="w-full"
            variant="outline"
            onClick={() => window.windowAPI.closeCurrentWindow()}
          >
            <X className="size-4" /> Cerrar
          </Button>
        </div>
      </aside>

      <main className="flex-1 p-5 overflow-auto">
        <div className="max-w-3xl mx-auto space-y-3">
          {activeSection === 'colors' ? <ColorSettingsSection /> : null}
          {activeSection === 'sync' ? <SyncSettingsSection /> : null}
          {activeSection === 'logoFallback' ? <LogoFallbackSection /> : null}
          {activeSection === 'about' ? <AboutSection /> : null}
          {activeSection === 'remoteControlMode' ? <RemoteControl /> : null}
          {activeSection === 'ai' ? <AISettingsSection /> : null}
          {activeSection === 'canva' ? <CanvaSettingsSection /> : null}
        </div>
      </main>
    </div>
  )
}
