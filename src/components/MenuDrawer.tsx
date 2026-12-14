import React, { useState } from 'react';
import {
  BookOpen,
  Brain,
  Check,
  FolderKanban,
  MessageSquare,
  MessageSquarePlus,
  Pencil,
  Plug,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { Project } from '../types/spaceMemory';

interface MenuDrawerProps {
  open: boolean;
  projects: Project[];
  activeProject: Project;
  activeConversationId: string;
  memoryFactsCount?: number;
  onClose: () => void;
  onNewConversation: (customTitle?: string) => void;
  onSelectConversation: (convId: string) => void;
  onRenameConversation: (convId: string, title: string) => void;
  onDeleteConversation: (convId: string) => void;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDeleteProject: (id: string) => void;
  onOpenSettingsSection: (section: 'connections' | 'rules' | 'memory' | 'all') => void;
  onDeleteCurrentConversation: () => void;
}

export const MenuDrawer: React.FC<MenuDrawerProps> = ({
  open,
  projects,
  activeProject,
  activeConversationId,
  memoryFactsCount = 0,
  onClose,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onSelectProject,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
  onOpenSettingsSection,
  onDeleteCurrentConversation,
}) => {
  const [creatingProj, setCreatingProj] = useState(false);
  const [projName, setProjName] = useState('');
  const [renamingProjId, setRenamingProjId] = useState<string | null>(null);
  const [renameProjValue, setRenameProjValue] = useState('');

  const [creatingConv, setCreatingConv] = useState(false);
  const [convName, setConvName] = useState('');
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameConvValue, setRenameConvValue] = useState('');

  if (!open) return null;

  const conversations = activeProject.conversations || [];

  const handleCreateProj = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = projName.trim();
    if (!clean) return;
    onCreateProject(clean);
    setProjName('');
    setCreatingProj(false);
    onClose();
  };

  const handleRenameProjSubmit = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const clean = renameProjValue.trim();
    if (!clean) return;
    onRenameProject(id, clean);
    setRenamingProjId(null);
    setRenameProjValue('');
  };

  const handleCreateConv = (e: React.FormEvent) => {
    e.preventDefault();
    onNewConversation(convName.trim() || undefined);
    setConvName('');
    setCreatingConv(false);
    onClose();
  };

  const handleRenameConvSubmit = (e: React.FormEvent, convId: string) => {
    e.preventDefault();
    const clean = renameConvValue.trim();
    if (!clean) return;
    onRenameConversation(convId, clean);
    setRenamingConvId(null);
    setRenameConvValue('');
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 w-[86vw] max-w-[340px] h-full bg-[#090d0b] border-r border-white/10 flex flex-col p-4 pt-safe pb-safe">
        <div className="flex items-center justify-between pb-3 border-b border-white/8">
          <span className="font-display text-base font-semibold text-zinc-100">Menu</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/6 hover:bg-white/10 text-zinc-200 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 space-y-5">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                onNewConversation();
                onClose();
              }}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-sm font-semibold flex items-center gap-3"
            >
              <MessageSquarePlus className="w-4 h-4 shrink-0" />
              Nova conversa
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenSettingsSection('rules');
                onClose();
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0e1512] border border-white/8 hover:bg-white/6 text-zinc-100 text-sm font-medium flex items-center gap-3"
            >
              <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
              Instruções e regras
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenSettingsSection('memory');
                onClose();
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0e1512] border border-white/8 hover:bg-white/6 text-zinc-100 text-sm font-medium flex items-center justify-between gap-2"
            >
              <span className="flex items-center gap-3">
                <Brain className="w-4 h-4 text-emerald-400 shrink-0" />
                Memória da IA
              </span>
              {memoryFactsCount > 0 && (
                <span className="text-xs font-mono text-zinc-400">{memoryFactsCount}</span>
              )}
            </button>
          </div>

          {/* Gestão de Conversas do projeto ativo */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5 min-w-0 truncate">
                <MessageSquare className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                <span className="truncate">Conversas · {activeProject.name}</span>
              </span>
              <button
                type="button"
                onClick={() => setCreatingConv((v) => !v)}
                className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-sky-300 hover:bg-sky-500/10 flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Nova
              </button>
            </div>

            {creatingConv && (
              <form onSubmit={handleCreateConv} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={convName}
                  onChange={(e) => setConvName(e.target.value)}
                  placeholder="Nome da conversa…"
                  autoFocus
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-3 rounded-xl bg-sky-400 text-zinc-950 text-xs font-semibold"
                >
                  Criar
                </button>
              </form>
            )}

            <div className="space-y-1.5">
              {conversations.map((conv) => {
                const isActiveConv = conv.id === activeConversationId;
                const isRenaming = renamingConvId === conv.id;
                return (
                  <div
                    key={conv.id}
                    className={`flex items-center rounded-xl border ${
                      isActiveConv
                        ? 'bg-sky-500/12 border-sky-400/35'
                        : 'bg-[#0e1512] border-white/8'
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => handleRenameConvSubmit(e, conv.id)}
                        className="flex-1 flex items-center gap-1.5 p-1.5"
                      >
                        <input
                          type="text"
                          value={renameConvValue}
                          onChange={(e) => setRenameConvValue(e.target.value)}
                          autoFocus
                          className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-black/60 border border-white/15 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
                        />
                        <button
                          type="submit"
                          aria-label="Guardar nome da conversa"
                          className="min-h-[36px] min-w-[36px] rounded-lg bg-sky-400 text-zinc-950 flex items-center justify-center"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectConversation(conv.id);
                            onClose();
                          }}
                          className="flex-1 min-h-[44px] py-1.5 px-3 text-left text-xs font-medium text-zinc-100 flex items-center justify-between min-w-0"
                        >
                          <span className="truncate">{conv.title}</span>
                          <span className="text-[11px] font-mono text-zinc-500 ml-2 shrink-0">
                            {conv.messages.length}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingConvId(conv.id);
                            setRenameConvValue(conv.title);
                          }}
                          aria-label={`Renomear conversa ${conv.title}`}
                          className="min-h-[44px] min-w-[36px] text-zinc-400 hover:text-sky-300 flex items-center justify-center"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteConversation(conv.id)}
                          aria-label={`Eliminar conversa ${conv.title}`}
                          title="Eliminar conversa"
                          className="min-h-[44px] min-w-[36px] text-zinc-400 hover:text-red-400 flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gestão de Projetos */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                <FolderKanban className="w-3.5 h-3.5" />
                Projetos
              </span>
              <button
                type="button"
                onClick={() => setCreatingProj((v) => !v)}
                className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo
              </button>
            </div>

            {creatingProj && (
              <form onSubmit={handleCreateProj} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="Nome do projeto…"
                  autoFocus
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-3 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold"
                >
                  Criar
                </button>
              </form>
            )}

            <div className="space-y-1.5">
              {projects.map((proj) => {
                const active = proj.id === activeProject.id;
                const isRenaming = renamingProjId === proj.id;
                const totalMsgs = (proj.conversations || []).reduce(
                  (acc, c) => acc + c.messages.length,
                  0
                ) || proj.messages.length;
                return (
                  <div
                    key={proj.id}
                    className={`flex items-center rounded-xl border ${
                      active
                        ? 'bg-emerald-500/12 border-emerald-500/35'
                        : 'bg-[#0e1512] border-white/8'
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => handleRenameProjSubmit(e, proj.id)}
                        className="flex-1 flex items-center gap-1.5 p-1.5"
                      >
                        <input
                          type="text"
                          value={renameProjValue}
                          onChange={(e) => setRenameProjValue(e.target.value)}
                          autoFocus
                          className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-black/60 border border-white/15 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="submit"
                          aria-label="Guardar nome"
                          className="min-h-[36px] min-w-[36px] rounded-lg bg-emerald-500 text-zinc-950 flex items-center justify-center"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectProject(proj.id);
                            onClose();
                          }}
                          className="flex-1 min-h-[44px] py-1.5 px-3 text-left text-sm font-medium text-zinc-100 flex items-center justify-between min-w-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate">{proj.name}</p>
                            {proj.memorySummary && (
                              <p className="text-[11px] text-zinc-400 truncate font-normal">
                                {proj.memorySummary}
                              </p>
                            )}
                          </div>
                          <span className="text-xs font-mono text-zinc-500 ml-2 shrink-0">
                            {totalMsgs}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingProjId(proj.id);
                            setRenameProjValue(proj.name);
                          }}
                          aria-label={`Renomear projeto ${proj.name}`}
                          className="min-h-[44px] min-w-[36px] text-zinc-400 hover:text-sky-300 flex items-center justify-center"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProject(proj.id)}
                          aria-label={`Eliminar projeto ${proj.name}`}
                          title="Eliminar projeto"
                          className="min-h-[44px] min-w-[36px] text-zinc-400 hover:text-red-400 flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/8">
            <button
              type="button"
              onClick={() => {
                onOpenSettingsSection('connections');
                onClose();
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0e1512] border border-white/8 hover:bg-white/6 text-zinc-100 text-sm font-medium flex items-center gap-3"
            >
              <Plug className="w-4 h-4 text-emerald-400 shrink-0" />
              Conectores
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenSettingsSection('all');
                onClose();
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0e1512] border border-white/8 hover:bg-white/6 text-zinc-100 text-sm font-medium flex items-center gap-3"
            >
              <Settings className="w-4 h-4 text-zinc-300 shrink-0" />
              Definições
            </button>
          </div>
        </nav>

        <div className="pt-3 border-t border-white/8">
          <button
            type="button"
            onClick={() => {
              onDeleteCurrentConversation();
              onClose();
            }}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-red-500/10 border border-red-500/20 hover:bg-red-500/20 text-red-200 text-xs font-semibold flex items-center justify-center gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Apagar conversa atual
          </button>
        </div>
      </aside>
    </div>
  );
};
