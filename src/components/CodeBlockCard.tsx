import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Code2, Copy, Download, Pencil, Play, X } from 'lucide-react';

interface CodeBlockCardProps {
  language: string;
  initialCode: string;
}

export const CodeBlockCard: React.FC<CodeBlockCardProps> = React.memo(({ language, initialCode }) => {
  const [code, setCode] = useState(initialCode);
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (!editing) {
      setCode(initialCode);
    }
  }, [initialCode, editing]);

  const lines = code.split('\n');
  const langLabel = (language || 'código').toLowerCase();
  const isWebRunnable = ['html', 'htm', 'svg', 'javascript', 'js', 'css'].includes(langLabel);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const extMap: Record<string, string> = {
      html: 'html',
      htm: 'html',
      javascript: 'js',
      js: 'js',
      typescript: 'ts',
      ts: 'ts',
      python: 'py',
      py: 'py',
      css: 'css',
      svg: 'svg',
      json: 'json',
    };
    const ext = extMap[langLabel] || 'txt';
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `space-memory-codigo.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildSandboxHtml = (): string => {
    if (langLabel === 'html' || langLabel === 'htm') return code;
    if (langLabel === 'svg') {
      return `<!doctype html><html><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#050706;">${code}</body></html>`;
    }
    if (langLabel === 'css') {
      return `<!doctype html><html><head><style>${code}</style></head><body><div class="preview">Pré-visualização CSS</div></body></html>`;
    }
    return `<!doctype html><html><body style="background:#050706;color:#e4e4e7;font-family:monospace;padding:16px;"><pre id="out"></pre><script>
      const out = document.getElementById('out');
      const log = console.log;
      console.log = (...args) => { out.textContent += args.map(a => typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)).join(' ') + '\\n'; log(...args); };
      try { ${code} } catch (e) { out.textContent += 'Erro: ' + e.message; }
    </script></body></html>`;
  };

  return (
    <div className="my-2.5 rounded-xl border border-white/10 bg-[#080c0a] overflow-hidden">
      {/* Cabeçalho compacto do bloco */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/8 bg-[#0e1512]">
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-mono text-zinc-200 truncate">
            {langLabel} · {lines.length} linhas
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-sky-300 hover:bg-white/5 flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          {expanded ? (
            <>
              Recolher <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              Mostrar tudo <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Pré-visualização recolhida ou completa */}
      {editing ? (
        <div className="p-2.5">
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            rows={10}
            spellCheck={false}
            className="w-full rounded-lg bg-black/70 border border-emerald-500/40 p-2.5 text-xs font-mono text-emerald-100 focus:outline-none focus:border-emerald-400"
          />
        </div>
      ) : (
        <pre className="px-3 py-2.5 text-xs font-mono text-zinc-200 overflow-x-auto leading-relaxed">
          <code>
            {expanded
              ? code
              : `${lines.slice(0, 3).join('\n')}${lines.length > 3 ? '\n…' : ''}`}
          </code>
        </pre>
      )}

      {/* Ações diretas */}
      <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 border-t border-white/8 bg-[#0b100e]">
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-[40px] px-3 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1.5 whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>

        <button
          type="button"
          onClick={() => {
            setEditing((v) => !v);
            if (!editing) setExpanded(true);
          }}
          className="min-h-[40px] px-3 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1.5 whitespace-nowrap"
        >
          <Pencil className="w-3.5 h-3.5" />
          {editing ? 'Concluir' : 'Editar'}
        </button>

        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          disabled={!isWebRunnable}
          title={
            isWebRunnable
              ? 'Executar código em sandbox segura'
              : 'Execução direta disponível para HTML, SVG, CSS e JavaScript'
          }
          className="min-h-[40px] px-3 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5" />
          Testar no browser
        </button>

        <button
          type="button"
          onClick={handleDownload}
          className="min-h-[40px] px-3 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-zinc-200 flex items-center gap-1.5 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Descarregar
        </button>
      </div>

      {/* Modal de teste seguro no browser */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex flex-col">
          <div className="flex items-center justify-between px-4 h-14 border-b border-white/10 bg-[#0c110f]">
            <span className="text-sm font-semibold text-zinc-100">Pré-visualização no browser</span>
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="min-h-[44px] px-3 rounded-xl bg-white/10 text-zinc-100 text-xs font-medium flex items-center gap-1.5"
            >
              <X className="w-4 h-4" />
              Fechar
            </button>
          </div>
          <iframe
            title="Pré-visualização de código"
            sandbox="allow-scripts"
            srcDoc={buildSandboxHtml()}
            className="flex-1 w-full bg-[#050706] border-0"
          />
        </div>
      )}
    </div>
  );
});
