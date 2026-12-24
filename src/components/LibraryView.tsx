import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckSquare,
  Copy,
  Download,
  Film,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  ImagePlus,
  Loader2,
  Pencil,
  Play,
  Presentation,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimationStyle, DrawingProject, LibraryFolder, SurfaceStyle } from '../types/studio';
import { getAudioBlob } from '../utils/audioStore';
import { generateDrawingFromPrompt } from '../utils/promptDrawing';
import { formatBytes, useToast } from './ToastProvider';

interface LibraryViewProps {
  projects: DrawingProject[];
  folders: LibraryFolder[];
  activeProjectId: string;
  defaultSurface?: SurfaceStyle;
  onSelectProject: (id: string) => void;
  onUploadFile: (file: File | File[], folderId?: string, surface?: SurfaceStyle) => void;
  onCreateProjectFromImage?: (opts: {
    title: string;
    imageUrl: string;
    width?: number;
    height?: number;
    folderId?: string;
    surface?: SurfaceStyle;
    style?: AnimationStyle;
    scriptText?: string;
  }) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onBulkDeleteProjects: (ids: string[]) => void;
  onBulkRenameProjects: (updates: Array<{ id: string; title: string }>) => void;
  onCreateFolder: (name: string) => LibraryFolder | null;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onMoveProjectsToFolder: (projectIds: string[], folderId: string | undefined) => void;
  onUpdateProjectsSurface: (projectIds: string[], surface: SurfaceStyle) => void;
  onRestoreSamples?: () => void;
  onOpenBatchExport?: (initialProjectIds?: string[]) => void;
}

type BulkRenamePattern = 'prefix' | 'replace-sequence' | 'append-sequence';
type RenameSeparator = ' ' | ' - ' | '_' | '';
type LibrarySortOption =
  | 'date-desc'
  | 'date-asc'
  | 'size-desc'
  | 'size-asc'
  | 'alpha-asc'
  | 'alpha-desc';

const LIBRARY_SORT_STORAGE_KEY = 'whiteboardanimation_library_sort_v1';

interface DrawingBoardOption {
  id: Exclude<SurfaceStyle, 'colour'>;
  label: string;
  shortLabel: string;
  description: string;
  swatchClass: string;
  previewBgClass: string;
  strokeClass: string;
}

const DRAWING_BOARD_OPTIONS: DrawingBoardOption[] = [
  {
    id: 'paper',
    label: 'Warm Paper',
    shortLabel: 'Paper',
    description: 'Textured ivory studio sheet',
    swatchClass: 'bg-[#FAF8F3] border-[#D5CFC2]',
    previewBgClass: 'bg-[#FAF8F3]',
    strokeClass: 'text-[#1A1916]',
  },
  {
    id: 'wood',
    label: 'Wood Board',
    shortLabel: 'Wood',
    description: 'Warm grained wooden art panel',
    swatchClass: 'studio-wood-board border-[#7A4E28]',
    previewBgClass: 'studio-wood-board',
    strokeClass: 'text-[#211710]',
  },
  {
    id: 'whiteboard',
    label: 'Whiteboard',
    shortLabel: 'Whiteboard',
    description: 'Crisp bright dry-erase board',
    swatchClass: 'bg-white border-[#CBD5E1]',
    previewBgClass: 'bg-white',
    strokeClass: 'text-[#1E293B]',
  },
  {
    id: 'chalkboard',
    label: 'Chalkboard',
    shortLabel: 'Chalkboard',
    description: 'Deep matte slate blackboard',
    swatchClass: 'bg-[#1D2421] border-[#33413B]',
    previewBgClass: 'bg-[#1D2421]',
    strokeClass: 'text-[#F1F5F2]',
  },
  {
    id: 'transparent',
    label: 'Transparent',
    shortLabel: 'Transparent',
    description: 'Alpha channel overlay grid',
    swatchClass: 'checkerboard-bg border-[#D5CFC2]',
    previewBgClass: 'checkerboard-bg',
    strokeClass: 'text-[#1A1916]',
  },
];

function getDrawingBoardDisplay(surface: SurfaceStyle): {
  label: string;
  swatchClass: string;
} {
  const matched = DRAWING_BOARD_OPTIONS.find((opt) => opt.id === surface);
  if (matched) {
    return { label: matched.label, swatchClass: matched.swatchClass };
  }
  if (surface === 'colour') {
    return {
      label: 'Custom Colour',
      swatchClass: 'bg-gradient-to-br from-[#FDE68A] via-[#93C5FD] to-[#F9A8D4] border-[#D5CFC2]',
    };
  }
  return {
    label: 'Warm Paper',
    swatchClass: 'bg-[#FAF8F3] border-[#D5CFC2]',
  };
}

