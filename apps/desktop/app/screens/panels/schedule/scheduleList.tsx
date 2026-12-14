import { Button } from '@/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/ui/context-menu'
import { Calendar, Edit, Trash2, ClockPlus, ArrowLeft, ListChecks, X } from 'lucide-react'
import { useSchedule } from '@/contexts/ScheduleContext'
import { useQuery, useMutation } from '@tanstack/react-query'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { Card } from '@/ui/card'
import { Badge } from '@/ui/badge'
import { Checkbox } from '@/ui/checkbox'
import { Input } from '@/ui/input'
import { useState } from 'react'
import { Api } from '@ecclesia/queries'
import { ScrollArea } from '@/ui/scroll-area'

type Schedule = {
  id: number
  title: string
  date: Date
  createdAt: Date
  updatedAt: Date
}

type ScheduleListProps = {
  onScheduleSelect: () => void
}

export default function ScheduleList({ onScheduleSelect }: ScheduleListProps) {
  const { createTemporarySchedule, isTemporary, formData, loadSchedule } = useSchedule()

  // Obtener lista de schedules
  const { data: schedules = [], refetch } = useQuery({
    queryKey: ['schedules'],
    queryFn: async () => {
      const data = await Api.fetch.schedule.getAllSchedules()
      return data.map((s: any) => ({
        ...s,
        date: s.date ? new Date(s.date) : null
      }))
    }
  })

  // Estado para búsqueda
  const [search, setSearch] = useState('')
  // Más reciente primero: por fecha del servicio y, si no la tiene, por creación.
  const sortKey = (s: Schedule) => new Date(s.date ?? s.createdAt).getTime() || 0
  const filteredSchedules = schedules
    .filter((s: Schedule) => s.title.toLowerCase().includes(search.toLowerCase()))
    .sort((a: Schedule, b: Schedule) => sortKey(b) - sortKey(a) || b.id - a.id)

  // Selección por lote
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const allSelected =
    filteredSchedules.length > 0 && filteredSchedules.every((s: Schedule) => selected.has(s.id))

  const exitSelectMode = () => {
    setSelectMode(false)
    setSelected(new Set())
  }

  const toggleSelected = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(filteredSchedules.map((s: Schedule) => s.id)))

  // Eliminar schedule
  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      return await Api.fetch.schedule.deleteSchedule({ body: { id } })
    },
    onSuccess: () => {
      refetch()
    }
  })

  const batchDeleteMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      await Promise.all(ids.map((id) => Api.fetch.schedule.deleteSchedule({ body: { id } })))
    },
    onSettled: () => {
      refetch()
      exitSelectMode()
    }
  })

  const handleBatchDelete = () => {
    const ids = [...selected]
    if (ids.length === 0) return
    const noun = ids.length === 1 ? 'cronograma' : 'cronogramas'
    if (window.confirm(`¿Eliminar ${ids.length} ${noun}? Esta acción no se puede deshacer.`)) {
      batchDeleteMutation.mutate(ids)
    }
  }

  const handleEdit = (schedule: Schedule) => {
    loadSchedule(schedule.id)
  }

  const handleDelete = (id: number) => {
    if (window.confirm('¿Estás seguro de eliminar este schedule?')) {
      deleteMutation.mutate(id)
    }
  }

  const hasActiveSchedule = !!formData

  return (
    <div className="flex flex-col h-full w-full bg-card panel-scrollable overflow-hidden">
      {/* Header mejorado */}
      <div className="panel-header px-4 pt-4 pb-2 border-b bg-panel-header">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-base font-semibold tracking-tight flex items-center gap-2">
            <Calendar className="h-5 w-5 text-primary" />
            Cronogramas
          </h2>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
          >
            {selectMode ? <X className="h-3.5 w-3.5" /> : <ListChecks className="h-3.5 w-3.5" />}
            {selectMode ? 'Cancelar' : 'Seleccionar'}
          </Button>
        </div>
        <div className="flex gap-2 mb-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cronograma..."
            className="flex-1 text-xs px-2 py-1 h-8 rounded-md border-input focus:border-primary focus:ring-1 focus:ring-primary bg-background"
            aria-label="Buscar cronograma"
          />
          <Button
            size="sm"
            className="h-8 px-3 text-xs font-semibold flex items-center gap-1.5 shrink-0"
            onClick={() => {
              createTemporarySchedule()
              onScheduleSelect()
            }}
          >
            <ClockPlus className="h-3.5 w-3.5" />
            Nuevo
          </Button>
        </div>
        {hasActiveSchedule && (
          <Button
            size="sm"
            variant="secondary"
            className="w-full justify-start gap-2"
            onClick={onScheduleSelect}
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="truncate text-xs font-medium">
              Regresar a "{formData.title || (isTemporary ? 'Sesión Temporal' : 'cronograma')}"
            </span>
          </Button>
        )}
      </div>
      <ScrollArea className="panel-scroll-content ">
        <div className="flex flex-col gap-2 px-2 py-3">
          {filteredSchedules.length === 0 && (
            <div className="text-center text-muted-foreground text-xs py-8 select-none">
              No hay cronogramas encontrados
            </div>
          )}
          {filteredSchedules.map((schedule) => (
            <ContextMenu key={schedule.id}>
              <ContextMenuTrigger className="block">
                <Card
                  className={`cursor-pointer gap-1 rounded-xl px-3 py-2.5 shadow-none transition-colors hover:border-primary/40 hover:bg-accent focus-within:ring-2 focus-within:ring-primary outline-none ${
                    selectMode && selected.has(schedule.id)
                      ? 'border-primary bg-primary/15'
                      : !selectMode && formData?.id === schedule.id && !isTemporary
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-muted'
                  }`}
                  tabIndex={0}
                  role="button"
                  aria-label={`Abrir cronograma ${schedule.title}`}
                  onClick={async () => {
                    if (selectMode) {
                      toggleSelected(schedule.id)
                      return
                    }
                    await loadSchedule(schedule.id)
                    onScheduleSelect()
                  }}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      if (selectMode) {
                        toggleSelected(schedule.id)
                        return
                      }
                      await loadSchedule(schedule.id)
                      onScheduleSelect()
                    }
                  }}
                >
                  <div className="flex items-center gap-2">
                    {selectMode ? (
                      <Checkbox
                        checked={selected.has(schedule.id)}
                        tabIndex={-1}
                        aria-label={`Seleccionar ${schedule.title}`}
                        className="pointer-events-none"
                      />
                    ) : (
                      <Calendar className="h-4 w-4 text-primary" />
                    )}
                    <span className="font-semibold text-sm truncate flex-1">{schedule.title}</span>
                    <Badge variant="outline" className="border-primary text-primary bg-primary/10">
                      Guardado
                    </Badge>
                  </div>
                  {schedule.date && (
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {format(new Date(schedule.date), 'PPP', { locale: es })}
                    </span>
                  )}
                </Card>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem onClick={() => handleEdit(schedule)}>
                  <Edit className="h-4 w-4" />
                  Editar
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={() => handleDelete(schedule.id)}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  Eliminar
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          ))}
        </div>
      </ScrollArea>
      {selectMode && (
        <div className="panel-header flex items-center gap-2 border-t bg-panel-header px-3 py-2">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
            <Checkbox checked={allSelected} onCheckedChange={toggleAll} aria-label="Seleccionar todos" />
            Todos
          </label>
          <span className="tabular text-xs text-muted-foreground">{selected.size} seleccionados</span>
          <Button
            size="sm"
            variant="destructive"
            className="ml-auto h-8 gap-1.5 text-xs"
            disabled={selected.size === 0 || batchDeleteMutation.isPending}
            onClick={handleBatchDelete}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Eliminar
          </Button>
        </div>
      )}
    </div>
  )
}
