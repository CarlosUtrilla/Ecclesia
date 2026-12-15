import { useState, useEffect, useRef } from 'react'
import {
  Plus,
  Search,
  FileText,
  FolderPlus,
  LayoutGrid,
  List,
  ClipboardPaste,
  ArrowLeft,
  Home,
  Brush
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/ui/button'
import { Input } from '@/ui/input'
import { Tooltip } from '@/ui/tooltip'
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem
} from '@/ui/context-menu'
import { MediaFilterDto } from '@ecclesia/api/src/controllers/media/media.dto'
import { Media } from './types'
import { MediaGridWrapper } from './MediaGridWrapper'
import { MediaList } from './MediaList'
import { NewFolderDialog } from './NewFolderDialog'
import { RenameDialog } from './RenameDialog'
import { useMediaOperations } from './hooks/useMediaOperations'
import { useClipboard } from './hooks/useClipboard'
import { useSelection, SelectableItem } from './hooks/useSelection'
import { useKeyboardShortcuts } from '../../../../hooks/useKeyboardShortcuts'
import { useDragAndDrop } from './hooks/useDragAndDrop'
import { formatFileSize, stripFilesPrefix, buildFolderPath, normalizeFolder } from './utils'
import { toast } from 'sonner'
import { Api } from '@ecclesia/queries'
import { ScrollArea } from '@/ui/scroll-area'
import { useQueryClient } from '@tanstack/react-query'
import { useCanvaStatus } from '../../../../hooks/useCanvaStatus'
import { CanvaImportDialog, CanvaImportResult } from '../../../components/canva/CanvaImportDialog'

