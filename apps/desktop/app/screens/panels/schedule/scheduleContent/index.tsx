import { Button } from '@/ui/button'
import { AnimatePresence, m, LazyMotion, domAnimation } from 'framer-motion'
import { useSchedule } from '@/contexts/ScheduleContext'
import { Save, CalendarSearch, Upload, Sparkles, Layers } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import type { ScheduleItem } from '@ecclesia/api'
import GroupTemplateManager from '../components/scheduleGroups/GroupTemplateManagerDialog'
import AIScheduleDialog from '../components/AIScheduleDialog'
import { useDndContext, useDroppable } from '@dnd-kit/core'
import EmptyShcedule from './emptyShcedule'
import { useRef as useReactRef } from 'react'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import InsertionDropZone from './insertionDropZone'
import { ScheduleItemComponent } from './scheduleItem'
import { ScrollArea } from '@/ui/scroll-area'

type ScheduleContentProps = {
  onBack: () => void
}

function ScheduleContentComponent({ onBack }: ScheduleContentProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const { active } = useDndContext()
  const { isOver, setNodeRef } = useDroppable({
    id: 'schedule-drop-area'
  })
  const { currentSchedule, form, saveScheduleChanges, itemsSortableIndex, deleteItemFromSchedule } =
    useSchedule()

  const [selectedItem, setSelectedItem] = useState<ScheduleItem | null>(null)
  const [tooltipRef, setTooltipRef] = useState<HTMLDivElement | null>(null)
  const themeSelectorRef = useReactRef<HTMLDivElement | null>(null)
  const [showAIDialog, setShowAIDialog] = useState(false)

  useLayoutEffect(() => {
    const el = document.getElementById('theme-selector') as HTMLDivElement
    if (el) {
      themeSelectorRef.current = el
    }
  }, [])

  useEffect(() => {
    if (selectedItem === null) {
      setTooltipRef(null)
    }
  }, [selectedItem])

  useKeyboardShortcuts(
    containerRef,
    {
      onDelete: () => {
        console.log('Delete key pressed')
        if (selectedItem) {
          const index = currentSchedule.findIndex((i) => i.id === selectedItem.id)
          if (index !== -1) {
            deleteItemFromSchedule(index)
            setSelectedItem(null)
          }
        }
      },
      onClickOutside: () => {
        // El selector de versión de la vista previa se abre en un portal fuera del
        // panel: elegir una opción no debe cerrar la vista previa.
        if (document.querySelector('[data-slot="select-content"][data-state="open"]')) return
        setSelectedItem(null)
      }
    },
    tooltipRef ? [tooltipRef, themeSelectorRef] : [themeSelectorRef]
  )

  if (!currentSchedule) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-muted-foreground">No hay ningún schedule seleccionado.</p>
      </div>
    )
  }

  const {
    formState: { isDirty }
  } = form
  const pendingSave = isDirty

  return (
    <>
      <div
        className={cn('h-full flex flex-col panel-scrollable overflow-hidden')}
        ref={containerRef}
        tabIndex={0}
        style={{ outline: 'none' }}
      >
        {/* Header editable del schedule */}
        <div className="px-3 py-2 border-b bg-panel-header flex flex-col gap-1.5 panel-header">
          {/* Input y botón Guardar en la misma fila */}
          <div className="flex items-center gap-2 w-full max-w-xl">
            <input
              className={cn(
                'font-semibold text-sm bg-card border border-input rounded-lg outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary px-2.5 py-0.5 flex-1 transition-all placeholder:font-medium',
                form.formState.errors.title ? 'border-destructive' : 'border-input'
              )}
              value={form.getValues('title') || ''}
              onChange={(e) => {
                form.clearErrors('title')
                form.setValue('title', e.target.value, { shouldDirty: true })
              }}
              placeholder="Nombrar sesión"
              maxLength={48}
              aria-label="Nombre del cronograma"
              style={{ minWidth: 120, height: '1.75rem' }}
            />
            <Button size="sm" disabled={!pendingSave} onClick={saveScheduleChanges}>
              <Save className="h-4 w-4" />
              Guardar
            </Button>
          </div>
          {form.formState.errors.title && (
            <span className="text-destructive text-xs mt-1">
              {form.formState.errors.title.message as string}
            </span>
          )}
          {/* Botones secundarios debajo */}
          <div className="-mx-1 flex items-center gap-0.5 flex-wrap [&_button]:px-2">
            <Button size="sm" variant="ghost" onClick={() => setShowAIDialog(true)}>
              <Sparkles className="h-4 w-4" />
              Asistente IA
            </Button>
            <GroupTemplateManager>
              <Button size="sm" variant="ghost">
                <Layers className="h-4 w-4" />
                Grupos
              </Button>
            </GroupTemplateManager>
            <Button size="sm" variant="ghost" onClick={onBack}>
              <CalendarSearch className="h-4 w-4" />
              Cronogramas
            </Button>
          </div>
        </div>

        <ScrollArea className="panel-scroll-content" viewPortClassName=" [&>div]:h-full">
          <div className="h-full p-3" ref={setNodeRef} data-schedule-container="true">
            {currentSchedule.length === 0 ? (
              <EmptyShcedule isOver={isOver} />
            ) : (
              <div className="min-h-full transition-colors relative">
                <div className="flex flex-col">
                  <SortableContext
                    items={itemsSortableIndex}
                    strategy={verticalListSortingStrategy}
                  >
                    {/* Zona de inserción al principio */}
                    <div className="mb-1">
                      <InsertionDropZone position={0} isFirst={true} />
                    </div>

                    {(() => {
                      let lastGroup: string | undefined = undefined
                      return currentSchedule.map((item, index) => {
                        if (item.type === 'GROUP') {
                          lastGroup = item.accessData
                        }
                        return (
                          <ScheduleItemComponent
                            key={`item-${item.id}`}
                            item={item}
                            setSelectedItem={setSelectedItem}
                            selectedItem={selectedItem}
                            groupId={lastGroup}
                            insertPosition={index + 1}
                            isLast={index === currentSchedule.length - 1}
                            setTooltipRef={setTooltipRef}
                          />
                        )
                      })
                    })()}
                  </SortableContext>
                </div>
                <LazyMotion features={domAnimation}>
                  <AnimatePresence>
                    {isOver &&
                      (() => {
                        const isExternalDrag =
                          active?.data.current?.accessData !== undefined &&
                          !active?.data.current?.item

                        if (!isExternalDrag) return null
                        return (
                          <m.div
                            initial={{ opacity: 0, scale: 0.98 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.98 }}
                            transition={{ duration: 0.2 }}
                            className="absolute animate-in fade-in duration-300 -inset-2 flex items-center justify-center pointer-events-none bg-primary/10 rounded-md border-2 border-dashed border-primary"
                          >
                            <div className="mt-4 p-8 border-2 border-dashed border-primary rounded-lg bg-primary/5 text-center">
                              <Upload className="h-12 w-12 mx-auto mb-2 text-primary" />
                              <p className="text-sm text-primary font-medium">
                                Soltar para agregar al final
                              </p>
                            </div>
                          </m.div>
                        )
                      })()}
                  </AnimatePresence>
                </LazyMotion>
              </div>
            )}
          </div>
        </ScrollArea>
      </div>

      <AIScheduleDialog open={showAIDialog} onOpenChange={setShowAIDialog} />
    </>
  )
}

export default function ScheduleContent({ onBack }: ScheduleContentProps) {
  return <ScheduleContentComponent onBack={onBack} />
}
