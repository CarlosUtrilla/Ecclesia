import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLive } from '@/contexts/ScheduleContext/utils/liveContext'
import { useRemoteMode } from '@/contexts/RemoteModeContext'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { Switch } from '@/ui/switch'
import { MonitorCog, Radio } from 'lucide-react'
import LiveScreen from '@/screens/live-screen'
import StageScreen from '@/screens/stage-screen/index'
import {
  buildGlobalStageUpsertPayloads,
  getGlobalStageConfig,
  onStageScreenConfigSuccess
} from '@/screens/stage/shared/globalStageConfig'
import { formatRemaining, resolveRemainingMs } from '@/lib/time'
import { Api } from '@ecclesia/queries'

// Tonos de los chips de estado: todo sale de tokens (ámbar = atención, azul = info,
// teal = en marcha, rojo = peligro). Texto oscurecido en claro y aclarado en oscuro.
const CHIP_TONE = {
  ok: 'border-primary/45 bg-primary/15 text-[color-mix(in_oklab,var(--primary)_55%,black)] dark:text-[color-mix(in_oklab,var(--primary)_55%,white)]',
  danger:
    'border-destructive/45 bg-destructive/15 text-[color-mix(in_oklab,var(--destructive)_70%,black)] dark:text-[color-mix(in_oklab,var(--destructive)_60%,white)]',
  attention:
    'border-attention/60 bg-attention/20 text-[color-mix(in_oklab,var(--attention)_40%,black)] dark:text-attention',
  info: 'border-secondary/45 bg-secondary/15 text-[color-mix(in_oklab,var(--secondary)_60%,black)] dark:text-[color-mix(in_oklab,var(--secondary)_65%,white)]',
  off: 'border-border bg-card text-muted-foreground'
}
const DOT_TONE = {
  ok: 'bg-primary',
  danger: 'bg-destructive',
  attention: 'bg-attention',
  info: 'bg-secondary'
}

type StageTimerState = {
  id?: string | number
  label?: string
  endsAt?: string | number
  endAt?: string | number
  remainingMs?: number
}

type StageState = {
  timers?: StageTimerState[]
  focusMode?: boolean
}

function parseTimers(rawState: string | undefined): StageTimerState[] {
  if (!rawState) return []

  try {
    const parsed = JSON.parse(rawState) as StageState
    if (!Array.isArray(parsed.timers)) return []
    return parsed.timers
  } catch {
    return []
  }
}

function parseStageState(rawState: string | undefined): StageState {
  if (!rawState) return { timers: [], focusMode: false }

  try {
    const parsed = JSON.parse(rawState) as StageState
    return {
      timers: Array.isArray(parsed.timers) ? parsed.timers : [],
      focusMode: Boolean(parsed.focusMode)
    }
  } catch {
    return { timers: [], focusMode: false }
  }
}

