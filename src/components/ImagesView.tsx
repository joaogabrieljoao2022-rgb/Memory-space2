import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Code2,
  Download,
  FileCode2,
  Image as ImageIcon,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { GalleryItem, ImageGenerationMode, Project } from '../types/spaceMemory';

interface ImagesViewProps {
  projects: Project[];
  activeProject: Project;
  gallery: GalleryItem[];
  highlightedId: string | null;
  isGenerating: boolean;
  progressText: string;
  errorState: { message: string; details: string[]; prompt: string; mode: ImageGenerationMode } | null;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onImportFiles: (files: File[]) => void;
  onGenerate: (prompt: string, mode: ImageGenerationMode, referenceDataUrl?: string) => void;
  onCancelGenerate?: () => void;
  onEditItem: (item: GalleryItem) => void;
  onVectorizeItem: (item: GalleryItem) => void;
  onDeleteItem: (id: string) => void;
  onClearError: () => void;
  onUpdateFeedback?: (id: string, feedback: 'ok' | 'nok') => void;
  onTogglePin?: (id: string) => void;
}

export const ImagesView: React.FC<ImagesViewProps> = ({
  projects,
  activeProject,
  gallery,
  highlightedId,
  isGenerating,
  progressText,
  errorState,
  onSelectProject,
  onCreateProject,
  onRenameProject,
  onImportFiles,
  onGenerate,
  onCancelGenerate,
  onEditItem,
  onVectorizeItem,
  onDeleteItem,
  onClearError,
  onUpdateFeedback,
  onTogglePin,
}) => {
  const [mode, setMode] = useState<ImageGenerationMode>('real');
  const [prompt, setPrompt] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [referenceImage, setReferenceImage] = useState<{ name: string; dataUrl: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const projectFiltered = showAllProjects
    ? gallery
    : gallery.filter((g) => (g.projectId || 'geral') === activeProject.id);

  const filtered = searchQuery.trim()
    ? projectFiltered.filter((g) => g.prompt.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : projectFiltered;

  const ordered = highlightedId
    ? [
        ...filtered.filter((i) => i.id === highlightedId),
        ...filtered.filter((i) => i.id !== highlightedId),
      ]
    : filtered;

  const handleAttachRef = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
    setReferenceImage({ name: file.name, dataUrl });
    e.target.value = '';
  };

  const handleImportChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      onImportFiles(files);
    }
    e.target.value = '';
  };

  const handleExportItem = (item: GalleryItem) => {
    if (item.svgCode) {
      const blob = new Blob([item.svgCode], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `space-memory-${item.id}.svg`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const a = document.createElement('a');
    a.href = item.imageUrl;
    a.download = `space-memory-${item.id}.png`;
    a.click();
  };

  const handleSubmit = () => {
    const trimmed = prompt.trim();
    if (!trimmed || isGenerating) return;
    onGenerate(trimmed, mode, referenceImage?.dataUrl);
    setPrompt('');
    setReferenceImage(null);
  };

  return (
    <div className="flex flex-col h-full w-full max-w-5xl mx-auto">
      {/* Barra de projetos estilo Google Flow */}
      <div className="px-3 pt-2 pb-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-white/6">
        {projects.map((proj) => {
          const active = !showAllProjects && proj.id === activeProject.id;
          return (
            <button
              key={proj.id}
              type="button"
              onClick={() => {
                setShowAllProjects(false);
                onSelectProject(proj.id);
              }}
              className={`min-h-[36px] px-3 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-sky-400 text-zinc-950 font-semibold'
                  : 'bg-[#0f1613] text-zinc-300 border border-white/8 hover:bg-white/8'
              }`}
            >
              {proj.name}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowAllProjects((v) => !v)}
          className={`min-h-[36px] px-3 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            showAllProjects
              ? 'bg-emerald-500 text-zinc-950 font-semibold'
              : 'bg-white/5 text-zinc-400 border border-white/8 hover:text-zinc-200'
          }`}
        >
          Todos
        </button>

        <button
          type="button"
          onClick={() => {
            setRenameOpen((v) => !v);
            setRenameText(activeProject.name);
            setNewProjOpen(false);
          }}
          aria-label="Renomear projeto"
          title="Renomear projeto atual"
          className="min-h-[36px] min-w-[36px] rounded-full bg-sky-500/10 border border-sky-400/20 text-sky-300 flex items-center justify-center shrink-0"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            setNewProjOpen((v) => !v);
            setRenameOpen(false);
          }}
          className="min-h-[36px] px-3 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo
        </button>
      </div>

      {renameOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!renameText.trim()) return;
            onRenameProject(activeProject.id, renameText.trim());
            setRenameOpen(false);
          }}
          className="px-3 py-2 flex items-center gap-2 border-b border-white/6 bg-[#0a0f0d]"
        >
          <input
            type="text"
            value={renameText}
            onChange={(e) => setRenameText(e.target.value)}
            placeholder="Novo nome do projeto…"
            autoFocus
            className="flex-1 min-h-[38px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            className="min-h-[38px] px-3.5 rounded-xl bg-sky-400 text-zinc-950 text-xs font-semibold"
          >
            Renomear
          </button>
        </form>
      )}

      {newProjOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newProjName.trim()) return;
            onCreateProject(newProjName.trim());
            setShowAllProjects(false);
            setNewProjName('');
            setNewProjOpen(false);
          }}
          className="px-3 py-2 flex items-center gap-2 border-b border-white/6 bg-[#0a0f0d]"
        >
          <input
            type="text"
            value={newProjName}
            onChange={(e) => setNewProjName(e.target.value)}
            placeholder="Nome do projeto…"
            autoFocus
            className="flex-1 min-h-[38px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold"
          >
            Criar
          </button>
        </form>
      )}

      {/* Pesquisa + Importar imagem/SVG para o projeto */}
      <div className="px-3 pt-2 pb-2 flex items-center gap-2 border-b border-white/6">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              showAllProjects ? 'Procurar em todos os projetos…' : `Procurar em ${activeProject.name}…`
            }
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#0c120f] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
          />
        </div>
        <input
          ref={importRef}
          type="file"
          multiple
          accept="image/*,.svg"
          onChange={handleImportChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => importRef.current?.click()}
          className="min-h-[40px] px-3 rounded-xl bg-sky-500/15 border border-sky-400/25 text-sky-300 text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          <Upload className="w-3.5 h-3.5" />
          Importar
        </button>
        <span className="text-xs font-mono text-zinc-400 whitespace-nowrap px-1">
          {ordered.length}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pt-3 pb-52">
        {ordered.length === 0 ? (
          <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-6">
            <p className="font-display text-lg font-semibold text-zinc-100">
              {showAllProjects ? 'Galeria vazia' : `Projeto "${activeProject.name}" vazio`}
            </p>
            <p className="mt-1 text-sm text-zinc-400 max-w-sm">
              Gera em <span className="text-emerald-400">Imagem real</span>,{' '}
              <span className="text-sky-300">Desenho por código</span> ou toca em{' '}
              <span className="text-sky-300">Importar</span> para adicionar fotos e ficheiros SVG.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {ordered.map((item) => {
              const isHighlighted = item.id === highlightedId;
              return (
                <article
                  key={item.id}
                  className={`rounded-2xl overflow-hidden bg-[#0c120f] border flex flex-col ${
                    isHighlighted
                      ? 'border-emerald-400/70 ring-1 ring-emerald-400/30'
                      : 'border-white/10'
                  }`}
                >
                  <div className="relative aspect-square bg-black/50 overflow-hidden">
                    <img
                      src={item.imageUrl}
                      alt={item.prompt}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="p-2.5 flex flex-col gap-2 flex-1 justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-xs font-medium text-zinc-100 line-clamp-2 leading-snug">
                          {item.prompt}
                        </p>
                        <button
                          type="button"
                          onClick={() => onTogglePin?.(item.id)}
                          title={item.pinned ? 'Estética fixada para variantes' : 'Fixar estética para manter em novas gerações'}
                          aria-label="Fixar estética"
                          className={`min-h-[26px] px-2 rounded-lg text-[10px] font-bold border shrink-0 flex items-center gap-1 ${
                            item.pinned
                              ? 'bg-amber-400 text-zinc-950 border-amber-300'
                              : 'bg-white/5 text-zinc-400 border-white/10 hover:text-zinc-200'
                          }`}
                        >
                          {item.pinned ? '★ Fixado' : '☆ Fixar'}
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-400 truncate">
                        {item.mode === 'code'
                          ? `Código · ${item.provider}`
                          : `Real · ${item.provider}`}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/6">
                        <button
                          type="button"
                          onClick={() => onUpdateFeedback?.(item.id, 'ok')}
                          className={`flex-1 min-h-[30px] rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                            item.feedback === 'ok'
                              ? 'bg-emerald-500 text-zinc-950'
                              : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          ✓ OK
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateFeedback?.(item.id, 'nok')}
                          className={`flex-1 min-h-[30px] rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                            item.feedback === 'nok'
                              ? 'bg-red-500 text-white'
                              : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          ✗ Não OK
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditItem(item)}
                          className="flex-1 min-h-[36px] px-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Editar
                        </button>

                        <button
                          type="button"
                          onClick={() => onVectorizeItem(item)}
                          title="Converter para SVG completo com cores e camadas exatas"
                          aria-label="Converter para SVG completo"
                          className="min-h-[36px] px-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[11px] font-semibold flex items-center justify-center gap-1"
                        >
                          <FileCode2 className="w-3.5 h-3.5" />
                          <span>SVG</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleExportItem(item)}
                          title={item.svgCode ? 'Exportar .SVG' : 'Exportar .PNG'}
                          aria-label="Exportار imagem"
                          className="min-h-[36px] min-w-[34px] rounded-xl bg-white/5 hover:bg-white/12 text-zinc-300 flex items-center justify-center"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          aria-label="Apagar imagem"
                          className="min-h-[36px] min-w-[34px] rounded-xl bg-white/5 hover:bg-red-500/20 text-zinc-400 hover:text-red-300 flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <div className="fixed bottom-[64px] left-0 right-0 z-20 px-3 pb-2 pointer-events-none">
        <div className="max-w-4xl mx-auto pointer-events-auto space-y-2">
          {isGenerating && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-[#0e1512]/95 border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between gap-2">
              <span className="truncate">{progressText || 'A gerar imagem…'}</span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="h-2 w-12 rounded-full bg-white/10 overflow-hidden">
                  <span className="block h-full w-1/2 bg-emerald-400 animate-thinking-bar" />
                </span>
                {onCancelGenerate && (
                  <button
                    type="button"
                    onClick={onCancelGenerate}
                    className="min-h-[32px] px-2.5 rounded-lg bg-white/10 hover:bg-red-500/20 text-zinc-200 hover:text-red-200 text-[11px] font-semibold"
                  >
                    Parar
                  </button>
                )}
              </div>
            </div>
          )}

          {errorState && !isGenerating && (
            <div className="p-3 rounded-2xl bg-[#1a0d0f]/95 border border-red-500/40 text-xs text-red-100 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-red-200">{errorState.message}</p>
                    {errorState.details.length > 0 && (
                      <p className="mt-1 text-[11px] text-red-200/80 font-mono break-all">
                        {errorState.details.join(' | ')}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClearError}
                  aria-label="Fechar erro"
                  className="p-1 text-red-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onGenerate(errorState.prompt, errorState.mode)}
                  className="min-h-[38px] px-3 rounded-xl bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Tentar outra vez
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearError();
                    setMode('code');
                    onGenerate(errorState.prompt, 'code');
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 text-zinc-100 text-xs font-medium"
                >
                  Desenhar por código
                </button>
              </div>
            </div>
          )}

          {referenceImage && (
            <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#0e1512] border border-white/12 text-xs text-zinc-200">
              <img src={referenceImage.dataUrl} alt={referenceImage.name} className="w-6 h-6 rounded object-cover" />
              <span className="truncate max-w-[140px]">Ref: {referenceImage.name}</span>
              <button
                type="button"
                onClick={() => setReferenceImage(null)}
                className="p-0.5 text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="p-2 rounded-[24px] bg-[#0e1512]/95 backdrop-blur-md border border-white/12 shadow-2xl shadow-black/70 space-y-2">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/50 border border-white/6">
              <button
                type="button"
                onClick={() => setMode('real')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'real' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-300 hover:text-white'
                }`}
              >
                <ImageIcon className="w-4 h-4" />
                Imagem real
              </button>
              <button
                type="button"
                onClick={() => setMode('code')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'code' ? 'bg-sky-400 text-zinc-950' : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Code2 className="w-4 h-4" />
                Desenho por código
              </button>
            </div>

            <div className="flex items-end gap-1.5">
              <input ref={fileRef} type="file" accept="image/*" onChange={handleAttachRef} className="hidden" />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Anexar imagem de referência"
                className="min-h-[44px] min-w-[44px] rounded-full bg-white/6 hover:bg-white/12 text-zinc-300 flex items-center justify-center shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                rows={1}
                placeholder={
                  mode === 'code'
                    ? 'Ex.: um gato astronauta ou stickman a saltar…'
                    : 'Descreve a imagem a gerar…'
                }
                className="flex-1 min-h-[44px] max-h-24 py-2.5 px-2 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 resize-none focus:outline-none"
              />

              <button
                type="button"
                onClick={handleSubmit}
                disabled={!prompt.trim() || isGenerating}
                aria-label="Gerar imagem"
                className="min-h-[44px] min-w-[44px] rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-500/25 disabled:text-zinc-500 text-zinc-950 flex items-center justify-center shrink-0 transition-colors"
              >
                <ArrowUp className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