export default function MediaLibrary() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [currentFolder, setCurrentFolder] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [showNewFolderDialog, setShowNewFolderDialog] = useState(false)
  const [showCanvaImport, setShowCanvaImport] = useState(false)
  const { isConnected: isCanvaConnected } = useCanvaStatus()
  const queryClient = useQueryClient()
  const [newFolderName, setNewFolderName] = useState('')
  const [showRenameDialog, setShowRenameDialog] = useState(false)
  const [renameTarget, setRenameTarget] = useState<{
    item: Media | string
    isFolder: boolean
    currentName: string
  } | null>(null)

  const operations = useMediaOperations(currentFolder)
  const { clipboard, copy, cut, clear, getSourcePath } = useClipboard(currentFolder)
  const selection = useSelection()

  // Drag and drop para importar archivos
  const dragAndDrop = useDragAndDrop({
    onFilesDropped: (filePaths) => operations.importMutation.mutateAsync(filePaths)
  })

  // Queries
  const { data: mediaData, isLoading } = useQuery({
    queryKey: ['media', searchTerm, currentFolder],
    queryFn: async () => {
      const params: MediaFilterDto = searchTerm ? { search: searchTerm } : {}
      const allMedia = await Api.fetch.media.findAll({ body: params })

      const filteredItems = allMedia.items.filter(
        (item: Media) => normalizeFolder(item.folder) === currentFolder
      )

      return { ...allMedia, items: filteredItems }
    }
  })

  const { data: folders = [] } = useQuery({
    queryKey: ['folders', currentFolder],
    queryFn: () =>
      Api.fetch.media.listFolders({ body: { parentFolder: currentFolder || undefined } })
  })

  const mediaItems = mediaData?.items || []
  const allSelectableItems: SelectableItem[] = [...folders, ...mediaItems]

  // Limpiar selección cuando cambie de carpeta
  useEffect(() => {
    selection.clearSelection()
  }, [currentFolder])

  // Handlers de clipboard con selección múltiple
  const handleCopySelection = () => {
    const selected = selection.getSelectedItems(allSelectableItems)
    if (selected.length === 0) return
    copy(selected)
  }

  const handleCutSelection = () => {
    const selected = selection.getSelectedItems(allSelectableItems)
    if (selected.length === 0) return
    cut(selected)
  }

  // Handlers para elementos individuales (menú contextual)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleCopySingle = (item: Media | string, _isFolder: boolean) => {
    copy([item])
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleCutSingle = (item: Media | string, _isFolder: boolean) => {
    cut([item])
  }

  const handleDeleteSelection = async () => {
    const selected = selection.getSelectedItems(allSelectableItems)
    if (selected.length === 0) return

    const message =
      selected.length === 1
        ? `¿Eliminar "${typeof selected[0] === 'string' ? selected[0] : selected[0].name}"?`
        : `¿Eliminar ${selected.length} elementos?`

    if (!confirm(message)) return

    try {
      for (const item of selected) {
        if (typeof item === 'string') {
          const canDeleteFolder = await confirmFolderDeletion(item)
          if (!canDeleteFolder) continue
          await operations.deleteFolderMutation.mutateAsync(item)
        } else {
          await operations.deleteMutation.mutateAsync({
            body: { id: item.id }
          })
        }
      }
      selection.clearSelection()
    } catch (error) {
      console.error('Error al eliminar:', error)
      alert('Error al eliminar algunos elementos')
    }
  }

  const confirmFolderDeletion = async (folderName: string) => {
    const folderPath = buildFolderPath(currentFolder, folderName)
    const nestedFolders = await Api.fetch.media.listFolders({ body: { parentFolder: folderPath } })

    if (nestedFolders.length === 0) {
      return confirm(`¿Eliminar la carpeta "${folderName}" y todo su contenido?`)
    }

    const typedConfirmation = prompt(
      `La carpeta "${folderName}" contiene subcarpetas. Para eliminar todo de forma recursiva escribe "eliminar".`
    )

    return typedConfirmation?.trim().toLowerCase() === 'eliminar'
  }

  // Handlers
  const handleImport = async () => {
    try {
      const files = await window.mediaAPI.selectFiles('all')
      if (files.length > 0) {
        await operations.importMutation.mutateAsync(files)
      }
    } catch (error) {
      toast.error('Error al importar archivo', {
        description: error instanceof Error ? error.message : 'Error desconocido'
      })
    }
  }

  const handleImportPptx = async () => {
    try {
      await window.mediaAPI.importPptxFile()
    } catch (error) {
      toast.error('Error al importar presentación PPTX', {
        description: error instanceof Error ? error.message : 'Error desconocido'
      })
    }
  }

  const handleCanvaImported = (result: CanvaImportResult) => {
    queryClient.invalidateQueries({ queryKey: ['media'] })
    queryClient.invalidateQueries({ queryKey: ['folders'] })
    const count = result.items.length
    toast.success(
      count === 1
        ? 'Diseño de Canva importado'
        : `${count} archivos de Canva importados${result.folder ? ` en «${result.folder.split('/').pop()}»` : ''}`
    )
  }

  const handleDelete = async (media: Media) => {
    if (!confirm(`¿Eliminar "${media.name}"?`)) return
    try {
      await operations.deleteMutation.mutateAsync({ body: { id: media.id } })
    } catch (error) {
      console.error('Error al eliminar medio:', error)
    }
  }

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return
    try {
      await operations.createFolderMutation.mutateAsync(newFolderName.trim())
      setShowNewFolderDialog(false)
      setNewFolderName('')
    } catch (error) {
      console.error('Error al crear carpeta:', error)
    }
  }

  const handleDeleteFolder = async (folderName: string) => {
    const canDeleteFolder = await confirmFolderDeletion(folderName)
    if (!canDeleteFolder) return

    try {
      await operations.deleteFolderMutation.mutateAsync(folderName)
    } catch (error: any) {
      alert(error.message || 'Error al eliminar carpeta')
    }
  }

  const handleRename = async (newName: string) => {
    if (!renameTarget || !newName.trim()) return

    try {
      const oldPath =
        typeof renameTarget.item === 'string'
          ? buildFolderPath(currentFolder, renameTarget.item)
          : stripFilesPrefix(renameTarget.item.filePath)

      const mediaId = typeof renameTarget.item === 'object' ? renameTarget.item.id : undefined

      await operations.renameMutation.mutateAsync({
        oldPath,
        newName: newName.trim(),
        isFolder: renameTarget.isFolder,
        mediaId
      })
    } catch (error: any) {
      console.error('Error en handleRename:', error)
      alert(error.message || 'Error al renombrar')
    } finally {
      setShowRenameDialog(false)
      setRenameTarget(null)
    }
  }

  const handlePaste = async () => {
    if (!clipboard) return

    try {
      for (const clipItem of clipboard.items) {
        const sourcePath = getSourcePath(clipItem.item, clipItem.sourceFolder)
        const mediaId = typeof clipItem.item === 'object' ? clipItem.item.id : undefined

        if (clipboard.type === 'cut') {
          await operations.moveMutation.mutateAsync({
            sourcePath,
            targetFolder: currentFolder,
            isFolder: clipItem.isFolder,
            mediaId
          })
        } else {
          const originalMedia = typeof clipItem.item === 'object' ? clipItem.item : undefined
          await operations.copyMutation.mutateAsync({
            sourcePath,
            targetFolder: currentFolder,
            isFolder: clipItem.isFolder,
            originalMedia
          })
        }
      }

      if (clipboard.type === 'cut') {
        clear()
      }
    } catch (error: any) {
      console.error('Error al pegar:', error)
      alert(error.message || 'Error al pegar los elementos')
    }
  }

  const handleDrop = async (
    droppedItem: { item: Media | string; isFolder: boolean },
    targetFolder: string | null
  ) => {
    try {
      const sourceFolder =
        typeof droppedItem.item === 'string'
          ? currentFolder
          : normalizeFolder(droppedItem.item.folder)

      // No mover si es la misma ubicación
      if (sourceFolder === targetFolder) return

      const sourcePath =
        typeof droppedItem.item === 'string'
          ? buildFolderPath(currentFolder, droppedItem.item)
          : stripFilesPrefix(droppedItem.item.filePath)

      const mediaId = typeof droppedItem.item === 'object' ? droppedItem.item.id : undefined

      await operations.moveMutation.mutateAsync({
        sourcePath,
        targetFolder,
        isFolder: droppedItem.isFolder,
        mediaId
      })
    } catch (error: any) {
      console.error('Error en handleDrop:', error)
      alert(error.message || 'Error al mover el elemento')
    }
  }

  // Refs para evitar stale closures en listeners de dnd-kit
  const mediaItemsRef = useRef(mediaItems)
  mediaItemsRef.current = mediaItems
  const handleDropRef = useRef(handleDrop)
  handleDropRef.current = handleDrop
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const allSelectableItemsRef = useRef(allSelectableItems)
  allSelectableItemsRef.current = allSelectableItems

  // Escuchar drops de dnd-kit sobre carpetas (desde dragAndDropSchedule)
  useEffect(() => {
    const onMediaToFolder = (e: Event) => {
      const { mediaId, targetFolder } = (
        e as CustomEvent<{ mediaId: number; targetFolder: string }>
      ).detail
      const draggedItem = mediaItemsRef.current.find((m) => m.id === mediaId)
      if (!draggedItem) return

      const selected = selectionRef.current.getSelectedItems(allSelectableItemsRef.current)
      const isDraggedSelected = selected.some((s) => typeof s === 'object' && s.id === mediaId)

      if (isDraggedSelected && selected.length > 1) {
        // Mover todos los ítems seleccionados
        for (const s of selected) {
          handleDropRef.current({ item: s, isFolder: typeof s === 'string' }, targetFolder)
        }
      } else {
        handleDropRef.current({ item: draggedItem, isFolder: false }, targetFolder)
      }
    }
    const onFolderToFolder = (e: Event) => {
      const { folderName, targetFolder } = (
        e as CustomEvent<{ folderName: string; targetFolder: string }>
      ).detail
      handleDropRef.current({ item: folderName, isFolder: true }, targetFolder)
    }
    document.addEventListener('dnd:media-to-folder', onMediaToFolder)
    document.addEventListener('dnd:folder-to-folder', onFolderToFolder)
    return () => {
      document.removeEventListener('dnd:media-to-folder', onMediaToFolder)
      document.removeEventListener('dnd:folder-to-folder', onFolderToFolder)
    }
  }, [])

  const navigateToFolder = (folderName: string | null) => {
    setCurrentFolder(folderName ? buildFolderPath(currentFolder, folderName) : null)
  }

  const loading =
    isLoading || operations.importMutation.isPending || operations.deleteMutation.isPending

  // Atajos de teclado - Debe estar después de todas las definiciones de handlers
  const { handleItemClick: handleKeyboardItemClick } = useKeyboardShortcuts(containerRef, {
    onCopy: handleCopySelection,
    onCut: handleCutSelection,
    onPaste: handlePaste,
    onDelete: handleDeleteSelection,
    onSelectAll: () => selection.selectAll(allSelectableItems),
    onNavigate: (direction, extendSelection = false) => {
      // En vista flexbox, calcular columnas basándose en el ancho disponible
      // Aproximadamente 100px por item (24 * 4 + gaps)
      const containerWidth = containerRef.current?.clientWidth || 400
      const sidebarWidth = 192 // 48 * 4 = w-48
      const availableWidth = containerWidth - sidebarWidth - 16 // padding
      const itemWidth = 100 // ancho aproximado de cada item
      const columnsPerRow =
        viewMode === 'list' ? 1 : Math.max(1, Math.floor(availableWidth / itemWidth))
      selection.navigateSelection(direction, allSelectableItems, columnsPerRow, extendSelection)
    },
    onItemClick: (item: SelectableItem, e: React.MouseEvent) => {
      containerRef.current?.focus()
      if (e.shiftKey) {
        selection.selectRange(item, allSelectableItems)
      } else if (e.ctrlKey || e.metaKey) {
        selection.toggleSelect(item)
      } else {
        selection.selectSingle(item)
      }
    }
  })

  return (
    <div ref={containerRef} className="panel-scrollable relative flex flex-col">
      {/* Header unificado */}
      <div className="panel-header border-b bg-panel-header gap-2 px-2 py-1.5 flex flex-col md:flex-row md:items-center flex-wrap">
        {/* Primera fila: navegación y botones */}
        <div className="flex items-center gap-2 flex-1 min-w-0 mb-2 md:mb-0">
          {/* Botón back */}
          {currentFolder && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const parts = currentFolder.split('/')
                const parentFolder = parts.slice(0, -1).join('/')
                setCurrentFolder(parentFolder || null)
              }}
              title="Volver"
              className="h-7 w-7 p-0 flex-shrink-0"
            >
              <ArrowLeft className="h-6 w-6" />
            </Button>
          )}

          {/* Breadcrumb navegable */}
          <div className="flex items-center gap-0.5 min-w-0 overflow-x-auto scrollbar-hide flex-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setCurrentFolder(null)}
              className="text-xs h-7 px-2 whitespace-nowrap flex-shrink-0"
            >
              <Home /> {!currentFolder ? 'Home' : null}
            </Button>

            {currentFolder && (
              <>
                {currentFolder.split('/').map((folder, index, array) => {
                  const path = array.slice(0, index + 1).join('/')
                  return (
                    <div key={path} className="flex items-center gap-0.5 flex-shrink-0">
                      <span className="text-muted-foreground text-xs">/</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setCurrentFolder(path)}
                        className="text-xs h-7 px-2 whitespace-nowrap"
                        title={folder}
                      >
                        {folder}
                      </Button>
                    </div>
                  )
                })}
              </>
            )}
          </div>
        </div>

        {/* Segunda fila: buscador y controles */}
        <div className="flex items-center gap-2 flex-1 min-w-0 md:flex-none">
          {/* Búsqueda */}
          <div className="relative flex-1 md:flex-none md:w-48">
            <Search className="absolute left-2 top-1/2 transform -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input
              placeholder="Buscar..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-7 h-8 text-xs"
            />
          </div>

          {/* Controles de vista */}
          <div className="flex border rounded-md">
            <Button
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              size="sm"
              className="rounded-r-none h-8 w-8 p-0"
              onClick={() => setViewMode('grid')}
              title="Vista de cuadrícula"
            >
              <LayoutGrid className="h-6 w-6" />
            </Button>
            <Button
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="sm"
              className="rounded-l-none h-8 w-8 p-0"
              onClick={() => setViewMode('list')}
              title="Vista de lista"
            >
              <List className="h-6 w-6" />
            </Button>
          </div>

          {/* Botones de acción */}
          <Tooltip content="Crear nueva carpeta">
            <Button
              onClick={() => setShowNewFolderDialog(true)}
              size="sm"
              variant="ghost"
              className="h-8 w-8 p-0"
              disabled={loading}
            >
              <FolderPlus className="h-6 w-6" />
            </Button>
          </Tooltip>
          <Tooltip content="Importar medios">
            <Button
              onClick={handleImport}
              size="sm"
              variant="ghost"
              className="h-8 w-8 p-0"
              disabled={loading}
            >
              <Plus className="h-6 w-6" />
            </Button>
          </Tooltip>
          {isCanvaConnected ? (
            <Tooltip content="Importar desde Canva">
              <Button
                onClick={() => setShowCanvaImport(true)}
                size="sm"
                variant="ghost"
                className="h-8 w-8 p-0"
                disabled={loading}
              >
                <Brush className="h-6 w-6" />
              </Button>
            </Tooltip>
          ) : null}
          <Tooltip content="Importar presentación PPTX...">
            <Button
              onClick={handleImportPptx}
              size="sm"
              variant="ghost"
              className="h-8 w-8 p-0"
              disabled={loading}
            >
              <FileText className="h-6 w-6" />
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* Área de contenido principal */}
      <div className="flex-1 panel-scrollable">
        <div
          className="relative flex flex-col h-full min-h-0"
          onDragEnter={dragAndDrop.handleDragEnter}
          onDragOver={dragAndDrop.handleDragOver}
          onDragLeave={dragAndDrop.handleDragLeave}
          onDrop={dragAndDrop.handleDrop}
        >
          {/* Overlay cuando se está arrastrando */}
          {dragAndDrop.isDragging && (
            <div
              className="absolute inset-0 bg-primary/10 border-2 border-dashed border-primary rounded-md flex items-center justify-center z-50"
              onDragEnter={dragAndDrop.handleDragEnter}
              onDragOver={dragAndDrop.handleDragOver}
              onDragLeave={dragAndDrop.handleDragLeave}
              onDrop={dragAndDrop.handleDrop}
            >
              <div className="bg-background rounded-lg p-4 shadow-lg pointer-events-none">
                <p className="text-sm font-semibold">Suelta los archivos aquí</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Se importarán a {currentFolder || 'la raíz'}
                </p>
              </div>
            </div>
          )}

          <ScrollArea
            className="panel-scroll-content p-2 h-full"
            viewPortClassName=" [&>div]:h-full"
          >
            <ContextMenu>
              <ContextMenuTrigger asChild>
                {/* Grid o Lista de medios */}
                <div className="h-full w-full min-h-full">
                  {viewMode === 'grid' ? (
                    <MediaGridWrapper
                      items={mediaItems}
                      folders={folders}
                      currentFolder={currentFolder}
                      onDelete={handleDelete}
                      onDeleteFolder={handleDeleteFolder}
                      onNavigateToFolder={navigateToFolder}
                      onCopy={handleCopySingle}
                      onCut={handleCutSingle}
                      onPaste={handlePaste}
                      onDrop={handleDrop}
                      onCreateFolder={() => setShowNewFolderDialog(true)}
                      onRename={(item, isFolder, currentName) => {
                        setRenameTarget({ item, isFolder, currentName })
                        setShowRenameDialog(true)
                      }}
                      formatFileSize={formatFileSize}
                      onItemClick={handleKeyboardItemClick}
                      isSelected={selection.isSelected}
                      onClearSelection={selection.clearSelection}
                    />
                  ) : (
                    <MediaList
                      items={mediaItems}
                      folders={folders}
                      onDelete={handleDelete}
                      onDeleteFolder={handleDeleteFolder}
                      onNavigateToFolder={navigateToFolder}
                      onCopy={handleCopySingle}
                      onCut={handleCutSingle}
                      onPaste={handlePaste}
                      onRename={(item, isFolder, currentName) => {
                        setRenameTarget({ item, isFolder, currentName })
                        setShowRenameDialog(true)
                      }}
                      onItemClick={handleKeyboardItemClick}
                      onClearSelection={selection.clearSelection}
                      isSelected={selection.isSelected}
                    />
                  )}
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem onClick={handlePaste}>
                  <ClipboardPaste className="h-4 w-4" />
                  Pegar
                </ContextMenuItem>
                <ContextMenuItem onClick={() => setShowNewFolderDialog(true)}>
                  <FolderPlus className="h-4 w-4" />
                  Crear carpeta
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          </ScrollArea>
        </div>
      </div>

      {loading && (
        <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
            <p className="mt-2 text-sm text-muted-foreground">Cargando...</p>
          </div>
        </div>
      )}

      <NewFolderDialog
        open={showNewFolderDialog}
        folderName={newFolderName}
        onOpenChange={(open) => {
          setShowNewFolderDialog(open)
          if (!open) setNewFolderName('')
        }}
        onFolderNameChange={setNewFolderName}
        onCreate={handleCreateFolder}
      />

      <CanvaImportDialog
        open={showCanvaImport}
        onOpenChange={setShowCanvaImport}
        currentFolder={currentFolder}
        onImported={handleCanvaImported}
      />

      <RenameDialog
        open={showRenameDialog}
        initialName={renameTarget?.currentName || ''}
        onOpenChange={(open) => {
          setShowRenameDialog(open)
          if (!open) setRenameTarget(null)
        }}
        onRename={handleRename}
      />
    </div>
  )
}
