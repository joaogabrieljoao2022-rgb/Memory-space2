import React, { useEffect, useState } from 'react';
import { ExternalLink, FileText, Globe, Play, Youtube, X } from 'lucide-react';
import { WebPreviewItem } from '../types/spaceMemory';

interface LinkVideoModalProps {
  item: WebPreviewItem | null;
  initialTab?: 'visual' | 'text';
  onClose: () => void;
}

export const LinkVideoModal: React.FC<LinkVideoModalProps> = ({
  item,
  initialTab = 'visual',
  onClose,
}) => {
  const [tab, setTab] = useState<'visual' | 'text'>(initialTab);

  useEffect(() => {
    if (item) {
      setTab(initialTab);
    }
  }, [item, initialTab]);

  if (!item) return null;

  const isYoutube = item.kind === 'youtube';

  return (
    <div className="fixed inset-0 z-50 bg-[#050706]/96 backdrop-blur-md flex flex-col pt-safe pb-safe">
      <header className="h-14 px-3.5 border-b border-white/10 bg-[#0a0f0d] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {isYoutube ? (
            <Youtube className="w-5 h-5 text-red-400 shrink-0" />
          ) : (
            <Globe className="w-5 h-5 text-sky-400 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-100 truncate">{item.title}</p>
            <p className="text-[11px] text-zinc-400 truncate">{item.authorOrDomain}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3 rounded-xl bg-white/8 hover:bg-white/14 text-sky-300 text-xs font-medium flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Abrir original</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualizador"
            className="min-h-[40px] px-3 rounded-xl bg-white/10 text-zinc-100 text-xs font-semibold flex items-center gap-1"
          >
            <X className="w-4 h-4" />
            Fechar
          </button>
        </div>
      </header>

      <div className="px-3 py-2 border-b border-white/8 bg-[#080c0a] flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setTab('visual')}
          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            tab === 'visual'
              ? 'bg-emerald-500 text-zinc-950'
              : 'bg-white/6 text-zinc-300 hover:bg-white/10'
          }`}
        >
          {isYoutube ? <Play className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
          {isYoutube ? 'Ver vídeo' : 'Página ao vivo'}
        </button>

        <button
          type="button"
          onClick={() => setTab('text')}
          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            tab === 'text'
              ? 'bg-sky-400 text-zinc-950'
              : 'bg-white/6 text-zinc-300 hover:bg-white/10'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          {isYoutube ? 'Transcrição e contexto lido' : 'Leitura limpa do site'}
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {tab === 'visual' ? (
          isYoutube && item.embedUrl ? (
            <div className="flex-1 flex flex-col items-center justify-center p-3 sm:p-6 bg-black">
              <div className="w-full max-w-3xl aspect-video rounded-2xl overflow-hidden border border-white/12 shadow-2xl">
                <iframe
                  title={item.title}
                  src={item.embedUrl}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
              <p className="mt-3 text-xs text-zinc-400 text-center max-w-xl">
                A reproduzir dentro da Space Memory. Muda para o separador{' '}
                <strong className="text-sky-300">Transcrição e contexto lido</strong> para veres o texto extraído do início ao fim.
              </p>
            </div>
          ) : item.kind === 'google' ? (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-3xl w-full mx-auto space-y-3">
              <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-400/25 text-xs text-sky-200">
                O Google bloqueia incorporação direta em iframe por segurança, mas a Space Memory já extraiu os resultados e a pesquisa abaixo para conseguires ler e perguntar sobre ela.
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-200 bg-[#0b100e] border border-white/10 rounded-2xl p-4">
                {item.extractedText}
              </pre>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3.5 py-2 bg-[#0b100e] border-b border-white/8 text-[11px] text-zinc-400 flex items-center justify-between gap-2">
                <span>
                  Se este site bloquear incorporação em janela, toca em{' '}
                  <strong className="text-sky-300">Leitura limpa do site</strong>.
                </span>
              </div>
              <iframe
                title={item.title}
                src={item.url}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                referrerPolicy="no-referrer"
                className="flex-1 w-full bg-white border-0"
              />
            </div>
          )
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-3xl w-full mx-auto space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
              <span>
                Estado:{' '}
                <strong className="text-emerald-300">
                  {item.readStatus === 'full'
                    ? 'Leitura completa extraída'
                    : item.readStatus === 'partial'
                      ? 'Leitura parcial extraída'
                      : 'Metadados lidos'}
                </strong>
              </span>
              <span className="font-mono">{item.extractedText.length} carateres</span>
            </div>
            <div className="p-4 rounded-2xl bg-[#0c120f] border border-white/10">
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-100 break-words">
                {item.extractedText}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