export default function LiveScreens() {
  const queryClient = useQueryClient()
  const {
    showLiveScreen,
    setShowLiveScreen,
    liveScreens,
    stageScreens,
    contentScreen,
    hideTextOnLive,
    showLogoOnLive,
    blackScreenOnLive,
    setHideTextOnLive,
    setShowLogoOnLive,
    setBlackScreenOnLive,
    itemIndex,
    appliedTheme,
    presentationVerseBySlideKey
  } = useLive()

  const { isRemoteMode } = useRemoteMode()
  const [nowMs, setNowMs] = useState(() => Date.now())

  const { data: stageScreensForConfig = [] } = useQuery(
    Api.query.selectedScreens.getSelectedScreensByRole({ body: { rol: 'STAGE_SCREEN' } })
  )

  const { data: stageConfigs = [] } = useQuery({
    ...Api.query.stageScreenConfig.getAllStageScreenConfigs(),
    staleTime: Infinity
  })

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [])

  const globalStageConfig = useMemo(() => {
    return getGlobalStageConfig(stageScreensForConfig, stageConfigs)?.config ?? null
  }, [stageConfigs, stageScreensForConfig])

  const globalStageState = useMemo(() => {
    return parseStageState(globalStageConfig?.state)
  }, [globalStageConfig?.state])

  const { mutate: updateGlobalFocusMode, isPending: isUpdatingGlobalFocusMode } = useMutation({
    mutationFn: async (enabled: boolean) => {
      const currentState = parseStageState(globalStageConfig?.state)
      const updates = buildGlobalStageUpsertPayloads(stageScreensForConfig, {
        state: JSON.stringify({
          ...currentState,
          focusMode: enabled
        })
      })

      await Promise.all(
        updates.map((update) =>
          Api.fetch.stageScreenConfig.upsertStageScreenConfig({ body: update })
        )
      )
    },
    onSuccess: onStageScreenConfigSuccess(queryClient, stageScreensForConfig)
  })

  const activeStageTimers = useMemo(() => {
    const timers = parseTimers(globalStageConfig?.state).map((timer, index) => {
      const remainingMs = resolveRemainingMs(timer, nowMs)
      return {
        key: `${timer.id ?? index}`,
        label: timer.label?.trim() || `Timer ${index + 1}`,
        remainingMs
      }
    })

    if (timers.length === 0) return []
    return timers
  }, [globalStageConfig?.state, nowMs])

  return (
    <div className="h-full pannel-scrollable">
      <div className="panel-scroll-content flex flex-col h-full">
        <div className="h-11 bg-panel-header border-b px-3 flex flex-col justify-center gap-2">
          <div className="flex gap-2">
            <Button
              onClick={() => setShowLiveScreen(!showLiveScreen)}
              variant={showLiveScreen ? 'default' : 'outline'}
              size="sm"
            >
              <Radio
                className={cn('size-5', {
                  'animate-pulse': showLiveScreen
                })}
              />{' '}
              En Vivo (F7)
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.displayAPI.showNewDisplayConnected()}
            >
              <MonitorCog className="size-4" />
              Gestionar pantallas
            </Button>
          </div>
        </div>
        <div className="flex-1">
          <div className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Pantallas públicas
          </div>
          <div className="flex gap-2 p-2">
            {contentScreen ? (
              liveScreens.map((screen, idx) => (
                <LiveScreen
                  key={`screen-${(screen as any)?.id ?? idx}`}
                  isPreview
                  liveControlsOverride={{
                    hideText: hideTextOnLive,
                    showLogo: showLogoOnLive,
                    blackScreen: blackScreenOnLive
                  }}
                  {...(isRemoteMode
                    ? {
                        previewContent: contentScreen,
                        previewItemIndex: itemIndex,
                        previewTheme: appliedTheme,
                        previewPresentationVerseBySlideKey: presentationVerseBySlideKey
                      }
                    : {})}
                />
              ))
            ) : (
              <div className="px-1 text-xs text-muted-foreground">
                No hay contenido para mostrar
              </div>
            )}
          </div>

          <div className="px-3 pt-3 pb-1 mt-1 border-t flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Pantallas stage
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Modo enfoque</span>
              <Switch
                checked={globalStageState.focusMode ?? false}
                onCheckedChange={(checked) => updateGlobalFocusMode(checked)}
                disabled={isUpdatingGlobalFocusMode || stageScreensForConfig.length === 0}
              />
            </div>
          </div>
          <div className="flex gap-2 p-2">
            {stageScreens.length > 0 ? (
              stageScreens.map((screen, idx) => (
                <div
                  key={`stage-screen-${(screen as any)?.id ?? idx}`}
                  className="w-full max-w-[360px] rounded-md border bg-background/70 overflow-hidden"
                >
                  <div className="px-2 py-1 text-xs text-muted-foreground border-b bg-muted/30">
                    {(screen as any)?.label || `Stage ${(screen as any)?.id ?? idx}`}
                  </div>
                  <div
                    className="bg-black"
                    style={{
                      aspectRatio: (screen as any)?.aspectRatioCss || '16 / 9'
                    }}
                  >
                    <StageScreen isPreview previewDisplayId={(screen as any)?.id} />
                  </div>
                </div>
              ))
            ) : (
              <div className="text-xs text-muted-foreground">
                No hay pantallas stage configuradas
              </div>
            )}
          </div>
        </div>
        <div className="flex items-start justify-between gap-2 border-t bg-panel-header px-2 py-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Timers stage activos
          </div>
          {activeStageTimers.length > 0 ? (
            <div className="flex max-w-[72%] flex-wrap justify-end gap-1.5">
              {activeStageTimers.map((timer) => (
                <div
                  key={timer.key}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold',
                    timer.remainingMs < 0
                      ? CHIP_TONE.danger
                      : CHIP_TONE.ok
                  )}
                >
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      timer.remainingMs < 0
                        ? DOT_TONE.danger
                        : DOT_TONE.ok
                    )}
                  />
                  <span className="max-w-[110px] truncate">{timer.label}</span>
                  <span className="tabular">{formatRemaining(timer.remainingMs)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground">Sin timers activos</div>
          )}
        </div>
        <div className="p-1 grid grid-cols-3 gap-1 bg-panel-header border-t">
          <button
            type="button"
            aria-pressed={hideTextOnLive}
            onClick={() => setHideTextOnLive(!hideTextOnLive)}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-semibold leading-none transition-colors hover:brightness-95',
              hideTextOnLive
                ? CHIP_TONE.attention
                : CHIP_TONE.off
            )}
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                hideTextOnLive
                  ? DOT_TONE.attention
                  : 'bg-muted-foreground/40'
              )}
            />
            F9 Texto {hideTextOnLive ? 'OFF' : 'ON'}
          </button>
          <button
            type="button"
            aria-pressed={showLogoOnLive}
            onClick={() => {
              const next = !showLogoOnLive
              setShowLogoOnLive(next)
              if (next) {
                setBlackScreenOnLive(false)
              }
            }}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-semibold leading-none transition-colors hover:brightness-95',
              showLogoOnLive
                ? CHIP_TONE.info
                : CHIP_TONE.off
            )}
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                showLogoOnLive
                  ? DOT_TONE.info
                  : 'bg-muted-foreground/40'
              )}
            />
            F10 Logo {showLogoOnLive ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            aria-pressed={blackScreenOnLive}
            onClick={() => {
              const next = !blackScreenOnLive
              setBlackScreenOnLive(next)
              if (next) {
                setShowLogoOnLive(false)
              }
            }}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-semibold leading-none transition-colors hover:brightness-95',
              blackScreenOnLive
                ? CHIP_TONE.danger
                : CHIP_TONE.off
            )}
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                blackScreenOnLive
                  ? DOT_TONE.danger
                  : 'bg-muted-foreground/40'
              )}
            />
            F11 Negro {blackScreenOnLive ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </div>
  )
}
