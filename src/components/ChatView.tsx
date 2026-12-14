import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Code2,
  ExternalLink,
  FileText,
  Film,
  FolderKanban,
  Globe,
  Image as ImageIcon,
  Mic,
  MicOff,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import { transcribeAudioWithGroq } from '../services/aiRouter';
import { analyzeLocalVideoFile, getSessionVideoUrl } from '../services/webReader';
import { ChatAttachment, ChatMessage, Conversation, Project, WebPreviewItem } from '../types/spaceMemory';
import { CodeBlockCard } from './CodeBlockCard';
import { LinkVideoModal } from './LinkVideoModal';
import { Mascot } from './Mascot';

interface ChatViewProps {
  userName: string;
  groqKey: string;
  projects: Project[];
  activeProject: Project;
  activeConversation: Conversation;
  activeRulesCount: number;
  lessonsCount: number;
  memoryFactsCount: number;
  webSearchEnabled: boolean;
  isThinking: boolean;
  thinkingStatus?: string;
  streamingMessage?: { content: string; providerLabel: string } | null;
  onToggleWebSearch: () => void;
  onStopThinking: () => void;
  onForceLocalNow?: () => void;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onSelectConversation: (convId: string) => void;
  onCreateConversation: (title?: string) => void;
  onRenameConversation: (convId: string, title: string) => void;
  onDeleteConversation: (convId: string) => void;
  onOpenGalleryImage: (imageId: string, projectId: string) => void;
  onOpenProjectImages: (projectId: string) => void;
  onEditGalleryImage: (imageId: string) => void;
  onSendMessage: (text: string, attachments: ChatAttachment[]) => void;
  onSubmitFeedback: (messageId: string, vote: 'up' | 'down', note?: string) => void;
}

interface ParsedSegment {
  type: 'text' | 'code';
  content: string;
  language?: string;
}

