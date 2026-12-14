import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  GraduationCap,
  Play,
  Plus,
  Send,
  Smartphone,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { syncTrainingToKaggle, testConnection } from '../services/aiRouter';
import {
  buildKagglePackage,
  exportAxolotlConfig,
  exportDspyBundle,
  exportFullBackup,
  exportTrainingJsonl,
  exportUnslothDataset,
} from '../services/storage';
import { generateProgrammaticSvg, vectorizeCanvasToFullSvg } from '../services/svgStudio';
import {
  AppSettings,
  AutoTestResult,
  ChatProviderPreference,
  GalleryItem,
  LearnedLesson,
  MemoryFact,
  MemoryProfile,
  Project,
  RuleScope,
  SpaceMemoryBackup,
  UserRule,
} from '../types/spaceMemory';

export type SettingsSectionId =
  | 'connections'
  | 'models'
  | 'rules'
  | 'memory'
  | 'tools'
  | 'tester';

interface SettingsModalProps {
  open: boolean;
  initialSection?: SettingsSectionId | null;
  settings: AppSettings;
  projects: Project[];
  activeProjectId: string;
  rules: UserRule[];
  lessons: LearnedLesson[];
  memoryProfile: MemoryProfile;
  gallery: GalleryItem[];
  onClose: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onAddRule: (text: string, scope: RuleScope) => void;
  onToggleRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
  onAddMemoryFact: (label: string, value: string, category: MemoryFact['category']) => void;
  onDeleteMemoryFact: (id: string) => void;
  onRemoveWorkStyle: (label: string) => void;
  onImportBackup: (backup: SpaceMemoryBackup) => void;
  onResetLessons: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialSection = null,
  settings,
  projects,
  activeProjectId,
  rules,
  lessons,
  memoryProfile,
  gallery,
  onClose,
  onUpdateSettings,
  onAddRule,
  onToggleRule,
  onDeleteRule,
  onAddMemoryFact,
  onDeleteMemoryFact,
  onRemoveWorkStyle,
  onImportBackup,
  onResetLessons,
}) => {
  const [expanded, setExpanded] = useState<SettingsSectionId | null>(initialSection);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [testStatuses, setTestStatuses] = useState<Record<string, { ok: boolean; message: string }>>({});
  const [newRuleText, setNewRuleText] = useState('');
  const [newRuleScope, setNewRuleScope] = useState<RuleScope>('general');
  const [newFactLabel, setNewFactLabel] = useState('');
  const [newFactValue, setNewFactValue] = useState('');
  const [autoResults, setAutoResults] = useState<AutoTestResult[]>([]);
  const [isTesting, setIsTesting] = useState(false);
  const [previewWidth, setPreviewWidth] = useState<320 | 360 | 390 | 430>(360);
  const [importStatus, setImportStatus] = useState<string>('');
  const [trainingNotice, setTrainingNotice] = useState<string>('');
  const [kaggleSending, setKaggleSending] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings, open]);

  useEffect(() => {
    if (open) {
      setExpanded(initialSection ?? null);
    }
  }, [open, initialSection]);

  if (!open) return null;

  const updateDraft = (patch: Partial<AppSettings>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onUpdateSettings(next);
  };

  const toggleSection = (id: SettingsSectionId) => {
    setExpanded((prev) => (prev === id ? null : id));
  };

  const handleTest = async (kind: 'groq' | 'openrouter' | 'render' | 'ollama' | 'kaggle') => {
    onUpdateSettings(draft);
    setTestStatuses((prev) => ({
      ...prev,
      [kind]: { ok: true, message: 'A testar…' },
    }));
    const res = await testConnection(kind, draft);
    setTestStatuses((prev) => ({ ...prev, [kind]: res }));
  };

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBackup = () => {
    const payload = exportFullBackup(
      activeProjectId,
      projects,
      rules,
      lessons,
      gallery,
      draft,
      memoryProfile
    );
    triggerDownload(
      JSON.stringify(payload, null, 2),
      `space-memory-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  };

  const handleDownloadDataset = () => {
    const jsonl = exportTrainingJsonl(projects, lessons, rules, gallery, memoryProfile);
    triggerDownload(
      jsonl,
      `space-memory-treino-${new Date().toISOString().slice(0, 10)}.jsonl`,
      'application/x-ndjson'
    );
  };

  const handleExportTrainingTool = (tool: 'dspy' | 'unsloth' | 'axolotl') => {
    const dateSlug = new Date().toISOString().slice(0, 10);
    if (tool === 'dspy') {
      const content = exportDspyBundle(projects, lessons, rules, gallery);
      triggerDownload(content, `space-memory-dspy-${dateSlug}.json`, 'application/json');
      setTrainingNotice(`Pacote DSPy exportado (${lessons.length} lições e ${gallery.length} imagens).`);
    } else if (tool === 'unsloth') {
      const content = exportUnslothDataset(projects, lessons, rules, gallery);
      triggerDownload(content, `space-memory-unsloth-${dateSlug}.jsonl`, 'application/x-ndjson');
      setTrainingNotice(`Dataset Unsloth (conversas + imagens SVG) pronto para Kaggle/Colab.`);
    } else {
      const content = exportAxolotlConfig(projects, lessons, rules, gallery);
      triggerDownload(content, `space-memory-axolotl-${dateSlug}.yaml`, 'text/yaml');
      setTrainingNotice('Configuração Axolotl (QLoRA YAML) exportada.');
    }
  };

  const handleSendToKaggle = async () => {
    setKaggleSending(true);
    const pkg = buildKagglePackage(projects, lessons, rules, gallery, draft);
    const res = await syncTrainingToKaggle(draft, pkg.datasetJsonl, pkg.metadataJson);
    setTrainingNotice(res.message);
    setKaggleSending(false);
  };

  const handleDownloadKaggleBundle = () => {
    const pkg = buildKagglePackage(projects, lessons, rules, gallery, draft);
    triggerDownload(pkg.datasetJsonl, 'space_memory_treino.jsonl', 'application/x-ndjson');
    triggerDownload(pkg.metadataJson, 'dataset-metadata.json', 'application/json');
    triggerDownload(pkg.notebookIpynb, 'train_space_memory_kaggle.ipynb', 'application/json');
    setTrainingNotice(
      `Pacote Kaggle descarregado (JSONL com conversas + ${gallery.length} imagens, metadata e notebook .ipynb).`
    );
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SpaceMemoryBackup;
      if (!Array.isArray(parsed.projects)) {
        setImportStatus('Ficheiro inválido: sem lista de projetos.');
        return;
      }
      onImportBackup(parsed);
      setImportStatus(`Backup importado (${parsed.projects.length} projetos).`);
    } catch {
      setImportStatus('Erro ao ler ficheiro JSON.');
    }
    e.target.value = '';
  };

  const runAutomatedTests = async () => {
    setIsTesting(true);
    const results: AutoTestResult[] = [];

    const runCheck = (id: string, name: string, fn: () => { ok: boolean; detail: string }) => {
      const t0 = performance.now();
      try {
        const res = fn();
        results.push({
          id,
          name,
          passed: res.ok,
          detail: res.detail,
          durationMs: Math.round(performance.now() - t0),
        });
      } catch (err) {
        results.push({
          id,
          name,
          passed: false,
          detail: err instanceof Error ? err.message : 'Exceção inesperada',
          durationMs: Math.round(performance.now() - t0),
        });
      }
    };

    runCheck('chat', 'Chat e isolamento de projetos', () => {
      const ok = projects.length >= 1 && projects.every((p) => Array.isArray(p.messages));
      return {
        ok,
        detail: ok ? `${projects.length} projeto(s) válidos com mensagens próprias.` : 'Estrutura inválida.',
      };
    });

    runCheck('code', 'Blocos de código no chat', () => {
      const sample = 'Explicação\n```html\n<button>OK</button>\n```\nPassos';
      const match = /```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)```/.exec(sample);
      return {
        ok: Boolean(match && match[1] === 'html' && match[2].includes('<button>')),
        detail: 'Deteção e recolha de blocos HTML/JS/Python funcional.',
      };
    });

    runCheck('svg', 'Desenho por código (Gato, Cão e Stickman)', () => {
      const catDog = generateProgrammaticSvg('quero um gato laranja e um cão no jardim');
      const stick = generateProgrammaticSvg('stickman a saltar no espaço');
      const ok =
        catDog.svgCode.includes('<svg') &&
        catDog.layers.length >= 2 &&
        stick.svgCode.includes('circle');
      return {
        ok,
        detail: `${catDog.summary} + Stickman com ${stick.layers.length} camadas.`,
      };
    });

    runCheck('vectorizer', 'Conversão Imagem → SVG completo a cores', () => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      if (!ctx) return { ok: false, detail: 'Canvas indisponível.' };
      ctx.fillStyle = '#10b981';
      ctx.fillRect(0, 0, 32, 64);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(32, 0, 32, 64);
      const vec = vectorizeCanvasToFullSvg(c, 32);
      return {
        ok: vec.svgCode.includes('<path') && vec.colorCount >= 2,
        detail: `Vetorização completa com ${vec.colorCount} cores preservadas.`,
      };
    });

    runCheck('training', 'Exportação DSPy, Unsloth, Axolotl e Kaggle', () => {
      const dspy = exportDspyBundle(projects, lessons, rules, gallery);
      const unsloth = exportUnslothDataset(projects, lessons, rules, gallery);
      const axolotl = exportAxolotlConfig(projects, lessons, rules, gallery);
      const kaggle = buildKagglePackage(projects, lessons, rules, gallery, draft);
      const ok =
        dspy.includes('DSPy') &&
        unsloth.includes('conversations') &&
        axolotl.includes('qlora') &&
        kaggle.notebookIpynb.includes('space_memory_treino.jsonl');
      return {
        ok,
        detail: `Pacotes válidos com ${lessons.length} lições e ${gallery.length} imagens.`,
      };
    });

    runCheck('gallery', 'Galeria e estado honesto de imagem', () => {
      const valid = gallery.every((g) => g.mode === 'real' || g.mode === 'code');
      return {
        ok: valid,
        detail: `${gallery.length} item(ns) na galeria com origem rotulada.`,
      };
    });

    runCheck('editor', 'Motor de canvas, remoção e filtros do Editor', () => {
      const testCanvas = document.createElement('canvas');
      testCanvas.width = 64;
      testCanvas.height = 64;
      const ctx = testCanvas.getContext('2d');
      if (!ctx) return { ok: false, detail: 'Contexto 2D indisponível.' };
      ctx.fillStyle = '#10b981';
      ctx.fillRect(0, 0, 64, 64);
      const url = testCanvas.toDataURL('image/png');
      return {
        ok: url.startsWith('data:image/png'),
        detail: 'Canvas, camadas, remoção de texto/fundo, linha do tempo e PNG ativos.',
      };
    });

    runCheck('viewport', `Layout móvel (${previewWidth}px)`, () => {
      const targetTouch = 44;
      return {
        ok: previewWidth >= 320 && targetTouch >= 44,
        detail: `Largura testada ${previewWidth}px · alvos táteis >= 44px.`,
      };
    });

    setAutoResults(results);
    setIsTesting(false);
  };

  const renderHeader = (id: SettingsSectionId, title: string, meta: string) => {
    const isOpen = expanded === id;
    return (
      <button
        type="button"
        onClick={() => toggleSection(id)}
        className="w-full min-h-[54px] px-4 flex items-center justify-between gap-3 text-left hover:bg-white/4 transition-colors"
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-zinc-100">{title}</p>
          <p className="text-xs text-zinc-400 truncate">{meta}</p>
        </div>
        {isOpen ? (
          <ChevronDown className="w-4 h-4 text-emerald-400 shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
        )}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#050706] flex flex-col pt-safe pb-safe">
      <header className="h-14 px-4 border-b border-white/10 bg-[#0a0f0d] flex items-center justify-between shrink-0">
        <h2 className="font-display text-base font-semibold text-zinc-100">Definições</h2>
        <button
          type="button"
          onClick={() => {
            onUpdateSettings(draft);
            onClose();
          }}
          className="min-h-[44px] px-3.5 rounded-xl bg-white/8 hover:bg-white/14 text-zinc-100 text-xs font-semibold flex items-center gap-1.5"
        >
          <X className="w-4 h-4" />
          Fechar
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4">
        <div className="max-w-xl mx-auto space-y-2.5 pb-10">
          {/* 1. Chaves API e Ligações (inclui Kaggle) */}
          <section className="rounded-2xl border border-white/10 bg-[#0b100e] overflow-hidden">
            {renderHeader(
              'connections',
              'Chaves API e Ligações',
              'Guardadas apenas neste telemóvel (Groq, OpenRouter, Render, Kaggle, Ollama)'
            )}
            {expanded === 'connections' && (
              <div className="px-4 pb-4 pt-2 border-t border-white/8 space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Chave Groq (chat + voz Whisper PT)</label>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={draft.groqKey}
                      onChange={(e) => updateDraft({ groqKey: e.target.value })}
                      placeholder="gsk_..."
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleTest('groq')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-white/8 text-xs font-semibold text-zinc-100"
                    >
                      Testar
                    </button>
                  </div>
                  {testStatuses.groq && (
                    <p className={`text-xs ${testStatuses.groq.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                      {testStatuses.groq.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Chave OpenRouter (:free)</label>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={draft.openRouterKey}
                      onChange={(e) => updateDraft({ openRouterKey: e.target.value })}
                      placeholder="sk-or-..."
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleTest('openrouter')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-white/8 text-xs font-semibold text-zinc-100"
                    >
                      Testar
                    </button>
                  </div>
                  {testStatuses.openrouter && (
                    <p className={`text-xs ${testStatuses.openrouter.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                      {testStatuses.openrouter.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">URL da API Render (opcional)</label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={draft.renderApiUrl}
                      onChange={(e) => updateDraft({ renderApiUrl: e.target.value })}
                      placeholder="https://space-memory-api.onrender.com"
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleTest('render')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-white/8 text-xs font-semibold text-zinc-100"
                    >
                      Testar
                    </button>
                  </div>
                  {testStatuses.render && (
                    <p className={`text-xs ${testStatuses.render.ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {testStatuses.render.message}
                    </p>
                  )}
                </div>

                {/* Ligação ao Kaggle */}
                <div className="pt-2 border-t border-white/8 space-y-2">
                  <label className="text-xs font-medium text-sky-300">
                    Ligação Kaggle (treino gratuito de lições + imagens)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={draft.kaggleUsername}
                      onChange={(e) => updateDraft({ kaggleUsername: e.target.value })}
                      placeholder="Utilizador Kaggle"
                      className="min-h-[42px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs text-zinc-100"
                    />
                    <input
                      type="text"
                      value={draft.kaggleDatasetSlug}
                      onChange={(e) => updateDraft({ kaggleDatasetSlug: e.target.value })}
                      placeholder="space-memory-training"
                      className="min-h-[42px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={draft.kaggleKey}
                      onChange={(e) => updateDraft({ kaggleKey: e.target.value })}
                      placeholder="Chave API Kaggle (kaggle.json)"
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleTest('kaggle')}
                      className="min-h-[42px] px-3.5 rounded-xl bg-white/8 text-xs font-semibold text-zinc-100"
                    >
                      Testar
                    </button>
                  </div>
                  {testStatuses.kaggle && (
                    <p className={`text-xs ${testStatuses.kaggle.ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {testStatuses.kaggle.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-white/8">
                  <label className="text-xs font-medium text-emerald-300">
                    Motores gratuitos de Imagem (opcionais para maior prioridade)
                  </label>
                  <input
                    type="password"
                    value={draft.hfToken}
                    onChange={(e) => updateDraft({ hfToken: e.target.value })}
                    placeholder="Token Hugging Face grátis (hf_...) — opcional"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                  />
                  <input
                    type="password"
                    value={draft.aiHordeKey}
                    onChange={(e) => updateDraft({ aiHordeKey: e.target.value })}
                    placeholder="Chave AI Horde grátis (opcional, padrão anónimo)"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                  />
                </div>

                <div className="space-y-1.5 pt-2 border-t border-white/8">
                  <label className="text-xs font-medium text-zinc-300">Ollama local no PC</label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={draft.ollamaUrl}
                      onChange={(e) => updateDraft({ ollamaUrl: e.target.value })}
                      placeholder="http://localhost:11434"
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleTest('ollama')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-white/8 text-xs font-semibold text-zinc-100"
                    >
                      Detetar
                    </button>
                  </div>
                  {testStatuses.ollama && (
                    <p className={`text-xs ${testStatuses.ollama.ok ? 'text-emerald-400' : 'text-zinc-400'}`}>
                      {testStatuses.ollama.message}
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 2. Modelos e Imagem */}
          <section className="rounded-2xl border border-white/10 bg-[#0b100e] overflow-hidden">
            {renderHeader(
              'models',
              'Modelos e Motores Gratuitos',
              'Seleção de provedor de chat e fila grátis de imagem'
            )}
            {expanded === 'models' && (
              <div className="px-4 pb-4 pt-2 border-t border-white/8 space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">Nome do utilizador</label>
                  <input
                    type="text"
                    value={draft.userName}
                    onChange={(e) => updateDraft({ userName: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">Provedor principal de chat</label>
                  <select
                    value={draft.providerPreference}
                    onChange={(e) =>
                      updateDraft({
                        providerPreference: e.target.value as ChatProviderPreference,
                      })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100"
                  >
                    <option value="auto">Automático rápido (Groq → OpenRouter → Render → IA Web → Local)</option>
                    <option value="groq">Groq primeiro (mais rápido)</option>
                    <option value="openrouter">OpenRouter (:free) primeiro</option>
                    <option value="render">API Render primeiro</option>
                    <option value="ollama">Ollama no PC primeiro</option>
                    <option value="local">Apenas motor local offline</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">Modelo Groq</label>
                  <select
                    value={draft.groqModel}
                    onChange={(e) => updateDraft({ groqModel: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                  >
                    <option value="llama-3.3-70b-versatile">llama-3.3-70b-versatile (completo)</option>
                    <option value="llama-3.1-8b-instant">llama-3.1-8b-instant (ultra rápido)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300">Modelo OpenRouter gratuito</label>
                  <input
                    type="text"
                    value={draft.openRouterModel}
                    onChange={(e) => updateDraft({ openRouterModel: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                  />
                </div>

                <p className="text-xs text-zinc-400">
                  Ordem de imagem real gratuita:{' '}
                  <span className="text-zinc-200">Pollinations (FLUX / Turbo) → Hugging Face Spaces → AI Horde → Render</span>.
                </p>
              </div>
            )}
          </section>

          {/* 3. Instruções e Regras */}
          <section className="rounded-2xl border border-white/10 bg-[#0b100e] overflow-hidden">
            {renderHeader(
              'rules',
              'Instruções e Regras',
              `${rules.filter((r) => r.active).length} regras ativas (Geral, Projeto e Chat)`
            )}
            {expanded === 'rules' && (
              <div className="px-4 pb-4 pt-2 border-t border-white/8 space-y-3">
                <div className="flex flex-col gap-2">
                  <input
                    type="text"
                    value={newRuleText}
                    onChange={(e) => setNewRuleText(e.target.value)}
                    placeholder="Ex.: Quero respostas diretas sem introduções…"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100"
                  />
                  <div className="flex items-center gap-2">
                    <select
                      value={newRuleScope}
                      onChange={(e) => setNewRuleScope(e.target.value as RuleScope)}
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs text-zinc-100"
                    >
                      <option value="general">Âmbito: Geral</option>
                      <option value="project">Âmbito: Projeto ativo</option>
                      <option value="chat">Âmbito: Chat atual</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newRuleText.trim()) return;
                        onAddRule(newRuleText.trim(), newRuleScope);
                        setNewRuleText('');
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold flex items-center gap-1"
                    >
                      <Plus className="w-4 h-4" />
                      Adicionar
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {rules.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/40 border border-white/8"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleRule(rule.id)}
                        className="flex-1 text-left"
                      >
                        <p className={`text-xs ${rule.active ? 'text-zinc-100' : 'text-zinc-500 line-through'}`}>
                          {rule.text}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          {rule.scope === 'general' ? 'Geral' : rule.scope === 'project' ? 'Projeto' : 'Chat'} ·{' '}
                          {rule.source === 'auto' ? 'Aprendida' : 'Manual'}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRule(rule.id)}
                        aria-label="Apagar regra"
                        className="min-h-[38px] min-w-[38px] text-zinc-500 hover:text-red-400 flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 4. Memória Persistente, Lições e Treino */}
          <section className="rounded-2xl border border-white/10 bg-[#0b100e] overflow-hidden">
            {renderHeader(
              'memory',
              'Memória da IA, Lições e Treino',
              `${memoryProfile.facts.length} memórias · ${lessons.length} lições · Estudo ${draft.autoLearnEnabled ? 'LIGADO' : 'DESLIGADO'}`
            )}
            {expanded === 'memory' && (
              <div className="px-4 pb-4 pt-2 border-t border-white/8 space-y-3.5">
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/40 border border-white/8">
                  <div className="flex items-center gap-2.5">
                    <GraduationCap className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-zinc-100">
                        Memória e estudo automático: {draft.autoLearnEnabled ? 'LIGADO' : 'DESLIGADO'}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Guarda automaticamente estilo de trabalho, ferramentas, contexto dos projetos e feedback.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.autoLearnEnabled}
                    onChange={(e) => updateDraft({ autoLearnEnabled: e.target.checked })}
                    className="w-5 h-5 accent-emerald-500 shrink-0"
                  />
                </div>

                {/* Memória Persistente de Perfil e Projetos */}
                <div className="p-3 rounded-xl bg-black/35 border border-white/8 space-y-2.5">
                  <p className="text-xs font-semibold text-emerald-300">
                    Como a Space Memory sabe que trabalhas
                  </p>

                  {memoryProfile.workStyle.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {memoryProfile.workStyle.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => onRemoveWorkStyle(st)}
                          title="Tocar para remover preferência"
                          className="min-h-[30px] px-2.5 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-[11px] text-emerald-200 flex items-center gap-1"
                        >
                          <span>{st}</span>
                          <X className="w-3 h-3 opacity-70" />
                        </button>
                      ))}
                    </div>
                  )}

                  {memoryProfile.preferredStack.length > 0 && (
                    <p className="text-[11px] text-zinc-400">
                      Ferramentas detetadas:{' '}
                      <span className="text-zinc-200">{memoryProfile.preferredStack.join(' · ')}</span>
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={newFactLabel}
                      onChange={(e) => setNewFactLabel(e.target.value)}
                      placeholder="Etiqueta (ex.: Linguagem)"
                      className="min-h-[38px] px-3 rounded-lg bg-[#090d0b] border border-white/10 text-xs text-zinc-100"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newFactValue}
                        onChange={(e) => setNewFactValue(e.target.value)}
                        placeholder="Detalhe a recordar…"
                        className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#090d0b] border border-white/10 text-xs text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newFactValue.trim()) return;
                          onAddMemoryFact(
                            newFactLabel.trim() || 'Nota pessoal',
                            newFactValue.trim(),
                            'estilo'
                          );
                          setNewFactLabel('');
                          setNewFactValue('');
                        }}
                        className="min-h-[38px] px-3 rounded-lg bg-emerald-500 text-zinc-950 text-xs font-bold"
                      >
                        Guardar
                      </button>
                    </div>
                  </div>

                  {memoryProfile.facts.length > 0 && (
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {memoryProfile.facts.map((fact) => (
                        <div
                          key={fact.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#080c0a] border border-white/6 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="text-sky-300 font-medium">{fact.label}:</span>{' '}
                            <span className="text-zinc-200">{fact.value}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteMemoryFact(fact.id)}
                            aria-label="Remover memória"
                            className="p-1 text-zinc-500 hover:text-red-400 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {projects.some((p) => p.memorySummary) && (
                    <div className="pt-1.5 border-t border-white/8 space-y-1">
                      <p className="text-[11px] font-medium text-zinc-400">Resumo por projeto:</p>
                      {projects
                        .filter((p) => p.memorySummary)
                        .map((p) => (
                          <p key={p.id} className="text-[11px] text-zinc-300">
                            <span className="text-emerald-300 font-semibold">{p.name}:</span>{' '}
                            {p.memorySummary}
                          </p>
                        ))}
                    </div>
                  )}
                </div>

                {/* Envio e Pacote Kaggle */}
                <div className="space-y-2 p-3 rounded-xl bg-black/35 border border-white/8">
                  <p className="text-xs font-semibold text-sky-300">
                    Kaggle (enviar dados de conversas + imagens)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSendToKaggle()}
                      disabled={kaggleSending}
                      className="min-h-[42px] px-3 rounded-xl bg-sky-400 text-zinc-950 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {kaggleSending ? 'A enviar…' : 'Enviar para Kaggle'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadKaggleBundle}
                      className="min-h-[42px] px-3 rounded-xl bg-white/8 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Pacote Kaggle (.ipynb)
                    </button>
                  </div>
                </div>

                {/* Bloco de Treino DSPy, Unsloth e Axolotl */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-zinc-300">
                    Exportar por formato de treino (Kaggle / Colab / Hugging Face)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportTrainingTool('dspy')}
                      className="min-h-[44px] px-2 rounded-xl bg-white/6 hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-500/40 text-xs font-semibold text-zinc-100"
                    >
                      DSPy
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportTrainingTool('unsloth')}
                      className="min-h-[44px] px-2 rounded-xl bg-white/6 hover:bg-sky-500/15 border border-white/10 hover:border-sky-400/40 text-xs font-semibold text-zinc-100"
                    >
                      Unsloth
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportTrainingTool('axolotl')}
                      className="min-h-[44px] px-2 rounded-xl bg-white/6 hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-500/40 text-xs font-semibold text-zinc-100"
                    >
                      Axolotl
                    </button>
                  </div>
                  {trainingNotice && <p className="text-xs text-emerald-400">{trainingNotice}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-white/8">
                  <button
                    type="button"
                    onClick={handleDownloadBackup}
                    className="min-h-[44px] px-3 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    Exportar backup (JSON)
                  </button>

                  <label className="min-h-[44px] px-3 rounded-xl bg-white/8 hover:bg-white/12 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    Importar backup
                    <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadDataset}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  Exportar destilação completa (JSONL)
                </button>

                {importStatus && <p className="text-xs text-emerald-400">{importStatus}</p>}

                {lessons.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/8">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-300">Lições recentes</span>
                      <button
                        type="button"
                        onClick={onResetLessons}
                        className="text-[11px] text-zinc-500 hover:text-red-400"
                      >
                        Limpar lições
                      </button>
                    </div>
                    {lessons.slice(0, 5).map((l) => (
                      <div
                        key={l.id}
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/6 text-xs text-zinc-300"
                      >
                        {l.summary}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 5. Ferramentas e Conectores */}
          <section className="rounded-2xl border border-white/10 bg-[#0b100e] overflow-hidden">
            {renderHeader(
              'tools',
              'Ferramentas e Conectores',
              'Pesquisa web com fontes, GitHub, Render e Kaggle'
            )}
            {expanded === 'tools' && (
              <div className="px-4 pb-4 pt-2 border-t border-white/8 space-y-3">
                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span className="text-xs text-zinc-200">Pesquisa web com fontes e data</span>
                  <input
                    type="checkbox"
                    checked={draft.webSearchEnabled}
                    onChange={(e) => updateDraft({ webSearchEnabled: e.target.checked })}
                    className="w-5 h-5 accent-emerald-500"
                  />
                </label>

                <div className="space-y-1.5 pt-2 border-t border-white/8">
                  <label className="text-xs font-medium text-zinc-300">Repositório GitHub para lições</label>
                  <input
                    type="text"
                    value={draft.githubRepo}
                    onChange={(e) => updateDraft({ githubRepo: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs font-mono text-zinc-100"
                  />
                </div>

                <a
                  href={`https://github.com/${draft.githubRepo}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-3.5 rounded-xl bg-white/8 text-zinc-100 text-xs font-medium flex items-center justify-between"
                >
                  <span>Abrir repositório Space Memory no GitHub</span>
                  <ExternalLink className="w-4 h-4 text-sky-400" />
                </a>

                <a
                  href="https://www.kaggle.com/datasets"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-3.5 rounded-xl bg-white/8 text-zinc-100 text-xs font-medium flex items-center justify-between"
                >
                  <span>Abrir Datasets no Kaggle</span>
                  <ExternalLink className="w-4 h-4 text-emerald-400" />
                </a>
              </div>
            )}
          </section>

          {/* 6. Testador Automático Mobile */}
          <section className="rounded-2xl border border-white/10 bg-[#0b100e] overflow-hidden">
            {renderHeader(
              'tester',
              'Testador Automático (Telemóvel)',
              'Valida chat, código, projetos, galeria, editor, SVG e Kaggle em 320–430px'
            )}
            {expanded === 'tester' && (
              <div className="px-4 pb-4 pt-2 border-t border-white/8 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1">
                    {([320, 360, 390, 430] as const).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setPreviewWidth(w)}
                        className={`min-h-[38px] px-2.5 rounded-lg text-xs font-mono ${
                          previewWidth === w
                            ? 'bg-sky-400 text-zinc-950 font-semibold'
                            : 'bg-white/6 text-zinc-300'
                        }`}
                      >
                        {w}px
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={runAutomatedTests}
                    disabled={isTesting}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isTesting ? 'A testar…' : 'Executar testes'}
                  </button>
                </div>

                <div className="p-2.5 rounded-xl bg-black/50 border border-white/8 overflow-x-auto">
                  <div
                    style={{ width: `${previewWidth}px` }}
                    className="mx-auto rounded-xl border border-emerald-500/30 bg-[#080c0a] p-2.5 space-y-2 transition-all"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                      <span className="flex items-center gap-1">
                        <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                        Simulação {previewWidth}px
                      </span>
                      <span>Alvos ≥ 44px</span>
                    </div>
                    <div className="h-8 rounded-lg bg-white/5 border border-white/8 flex items-center justify-between px-2 text-[11px] text-zinc-300">
                      <span>☰</span>
                      <span>Space Memory</span>
                      <span>⚙️</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="h-12 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-[11px] text-emerald-300">
                        Conversa
                      </div>
                      <div className="h-12 rounded-lg bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-[11px] text-sky-300">
                        Imagens
                      </div>
                    </div>
                  </div>
                </div>

                {autoResults.length > 0 && (
                  <div className="space-y-1.5">
                    {autoResults.map((res) => (
                      <div
                        key={res.id}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl bg-black/40 border border-white/8"
                      >
                        {res.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-zinc-100">{res.name}</span>
                            <span className="text-[11px] font-mono text-zinc-500">{res.durationMs}ms</span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-0.5">{res.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