function loadInitialSortOption(): LibrarySortOption {
  try {
    const saved = localStorage.getItem(LIBRARY_SORT_STORAGE_KEY);
    if (
      saved === 'date-desc' ||
      saved === 'date-asc' ||
      saved === 'size-desc' ||
      saved === 'size-asc' ||
      saved === 'alpha-asc' ||
      saved === 'alpha-desc'
    ) {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'date-desc';
}

function getProjectCreatedAt(project: DrawingProject): number {
  return project.createdAt ?? project.updatedAt;
}

function getProjectFileSize(project: DrawingProject): number {
  if (typeof project.fileSizeBytes === 'number' && project.fileSizeBytes > 0) {
    return project.fileSizeBytes;
  }
  if (project.imageUrl.startsWith('data:')) {
    const commaIdx = project.imageUrl.indexOf(',');
    if (commaIdx > 0) {
      const base64Len = project.imageUrl.length - commaIdx - 1;
      return Math.max(1024, Math.round(base64Len * 0.75));
    }
  }
  return Math.max(1024, Math.round(project.sourceWidth * project.sourceHeight * 0.42));
}

interface BulkRenameConfig {
  pattern: BulkRenamePattern;
  prefix: string;
  separator: RenameSeparator;
  includeSequenceWithPrefix: boolean;
  startNumber: number;
  step: number;
  padDigits: 1 | 2 | 3;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function formatCompactDuration(sec: number): string {
  if (sec >= 60) {
    const mins = Math.floor(sec / 60);
    const rem = Math.round(sec % 60);
    return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  }
  return `${sec.toFixed(1)}s`;
}

function formatSequenceNumber(index: number, start: number, step: number, padDigits: 1 | 2 | 3): string {
  const safeStart = Number.isFinite(start) ? Math.max(0, Math.floor(start)) : 1;
  const safeStep = Number.isFinite(step) ? Math.max(1, Math.floor(step)) : 1;
  const value = safeStart + index * safeStep;
  return String(value).padStart(padDigits, '0');
}

function computeRenamedTitle(
  currentTitle: string,
  index: number,
  config: BulkRenameConfig
): string {
  const cleanPrefix = config.prefix.trim();
  const sep = config.separator;
  const seq = formatSequenceNumber(index, config.startNumber, config.step, config.padDigits);

  if (config.pattern === 'replace-sequence') {
    if (!cleanPrefix) return seq;
    return `${cleanPrefix}${sep}${seq}`;
  }

  if (config.pattern === 'append-sequence') {
    const base = cleanPrefix ? `${cleanPrefix}${sep}${currentTitle}` : currentTitle;
    return `${base}${sep}${seq}`;
  }

  // 'prefix'
  const prefixed = cleanPrefix ? `${cleanPrefix}${sep}${currentTitle}` : currentTitle;
  if (config.includeSequenceWithPrefix) {
    return `${prefixed}${sep}${seq}`;
  }
  return prefixed;
}

function sanitizeZipSegment(raw: string, fallback = 'project'): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

function extensionForMime(mimeType: string, fallbackUrl = ''): string {
  const mime = mimeType.toLowerCase().split(';')[0].trim();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/svg+xml') return 'svg';
  if (mime === 'audio/mpeg' || mime === 'audio/mp3') return 'mp3';
  if (mime === 'audio/wav' || mime === 'audio/wave' || mime === 'audio/x-wav') return 'wav';
  if (mime === 'audio/ogg') return 'ogg';
  if (mime === 'audio/mp4' || mime === 'audio/aac' || mime === 'audio/x-m4a') return 'm4a';
  if (mime === 'audio/webm') return 'webm';
  const urlExtMatch = /\.([a-z0-9]{2,5})(?:$|\?)/i.exec(fallbackUrl);
  if (urlExtMatch) return urlExtMatch[1].toLowerCase();
  return 'bin';
}

async function resolveImageBlob(imageUrl: string): Promise<Blob | null> {
  if (!imageUrl) return null;
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  projects,
  folders,
  activeProjectId,
  defaultSurface = 'paper',
  onSelectProject,
  onUploadFile,
  onCreateProjectFromImage,
  onDuplicateProject,
  onDeleteProject,
  onBulkDeleteProjects,
  onBulkRenameProjects,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveProjectsToFolder,
  onUpdateProjectsSurface,
  onRestoreSamples,
  onOpenBatchExport,
}) => {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'all' | 'uploads' | 'samples'>('all');
  const [activeFolderId, setActiveFolderId] = useState<string | 'unfiled' | null>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<LibrarySortOption>(loadInitialSortOption);
  const [isDragOver, setIsDragOver] = useState(false);

  // Prompt-to-Draw state
  const [promptInput, setPromptInput] = useState('');
  const [promptStyle, setPromptStyle] = useState<'auto' | 'pencil' | 'colour'>('pencil');
  const [isGeneratingPrompt, setIsGeneratingPrompt] = useState(false);
  const [promptError, setPromptError] = useState<string | null>(null);

  // Drawing board selection state (upload default + modal target projects)
  const [uploadBoard, setUploadBoard] = useState<SurfaceStyle>(defaultSurface);
  const [hasPickedUploadBoard, setHasPickedUploadBoard] = useState(false);
  const [boardTargetIds, setBoardTargetIds] = useState<string[] | null>(null);

  // Drag-and-drop drawing -> folder & transfer feedback state
  const [draggedDrawingIds, setDraggedDrawingIds] = useState<string[] | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const [transferHighlight, setTransferHighlight] = useState<{
    projectIds: string[];
    folderId: string | 'unfiled' | null;
    count: number;
    kind: 'move' | 'board';
    timestamp: number;
  } | null>(null);
  const transferTimeoutRef = useRef<number | null>(null);

  // Multi-select & bulk rename / delete / export state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showBulkRenameDialog, setShowBulkRenameDialog] = useState(false);
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);

  // Folder modals state
  const [showNewFolderDialog, setShowNewFolderDialog] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolder, setRenamingFolder] = useState<LibraryFolder | null>(null);
  const [renameFolderInput, setRenameFolderInput] = useState('');
  const [deletingFolder, setDeletingFolder] = useState<LibraryFolder | null>(null);
  const [moveTargetIds, setMoveTargetIds] = useState<string[] | null>(null);
  const [inlineNewFolderName, setInlineNewFolderName] = useState('');

  const [renameConfig, setRenameConfig] = useState<BulkRenameConfig>({
    pattern: 'replace-sequence',
    prefix: 'Scene',
    separator: ' ',
    includeSequenceWithPrefix: false,
    startNumber: 1,
    step: 1,
    padDigits: 2,
  });

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);

  const activeFolder = useMemo(() => {
    if (!activeFolderId || activeFolderId === 'unfiled') return null;
    return folderMap.get(activeFolderId) || null;
  }, [activeFolderId, folderMap]);

  useEffect(() => {
    if (!hasPickedUploadBoard) {
      setUploadBoard(defaultSurface);
    }
  }, [defaultSurface, hasPickedUploadBoard]);

  useEffect(() => {
    return () => {
      if (transferTimeoutRef.current !== null) {
        window.clearTimeout(transferTimeoutRef.current);
      }
    };
  }, []);

  const triggerTransferHighlight = (
    projectIds: string[],
    folderId: string | 'unfiled' | null,
    kind: 'move' | 'board' = 'move'
  ) => {
    if (transferTimeoutRef.current !== null) {
      window.clearTimeout(transferTimeoutRef.current);
    }
    setTransferHighlight({
      projectIds,
      folderId,
      count: projectIds.length,
      kind,
      timestamp: Date.now(),
    });
    transferTimeoutRef.current = window.setTimeout(() => {
      setTransferHighlight(null);
      transferTimeoutRef.current = null;
    }, 1900);
  };

  // Reset activeFolderId if the currently viewed folder was deleted
  useEffect(() => {
    if (activeFolderId && activeFolderId !== 'unfiled' && !folderMap.has(activeFolderId)) {
      setActiveFolderId(null);
    }
  }, [activeFolderId, folderMap]);

  // Prune any deleted project IDs from selection
  useEffect(() => {
    const validIds = new Set(projects.map((p) => p.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [projects]);

  // Close open modals on Escape key
  useEffect(() => {
    const anyModalOpen =
      showBulkRenameDialog ||
      showBulkDeleteDialog ||
      showNewFolderDialog ||
      Boolean(renamingFolder) ||
      Boolean(deletingFolder) ||
      Boolean(moveTargetIds) ||
      Boolean(boardTargetIds);
    if (!anyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowBulkRenameDialog(false);
        setShowBulkDeleteDialog(false);
        setShowNewFolderDialog(false);
        setRenamingFolder(null);
        setDeletingFolder(null);
        setMoveTargetIds(null);
        setBoardTargetIds(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showBulkRenameDialog,
    showBulkDeleteDialog,
    showNewFolderDialog,
    renamingFolder,
    deletingFolder,
    moveTargetIds,
    boardTargetIds,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_SORT_STORAGE_KEY, sortBy);
    } catch {
      // Ignore storage write errors
    }
  }, [sortBy]);

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let unfiledCount = 0;
    for (const p of projects) {
      if (p.folderId && folderMap.has(p.folderId)) {
        counts.set(p.folderId, (counts.get(p.folderId) || 0) + 1);
      } else {
        unfiledCount += 1;
      }
    }
    return { counts, unfiledCount };
  }, [projects, folderMap]);

  const visibleFolders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? folders.filter((f) => f.name.toLowerCase().includes(q))
      : folders;
    return [...list].sort((a, b) => {
      if (sortBy === 'date-asc') return a.createdAt - b.createdAt;
      if (sortBy === 'alpha-desc') {
        return b.name.localeCompare(a.name, undefined, { sensitivity: 'base', numeric: true });
      }
      if (sortBy === 'alpha-asc') {
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
      }
      return b.createdAt - a.createdAt;
    });
  }, [folders, query, sortBy]);

  const filtered = useMemo(() => {
    const matching = projects.filter((p) => {
      if (filter === 'uploads' && p.isSample) return false;
      if (filter === 'samples' && !p.isSample) return false;
      if (activeFolderId === 'unfiled') {
        if (p.folderId && folderMap.has(p.folderId)) return false;
      } else if (activeFolderId) {
        if (p.folderId !== activeFolderId) return false;
      }
      if (query.trim() && !p.title.toLowerCase().includes(query.trim().toLowerCase())) {
        return false;
      }
      return true;
    });

    return [...matching].sort((a, b) => {
      switch (sortBy) {
        case 'date-asc':
          return getProjectCreatedAt(a) - getProjectCreatedAt(b);
        case 'date-desc':
          return getProjectCreatedAt(b) - getProjectCreatedAt(a);
        case 'size-asc':
          return getProjectFileSize(a) - getProjectFileSize(b);
        case 'size-desc':
          return getProjectFileSize(b) - getProjectFileSize(a);
        case 'alpha-desc':
          return b.title.localeCompare(a.title, undefined, {
            sensitivity: 'base',
            numeric: true,
          });
        case 'alpha-asc':
        default:
          return a.title.localeCompare(b.title, undefined, {
            sensitivity: 'base',
            numeric: true,
          });
      }
    });
  }, [projects, filter, activeFolderId, folderMap, query, sortBy]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedProjects = useMemo(() => {
    const projectMap = new Map(projects.map((p) => [p.id, p]));
    return selectedIds
      .map((id) => projectMap.get(id))
      .filter((p): p is DrawingProject => Boolean(p));
  }, [projects, selectedIds]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((p) => selectedIdSet.has(p.id));

  const toggleSelectProject = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllFiltered = () => {
    const filteredIds = filtered.map((p) => p.id);
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredIds);
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) => {
        const existing = new Set(prev);
        const merged = [...prev];
        for (const id of filteredIds) {
          if (!existing.has(id)) {
            merged.push(id);
          }
        }
        return merged;
      });
    }
  };

  const handleMoveSelectedOrder = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= selectedIds.length) return;
    setSelectedIds((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
  };

  const renamePreview = useMemo(() => {
    return selectedProjects.map((project, index) => {
      const nextTitle = computeRenamedTitle(project.title, index, renameConfig).trim();
      return {
        id: project.id,
        imageUrl: project.imageUrl,
        oldTitle: project.title,
        newTitle: nextTitle,
        changed: Boolean(nextTitle) && nextTitle !== project.title,
      };
    });
  }, [selectedProjects, renameConfig]);

  const changedCount = useMemo(
    () => renamePreview.filter((item) => item.changed).length,
    [renamePreview]
  );

  const hasEmptyOutput = useMemo(
    () => renamePreview.some((item) => item.newTitle.length === 0),
    [renamePreview]
  );

  const handleApplyBulkRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (changedCount === 0 || hasEmptyOutput) return;

    const updates = renamePreview
      .filter((item) => item.changed)
      .map((item) => ({ id: item.id, title: item.newTitle }));

    onBulkRenameProjects(updates);
    setShowBulkRenameDialog(false);
    setSelectedIds([]);
    showToast({
      variant: 'success',
      title: `Renamed ${updates.length} ${updates.length === 1 ? 'drawing' : 'drawings'}`,
      description:
        updates.length === 1
          ? `Updated to "${updates[0].title}".`
          : `Updated "${updates[0].title}" through "${updates[updates.length - 1].title}".`,
    });
  };

  const handleConfirmBulkDelete = () => {
    if (selectedProjects.length === 0) return;
    const idsToDelete = selectedProjects.map((p) => p.id);
    const deletedCount = idsToDelete.length;
    const firstTitle = selectedProjects[0]?.title;

    onBulkDeleteProjects(idsToDelete);
    setShowBulkDeleteDialog(false);
    setSelectedIds([]);
    showToast({
      variant: 'success',
      title: `Deleted ${deletedCount} ${deletedCount === 1 ? 'drawing' : 'drawings'}`,
      description:
        deletedCount === 1
          ? `"${firstTitle}" was permanently removed.`
          : `${deletedCount} selected drawings were permanently removed from your library.`,
    });
  };

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const duplicate = folders.some((f) => f.name.toLowerCase() === trimmed.toLowerCase());
    if (duplicate) {
      showToast({
        variant: 'error',
        title: 'Folder already exists',
        description: `A folder named "${trimmed}" already exists in your library.`,
      });
      return;
    }
    const created = onCreateFolder(trimmed);
    if (created) {
      setNewFolderName('');
      setShowNewFolderDialog(false);
      showToast({
        variant: 'success',
        title: 'Folder created',
        description: `Created "${created.name}".`,
      });
    }
  };

  const handleRenameFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFolder) return;
    const trimmed = renameFolderInput.trim();
    if (!trimmed) return;
    if (
      folders.some(
        (f) => f.id !== renamingFolder.id && f.name.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      showToast({
        variant: 'error',
        title: 'Folder already exists',
        description: `Another folder is already named "${trimmed}".`,
      });
      return;
    }
    onRenameFolder(renamingFolder.id, trimmed);
    setRenamingFolder(null);
    setRenameFolderInput('');
    showToast({
      variant: 'success',
      title: 'Folder renamed',
      description: `Renamed folder to "${trimmed}".`,
    });
  };

  const handleConfirmDeleteFolder = () => {
    if (!deletingFolder) return;
    const target = deletingFolder;
    const count = folderCounts.counts.get(target.id) || 0;
    onDeleteFolder(target.id);
    setDeletingFolder(null);
    if (activeFolderId === target.id) {
      setActiveFolderId(null);
    }
    showToast({
      variant: 'success',
      title: 'Folder deleted',
      description:
        count > 0
          ? `"${target.name}" was removed. Its ${count} ${count === 1 ? 'drawing was' : 'drawings were'} moved to Unfiled.`
          : `"${target.name}" was removed.`,
    });
  };

  const handleMoveToFolder = (targetFolderId: string | undefined, explicitIds?: string[]) => {
    const ids = explicitIds ?? moveTargetIds ?? [];
    if (ids.length === 0) return;
    onMoveProjectsToFolder(ids, targetFolderId);
    triggerTransferHighlight(ids, targetFolderId ?? 'unfiled', 'move');
    const folderLabel = targetFolderId
      ? folderMap.get(targetFolderId)?.name || 'folder'
      : 'Unfiled';
    setMoveTargetIds(null);
    setInlineNewFolderName('');
    if (moveTargetIds && moveTargetIds.length === selectedIds.length && selectedIds.every((id) => moveTargetIds.includes(id))) {
      setSelectedIds([]);
    }
    showToast({
      variant: 'success',
      title: `Moved ${ids.length} ${ids.length === 1 ? 'drawing' : 'drawings'}`,
      description: targetFolderId
        ? `Moved to "${folderLabel}".`
        : 'Removed from folder (now Unfiled).',
    });
  };

  const handleCreateAndMove = (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTargetIds || moveTargetIds.length === 0) return;
    const trimmed = inlineNewFolderName.trim();
    if (!trimmed) return;
    const existing = folders.find((f) => f.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      handleMoveToFolder(existing.id, moveTargetIds);
      return;
    }
    const created = onCreateFolder(trimmed);
    if (created) {
      const movedIds = [...moveTargetIds];
      onMoveProjectsToFolder(movedIds, created.id);
      triggerTransferHighlight(movedIds, created.id, 'move');
      const movedCount = movedIds.length;
      setMoveTargetIds(null);
      setInlineNewFolderName('');
      setSelectedIds([]);
      showToast({
        variant: 'success',
        title: `Created "${created.name}"`,
        description: `Moved ${movedCount} ${movedCount === 1 ? 'drawing' : 'drawings'} into "${created.name}".`,
      });
    }
  };

  const handleApplyDrawingBoard = (surface: SurfaceStyle) => {
    if (!boardTargetIds || boardTargetIds.length === 0) return;
    const ids = [...boardTargetIds];
    onUpdateProjectsSurface(ids, surface);
    triggerTransferHighlight(ids, null, 'board');
    const boardLabel = getDrawingBoardDisplay(surface).label;
    setBoardTargetIds(null);
    if (ids.length === selectedIds.length && selectedIds.every((id) => ids.includes(id))) {
      setSelectedIds([]);
    }
    showToast({
      variant: 'success',
      title: `Drawing board set to ${boardLabel}`,
      description:
        ids.length === 1
          ? `Updated drawing board surface to ${boardLabel}.`
          : `Updated ${ids.length} drawings to ${boardLabel}.`,
    });
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const imageFiles = Array.from(e.dataTransfer.files || []).filter((f) =>
      f.type.startsWith('image/')
    );
    if (imageFiles.length > 0) {
      onUploadFile(
        imageFiles.length === 1 ? imageFiles[0] : imageFiles,
        activeFolder ? activeFolder.id : undefined,
        uploadBoard
      );
    }
  };

  const handleDrawingDragStart = (e: React.DragEvent<HTMLElement>, projectId: string) => {
    const idsToDrag =
      selectedIdSet.has(projectId) && selectedIds.length > 0 ? selectedIds : [projectId];
    setDraggedDrawingIds(idsToDrag);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-drawing-ids', JSON.stringify(idsToDrag));
  };

  const handleDrawingDragEnd = () => {
    setDraggedDrawingIds(null);
    setDragOverTarget(null);
  };

  const getDraggedIdsFromEvent = (e: React.DragEvent): string[] => {
    if (draggedDrawingIds && draggedDrawingIds.length > 0) return draggedDrawingIds;
    try {
      const raw = e.dataTransfer.getData('application/x-drawing-ids');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      // Ignore parse errors
    }
    return [];
  };

  const handleDropOnFolder = (e: React.DragEvent, targetFolderId: string | undefined) => {
    e.preventDefault();
    setDragOverTarget(null);
    const ids = getDraggedIdsFromEvent(e);
    setDraggedDrawingIds(null);
    if (ids.length > 0) {
      handleMoveToFolder(targetFolderId, ids);
    }
  };

  const showSequenceControls =
    renameConfig.pattern !== 'prefix' || renameConfig.includeSequenceWithPrefix;

  const handleDownloadSelectedZip = async () => {
    if (selectedProjects.length === 0 || isDownloadingZip) return;
    setIsDownloadingZip(true);

    try {
      const zip = new JSZip();
      const projectsRoot = zip.folder('projects') || zip;
      const usedDirNames = new Set<string>();

      const uniqueDirName = (title: string, id: string): string => {
        const base = sanitizeZipSegment(title, sanitizeZipSegment(id, 'project'));
        if (!usedDirNames.has(base)) {
          usedDirNames.add(base);
          return base;
        }
        let suffix = 2;
        while (usedDirNames.has(`${base}-${suffix}`)) suffix += 1;
        const candidate = `${base}-${suffix}`;
        usedDirNames.add(candidate);
        return candidate;
      };

      const manifestProjects: Array<{
        id: string;
        title: string;
        folderId?: string;
        folderName?: string;
        archiveDir: string;
        projectFile: string;
        artworkFile: string | null;
        audioFile: string | null;
        scriptFile: string | null;
      }> = [];

      const referencedFolders = new Map<string, LibraryFolder>();

      for (const project of selectedProjects) {
        const dirName = uniqueDirName(project.title, project.id);
        const projectDir = projectsRoot.folder(dirName) || projectsRoot;

        const folderObj = project.folderId ? folderMap.get(project.folderId) : undefined;
        if (folderObj) {
          referencedFolders.set(folderObj.id, folderObj);
        }

        let artworkFile: string | null = null;
        const imgBlob = await resolveImageBlob(project.imageUrl);
        if (imgBlob && imgBlob.size > 0) {
          const ext = extensionForMime(imgBlob.type, project.imageUrl);
          artworkFile = `artwork.${ext}`;
          projectDir.file(artworkFile, imgBlob);
        }

        let audioFile: string | null = null;
        if (project.music?.id) {
          try {
            const audioBlob = await getAudioBlob(project.music.id);
            if (audioBlob && audioBlob.size > 0) {
              const audioExt = extensionForMime(
                audioBlob.type || project.music.mimeType,
                project.music.name
              );
              audioFile = `music.${audioExt}`;
              projectDir.file(audioFile, audioBlob);
            }
          } catch {
            // Skip missing audio blob cleanly
          }
        }

        let scriptFile: string | null = null;
        if (project.script?.text && project.script.text.trim()) {
          scriptFile = 'script.txt';
          projectDir.file(scriptFile, project.script.text);
        }

        const projectDataPayload = {
          ...project,
          ...(folderObj ? { folderName: folderObj.name } : {}),
          archiveFiles: {
            artwork: artworkFile,
            audio: audioFile,
            script: scriptFile,
          },
        };

        projectDir.file('project.json', JSON.stringify(projectDataPayload, null, 2));

        manifestProjects.push({
          id: project.id,
          title: project.title,
          ...(project.folderId ? { folderId: project.folderId } : {}),
          ...(folderObj ? { folderName: folderObj.name } : {}),
          archiveDir: `projects/${dirName}`,
          projectFile: `projects/${dirName}/project.json`,
          artworkFile: artworkFile ? `projects/${dirName}/${artworkFile}` : null,
          audioFile: audioFile ? `projects/${dirName}/${audioFile}` : null,
          scriptFile: scriptFile ? `projects/${dirName}/${scriptFile}` : null,
        });
      }

      const manifest = {
        app: 'WhiteboardAnimation.ai',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        projectCount: selectedProjects.length,
        folders: Array.from(referencedFolders.values()),
        projects: manifestProjects,
      };
      zip.file('manifest.json', JSON.stringify(manifest, null, 2));

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      const dateStamp = new Date().toISOString().slice(0, 10);
      const fileName =
        selectedProjects.length === 1
          ? `${sanitizeZipSegment(selectedProjects[0].title, 'project')}-${dateStamp}.zip`
          : `whiteboard-projects-${selectedProjects.length}-${dateStamp}.zip`;

      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      showToast({
        variant: 'success',
        title: `Downloaded ${selectedProjects.length} ${
          selectedProjects.length === 1 ? 'project' : 'projects'
        } as ZIP`,
        description: `Saved ${fileName} (${formatBytes(zipBlob.size)}).`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'ZIP export failed',
        description:
          err instanceof Error ? err.message : 'Could not package the selected projects.',
      });
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const transferHighlightSet = useMemo(
    () => new Set(transferHighlight?.projectIds ?? []),
    [transferHighlight]
  );

  const movePreviewProjects = useMemo(() => {
    if (!moveTargetIds) return [];
    const idSet = new Set(moveTargetIds);
    return projects.filter((p) => idSet.has(p.id));
  }, [moveTargetIds, projects]);

  const boardPreviewProjects = useMemo(() => {
    if (!boardTargetIds) return [];
    const idSet = new Set(boardTargetIds);
    return projects.filter((p) => idSet.has(p.id));
  }, [boardTargetIds, projects]);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-8 lg:px-10">
      <div className="max-w-6xl mx-auto flex flex-col gap-8">
        <section className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5 max-w-2xl">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1A1916] dark:text-[#F4F1EA] [text-wrap:balance]">
              Drawing Library
            </h1>
            <p className="text-sm sm:text-base text-[#5C5952] dark:text-[#A39E93] leading-relaxed">
              Upload any finished illustration to generate a stroke-by-stroke sketch and colour reveal clip up to 10 minutes long, or open a studio example below.
            </p>
          </div>

          <div
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                setIsDragOver(true);
              }
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`relative rounded-xl border-2 border-dashed transition-colors p-6 sm:p-7 flex flex-col gap-5 ${
              isDragOver
                ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/30'
                : 'border-[#D5CFC2] dark:border-[#32302A] bg-white dark:bg-[#1E1D19] hover:border-[#ABA393] dark:hover:border-[#4A473E]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-[#F6F4EF] dark:bg-[#262520] border border-[#E2DDD3] dark:border-[#32302A] flex items-center justify-center shrink-0">
                  <ImagePlus className="w-5 h-5 text-[#1A1916] dark:text-[#F4F1EA]" />
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                    Drop pictures to start drawing (auto-named cleanly)
                  </span>
                  <span className="text-xs text-[#5C5952] dark:text-[#A39E93]">
                    {activeFolder
                      ? `Supports PNG, JPEG, WEBP, and SVG up to 10 MB · Uploads will be added to "${activeFolder.name}"`
                      : 'Supports single or multiple PNG, JPEG, WEBP, and SVG illustrations up to 10 MB'}
                  </span>
                </div>
              </div>

              <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose Illustrations</span>
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  onChange={(e) => {
                    const files = e.target.files ? Array.from(e.target.files) : [];
                    if (files.length > 0) {
                      onUploadFile(
                        files.length === 1 ? files[0] : files,
                        activeFolder ? activeFolder.id : undefined,
                        uploadBoard
                      );
                    }
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="pt-4 border-t border-[#EAE6DC] dark:border-[#2C2A24] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#5C5952] dark:text-[#A39E93]">
                <Presentation className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                <span className="font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Drawing Board</span>
                <span className="hidden sm:inline text-[#7A756C] dark:text-[#78736A]">
                  · Surface used for new uploads
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Drawing board selection for new uploads"
                className="flex flex-wrap items-center gap-2"
              >
                {DRAWING_BOARD_OPTIONS.map((board) => {
                  const selected = uploadBoard === board.id;
                  return (
                    <button
                      key={board.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setUploadBoard(board.id);
                        setHasPickedUploadBoard(true);
                      }}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        selected
                          ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#1E40AF] dark:text-[#93C5FD] ring-1 ring-[#2563EB]/20'
                          : 'border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 rounded-xs border shrink-0 ${board.swatchClass}`}
                      />
                      <span>{board.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {onCreateProjectFromImage && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = promptInput.trim();
                if (clean.length < 2 || isGeneratingPrompt) return;
                setPromptError(null);
                setIsGeneratingPrompt(true);
                try {
                  const generated = await generateDrawingFromPrompt({
                    prompt: clean,
                    stylePreference: promptStyle,
                  });
                  onCreateProjectFromImage({
                    title: generated.title,
                    imageUrl: generated.imageDataUrl,
                    width: generated.width,
                    height: generated.height,
                    folderId: activeFolder ? activeFolder.id : undefined,
                    surface: uploadBoard,
                    style: promptStyle === 'colour' ? 'colour' : generated.suggestedStyle,
                    scriptText: generated.narration,
                  });
                  setPromptInput('');
                  showToast({
                    variant: 'success',
                    title: `Drawing created: ${generated.title}`,
                    description: 'Opening in Studio to animate stroke by stroke.',
                  });
                } catch (err) {
                  const msg =
                    err instanceof Error ? err.message : 'Unable to generate drawing from prompt.';
                  setPromptError(msg);
                } finally {
                  setIsGeneratingPrompt(false);
                }
              }}
              className="rounded-xl border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#1E1D19] p-5 sm:p-6 flex flex-col gap-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 border border-[#BFDBFE] dark:border-[#1D4ED8]/50 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4.5 h-4.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <h2 className="font-display text-sm font-bold text-[#1A1916] dark:text-[#F4F1EA]">
                      Describe &amp; Draw from Prompt
                    </h2>
                    <p className="text-xs text-[#5C5952] dark:text-[#A39E93]">
                      Type what you want drawn and the studio reads your prompt, creates the artwork, and animates it on{' '}
                      <span className="font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                        {getDrawingBoardDisplay(uploadBoard).label}
                      </span>
                      .
                    </p>
                  </div>
                </div>

                <div
                  role="group"
                  aria-label="Prompt drawing style"
                  className="flex items-center gap-1 p-1 bg-[#F2EFE8] dark:bg-[#262520] rounded-lg w-fit shrink-0"
                >
                  {(
                    [
                      { id: 'pencil', label: 'Simple Pencil' },
                      { id: 'colour', label: 'Colour Paint' },
                      { id: 'auto', label: 'Auto' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPromptStyle(opt.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        promptStyle === opt.id
                          ? 'bg-white dark:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] shadow-xs'
                          : 'text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => {
                    setPromptInput(e.target.value);
                    if (promptError) setPromptError(null);
                  }}
                  maxLength={600}
                  disabled={isGeneratingPrompt}
                  placeholder="Describe an illustration... e.g. A cozy wooden cottage under pine trees with a winding river"
                  aria-label="Describe the image you want the app to draw"
                  className="flex-1 h-10 px-3.5 rounded-lg border border-[#D5CFC2] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] text-sm text-[#1A1916] dark:text-[#F4F1EA] placeholder:text-[#8C877C] dark:placeholder:text-[#78736A] focus:outline-none focus:border-[#2563EB] focus:bg-white dark:focus:bg-[#1E1D19] disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={isGeneratingPrompt || promptInput.trim().length < 2}
                  className="h-10 px-4 rounded-lg bg-[#1A1916] dark:bg-[#2563EB] hover:bg-[#2F2D28] dark:hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  {isGeneratingPrompt ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Reading &amp; Drawing...</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Read Prompt &amp; Draw</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5C5952] dark:text-[#A39E93]">
                <span className="font-medium text-[#7A756C] dark:text-[#78736A] mr-1">Try:</span>
                {[
                  'A wooden sailboat sailing past a lighthouse',
                  'A cheerful robot watering a potted sunflower',
                  'A mountain cabin beside pine trees and moon',
                  'A vintage bicycle leaning against a garden bench',
                ].map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    disabled={isGeneratingPrompt}
                    onClick={() => {
                      setPromptInput(idea);
                      setPromptError(null);
                    }}
                    className="px-2.5 py-1 rounded-md border border-[#E6E1D6] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#EFECE4] dark:hover:bg-[#32302A] hover:border-[#C5BFB3] dark:hover:border-[#4A473E] text-[#1A1916] dark:text-[#F4F1EA] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {idea}
                  </button>
                ))}
              </div>

              {promptError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                  <span>{promptError}</span>
                  <button
                    type="button"
                    onClick={() => setPromptError(null)}
                    className="font-semibold underline cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </form>
          )}
        </section>

        <section className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#DED8CC] dark:border-[#32302A]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#EAE6DC] dark:bg-[#262520] rounded-lg w-fit">
                {(
                  [
                    { id: 'all', label: 'All Drawings' },
                    { id: 'uploads', label: 'My Uploads' },
                    { id: 'samples', label: 'Studio Examples' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filter === tab.id
                        ? 'bg-white dark:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] shadow-xs'
                        : 'text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {folders.length > 0 && (() => {
                const isUnfiledTransferTarget =
                  transferHighlight?.kind === 'move' &&
                  transferHighlight.folderId === 'unfiled';
                return (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveFolderId((prev) => (prev === 'unfiled' ? null : 'unfiled'))
                    }
                    onDragOver={(e) => {
                      if (draggedDrawingIds) {
                        e.preventDefault();
                        setDragOverTarget('unfiled');
                      }
                    }}
                    onDragLeave={() =>
                      setDragOverTarget((prev) => (prev === 'unfiled' ? null : prev))
                    }
                    onDrop={(e) => handleDropOnFolder(e, undefined)}
                    className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      dragOverTarget === 'unfiled'
                        ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#1E40AF] dark:text-[#93C5FD] ring-2 ring-[#2563EB]/20'
                        : isUnfiledTransferTarget
                        ? 'animate-library-folder-drop border-[#10B981] bg-[#ECFDF5] dark:bg-emerald-950/40 text-[#047857] dark:text-emerald-300 ring-2 ring-[#10B981]/25'
                        : activeFolderId === 'unfiled'
                        ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#1E40AF] dark:text-[#93C5FD]'
                        : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#1E1D19] hover:bg-[#FAF8F3] dark:hover:bg-[#262520] text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA]'
                    }`}
                  >
                    <span>Unfiled</span>
                    <span className="font-mono-tabular text-[11px] opacity-75">
                      {folderCounts.unfiledCount}
                    </span>
                    {isUnfiledTransferTarget && transferHighlight && (
                      <span className="animate-library-badge-pop inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#10B981] text-white text-[10px] font-semibold font-mono-tabular">
                        +{transferHighlight.count}
                      </span>
                    )}
                  </button>
                );
              })()}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setNewFolderName('');
                  setShowNewFolderDialog(true);
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#1E1D19] hover:bg-[#FAF8F3] dark:hover:bg-[#262520] text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>New Folder</span>
              </button>

              {onOpenBatchExport && filtered.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenBatchExport(
                      selectedProjects.length > 0
                        ? selectedProjects.map((p) => p.id)
                        : filtered.map((p) => p.id)
                    )
                  }
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#1E1D19] hover:bg-[#FAF8F3] dark:hover:bg-[#262520] text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Batch Export</span>
                </button>
              )}

              {filtered.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleSelectAllFiltered}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#1E1D19] hover:bg-[#FAF8F3] dark:hover:bg-[#262520] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {allFilteredSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-[#7A756C] dark:text-[#A39E93]" />
                  )}
                  <span>{allFilteredSelected ? 'Deselect All' : 'Select All'}</span>
                </button>
              )}

              <div className="relative shrink-0">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#7A756C] dark:text-[#A39E93] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as LibrarySortOption)}
                  aria-label="Auto-organize drawings by"
                  title="Auto-organize drawings"
                  className="h-9 pl-8 pr-7 text-xs font-medium bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] focus:outline-none focus:border-[#2563EB] cursor-pointer"
                >
                  <option value="date-desc">Date Created (Newest)</option>
                  <option value="date-asc">Date Created (Oldest)</option>
                  <option value="size-desc">File Size (Largest)</option>
                  <option value="size-asc">File Size (Smallest)</option>
                  <option value="alpha-asc">Alphabetical (A–Z)</option>
                  <option value="alpha-desc">Alphabetical (Z–A)</option>
                </select>
              </div>

              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#7A756C] dark:text-[#A39E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    activeFolder
                      ? `Search in "${activeFolder.name}"...`
                      : activeFolderId === 'unfiled'
                      ? 'Search unfiled projects...'
                      : 'Search projects and folders...'
                  }
                  aria-label={
                    activeFolder
                      ? `Search projects in ${activeFolder.name}`
                      : 'Search projects and folders'
                  }
                  className={`w-full h-9 pl-8 text-xs bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] placeholder:text-[#8C877C] dark:placeholder:text-[#78736A] focus:outline-none focus:border-[#2563EB] ${
                    query ? 'pr-8' : 'pr-3'
                  }`}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    title="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-[#7A756C] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {activeFolderId !== null ? (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveFolderId(null)}
                  onDragOver={(e) => {
                    if (draggedDrawingIds && activeFolder) {
                      e.preventDefault();
                      setDragOverTarget('root-unfile');
                    }
                  }}
                  onDragLeave={() =>
                    setDragOverTarget((prev) => (prev === 'root-unfile' ? null : prev))
                  }
                  onDrop={(e) => {
                    if (activeFolder) {
                      handleDropOnFolder(e, undefined);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    dragOverTarget === 'root-unfile'
                      ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#1E40AF] dark:text-[#93C5FD] ring-2 ring-[#2563EB]/20'
                      : activeFolder &&
                        transferHighlight?.kind === 'move' &&
                        transferHighlight.folderId === 'unfiled'
                      ? 'animate-library-folder-drop border-[#10B981] bg-[#ECFDF5] dark:bg-emerald-950/40 text-[#047857] dark:text-emerald-300'
                      : 'border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA]'
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All Folders</span>
                </button>
                <span aria-hidden="true" className="text-[#C7C0B2] dark:text-[#4A473E]">
                  /
                </span>
                <div className="flex items-center gap-2 min-w-0">
                  <FolderOpen className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                  <h2 className="font-display text-sm font-bold text-[#1A1916] dark:text-[#F4F1EA] truncate">
                    {activeFolder ? activeFolder.name : 'Unfiled Drawings'}
                  </h2>
                  <span className="text-xs text-[#5C5952] dark:text-[#A39E93] font-mono-tabular shrink-0">
                    ({filtered.length})
                  </span>
                </div>
              </div>

              {activeFolder && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingFolder(activeFolder);
                      setRenameFolderInput(activeFolder.name);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#FAF8F3] dark:hover:bg-[#32302A] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingFolder(activeFolder)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-red-50 dark:hover:bg-red-950/40 hover:border-red-200 dark:hover:border-red-900/60 text-xs font-medium text-[#DC2626] dark:text-red-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete Folder</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            visibleFolders.length > 0 && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#5C5952] dark:text-[#A39E93]">
                    Folders ({visibleFolders.length})
                  </span>
                  {draggedDrawingIds && (
                    <span className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
                      Drop onto a folder to move {draggedDrawingIds.length}{' '}
                      {draggedDrawingIds.length === 1 ? 'drawing' : 'drawings'}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {visibleFolders.map((folder) => {
                    const count = folderCounts.counts.get(folder.id) || 0;
                    const isDropHot = dragOverTarget === folder.id;
                    const isTransferTarget =
                      transferHighlight?.kind === 'move' &&
                      transferHighlight.folderId === folder.id;
                    return (
                      <div
                        key={folder.id}
                        onDragOver={(e) => {
                          if (draggedDrawingIds) {
                            e.preventDefault();
                            setDragOverTarget(folder.id);
                          }
                        }}
                        onDragLeave={() =>
                          setDragOverTarget((prev) => (prev === folder.id ? null : prev))
                        }
                        onDrop={(e) => handleDropOnFolder(e, folder.id)}
                        className={`group relative rounded-xl border bg-white dark:bg-[#1E1D19] px-3.5 py-3 flex items-center justify-between gap-2.5 transition-all duration-200 ${
                          isDropHot
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 ring-2 ring-[#2563EB]/20 scale-[1.015]'
                            : isTransferTarget
                            ? 'animate-library-folder-drop border-[#10B981] bg-[#ECFDF5] dark:bg-emerald-950/40 ring-2 ring-[#10B981]/25'
                            : 'border-[#DED8CC] dark:border-[#32302A] hover:border-[#ABA393] dark:hover:border-[#4A473E]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveFolderId(folder.id)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB] rounded-md"
                        >
                          <div
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                              isDropHot
                                ? 'bg-[#2563EB] border-[#2563EB] text-white'
                                : isTransferTarget
                                ? 'bg-[#10B981] border-[#10B981] text-white'
                                : 'bg-[#FAF8F3] dark:bg-[#262520] border-[#E2DDD3] dark:border-[#32302A] text-[#2563EB] dark:text-[#60A5FA] group-hover:bg-[#EFF6FF] dark:group-hover:bg-[#1E3A8A]/40'
                            }`}
                          >
                            {isDropHot || isTransferTarget ? (
                              <FolderOpen className="w-4 h-4" />
                            ) : (
                              <Folder className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] truncate">
                              {folder.name}
                            </p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <p className="text-[11px] text-[#5C5952] dark:text-[#A39E93] font-mono-tabular">
                                {count} {count === 1 ? 'drawing' : 'drawings'}
                              </p>
                              {isTransferTarget && transferHighlight && (
                                <span className="animate-library-badge-pop inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#10B981] text-white text-[10px] font-semibold font-mono-tabular">
                                  <Check className="w-2.5 h-2.5" />
                                  +{transferHighlight.count}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingFolder(folder);
                              setRenameFolderInput(folder.name);
                            }}
                            title={`Rename ${folder.name}`}
                            aria-label={`Rename ${folder.name}`}
                            className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeletingFolder(folder);
                            }}
                            title={`Delete ${folder.name}`}
                            aria-label={`Delete ${folder.name}`}
                            className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#DC2626] dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          )}

          {selectedProjects.length > 0 && (
            <div
              role="region"
              aria-label="Bulk selection actions"
              className="bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 text-xs">
                <span className="font-semibold text-[#1A1916] dark:text-[#F4F1EA] font-mono-tabular">
                  {selectedProjects.length} {selectedProjects.length === 1 ? 'drawing' : 'drawings'} selected
                </span>
                <span aria-hidden="true" className="text-[#C7C0B2] dark:text-[#4A473E]">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="font-medium text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Clear selection
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onOpenBatchExport && (
                  <button
                    type="button"
                    onClick={() => onOpenBatchExport(selectedProjects.map((p) => p.id))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1A1916] dark:bg-[#32302A] hover:bg-[#2F2D28] dark:hover:bg-[#3F3D36] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>Batch Export ({selectedProjects.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadSelectedZip}
                  disabled={isDownloadingZip}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 disabled:pointer-events-none text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isDownloadingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isDownloadingZip ? 'Preparing ZIP...' : 'Download ZIP'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBoardTargetIds(selectedProjects.map((p) => p.id))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#FAF8F3] dark:hover:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Presentation className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Drawing Board</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInlineNewFolderName('');
                    setMoveTargetIds(selectedProjects.map((p) => p.id));
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:bg-[#FAF8F3] dark:hover:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderInput className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Move to Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkRenameDialog(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1A1916] dark:bg-[#32302A] hover:bg-[#2F2D28] dark:hover:bg-[#3F3D36] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Bulk Rename</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkDeleteDialog(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected</span>
                </button>
              </div>
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl p-12 text-center flex flex-col items-center gap-3">
              <p className="text-sm font-medium text-[#1A1916] dark:text-[#F4F1EA]">
                {projects.length === 0
                  ? 'Your drawing library is empty'
                  : query.trim()
                  ? activeFolder
                    ? `No projects in "${activeFolder.name}" match "${query.trim()}"`
                    : activeFolderId === 'unfiled'
                    ? `No unfiled projects match "${query.trim()}"`
                    : visibleFolders.length > 0
                    ? `No project titles match "${query.trim()}"`
                    : `No projects or folders match "${query.trim()}"`
                  : activeFolder
                  ? `No drawings in "${activeFolder.name}" yet`
                  : activeFolderId === 'unfiled'
                  ? 'All drawings are organized into folders'
                  : filter === 'uploads'
                  ? 'No uploaded illustrations yet'
                  : 'No drawings match this filter'}
              </p>
              <p className="text-xs text-[#5C5952] dark:text-[#A39E93] max-w-sm">
                {projects.length === 0
                  ? 'Upload an illustration above to create a whiteboard animation, or restore the built-in studio examples.'
                  : query.trim()
                  ? activeFolder
                    ? `Only projects inside "${activeFolder.name}" are searched here. Clear the search or return to All Folders.`
                    : visibleFolders.length > 0
                    ? 'Matching folders are shown above. Try a different term or clear your search.'
                    : 'Try a different search term or clear your search to view your library.'
                  : activeFolder
                  ? 'Upload an illustration above to add it directly here, or return to All Folders and move drawings into this folder.'
                  : activeFolderId === 'unfiled'
                  ? 'Switch back to All Folders to browse your organized drawings.'
                  : 'Upload an illustration above or switch to Studio Examples to test stroke-by-stroke animation right away.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                {query.trim() && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear Search</span>
                  </button>
                )}
                {activeFolderId !== null && (
                  <button
                    type="button"
                    onClick={() => setActiveFolderId(null)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to All Folders</span>
                  </button>
                )}
                {projects.length === 0 && onRestoreSamples && (
                  <button
                    type="button"
                    onClick={onRestoreSamples}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore Studio Examples</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filtered.map((project) => {
                const hasColor =
                  project.settings.style !== 'pencil' &&
                  project.settings.style !== 'line-art' &&
                  project.settings.style !== 'blueprint' &&
                  project.settings.style !== 'charcoal';
                const totalDuration = hasColor
                  ? project.settings.lineDuration +
                    project.settings.hold +
                    project.settings.colorDuration
                  : project.settings.lineDuration;
                const isActive = project.id === activeProjectId;
                const isChecked = selectedIdSet.has(project.id);
                const selectionOrder = isChecked ? selectedIds.indexOf(project.id) + 1 : null;
                const projectFolder = project.folderId ? folderMap.get(project.folderId) : undefined;
                const isDragged = draggedDrawingIds?.includes(project.id) ?? false;
                const isTransferred = transferHighlightSet.has(project.id);
                const boardDisplay = getDrawingBoardDisplay(project.playback.surface);

                return (
                  <article
                    key={project.id}
                    draggable
                    onDragStart={(e) => handleDrawingDragStart(e, project.id)}
                    onDragEnd={handleDrawingDragEnd}
                    className={`group bg-white dark:bg-[#1E1D19] border rounded-xl overflow-hidden flex flex-col transition-all duration-200 ${
                      isDragged ? 'opacity-55 scale-[0.985]' : ''
                    } ${
                      isTransferred
                        ? 'animate-library-card-transfer border-[#10B981] ring-2 ring-[#10B981]/25'
                        : isChecked
                        ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                        : isActive
                        ? 'border-[#2563EB]'
                        : 'border-[#DED8CC] dark:border-[#32302A] hover:border-[#ABA393] dark:hover:border-[#4A473E]'
                    }`}
                  >
                    <div className="relative aspect-video w-full bg-[#FAF8F3] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onSelectProject(project.id)}
                        className="w-full h-full block cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                      >
                        <img
                          src={project.imageUrl}
                          alt={project.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Open in Studio
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelectProject(project.id);
                        }}
                        aria-label={
                          isChecked
                            ? `Deselect ${project.title}`
                            : `Select ${project.title} for bulk actions`
                        }
                        className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 h-7 px-2 rounded-md border text-[11px] font-semibold font-mono-tabular transition-colors cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                          isChecked
                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                            : 'bg-white/95 dark:bg-[#1E1D19]/90 border-[#DED8CC] dark:border-[#32302A] text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:border-[#ABA393]'
                        }`}
                      >
                        {isChecked ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>#{selectionOrder}</span>
                          </>
                        ) : (
                          <Square className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {projectFolder && activeFolderId === null && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveFolderId(projectFolder.id);
                          }}
                          title={`Open folder "${projectFolder.name}"`}
                          className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 h-6 max-w-[140px] px-2 rounded-md bg-white/95 dark:bg-[#1E1D19]/90 border border-[#DED8CC] dark:border-[#32302A] text-[11px] font-medium text-[#1A1916] dark:text-[#F4F1EA] hover:border-[#2563EB] hover:text-[#2563EB] dark:hover:text-[#60A5FA] shadow-xs cursor-pointer"
                        >
                          <Folder className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                          <span className="truncate">{projectFolder.name}</span>
                        </button>
                      )}

                      {isTransferred && transferHighlight && (
                        <span className="animate-library-badge-pop absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#10B981] text-white text-[11px] font-semibold shadow-sm pointer-events-none">
                          <Check className="w-3 h-3" />
                          <span>
                            {transferHighlight.kind === 'board' ? boardDisplay.label : 'Moved'}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="p-4 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onSelectProject(project.id)}
                            className="text-sm font-semibold text-[#1A1916] dark:text-[#F4F1EA] hover:text-[#2563EB] dark:hover:text-[#60A5FA] truncate block text-left w-full cursor-pointer"
                          >
                            {project.title}
                          </button>
                          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#5C5952] dark:text-[#A39E93] font-mono-tabular">
                            <span>
                              {project.sourceWidth} × {project.sourceHeight}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatBytes(getProjectFileSize(project))}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatCompactDuration(totalDuration)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans">
                              {formatRelativeTime(getProjectCreatedAt(project))}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setInlineNewFolderName('');
                              setMoveTargetIds([project.id]);
                            }}
                            title="Move to folder"
                            aria-label={`Move ${project.title} to folder`}
                            className="p-2 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:bg-[#EFF6FF] dark:hover:bg-[#1E3A8A]/40 transition-colors cursor-pointer"
                          >
                            <FolderInput className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateProject(project.id)}
                            title="Duplicate drawing"
                            aria-label={`Duplicate ${project.title}`}
                            className="p-2 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] transition-colors cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {!project.isSample && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedIds((prev) => prev.filter((id) => id !== project.id));
                                onDeleteProject(project.id);
                              }}
                              title="Delete drawing"
                              aria-label={`Delete ${project.title}`}
                              className="p-2 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#DC2626] dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#F0ECE3] dark:border-[#2C2A24] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setBoardTargetIds([project.id])}
                          title={`Change drawing board (${boardDisplay.label})`}
                          aria-label={`Change drawing board for ${project.title}, currently ${boardDisplay.label}`}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:border-[#2563EB] hover:bg-[#EFF6FF] dark:hover:bg-[#1E3A8A]/40 text-[11px] font-medium text-[#1A1916] dark:text-[#F4F1EA] transition-colors cursor-pointer"
                        >
                          <span
                            aria-hidden="true"
                            className={`w-3 h-3 rounded-xs border shrink-0 ${boardDisplay.swatchClass}`}
                          />
                          <span>{boardDisplay.label}</span>
                        </button>
                        <span className="text-[11px] text-[#7A756C] dark:text-[#78736A]">Drawing board</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {showBulkRenameDialog && selectedProjects.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-rename-title"
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleApplyBulkRename}
            className="w-full max-w-xl max-h-[90vh] bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl shadow-lg overflow-hidden flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-center justify-between gap-3">
              <div>
                <h2
                  id="bulk-rename-title"
                  className="font-display text-base font-bold text-[#1A1916] dark:text-[#F4F1EA]"
                >
                  Bulk Rename Drawings
                </h2>
                <p className="text-xs text-[#5C5952] dark:text-[#A39E93] mt-0.5 font-mono-tabular">
                  {selectedProjects.length}{' '}
                  {selectedProjects.length === 1 ? 'project selected' : 'projects selected'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkRenameDialog(false)}
                aria-label="Close bulk rename dialog"
                className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Naming Pattern</span>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#EAE6DC] dark:bg-[#262520] rounded-lg">
                  {(
                    [
                      { id: 'replace-sequence', label: 'Prefix + Sequence' },
                      { id: 'prefix', label: 'Add Prefix' },
                      { id: 'append-sequence', label: 'Title + Sequence' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setRenameConfig((prev) => ({ ...prev, pattern: opt.id }))
                      }
                      className={`py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        renameConfig.pattern === opt.id
                          ? 'bg-white dark:bg-[#32302A] text-[#1A1916] dark:text-[#F4F1EA] shadow-xs'
                          : 'text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="bulk-rename-prefix"
                    className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    {renameConfig.pattern === 'replace-sequence'
                      ? 'Prefix / Base Name'
                      : 'Prefix (optional)'}
                  </label>
                  <input
                    id="bulk-rename-prefix"
                    type="text"
                    value={renameConfig.prefix}
                    onChange={(e) =>
                      setRenameConfig((prev) => ({ ...prev, prefix: e.target.value }))
                    }
                    placeholder={
                      renameConfig.pattern === 'replace-sequence'
                        ? 'e.g. Scene (leave blank for numbers only)'
                        : 'e.g. Chapter 1'
                    }
                    className="h-9 px-3 text-xs bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] placeholder:text-[#8C877C] dark:placeholder:text-[#78736A] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Separator</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { value: ' ', label: 'Space' },
                        { value: ' - ', label: 'Hyphen' },
                        { value: '_', label: 'Underscore' },
                        { value: '', label: 'None' },
                      ] as const
                    ).map((sep) => (
                      <button
                        key={sep.label}
                        type="button"
                        onClick={() =>
                          setRenameConfig((prev) => ({ ...prev, separator: sep.value }))
                        }
                        className={`h-9 px-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          renameConfig.separator === sep.value
                            ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#1E40AF] dark:text-[#93C5FD]'
                            : 'border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] text-[#1A1916] dark:text-[#F4F1EA]'
                        }`}
                      >
                        {sep.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {renameConfig.pattern === 'prefix' && (
                <label className="flex items-center justify-between p-3 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] cursor-pointer">
                  <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                    Also append numerical sequence
                  </span>
                  <input
                    type="checkbox"
                    checked={renameConfig.includeSequenceWithPrefix}
                    onChange={(e) =>
                      setRenameConfig((prev) => ({
                        ...prev,
                        includeSequenceWithPrefix: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                  />
                </label>
              )}

              {showSequenceControls && (
                <div className="grid grid-cols-3 gap-3 p-3.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520]">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="bulk-rename-start"
                      className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]"
                    >
                      Start Number
                    </label>
                    <input
                      id="bulk-rename-start"
                      type="number"
                      min={0}
                      max={9999}
                      value={renameConfig.startNumber}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        setRenameConfig((prev) => ({
                          ...prev,
                          startNumber: Number.isNaN(parsed) ? 0 : Math.max(0, parsed),
                        }));
                      }}
                      className="h-9 px-3 text-xs font-mono-tabular bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="bulk-rename-step"
                      className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]"
                    >
                      Increment
                    </label>
                    <input
                      id="bulk-rename-step"
                      type="number"
                      min={1}
                      max={100}
                      value={renameConfig.step}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        setRenameConfig((prev) => ({
                          ...prev,
                          step: Number.isNaN(parsed) ? 1 : Math.max(1, parsed),
                        }));
                      }}
                      className="h-9 px-3 text-xs font-mono-tabular bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">Zero Padding</span>
                    <div className="grid grid-cols-3 gap-1">
                      {([1, 2, 3] as const).map((digits) => (
                        <button
                          key={digits}
                          type="button"
                          onClick={() =>
                            setRenameConfig((prev) => ({ ...prev, padDigits: digits }))
                          }
                          className={`h-9 rounded-lg border text-xs font-mono-tabular font-medium transition-colors cursor-pointer ${
                            renameConfig.padDigits === digits
                              ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#1E40AF] dark:text-[#93C5FD]'
                              : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#1E1D19] text-[#1A1916] dark:text-[#F4F1EA]'
                          }`}
                        >
                          {digits === 1 ? '1' : digits === 2 ? '01' : '001'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                    Preview Changes
                  </span>
                  <span className="text-xs text-[#5C5952] dark:text-[#A39E93] font-mono-tabular">
                    {changedCount} of {renamePreview.length} will update
                  </span>
                </div>

                <div className="border border-[#DED8CC] dark:border-[#32302A] rounded-lg divide-y divide-[#EAE6DC] dark:divide-[#2C2A24] max-h-56 overflow-y-auto bg-white dark:bg-[#181713]">
                  {renamePreview.map((item, idx) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="w-5 text-[11px] font-mono-tabular text-[#7A756C] dark:text-[#78736A] shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="text-[#5C5952] dark:text-[#A39E93] truncate max-w-[38%]">
                          {item.oldTitle}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#8C877C] dark:text-[#78736A] shrink-0" />
                        <span
                          className={`truncate flex-1 font-medium ${
                            item.changed ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#5C5952] dark:text-[#A39E93]'
                          }`}
                        >
                          {item.newTitle || '(empty)'}
                        </span>
                      </div>

                      {renamePreview.length > 1 && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveSelectedOrder(idx, -1)}
                            disabled={idx === 0}
                            aria-label={`Move ${item.oldTitle} up`}
                            className="p-1 rounded text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveSelectedOrder(idx, 1)}
                            disabled={idx === renamePreview.length - 1}
                            aria-label={`Move ${item.oldTitle} down`}
                            className="p-1 rounded text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#EAE6DC] dark:border-[#2C2A24] bg-[#FAF8F3] dark:bg-[#181713] flex items-center justify-between gap-3">
              <span className="text-[11px] text-[#5C5952] dark:text-[#A39E93]">
                {changedCount === 0
                  ? 'Enter a prefix or sequence to update titles.'
                  : 'Order arrows adjust numbering sequence.'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowBulkRenameDialog(false)}
                  className="px-4 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={changedCount === 0 || hasEmptyOutput}
                  className="px-4 py-2 rounded-lg bg-[#1A1916] dark:bg-[#2563EB] hover:bg-[#2F2D28] dark:hover:bg-[#1D4ED8] disabled:opacity-45 disabled:pointer-events-none text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  Apply Rename ({changedCount})
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {showBulkDeleteDialog && selectedProjects.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-delete-title"
          aria-describedby="bulk-delete-description"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowBulkDeleteDialog(false);
            }
          }}
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md max-h-[90vh] bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl shadow-lg overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle className="w-4 h-4 text-[#DC2626] dark:text-red-400" />
                </div>
                <div>
                  <h2
                    id="bulk-delete-title"
                    className="font-display text-base font-bold text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    Delete {selectedProjects.length}{' '}
                    {selectedProjects.length === 1 ? 'Drawing' : 'Drawings'}?
                  </h2>
                  <p id="bulk-delete-description" className="text-xs text-[#5C5952] dark:text-[#A39E93] mt-1 leading-relaxed">
                    This action permanently removes the selected{' '}
                    {selectedProjects.length === 1 ? 'project' : 'projects'} from your library and cannot be undone.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkDeleteDialog(false)}
                aria-label="Close delete confirmation dialog"
                className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-3">
              <div className="border border-[#DED8CC] dark:border-[#32302A] rounded-lg divide-y divide-[#EAE6DC] dark:divide-[#2C2A24] max-h-56 overflow-y-auto bg-[#FAF8F3] dark:bg-[#181713]">
                {selectedProjects.map((project) => (
                  <div
                    key={project.id}
                    className="px-3 py-2 flex items-center gap-3 text-xs"
                  >
                    <img
                      src={project.imageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-10 h-7 rounded object-cover border border-[#DED8CC] dark:border-[#32302A] bg-white shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-[#1A1916] dark:text-[#F4F1EA] truncate">
                        {project.title}
                      </p>
                      <p className="text-[11px] text-[#5C5952] dark:text-[#A39E93] font-mono-tabular">
                        {project.sourceWidth} × {project.sourceHeight} ·{' '}
                        {formatBytes(getProjectFileSize(project))}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {selectedIdSet.has(activeProjectId) && (
                <p className="text-xs text-[#B91C1C] dark:text-red-400 leading-relaxed">
                  Includes your currently open Studio drawing. Another project will be loaded automatically.
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#EAE6DC] dark:border-[#2C2A24] bg-[#FAF8F3] dark:bg-[#181713] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkDeleteDialog(false)}
                className="px-4 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Permanently ({selectedProjects.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showNewFolderDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-folder-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowNewFolderDialog(false);
            }
          }}
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCreateFolderSubmit}
            className="w-full max-w-md bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl shadow-lg overflow-hidden flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 border border-[#BFDBFE] dark:border-[#1D4ED8]/50 flex items-center justify-center shrink-0">
                  <FolderPlus className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                </div>
                <h2
                  id="new-folder-title"
                  className="font-display text-base font-bold text-[#1A1916] dark:text-[#F4F1EA]"
                >
                  Create New Folder
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowNewFolderDialog(false)}
                aria-label="Close new folder dialog"
                className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-2">
              <label htmlFor="new-folder-name" className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                Folder Name
              </label>
              <input
                id="new-folder-name"
                type="text"
                autoFocus
                maxLength={60}
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="e.g. Lesson Scenes, Client Pitch, Storyboard..."
                className="h-10 px-3 text-sm bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] placeholder:text-[#8C877C] dark:placeholder:text-[#78736A] focus:outline-none focus:border-[#2563EB]"
              />
              <p className="text-[11px] text-[#5C5952] dark:text-[#A39E93]">
                Organize drawings into folders to keep multi-scene projects tidy.
              </p>
            </div>

            <div className="px-5 py-3.5 border-t border-[#EAE6DC] dark:border-[#2C2A24] bg-[#FAF8F3] dark:bg-[#181713] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewFolderDialog(false)}
                className="px-4 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newFolderName.trim()}
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 disabled:pointer-events-none text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                Create Folder
              </button>
            </div>
          </form>
        </div>
      )}

      {renamingFolder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-folder-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setRenamingFolder(null);
            }
          }}
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleRenameFolderSubmit}
            className="w-full max-w-md bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl shadow-lg overflow-hidden flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-center justify-between gap-3">
              <h2
                id="rename-folder-title"
                className="font-display text-base font-bold text-[#1A1916] dark:text-[#F4F1EA]"
              >
                Rename Folder
              </h2>
              <button
                type="button"
                onClick={() => setRenamingFolder(null)}
                aria-label="Close rename folder dialog"
                className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-2">
              <label htmlFor="rename-folder-input" className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                Folder Name
              </label>
              <input
                id="rename-folder-input"
                type="text"
                autoFocus
                maxLength={60}
                value={renameFolderInput}
                onChange={(e) => setRenameFolderInput(e.target.value)}
                className="h-10 px-3 text-sm bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div className="px-5 py-3.5 border-t border-[#EAE6DC] dark:border-[#2C2A24] bg-[#FAF8F3] dark:bg-[#181713] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingFolder(null)}
                className="px-4 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  !renameFolderInput.trim() ||
                  renameFolderInput.trim() === renamingFolder.name
                }
                className="px-4 py-2 rounded-lg bg-[#1A1916] dark:bg-[#2563EB] hover:bg-[#2F2D28] dark:hover:bg-[#1D4ED8] disabled:opacity-45 disabled:pointer-events-none text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {deletingFolder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-folder-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setDeletingFolder(null);
            }
          }}
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl shadow-lg overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle className="w-4 h-4 text-[#DC2626] dark:text-red-400" />
                </div>
                <div>
                  <h2
                    id="delete-folder-title"
                    className="font-display text-base font-bold text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    Delete "{deletingFolder.name}"?
                  </h2>
                  <p className="text-xs text-[#5C5952] dark:text-[#A39E93] mt-1 leading-relaxed">
                    {(folderCounts.counts.get(deletingFolder.id) || 0) > 0
                      ? `This removes the folder only. The ${folderCounts.counts.get(deletingFolder.id)} ${
                          folderCounts.counts.get(deletingFolder.id) === 1 ? 'drawing' : 'drawings'
                        } inside will stay safe in Unfiled.`
                      : 'This empty folder will be permanently removed.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeletingFolder(null)}
                aria-label="Close delete folder confirmation"
                className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3.5 border-t border-[#EAE6DC] dark:border-[#2C2A24] bg-[#FAF8F3] dark:bg-[#181713] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingFolder(null)}
                className="px-4 py-2 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] text-xs font-medium text-[#1A1916] dark:text-[#F4F1EA] hover:bg-[#F2EFE8] dark:hover:bg-[#32302A] cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteFolder}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Folder</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {moveTargetIds && moveTargetIds.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="move-folder-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMoveTargetIds(null);
            }
          }}
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md max-h-[90vh] bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl shadow-lg overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-center justify-between gap-3">
              <div>
                <h2
                  id="move-folder-title"
                  className="font-display text-base font-bold text-[#1A1916] dark:text-[#F4F1EA]"
                >
                  Move to Folder
                </h2>
                <p className="text-xs text-[#5C5952] dark:text-[#A39E93] mt-0.5 truncate max-w-[300px]">
                  {movePreviewProjects.length === 1
                    ? movePreviewProjects[0].title
                    : `${movePreviewProjects.length} drawings selected`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoveTargetIds(null)}
                aria-label="Close move to folder dialog"
                className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-4">
              <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => handleMoveToFolder(undefined)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[#DED8CC] dark:border-[#32302A] bg-[#FAF8F3] dark:bg-[#262520] hover:border-[#2563EB] hover:bg-[#EFF6FF] dark:hover:bg-[#1E3A8A]/40 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FolderOpen className="w-4 h-4 text-[#5C5952] dark:text-[#A39E93] shrink-0" />
                    <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">
                      Unfiled (No Folder)
                    </span>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-[#5C5952] dark:text-[#A39E93]">
                    {folderCounts.unfiledCount}
                  </span>
                </button>

                {folders.map((folder) => {
                  const count = folderCounts.counts.get(folder.id) || 0;
                  const alreadyHere =
                    movePreviewProjects.length === 1 &&
                    movePreviewProjects[0].folderId === folder.id;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => handleMoveToFolder(folder.id)}
                      className={`w-full px-3 py-2.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        alreadyHere
                          ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40'
                          : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:border-[#2563EB] hover:bg-[#EFF6FF] dark:hover:bg-[#1E3A8A]/40'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Folder className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                        <span className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA] truncate">
                          {folder.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-[#5C5952] dark:text-[#A39E93] shrink-0">
                        {alreadyHere ? 'Current' : count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={handleCreateAndMove}
                className="pt-3 border-t border-[#EAE6DC] dark:border-[#2C2A24] flex flex-col gap-2"
              >
                <label
                  htmlFor="inline-new-folder"
                  className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]"
                >
                  Or create a new folder
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="inline-new-folder"
                    type="text"
                    maxLength={60}
                    value={inlineNewFolderName}
                    onChange={(e) => setInlineNewFolderName(e.target.value)}
                    placeholder="New folder name..."
                    className="flex-1 h-9 px-3 text-xs bg-white dark:bg-[#262520] border border-[#DED8CC] dark:border-[#32302A] rounded-lg text-[#1A1916] dark:text-[#F4F1EA] placeholder:text-[#8C877C] dark:placeholder:text-[#78736A] focus:outline-none focus:border-[#2563EB]"
                  />
                  <button
                    type="submit"
                    disabled={!inlineNewFolderName.trim()}
                    className="h-9 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 disabled:pointer-events-none text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    Create & Move
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {boardTargetIds && boardTargetIds.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawing-board-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setBoardTargetIds(null);
            }
          }}
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg max-h-[90vh] bg-white dark:bg-[#1E1D19] border border-[#DED8CC] dark:border-[#32302A] rounded-xl shadow-lg overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#EAE6DC] dark:border-[#2C2A24] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 border border-[#BFDBFE] dark:border-[#1D4ED8]/50 flex items-center justify-center shrink-0">
                  <Presentation className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="drawing-board-title"
                    className="font-display text-base font-bold text-[#1A1916] dark:text-[#F4F1EA]"
                  >
                    Select Drawing Board
                  </h2>
                  <p className="text-xs text-[#5C5952] dark:text-[#A39E93] mt-0.5 truncate max-w-[320px]">
                    {boardPreviewProjects.length === 1
                      ? boardPreviewProjects[0].title
                      : `${boardPreviewProjects.length} drawings selected`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBoardTargetIds(null)}
                aria-label="Close drawing board dialog"
                className="p-1.5 rounded-md text-[#5C5952] dark:text-[#A39E93] hover:text-[#1A1916] dark:hover:text-[#F4F1EA] hover:bg-[#F6F4EF] dark:hover:bg-[#262520] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DRAWING_BOARD_OPTIONS.map((board) => {
                const isCurrent =
                  boardPreviewProjects.length > 0 &&
                  boardPreviewProjects.every((p) => p.playback.surface === board.id);
                return (
                  <button
                    key={board.id}
                    type="button"
                    onClick={() => handleApplyDrawingBoard(board.id)}
                    className={`group rounded-xl border p-3 text-left transition-all cursor-pointer flex flex-col gap-2.5 ${
                      isCurrent
                        ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 ring-2 ring-[#2563EB]/20'
                        : 'border-[#DED8CC] dark:border-[#32302A] bg-white dark:bg-[#262520] hover:border-[#2563EB] hover:bg-[#FAF8F3] dark:hover:bg-[#32302A]'
                    }`}
                  >
                    <div
                      className={`relative aspect-[16/9] w-full rounded-lg border border-[#DED8CC] dark:border-[#32302A] overflow-hidden flex items-center justify-center ${board.previewBgClass}`}
                    >
                      <svg
                        viewBox="0 0 120 64"
                        fill="none"
                        aria-hidden="true"
                        className={`w-24 h-12 ${board.strokeClass} opacity-80`}
                      >
                        <path
                          d="M16 44C26 24 38 18 52 34C64 47 78 20 104 22"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                        <circle
                          cx="34"
                          cy="24"
                          r="7"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                        <path
                          d="M74 44H102"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeDasharray="4 4"
                        />
                      </svg>
                      {isCurrent && (
                        <span className="absolute top-2 right-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2563EB] text-white text-[10px] font-semibold">
                          <Check className="w-2.5 h-2.5" />
                          Current
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#1A1916] dark:text-[#F4F1EA]">{board.label}</p>
                      <p className="text-[11px] text-[#5C5952] dark:text-[#A39E93] mt-0.5">{board.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