function parseMessageSegments(content: string, allowUnclosedCode = false): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  const raw = content || '';
  const regex = /```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const before = raw.slice(lastIndex, match.index).trim();
      if (before) segments.push({ type: 'text', content: before });
    }
    const codeContent = match[2] ? match[2].replace(/\r?\n$/, '') : '';
    if (codeContent) {
      segments.push({
        type: 'code',
        language: match[1] || 'txt',
        content: codeContent,
      });
    }
    lastIndex = regex.lastIndex;
    if (match[0].endsWith('```')) {
      // fechado corretamente
    } else {
      break;
    }
  }

  if (lastIndex < raw.length) {
    const rest = raw.slice(lastIndex).trim();
    if (rest) {
      // Se ainda contiver um bloco de código pendente no final
      const openFence = rest.match(/```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*)$/);
      if (openFence && openFence.index !== undefined) {
        const before = rest.slice(0, openFence.index).trim();
        if (before) segments.push({ type: 'text', content: before });
        segments.push({
          type: 'code',
          language: openFence[1] || 'txt',
          content: openFence[2].replace(/\r?\n$/, ''),
        });
      } else {
        segments.push({ type: 'text', content: rest });
      }
    }
  }

  return segments.length > 0 ? segments : [{ type: 'text', content: raw }];
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded-md bg-white/8 text-emerald-300 font-mono text-[13px]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (/^https?:\/\//.test(tok)) {
      return (
        <a
          key={i}
          href={tok}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-400 underline underline-offset-2 break-all"
        >
          {tok}
        </a>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

const RichMarkdownBlock: React.FC<{ text: string }> = ({ text }) => {
  const lines = text.split(/\r?\n/);
  const nodes: React.ReactNode[] = [];
  let listBuffer: { ordered: boolean; items: string[] } | null = null;

  const flushList = (keyPrefix: string) => {
    if (!listBuffer) return;
    if (listBuffer.ordered) {
      nodes.push(
        <ol key={`${keyPrefix}_ol`} className="space-y-1.5 pl-5 list-decimal text-zinc-200 my-1.5">
          {listBuffer.items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ol>
      );
    } else {
      nodes.push(
        <ul key={`${keyPrefix}_ul`} className="space-y-1.5 pl-4 list-disc text-zinc-200 my-1.5">
          {listBuffer.items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ul>
      );
    }
    listBuffer = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`empty_${idx}`);
      return;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushList(`h_${idx}`);
      const level = headingMatch[1].length;
      nodes.push(
        <p
          key={`h_${idx}`}
          className={`font-display font-semibold text-white tracking-tight ${
            level === 1 ? 'text-base mt-2' : 'text-[15px] mt-1.5'
          }`}
        >
          {renderInlineMarkdown(headingMatch[2])}
        </p>
      );
      return;
    }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (listBuffer && listBuffer.ordered) flushList(`switch_${idx}`);
      if (!listBuffer) listBuffer = { ordered: false, items: [] };
      listBuffer.items.push(ulMatch[1]);
      return;
    }

    const olMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (listBuffer && !listBuffer.ordered) flushList(`switch_${idx}`);
      if (!listBuffer) listBuffer = { ordered: true, items: [] };
      listBuffer.items.push(olMatch[1]);
      return;
    }

    flushList(`p_${idx}`);
    nodes.push(
      <p key={`p_${idx}`} className="text-[15px] leading-relaxed text-zinc-100 break-words">
        {renderInlineMarkdown(line)}
      </p>
    );
  });

  flushList('end');
  return <div className="space-y-1.5">{nodes}</div>;
};

const STARTER_CARDS = [
  {
    title: 'Conversar e memorizar',
    subtitle: 'Guarda preferências e contexto',
    prompt: 'Quem és tu e o que já aprendeste comigo?',
    icon: Sparkles,
    accent: 'text-emerald-400',
  },
  {
    title: 'Criar código no chat',
    subtitle: 'HTML, Python ou JS pronto a testar',
    prompt: 'Cria uma página HTML simples com um contador interativo.',
    icon: Code2,
    accent: 'text-sky-400',
  },
  {
    title: 'Pesquisa com fontes',
    subtitle: 'Referências públicas com data',
    prompt: 'Pesquisa sobre inteligência artificial open source.',
    icon: Globe,
    accent: 'text-emerald-300',
  },
  {
    title: 'Definir uma regra',
    subtitle: 'Aplica-se às próximas respostas',
    prompt: 'Quero que respondas sempre de forma direta e prática.',
    icon: Check,
    accent: 'text-sky-300',
  },
];

const QUICK_CHIPS = [
  { label: 'Quem és tu?', prompt: 'Quem és tu e o que guardas na memória?' },
  { label: 'Guardar regra', prompt: 'Prefiro exemplos práticos e passos curtos.' },
  { label: 'Script Python', prompt: 'Escreve um script Python para registar notas com data.' },
];

interface SpeechAlternativeLike {
  transcript?: string;
  confidence?: number;
}

interface SpeechResultLike {
  isFinal: boolean;
  length?: number;
  [index: number]: SpeechAlternativeLike | undefined;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: (event: {
    resultIndex: number;
    results: ArrayLike<SpeechResultLike>;
  }) => void;
  onerror: (e: { error?: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | undefined {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition;
}

function normalizePtTranscript(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\bespaço memory\b/gi, 'Space Memory')
    .trim();
}

function pickBestPtTranscript(result: SpeechResultLike): string {
  const count = Math.min(result.length ?? 1, 3);
  let bestText = result[0]?.transcript || '';
  let bestScore = -Infinity;

  for (let idx = 0; idx < count; idx++) {
    const alt = result[idx];
    const txt = (alt?.transcript || '').trim();
    if (!txt) continue;

    let score = typeof alt?.confidence === 'number' ? alt.confidence * 10 : 5 - idx * 0.4;
    if (/[áàâãéêíóôõúç]/i.test(txt)) score += 0.6;
    if (/\b(?:não|para|com|que|uma|isto|aqui|agora|fazer|imagem|código)\b/i.test(txt)) {
      score += 0.5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestText = txt;
    }
  }

  return normalizePtTranscript(bestText);
}

function smartAppendTranscript(prev: string, nextSegment: string): string {
  const clean = normalizePtTranscript(nextSegment);
  if (!clean) return prev;
  if (!prev.trim()) return clean;

  const prevWords = prev.trim().split(/\s+/);
  const nextWords = clean.split(/\s+/);

  // Evita repetição de frases quando o Android Chrome reinicia o reconhecimento após uma pausa
  const overlapMax = Math.min(4, prevWords.length, nextWords.length);
  let overlapCount = 0;
  for (let k = overlapMax; k >= 1; k--) {
    const tail = prevWords.slice(-k).join(' ').toLowerCase();
    const head = nextWords.slice(0, k).join(' ').toLowerCase();
    if (tail === head) {
      overlapCount = k;
      break;
    }
  }

  const trimmedSegment = nextWords.slice(overlapCount).join(' ');
  if (!trimmedSegment) return prev;

  const needsSpace = !/[\s\n]$/.test(prev) && !/^[,.!?;:]/.test(trimmedSegment);
  return `${prev}${needsSpace ? ' ' : ''}${trimmedSegment}`;
}

interface MemoMessageBubbleProps {
  msg: ChatMessage;
  inlineYoutubeIds: Record<string, boolean>;
  isFeedbackOpen: boolean;
  feedbackVote: 'up' | 'down' | null;
  feedbackNote: string;
  onPlayInlineYoutube: (previewId: string) => void;
  onOpenViewer: (item: WebPreviewItem, tab: 'visual' | 'text') => void;
  onOpenGalleryImage: (imageId: string, projectId: string) => void;
  onOpenProjectImages: (projectId: string) => void;
  onEditGalleryImage: (imageId: string) => void;
  onStartFeedback: (msgId: string, vote: 'up' | 'down') => void;
  onChangeFeedbackNote: (note: string) => void;
  onCancelFeedback: () => void;
  onSaveFeedback: (msgId: string, vote: 'up' | 'down', note?: string) => void;
}

const MemoMessageBubble: React.FC<MemoMessageBubbleProps> = React.memo(({
  msg,
  inlineYoutubeIds,
  isFeedbackOpen,
  feedbackVote,
  feedbackNote,
  onPlayInlineYoutube,
  onOpenViewer,
  onOpenGalleryImage,
  onOpenProjectImages,
  onEditGalleryImage,
  onStartFeedback,
  onChangeFeedbackNote,
  onCancelFeedback,
  onSaveFeedback,
}) => {
  const isUser = msg.role === 'user';
  const segments = useMemo(
    () => (isUser ? null : parseMessageSegments(msg.content)),
    [isUser, msg.content]
  );

  return (
    <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
      <div
        className={`max-w-[94%] sm:max-w-[84%] rounded-2xl px-4 py-3 ${
          isUser
            ? 'bg-emerald-500/15 border border-emerald-500/25 text-zinc-100'
            : 'bg-[#0c120f] border border-white/8 text-zinc-100 w-full sm:w-auto'
        }`}
      >
        {msg.attachments && msg.attachments.length > 0 && (
          <div className="flex flex-col gap-2 mb-2.5">
            {msg.attachments.map((att) => {
              if (att.kind === 'image' && att.dataUrl) {
                return (
                  <img
                    key={att.id}
                    src={att.dataUrl}
                    alt={att.name}
                    referrerPolicy="no-referrer"
                    className="max-h-44 rounded-xl border border-white/10 object-cover self-start"
                  />
                );
              }
              if (att.kind === 'video') {
                const liveUrl = getSessionVideoUrl(att.id);
                return (
                  <div
                    key={att.id}
                    className="rounded-xl bg-black/50 border border-white/10 p-2 space-y-2"
                  >
                    {liveUrl ? (
                      <video
                        src={liveUrl}
                        controls
                        playsInline
                        className="w-full max-h-52 rounded-lg bg-black"
                      />
                    ) : att.videoFrames && att.videoFrames.length > 0 ? (
                      <div className="grid grid-cols-4 gap-1">
                        {att.videoFrames.map((fr, idx) => (
                          <div key={idx} className="relative rounded overflow-hidden">
                            <img
                              src={fr.dataUrl}
                              alt={`Cena ${fr.timeLabel}`}
                              className="w-full h-14 object-cover"
                            />
                            <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/75 text-[10px] font-mono text-zinc-200">
                              {fr.timeLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                      <span className="flex items-center gap-1.5 truncate">
                        <Film className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate">{att.name}</span>
                      </span>
                      {att.transcriptText && (
                        <span className="text-emerald-300 shrink-0">Fala transcrita</span>
                      )}
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={att.id}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-zinc-300 self-start"
                >
                  <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                  <span className="truncate max-w-[180px]">{att.name}</span>
                </div>
              );
            })}
          </div>
        )}

        {isUser ? (
          <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
            {msg.content}
          </p>
        ) : (
          <div className="space-y-2.5">
            {segments?.map((seg, idx) =>
              seg.type === 'code' ? (
                <CodeBlockCard
                  key={`${msg.id}_code_${idx}`}
                  language={seg.language || 'txt'}
                  initialCode={seg.content}
                />
              ) : (
                <RichMarkdownBlock key={`${msg.id}_txt_${idx}`} text={seg.content} />
              )
            )}
          </div>
        )}

        {!isUser && msg.generatedImage && (
          <div className="mt-3 rounded-2xl overflow-hidden bg-black/50 border border-white/10">
            <img
              src={msg.generatedImage.url}
              alt={msg.generatedImage.prompt}
              referrerPolicy="no-referrer"
              className="w-full max-h-64 object-cover"
            />
            <div className="p-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#0a0f0d]">
              <span className="text-[11px] text-emerald-300 font-medium">
                Guardada na galeria do projeto
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenGalleryImage(
                      msg.generatedImage!.id,
                      msg.generatedImage!.projectId
                    )
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-sky-500/18 text-sky-300 text-xs font-semibold flex items-center gap-1"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> Abrir na Galeria
                </button>
                <button
                  type="button"
                  onClick={() => onEditGalleryImage(msg.generatedImage!.id)}
                  className="min-h-[36px] px-3 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-bold flex items-center gap-1"
                >
                  <Pencil className="w-3.5 h-3.5" /> Editar
                </button>
              </div>
            </div>
          </div>
        )}

        {!isUser && msg.projectAction && (
          <div className="mt-3 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FolderKanban className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs font-semibold text-emerald-200 truncate">
                {msg.projectAction.action === 'created'
                  ? `Projeto criado: ${msg.projectAction.projectName}`
                  : `Projeto aberto: ${msg.projectAction.projectName}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenProjectImages(msg.projectAction!.projectId)}
              className="min-h-[34px] px-3 rounded-lg bg-emerald-500 text-zinc-950 text-xs font-bold shrink-0"
            >
              Abrir Imagens
            </button>
          </div>
        )}

        {!isUser && msg.previews && msg.previews.length > 0 && (
          <div className="mt-3 space-y-2.5">
            {msg.previews.map((prev) => {
              const isYt = prev.kind === 'youtube';
              const isPlayingInline = Boolean(inlineYoutubeIds[prev.id]);
              return (
                <div
                  key={prev.id}
                  className="rounded-2xl overflow-hidden bg-black/45 border border-white/12"
                >
                  {isYt && prev.embedUrl && (
                    <div className="relative w-full aspect-video bg-black">
                      {isPlayingInline ? (
                        <iframe
                          title={prev.title}
                          src={`${prev.embedUrl}&autoplay=1`}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="w-full h-full border-0"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onPlayInlineYoutube(prev.id)}
                          className="relative w-full h-full group"
                          aria-label={`Reproduzir vídeo ${prev.title}`}
                        >
                          {prev.thumbnailUrl && (
                            <img
                              src={prev.thumbnailUrl}
                              alt={prev.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                            />
                          )}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                            <span className="w-14 h-14 rounded-full bg-red-600 text-white flex items-center justify-center shadow-xl">
                              <Play className="w-6 h-6 fill-current ml-0.5" />
                            </span>
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="p-3 space-y-2 bg-[#0a0f0d]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                          {isYt ? (
                            <Youtube className="w-4 h-4 text-red-400 shrink-0" />
                          ) : (
                            <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                          )}
                          <span className="truncate">{prev.title}</span>
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                          {prev.authorOrDomain} ·{' '}
                          {prev.readStatus === 'full'
                            ? 'Leitura completa'
                            : prev.readStatus === 'partial'
                              ? 'Resumo extraído'
                              : 'Metadados'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenViewer(prev, 'visual')}
                        className="min-h-[36px] px-3 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-bold flex items-center gap-1.5"
                      >
                        {isYt ? (
                          <Play className="w-3.5 h-3.5" />
                        ) : (
                          <Globe className="w-3.5 h-3.5" />
                        )}
                        {isYt ? 'Abrir vídeo' : 'Visualizar página'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenViewer(prev, 'text')}
                        className="min-h-[36px] px-3 rounded-xl bg-sky-500/18 text-sky-300 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Texto lido
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!isUser && msg.sources && msg.sources.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-white/8 space-y-1.5">
            <p className="text-xs font-medium text-sky-300">
              Fontes consultadas · {msg.sources[0].date}
            </p>
            <div className="flex flex-col gap-1">
              {msg.sources.map((src, i) => (
                <a
                  key={`${src.url}_${i}`}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-zinc-300 hover:text-sky-300 flex items-center gap-1.5 min-w-0"
                >
                  <ExternalLink className="w-3 h-3 shrink-0 text-sky-400" />
                  <span className="truncate">{src.title}</span>
                  {src.origin && (
                    <span className="text-[11px] text-zinc-500 shrink-0">
                      · {src.origin}
                    </span>
                  )}
                </a>
              ))}
            </div>
          </div>
        )}

        {!isUser && (
          <div className="mt-3 pt-2 border-t border-white/6 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-500">
              {msg.providerLabel || 'Space Memory'} ·{' '}
              {new Date(msg.createdAt).toLocaleTimeString('pt-PT', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>

            {msg.feedback ? (
              <span className="text-xs text-emerald-400 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                {msg.feedback.vote === 'up' ? 'Fixe (aprendido)' : 'Não fixe (aprendido)'}
              </span>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Fixe"
                  onClick={() => onStartFeedback(msg.id, 'up')}
                  className="min-h-[36px] px-2.5 rounded-lg bg-white/4 hover:bg-emerald-500/15 text-zinc-300 hover:text-emerald-300 text-xs flex items-center gap-1 transition-colors"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  <span>Fixe</span>
                </button>
                <button
                  type="button"
                  aria-label="Não fixe"
                  onClick={() => onStartFeedback(msg.id, 'down')}
                  className="min-h-[36px] px-2.5 rounded-lg bg-white/4 hover:bg-amber-500/15 text-zinc-300 hover:text-amber-300 text-xs flex items-center gap-1 transition-colors"
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                  <span>Não fixe</span>
                </button>
              </div>
            )}
          </div>
        )}

        {!isUser && !msg.feedback && isFeedbackOpen && feedbackVote && (
          <div className="mt-2.5 p-2.5 rounded-xl bg-black/50 border border-white/10 space-y-2">
            <input
              type="text"
              value={feedbackNote}
              onChange={(e) => onChangeFeedbackNote(e.target.value)}
              placeholder={
                feedbackVote === 'up'
                  ? 'O que esteve fixe? (opcional)'
                  : 'O que devo melhorar para ficar fixe?'
              }
              className="w-full min-h-[38px] px-3 rounded-lg bg-[#090d0b] border border-white/10 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancelFeedback}
                className="min-h-[36px] px-3 rounded-lg text-xs text-zinc-400 hover:text-zinc-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => onSaveFeedback(msg.id, feedbackVote, feedbackNote.trim() || undefined)}
                className="min-h-[36px] px-3.5 rounded-lg bg-emerald-500 text-zinc-950 text-xs font-semibold"
              >
                Guardar lição
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

export const ChatView: React.FC<ChatViewProps> = ({
  userName,
  groqKey,
  projects,
  activeProject,
  activeConversation,
  activeRulesCount,
  lessonsCount,
  memoryFactsCount,
  webSearchEnabled,
  isThinking,
  thinkingStatus,
  streamingMessage,
  onToggleWebSearch,
  onStopThinking,
  onForceLocalNow,
  onSelectProject,
  onCreateProject,
  onRenameProject,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onDeleteConversation,
  onOpenGalleryImage,
  onOpenProjectImages,
  onEditGalleryImage,
  onSendMessage,
  onSubmitFeedback,
}) => {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [renameConvOpen, setRenameConvOpen] = useState(false);
  const [renameConvText, setRenameConvText] = useState('');
  const [viewerState, setViewerState] = useState<{
    item: WebPreviewItem;
    tab: 'visual' | 'text';
  } | null>(null);
  const [inlineYoutubeIds, setInlineYoutubeIds] = useState<Record<string, boolean>>({});
  const [videoAnalyzingText, setVideoAnalyzingText] = useState('');

  // Estado de microfone contínuo PT-PT + opção Groq Whisper
  const [listening, setListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState<'whisper' | 'speech' | null>(null);
  const [preferredVoiceEngine, setPreferredVoiceEngine] = useState<'speech' | 'whisper'>(() =>
    getSpeechRecognitionCtor() ? 'speech' : 'whisper'
  );
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceInterim, setVoiceInterim] = useState('');
  const [voiceError, setVoiceError] = useState('');

  const [feedbackDraftId, setFeedbackDraftId] = useState<string | null>(null);
  const [feedbackDraftVote, setFeedbackDraftVote] = useState<'up' | 'down' | null>(null);
  const [feedbackNote, setFeedbackNote] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wantListeningRef = useRef(false);
  const committedIndexesRef = useRef<Set<number>>(new Set());
  const lastFinalRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const restartTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const handlePlayInlineYoutube = useCallback((previewId: string) => {
    setInlineYoutubeIds((p) => ({ ...p, [previewId]: true }));
  }, []);

  const handleOpenViewer = useCallback((item: WebPreviewItem, tab: 'visual' | 'text') => {
    setViewerState({ item, tab });
  }, []);

  const handleStartFeedback = useCallback((msgId: string, vote: 'up' | 'down') => {
    setFeedbackDraftId(msgId);
    setFeedbackDraftVote(vote);
    setFeedbackNote('');
  }, []);

  const handleCancelFeedback = useCallback(() => {
    setFeedbackDraftId(null);
    setFeedbackDraftVote(null);
  }, []);

  const handleSaveFeedback = useCallback(
    (msgId: string, vote: 'up' | 'down', note?: string) => {
      onSubmitFeedback(msgId, vote, note);
      setFeedbackDraftId(null);
      setFeedbackDraftVote(null);
      setFeedbackNote('');
    },
    [onSubmitFeedback]
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: streamingMessage ? 'auto' : 'smooth' });
  }, [activeConversation.id, activeConversation.messages.length, isThinking, streamingMessage]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(128, Math.max(44, el.scrollHeight))}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      wantListeningRef.current = false;
      if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
      if (timerRef.current) window.clearInterval(timerRef.current);
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignora fecho
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const conversations = activeProject.conversations || [activeConversation];
  const filteredMessages = searchQuery.trim()
    ? activeConversation.messages.filter((m) =>
        m.content.toLowerCase().includes(searchQuery.trim().toLowerCase())
      )
    : activeConversation.messages;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const loaded: ChatAttachment[] = [];
    for (const file of files.slice(0, 3)) {
      if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.readAsDataURL(file);
        });
        const dims = await new Promise<{ width: number; height: number }>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ width: img.width, height: img.height });
          img.onerror = () => resolve({ width: 0, height: 0 });
          img.src = dataUrl;
        });
        loaded.push({
          id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          kind: 'image',
          mimeType: file.type,
          size: file.size,
          dataUrl,
          width: dims.width,
          height: dims.height,
        });
      } else if (file.type.startsWith('video/')) {
        setVideoAnalyzingText(`A processar vídeo ${file.name}…`);
        const videoAtt = await analyzeLocalVideoFile(
          file,
          groqKey,
          transcribeAudioWithGroq,
          (msg) => setVideoAnalyzingText(msg)
        );
        loaded.push(videoAtt);
        setVideoAnalyzingText('');
      } else {
        const textContent = await file.text().catch(() => '');
        loaded.push({
          id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          kind: 'file',
          mimeType: file.type || 'text/plain',
          size: file.size,
          textContent,
        });
      }
    }

    setAttachments((prev) => [...prev, ...loaded].slice(0, 4));
    e.target.value = '';
  };

  const stopVoiceCapture = () => {
    wantListeningRef.current = false;
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (voiceMode === 'whisper' && mediaRecorderRef.current) {
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setListening(false);
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Já terminado
      }
      recognitionRef.current = null;
    }
    setListening(false);
    setVoiceInterim('');
    setVoiceMode(null);
  };

  const startWebSpeechSession = () => {
    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      setVoiceError('Reconhecimento de voz contínuo indisponível neste navegador.');
      wantListeningRef.current = false;
      setListening(false);
      return false;
    }

    committedIndexesRef.current.clear();
    const rec = new SpeechRec();
    rec.lang = 'pt-PT';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    rec.onresult = (event) => {
      const newlyFinalized: string[] = [];
      const interimParts: string[] = [];

      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (!res) continue;

        if (res.isFinal) {
          if (!committedIndexesRef.current.has(i)) {
            committedIndexesRef.current.add(i);
            const best = pickBestPtTranscript(res);
            const now = Date.now();
            if (
              best &&
              !(
                now - lastFinalRef.current.time < 1800 &&
                best.toLowerCase() === lastFinalRef.current.text.toLowerCase()
              )
            ) {
              lastFinalRef.current = { text: best, time: now };
              newlyFinalized.push(best);
            }
          }
        } else {
          const interimText = normalizePtTranscript(res[0]?.transcript || '');
          if (interimText) interimParts.push(interimText);
        }
      }

      if (newlyFinalized.length > 0) {
        const combinedFinal = newlyFinalized.join(' ');
        setInput((prev) => smartAppendTranscript(prev, combinedFinal));
      }
      setVoiceInterim(interimParts.join(' '));
    };

    rec.onerror = (e) => {
      const code = e.error || '';
      // Ignora pausas temporárias para manter escuta contínua sem cortar palavras
      if ((code === 'no-speech' || code === 'aborted') && wantListeningRef.current) {
        return;
      }
      wantListeningRef.current = false;
      setListening(false);
      setVoiceInterim('');
      setVoiceMode(null);
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setVoiceError('Permissão do microfone negada. Autoriza o microfone no navegador.');
      } else if (code === 'audio-capture') {
        setVoiceError('Nenhum microfone detetado neste aparelho.');
      } else if (code && code !== 'no-speech' && code !== 'aborted') {
        setVoiceError(`Erro do microfone (${code}).`);
      }
    };

    rec.onend = () => {
      recognitionRef.current = null;
      setVoiceInterim('');
      if (wantListeningRef.current) {
        if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = window.setTimeout(() => {
          if (wantListeningRef.current) {
            startWebSpeechSession();
          }
        }, 160);
      } else {
        setListening(false);
        setVoiceMode(null);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      return true;
    } catch {
      wantListeningRef.current = false;
      setListening(false);
      setVoiceMode(null);
      setVoiceError('Não foi possível iniciar a escuta contínua. Toca novamente.');
      return false;
    }
  };

  const startWhisperCapture = async () => {
    if (!groqKey.trim() || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setVoiceError('Áudio muito curto. Toca no microfone, fala e depois pára.');
          setVoiceMode(null);
          return;
        }
        setTranscribing(true);
        try {
          const text = await transcribeAudioWithGroq(blob, groqKey);
          if (text) {
            setInput((prev) => smartAppendTranscript(prev, text));
          } else {
            setVoiceError('Não detetei fala no áudio gravado.');
          }
        } catch (err) {
          setVoiceError(
            err instanceof Error ? `Erro na transcrição: ${err.message}` : 'Erro ao transcrever voz.'
          );
        } finally {
          setTranscribing(false);
          setVoiceMode(null);
        }
      };

      mediaRecorderRef.current = recorder;
      setVoiceMode('whisper');
      setRecordSeconds(0);
      setListening(true);
      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
      return true;
    } catch {
      setVoiceError('Permissão de microfone negada ou indisponível neste ecrã.');
      return false;
    }
  };

  const handleVoiceToggle = async (forcedEngine?: 'speech' | 'whisper') => {
    setVoiceError('');

    if (listening && !forcedEngine) {
      stopVoiceCapture();
      return;
    }

    if (listening && forcedEngine) {
      stopVoiceCapture();
    }

    const engine =
      forcedEngine ||
      (preferredVoiceEngine === 'whisper' && groqKey.trim()
        ? 'whisper'
        : getSpeechRecognitionCtor()
          ? 'speech'
          : 'whisper');

    if (engine === 'speech' && getSpeechRecognitionCtor()) {
      wantListeningRef.current = true;
      setVoiceMode('speech');
      setListening(true);
      const started = startWebSpeechSession();
      if (started) return;
    }

    if (groqKey.trim()) {
      const startedWhisper = await startWhisperCapture();
      if (startedWhisper) return;
    }

    if (!getSpeechRecognitionCtor() && !groqKey.trim()) {
      setVoiceError('Microfone indisponível neste navegador sem chave Groq.');
    }
  };

  const handleSend = () => {
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || isThinking) return;
    if (listening) stopVoiceCapture();
    onSendMessage(trimmed || 'Analisa este anexo.', attachments);
    setInput('');
    setAttachments([]);
    setVoiceError('');
  };

  const handleCreateProjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newProjectName.trim();
    if (!name) return;
    onCreateProject(name);
    setNewProjectName('');
    setNewProjectOpen(false);
  };

  const handleRenameProjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = renameText.trim();
    if (!name) return;
    onRenameProject(activeProject.id, name);
    setRenameOpen(false);
    setRenameText('');
  };

  const handleRenameConversationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = renameConvText.trim();
    if (!clean) return;
    onRenameConversation(activeConversation.id, clean);
    setRenameConvOpen(false);
    setRenameConvText('');
  };

  const formatTimer = (sec: number) =>
    `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="flex flex-col h-full w-full max-w-4xl mx-auto">
      <div className="px-3 pt-2 pb-1.5 flex items-center gap-2 border-b border-white/6">
        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-2">
          {projects.map((proj) => {
            const active = proj.id === activeProject.id;
            return (
              <button
                key={proj.id}
                type="button"
                onClick={() => onSelectProject(proj.id)}
                className={`min-h-[38px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-emerald-500 text-zinc-950 font-semibold'
                    : 'bg-[#0f1613] text-zinc-300 border border-white/8 hover:bg-white/8'
                }`}
              >
                {proj.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setRenameOpen((v) => !v);
              setRenameText(activeProject.name);
              setNewProjectOpen(false);
            }}
            aria-label="Renomear projeto atual"
            title="Renomear projeto atual"
            className="min-h-[38px] min-w-[38px] rounded-full text-xs text-sky-300 bg-sky-500/10 border border-sky-400/20 hover:bg-sky-500/20 flex items-center justify-center shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setNewProjectOpen((v) => !v);
              setRenameOpen(false);
            }}
            className="min-h-[38px] px-3 rounded-full text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20 whitespace-nowrap shrink-0 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo projeto
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setSearchOpen((v) => !v);
            setSearchQuery('');
          }}
          aria-label="Pesquisar na conversa"
          className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0f1613] border border-white/8 text-zinc-300 hover:text-white flex items-center justify-center shrink-0"
        >
          {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
        </button>
      </div>

      {/* Barra compacta de gestão da conversa ativa (trocar, renomear, nova ou apagar com X) */}
      <div className="px-3 py-1.5 flex items-center gap-1.5 border-b border-white/6 bg-[#070b09]">
        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-1">
          {conversations.map((conv) => {
            const isCurr = conv.id === activeConversation.id;
            return (
              <div
                key={conv.id}
                className={`inline-flex items-center rounded-lg border shrink-0 ${
                  isCurr
                    ? 'bg-sky-500/14 border-sky-400/35 text-sky-200'
                    : 'bg-[#0d1411] border-white/8 text-zinc-400'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className="min-h-[32px] px-2.5 text-xs font-medium max-w-[170px] truncate"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteConversation(conv.id)}
                  aria-label={`Eliminar conversa ${conv.title}`}
                  title="Eliminar conversa"
                  className="min-h-[32px] min-w-[28px] pr-1 text-zinc-400 hover:text-red-400 flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setRenameConvOpen((v) => !v);
            setRenameConvText(activeConversation.title);
            setRenameOpen(false);
            setNewProjectOpen(false);
          }}
          aria-label="Renomear conversa atual"
          title="Renomear conversa atual"
          className="min-h-[34px] min-w-[34px] rounded-lg bg-white/6 hover:bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onCreateConversation()}
          aria-label="Nova conversa"
          title="Nova conversa"
          className="min-h-[34px] px-2.5 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-emerald-300 text-xs font-medium flex items-center gap-1 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Nova</span>
        </button>
      </div>

      {renameConvOpen && (
        <form onSubmit={handleRenameConversationSubmit} className="px-3 py-2 flex items-center gap-2 border-b border-white/6 bg-[#0a0f0d]">
          <input
            type="text"
            value={renameConvText}
            onChange={(e) => setRenameConvText(e.target.value)}
            placeholder="Nome da conversa…"
            autoFocus
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-xl bg-sky-400 text-zinc-950 text-xs font-semibold whitespace-nowrap"
          >
            Guardar
          </button>
        </form>
      )}

      {renameOpen && (
        <form onSubmit={handleRenameProjectSubmit} className="px-3 py-2 flex items-center gap-2 border-b border-white/6 bg-[#0a0f0d]">
          <input
            type="text"
            value={renameText}
            onChange={(e) => setRenameText(e.target.value)}
            placeholder="Novo nome do projeto…"
            autoFocus
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-xl bg-sky-400 text-zinc-950 text-xs font-semibold whitespace-nowrap"
          >
            Renomear
          </button>
        </form>
      )}

      {newProjectOpen && (
        <form onSubmit={handleCreateProjectSubmit} className="px-3 py-2 flex items-center gap-2 border-b border-white/6 bg-[#0a0f0d]">
          <input
            type="text"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            placeholder="Nome do projeto…"
            autoFocus
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold whitespace-nowrap"
          >
            Criar
          </button>
        </form>
      )}

      {searchOpen && (
        <div className="px-3 py-2 border-b border-white/6 bg-[#0a0f0d]">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Procurar mensagens nesta conversa…"
            autoFocus
            className="w-full min-h-[40px] px-3 rounded-xl bg-black/60 border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-3 sm:px-5 pt-4 pb-44 space-y-4">
        {filteredMessages.length === 0 ? (
          <div className="min-h-full flex flex-col justify-center max-w-xl mx-auto py-4">
            <div className="flex items-center gap-3.5">
              <div className="p-2 rounded-2xl bg-[#0c1411] border border-white/10 shrink-0">
                <Mascot size={38} />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-50 tracking-tight text-balance">
                  Olá, {userName}
                </h1>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {activeProject.name} · {activeRulesCount}{' '}
                  {activeRulesCount === 1 ? 'regra ativa' : 'regras ativas'} · {memoryFactsCount}{' '}
                  {memoryFactsCount === 1 ? 'memória' : 'memórias'} · {lessonsCount}{' '}
                  {lessonsCount === 1 ? 'lição' : 'lições'}
                </p>
                {activeProject.memorySummary && (
                  <p className="mt-1 text-xs text-emerald-300/90 line-clamp-2">
                    {activeProject.memorySummary}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {STARTER_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.title}
                    type="button"
                    onClick={() => onSendMessage(card.prompt, [])}
                    className="min-h-[68px] p-3.5 rounded-2xl bg-[#0c120f] border border-white/8 hover:border-emerald-500/35 text-left flex items-start gap-3 transition-colors"
                  >
                    <div className={`mt-0.5 shrink-0 ${card.accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-100">{card.title}</p>
                      <p className="mt-0.5 text-xs text-zinc-400 line-clamp-1">{card.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-3.5 flex items-center gap-2 overflow-x-auto no-scrollbar pr-6 pb-1">
              {QUICK_CHIPS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onSendMessage(item.prompt, [])}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white/4 border border-white/8 hover:border-sky-400/40 text-xs font-medium text-zinc-300 whitespace-nowrap shrink-0 transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          filteredMessages.map((msg) => {
            const isFeedbackOpen = feedbackDraftId === msg.id;
            return (
              <MemoMessageBubble
                key={msg.id}
                msg={msg}
                inlineYoutubeIds={inlineYoutubeIds}
                isFeedbackOpen={isFeedbackOpen}
                feedbackVote={isFeedbackOpen ? feedbackDraftVote : null}
                feedbackNote={isFeedbackOpen ? feedbackNote : ''}
                onPlayInlineYoutube={handlePlayInlineYoutube}
                onOpenViewer={handleOpenViewer}
                onOpenGalleryImage={onOpenGalleryImage}
                onOpenProjectImages={onOpenProjectImages}
                onEditGalleryImage={onEditGalleryImage}
                onStartFeedback={handleStartFeedback}
                onChangeFeedbackNote={setFeedbackNote}
                onCancelFeedback={handleCancelFeedback}
                onSaveFeedback={handleSaveFeedback}
              />
            );
          })
        )}

        {isThinking && streamingMessage ? (
          <div className="flex flex-col items-start">
            <div className="max-w-[94%] sm:max-w-[84%] w-full sm:w-auto rounded-2xl px-4 py-3 bg-[#0c120f] border border-emerald-500/30 text-zinc-100 space-y-2.5">
              <div className="space-y-2.5">
                {parseMessageSegments(streamingMessage.content, true).map((seg, idx) =>
                  seg.type === 'code' ? (
                    <CodeBlockCard
                      key={`stream_code_${idx}`}
                      language={seg.language || 'txt'}
                      initialCode={seg.content}
                    />
                  ) : (
                    <RichMarkdownBlock key={`stream_txt_${idx}`} text={seg.content} />
                  )
                )}
              </div>
              <div className="pt-2 border-t border-white/8 flex items-center justify-between gap-2">
                <span className="text-[11px] text-emerald-300">
                  {streamingMessage.providerLabel} · a escrever ao vivo…
                </span>
                <button
                  type="button"
                  onClick={onStopThinking}
                  className="min-h-[30px] px-2.5 rounded-lg bg-white/8 hover:bg-red-500/20 text-zinc-300 hover:text-red-200 text-[11px] font-semibold"
                >
                  Parar
                </button>
              </div>
            </div>
          </div>
        ) : (
          isThinking && (
            <div className="flex items-start">
              <div className="rounded-2xl px-4 py-3 bg-[#0c120f] border border-white/10 w-80 max-w-full space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-zinc-200 truncate">
                    {thinkingStatus || 'A pensar…'}
                  </p>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onForceLocalNow && (
                      <button
                        type="button"
                        onClick={onForceLocalNow}
                        title="Responder imediatamente com o motor local"
                        className="min-h-[30px] px-2.5 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-semibold flex items-center gap-1"
                      >
                        <Zap className="w-3 h-3" />
                        Local já
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onStopThinking}
                      className="min-h-[30px] px-2.5 rounded-lg bg-white/8 hover:bg-red-500/20 text-zinc-300 hover:text-red-200 text-[11px] font-semibold"
                    >
                      Parar
                    </button>
                  </div>
                </div>
                <div className="h-1 w-full rounded-full bg-white/8 overflow-hidden">
                  <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 animate-thinking-bar" />
                </div>
              </div>
            </div>
          )
        )}
        <div ref={endRef} />
      </div>

      {/* Compositor flutuante com feedback claro de voz e anexos */}
      <div className="fixed bottom-[64px] left-0 right-0 z-20 px-3 pb-2 pointer-events-none">
        <div className="max-w-4xl mx-auto pointer-events-auto space-y-1.5">
          {(listening || transcribing || voiceInterim || voiceError) && (
            <div className="px-3.5 py-2 rounded-2xl bg-[#0e1512]/95 border border-sky-400/35 text-xs flex items-center justify-between gap-2">
              {voiceError ? (
                <span className="text-red-300 flex-1">{voiceError}</span>
              ) : transcribing ? (
                <span className="text-sky-300 flex-1">A transcrever áudio literal em PT-PT…</span>
              ) : (
                <div className="min-w-0 flex-1">
                  <p className="text-emerald-300 truncate">
                    {voiceMode === 'whisper'
                      ? `A gravar PT-PT (${formatTimer(recordSeconds)}) · toca em Parar para transcrever`
                      : voiceInterim || 'Escuta contínua PT-PT ativa… podes falar normalmente'}
                  </p>
                </div>
              )}
              <div className="flex items-center gap-1.5 shrink-0">
                {listening && groqKey.trim() && getSpeechRecognitionCtor() && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextEngine = voiceMode === 'speech' ? 'whisper' : 'speech';
                      setPreferredVoiceEngine(nextEngine);
                      void handleVoiceToggle(nextEngine);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/8 text-sky-300 font-medium"
                  >
                    {voiceMode === 'speech' ? 'Groq Whisper' : 'Contínuo PT-PT'}
                  </button>
                )}
                {listening && (
                  <button
                    type="button"
                    onClick={stopVoiceCapture}
                    className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-200 font-semibold"
                  >
                    Parar
                  </button>
                )}
              </div>
            </div>
          )}

          {videoAnalyzingText && (
            <div className="px-3.5 py-2 rounded-2xl bg-[#0e1512]/95 border border-emerald-400/35 text-xs text-emerald-300">
              {videoAnalyzingText}
            </div>
          )}

          {attachments.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-1">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#101714] border border-white/12 text-xs text-zinc-200 shrink-0"
                >
                  {att.kind === 'image' && att.dataUrl ? (
                    <img src={att.dataUrl} alt={att.name} className="w-6 h-6 rounded object-cover" />
                  ) : att.kind === 'video' ? (
                    <Film className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <FileText className="w-4 h-4 text-sky-400" />
                  )}
                  <span className="max-w-[110px] truncate">{att.name}</span>
                  <button
                    type="button"
                    aria-label="Remover anexo"
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    className="p-0.5 text-zinc-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-end gap-1.5 p-1.5 rounded-[26px] bg-[#0e1512]/95 backdrop-blur-md border border-white/12 shadow-2xl shadow-black/60">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*,.txt,.md,.json,.js,.ts,.tsx,.py,.html,.css,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Anexar imagem, vídeo ou ficheiro"
              className="min-h-[44px] min-w-[44px] rounded-full bg-white/6 hover:bg-white/12 text-zinc-200 flex items-center justify-center shrink-0 transition-colors"
            >
              <Plus className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onToggleWebSearch}
              aria-label={webSearchEnabled ? 'Pesquisa web automática ativa' : 'Pesquisa web desligada'}
              title={webSearchEnabled ? 'Pesquisa na internet ativa' : 'Pesquisa na internet desligada'}
              className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                webSearchEnabled
                  ? 'bg-sky-500/18 text-sky-300 border border-sky-400/30'
                  : 'bg-white/4 text-zinc-500'
              }`}
            >
              <Globe className="w-4 h-4" />
            </button>

            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              rows={1}
              lang="pt-PT"
              autoCorrect="off"
              autoComplete="off"
              autoCapitalize="sentences"
              spellCheck={false}
              placeholder="Escreve, cola um link/YouTube ou dita…"
              className="flex-1 max-h-32 min-h-[44px] py-2.5 px-2 bg-transparent text-[15px] text-zinc-100 placeholder:text-zinc-500 resize-none focus:outline-none"
            />

            <button
              type="button"
              onClick={() => void handleVoiceToggle()}
              disabled={transcribing}
              aria-label={listening ? 'Parar ditado' : 'Ditar por voz'}
              className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                listening
                  ? 'bg-red-500 text-white'
                  : transcribing
                    ? 'bg-sky-500/30 text-sky-200'
                    : 'bg-white/6 hover:bg-white/12 text-zinc-300'
              }`}
            >
              {listening ? (
                voiceMode === 'whisper' ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <MicOff className="w-5 h-5" />
                )
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleSend}
              disabled={(!input.trim() && attachments.length === 0) || isThinking}
              aria-label="Enviar mensagem"
              className="min-h-[44px] min-w-[44px] rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-500/25 disabled:text-zinc-500 text-zinc-950 flex items-center justify-center shrink-0 transition-colors"
            >
              <ArrowUp className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        </div>
      </div>

      <LinkVideoModal
        item={viewerState?.item ?? null}
        initialTab={viewerState?.tab ?? 'visual'}
        onClose={() => setViewerState(null)}
      />
    </div>
  );
};
