import {
  AppSettings,
  ChatAttachment,
  ChatMessage,
  LearnedLesson,
  MemoryProfile,
  Project,
  UserRule,
  WebPreviewItem,
  WebSource,
} from '../types/spaceMemory';
import { buildMemoryPromptBlock } from './memoryEngine';
import { buildLocalIntelligentResponse } from './localEngine';
import { extractUrlsFromText, readLinkOrVideo } from './webReader';

export { buildLocalIntelligentResponse };

export interface ChatResponseResult {
  content: string;
  providerLabel: string;
  sources?: WebSource[];
  previews?: WebPreviewItem[];
  searchNote?: string;
}

const providerCooldownUntil = new Map<string, number>();
const webSearchCache = new Map<
  string,
  { sources: WebSource[]; previews: WebPreviewItem[]; note?: string; expiresAt: number }
>();

export function resetProviderCooldowns(): void {
  providerCooldownUntil.clear();
}

function isProviderCoolingDown(key: string): boolean {
  const until = providerCooldownUntil.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    providerCooldownUntil.delete(key);
    return false;
  }
  return true;
}

function markProviderFailed(key: string, cooldownMs = 120_000): void {
  providerCooldownUntil.set(key, Date.now() + cooldownMs);
}

function markProviderHealthy(key: string): void {
  providerCooldownUntil.delete(key);
}

export interface RealImageResult {
  imageUrl: string;
  provider: string;
  width: number;
  height: number;
}

export class RealImageError extends Error {
  details: string[];
  constructor(message: string, details: string[]) {
    super(message);
    this.details = details;
  }
}

function formatPtDate(date = new Date()): string {
  return date.toLocaleDateString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10000,
  externalSignal?: AbortSignal
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new DOMException('Pedido cancelado pelo utilizador.', 'AbortError');
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Falha ao ler imagem gerada.'));
    reader.readAsDataURL(blob);
  });
}

function isTechnicalOrCodeQuery(prompt: string): boolean {
  return /(c[óo]digo|jogo|tiros|shooter|canvas|three\.?js|webgl|python|javascript|typescript|react|html|css|api|github|reposit[óo]rio|biblioteca|tutorial|documenta[çc][ãa]o|algoritmo|f[íi]sica|colis[õo]es|shader|svg|android|apk)/i.test(
    prompt
  );
}

export function shouldRunWebSearch(prompt: string): boolean {
  if (extractUrlsFromText(prompt).length > 0) return true;
  if (
    /(pesquisa|procura|busca|internet|na web|fontes|refer[êe]ncias|not[íi]cias|atual|hoje|pre[çc]o|quem [ée]|o que [ée]|quando foi|documenta[çc][ãa]o|melhor(?:es)?\s+(?:forma|motor|biblioteca|ferramenta))/i.test(
      prompt
    )
  ) {
    return true;
  }
  return false;
}

export async function searchWebWithSources(
  query: string,
  settings: AppSettings,
  signal?: AbortSignal
): Promise<{ sources: WebSource[]; previews: WebPreviewItem[]; note?: string }> {
  const cacheKey = `${query.trim().toLowerCase()}::${settings.renderApiUrl.trim()}`;
  const cached = webSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { sources: cached.sources, previews: cached.previews, note: cached.note };
  }

  const today = formatPtDate();
  const urls = extractUrlsFromText(query);
  const cleanQuery = query
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^(pesquisa|procura na internet|procura|busca|diz-me sobre|l[êe] este link|v[êe] este v[íi]deo|resume este (?:link|site|v[íi]deo))\s+/i, '')
    .trim();

  const previews: WebPreviewItem[] = [];
  const tasks: Promise<WebSource[]>[] = [];

  // 1. Ler URLs colados no chat (sites, Google e vídeos do YouTube com transcrição)
  if (urls.length > 0) {
    tasks.push(
      Promise.all(urls.map((u) => readLinkOrVideo(u, settings, signal))).then((items) => {
        const sourcesFromLinks: WebSource[] = [];
        for (const item of items) {
          previews.push(item);
          sourcesFromLinks.push({
            title: item.title,
            url: item.url,
            snippet: item.extractedText.slice(0, 420),
            fullContent: item.extractedText,
            date: today,
            origin:
              item.kind === 'youtube'
                ? 'YouTube'
                : item.kind === 'google'
                  ? 'Google Web'
                  : item.authorOrDomain,
          });
        }
        return sourcesFromLinks;
      })
    );
  }

  if (cleanQuery.length >= 2) {
    // 2. Servidor Render próprio (se configurado e sem cooldown)
    if (settings.renderApiUrl.trim() && !isProviderCoolingDown('render_search')) {
      tasks.push(
        (async () => {
          try {
            const base = settings.renderApiUrl.trim().replace(/\/$/, '');
            const res = await fetchWithTimeout(
              `${base}/search?q=${encodeURIComponent(cleanQuery)}`,
              {},
              2000,
              signal
            );
            if (!res.ok) {
              markProviderFailed('render_search', 180_000);
              return [];
            }
            const data = (await res.json()) as {
              results?: Array<{ title?: string; url?: string; snippet?: string }>;
            };
            return (data.results ?? []).slice(0, 3).map((item) => ({
              title: item.title || 'Resultado Web',
              url: item.url || base,
              snippet: (item.snippet || '').slice(0, 320),
              date: today,
              origin: 'Render Web',
            }));
          } catch {
            markProviderFailed('render_search', 180_000);
            return [];
          }
        })()
      );
    }

    // 3. Wikipedia PT + fallback EN
    tasks.push(
      (async () => {
        for (const lang of ['pt', 'en']) {
          try {
            const wikiUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
              cleanQuery
            )}&srlimit=2&utf8=1&format=json&origin=*`;
            const res = await fetchWithTimeout(wikiUrl, {}, 2400, signal);
            if (!res.ok) continue;
            const data = (await res.json()) as {
              query?: { search?: Array<{ title: string; snippet: string; pageid: number }> };
            };
            const items = data.query?.search ?? [];
            if (items.length > 0) {
              return items.map((item) => ({
                title: item.title,
                url: `https://${lang}.wikipedia.org/?curid=${item.pageid}`,
                snippet: item.snippet.replace(/<[^>]+>/g, ''),
                date: today,
                origin: `Wikipedia ${lang.toUpperCase()}`,
              }));
            }
          } catch {
            // Próximo idioma
          }
        }
        return [];
      })()
    );

    // 4. GitHub + StackOverflow para referências técnicas, jogos e lógica de código
    if (isTechnicalOrCodeQuery(cleanQuery)) {
      tasks.push(
        (async () => {
          try {
            const headers: Record<string, string> = {
              Accept: 'application/vnd.github+json',
            };
            if (settings.githubToken.trim()) {
              headers.Authorization = `Bearer ${settings.githubToken.trim()}`;
            }
            const res = await fetchWithTimeout(
              `https://api.github.com/search/repositories?q=${encodeURIComponent(
                cleanQuery
              )}&sort=stars&per_page=2`,
              { headers },
              2500,
              signal
            );
            if (!res.ok) return [];
            const data = (await res.json()) as {
              items?: Array<{
                full_name: string;
                html_url: string;
                description?: string;
                language?: string;
              }>;
            };
            return (data.items ?? []).slice(0, 2).map((repo) => ({
              title: `${repo.full_name}${repo.language ? ` (${repo.language})` : ''}`,
              url: repo.html_url,
              snippet: (repo.description || 'Repositório de referência no GitHub').slice(0, 260),
              date: today,
              origin: 'GitHub',
            }));
          } catch {
            return [];
          }
        })()
      );

      tasks.push(
        (async () => {
          try {
            const res = await fetchWithTimeout(
              `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=votes&site=stackoverflow&q=${encodeURIComponent(
                cleanQuery
              )}&pagesize=2`,
              {},
              2500,
              signal
            );
            if (!res.ok) return [];
            const data = (await res.json()) as {
              items?: Array<{ title: string; link: string; score?: number }>;
            };
            return (data.items ?? []).slice(0, 2).map((q) => ({
              title: q.title.replace(/&quot;/g, '"').replace(/&#39;/g, "'"),
              url: q.link,
              snippet: `Discussão técnica verificada (${q.score ?? 0} votos).`,
              date: today,
              origin: 'StackOverflow',
            }));
          } catch {
            return [];
          }
        })()
      );
    }
  }

  const settled = await Promise.allSettled(tasks);
  const combined: WebSource[] = [];
  const seenUrls = new Set<string>();

  for (const res of settled) {
    if (res.status === 'fulfilled') {
      for (const src of res.value) {
        if (!seenUrls.has(src.url)) {
          seenUrls.add(src.url);
          combined.push(src);
        }
      }
    }
  }

  const finalResult =
    combined.length > 0 || previews.length > 0
      ? { sources: combined.slice(0, 6), previews }
      : {
          sources: [],
          previews: [],
          note: `Sem fontes públicas retornadas em ${today} (sem ligação ou pesquisa restrita).`,
        };

  if (webSearchCache.size >= 24) {
    const oldest = webSearchCache.keys().next().value;
    if (oldest) webSearchCache.delete(oldest);
  }
  webSearchCache.set(cacheKey, { ...finalResult, expiresAt: Date.now() + 5 * 60 * 1000 });
  return finalResult;
}

function buildSystemInstruction(
  userName: string,
  rules: UserRule[],
  lessons: LearnedLesson[],
  sources: WebSource[],
  memoryBlock: string
): string {
  const activeRules = rules.filter((r) => r.active).map((r) => `- (${r.scope}) ${r.text}`);
  const recentLessons = lessons.slice(0, 8).map((l) => `- [${l.sentiment}] ${l.summary}`);
  const sourceBlock =
    sources.length > 0
      ? `\nConteúdo real lido de sites, links ou vídeos (${formatPtDate()}):\n${sources
          .map(
            (s, i) =>
              `[${i + 1}] (${s.origin || 'Web'}) ${s.title} — ${s.url}\nConteúdo extraído:\n${(
                s.fullContent || s.snippet
              ).slice(0, 3800)}`
          )
          .join('\n\n')}`
      : '';

  return [
    `És a Space Memory, assistente pessoal do ${userName}.`,
    'Responde sempre em português de Portugal (pt-PT), com texto claro, direto e bem estruturado.',
    'Usa a memória persistente abaixo para nunca fazeres perguntas repetidas sobre como o utilizador trabalha ou sobre o projeto atual.',
    'Quando forem fornecidos links, páginas web, vídeos do YouTube ou transcrições de vídeo abaixo, explica claramente o conteúdo completo do início ao fim com base nos factos extraídos.',
    'Nunca peças chaves API no chat. Se faltar ligação externa, responde com honestidade.',
    'SEMPRE que apresentares código (HTML, CSS, JS, Python, etc.): escreve uma explicação curta antes, coloca o código dentro de um bloco ```linguagem\n...\n``` com quebras de linha normais e termina com os passos objetivos em baixo.',
    memoryBlock ? `\n${memoryBlock}` : '',
    activeRules.length > 0 ? `\nRegras ativas do utilizador:\n${activeRules.join('\n')}` : '',
    recentLessons.length > 0 ? `\nLições aprendidas anteriormente:\n${recentLessons.join('\n')}` : '',
    sourceBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

function isRemoteHttpsOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.protocol === 'https:' &&
    !['localhost', '127.0.0.1'].includes(window.location.hostname)
  );
}

function isInstantLocalQuery(prompt: string, attachments: ChatAttachment[]): boolean {
  if (attachments.length > 0 || extractUrlsFromText(prompt).length > 0) return false;
  const clean = prompt.trim();
  return (
    /^(ol[áa]|oi|boas|bom dia|boa tarde|boa noite|tudo bem|est[áa]s a[íi])\b[!.? ]*$/i.test(clean) ||
    /^(quem [ée]s|o que guardas na mem[óo]ria)/i.test(clean)
  );
}

async function streamOpenAICompatibleChat(params: {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  providerLabel: string;
  connectTimeoutMs: number;
  signal?: AbortSignal;
  onPartialText?: (partial: string, providerLabel: string) => void;
}): Promise<{ ok: boolean; status: number; content?: string; errorKind?: 'auth' | 'timeout' | 'http' }> {
  const { url, headers, body, providerLabel, connectTimeoutMs, signal, onPartialText } = params;
  if (signal?.aborted) {
    throw new DOMException('Pedido cancelado pelo utilizador.', 'AbortError');
  }

  const ctrl = new AbortController();
  const onExternalAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  let firstByteReceived = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const resetWatchdog = (ms: number) => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => ctrl.abort(), ms);
  };

  resetWatchdog(connectTimeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...body, stream: true }),
      signal: ctrl.signal,
    });

    if (!res.ok) {
      if (idleTimer) clearTimeout(idleTimer);
      const isAuth = res.status === 401 || res.status === 402 || res.status === 403;
      return { ok: false, status: res.status, errorKind: isAuth ? 'auth' : 'http' };
    }

    const ctype = res.headers.get('content-type') || '';
    if (!res.body || !ctype.includes('text/event-stream')) {
      if (idleTimer) clearTimeout(idleTimer);
      const data = (await res.json().catch(() => null)) as {
        choices?: Array<{ message?: { content?: string } }>;
      } | null;
      const content = data?.choices?.[0]?.message?.content;
      if (content && content.trim()) {
        return { ok: true, status: res.status, content: content.trim() };
      }
      return { ok: false, status: res.status, errorKind: 'http' };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let accumulated = '';
    let lastEmitAt = 0;

    while (true) {
      resetWatchdog(firstByteReceived ? 7000 : connectTimeoutMs);
      const { value, done } = await reader.read();
      if (done) break;
      firstByteReceived = true;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
          };
          const chunk = parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content;
          if (chunk) {
            accumulated += chunk;
            const now = Date.now();
            if (onPartialText && now - lastEmitAt >= 48) {
              lastEmitAt = now;
              onPartialText(accumulated, providerLabel);
            }
          }
        } catch {
          // Ignora linhas parciais de SSE
        }
      }
    }

    if (idleTimer) clearTimeout(idleTimer);
    if (accumulated.trim()) {
      onPartialText?.(accumulated.trim(), providerLabel);
      return { ok: true, status: res.status, content: accumulated.trim() };
    }
    return { ok: false, status: res.status, errorKind: 'http' };
  } catch (err) {
    if (idleTimer) clearTimeout(idleTimer);
    if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) {
      throw err;
    }
    return { ok: false, status: 0, errorKind: 'timeout' };
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function sendChatMessage(params: {
  prompt: string;
  history: ChatMessage[];
  attachments: ChatAttachment[];
  rules: UserRule[];
  lessons: LearnedLesson[];
  settings: AppSettings;
  memoryProfile?: MemoryProfile;
  activeProject?: Project;
  allProjects?: Project[];
  signal?: AbortSignal;
  onStatus?: (status: string) => void;
  onPartialText?: (partial: string, providerLabel: string) => void;
}): Promise<ChatResponseResult> {
  const {
    prompt,
    history,
    attachments,
    rules,
    lessons,
    settings,
    memoryProfile,
    activeProject,
    allProjects = [],
    signal,
    onStatus,
    onPartialText,
  } = params;

  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (settings.providerPreference === 'local' || isOffline || isInstantLocalQuery(prompt, attachments)) {
    return buildLocalIntelligentResponse(
      prompt,
      attachments,
      rules,
      lessons,
      [],
      isOffline ? 'Sem ligação à internet (modo local instantâneo).' : undefined,
      settings.userName,
      memoryProfile,
      activeProject,
      [],
      [],
      history
    );
  }

  let sources: WebSource[] = [];
  let previews: WebPreviewItem[] = [];
  let searchNote: string | undefined;
  const hasExplicitUrls = extractUrlsFromText(prompt).length > 0;

  if (hasExplicitUrls || (settings.webSearchEnabled && shouldRunWebSearch(prompt))) {
    onStatus?.(
      hasExplicitUrls
        ? 'A ler o conteúdo completo do link / vídeo…'
        : 'A pesquisar referências na internet…'
    );
    const searchResult = await searchWebWithSources(prompt, settings, signal);
    sources = searchResult.sources;
    previews = searchResult.previews;
    searchNote = searchResult.note;
  }

  const memoryBlock =
    memoryProfile && activeProject
      ? buildMemoryPromptBlock(memoryProfile, activeProject, allProjects)
      : '';

  const systemPrompt = buildSystemInstruction(
    settings.userName,
    rules,
    lessons,
    sources,
    memoryBlock
  );

  const formattedHistory = history.slice(-8).map((msg) => ({
    role: msg.role,
    content: msg.content,
  }));

  const attachmentContext = attachments
    .map((a) => {
      if (a.kind === 'file' && a.textContent) {
        return `\n[Ficheiro anexado: ${a.name}]\n${a.textContent.slice(0, 4000)}`;
      }
      if (a.kind === 'video') {
        const dur = a.durationSec ? `${Math.round(a.durationSec)}s` : 'desconhecida';
        const frames = a.videoFrames?.map((f) => f.timeLabel).join(', ') || 'sem quadros';
        const trans = a.transcriptText
          ? `\nTranscrição completa da fala do vídeo:\n${a.transcriptText.slice(0, 4500)}`
          : '\n(Sem transcrição de áudio extraída)';
        return `\n[Vídeo anexado: ${a.name} · Duração: ${dur} · Cenas: ${frames}]${trans}`;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');

  const finalUserText = `${prompt}${attachmentContext}`.trim();
  const failureReasons: string[] = [];
  const startedAt = Date.now();
  const TOTAL_DEADLINE_MS = 7800;
  const remainingBudget = (capMs: number) =>
    Math.max(1800, Math.min(capMs, TOTAL_DEADLINE_MS - (Date.now() - startedAt)));
  const isOutOfBudget = () => Date.now() - startedAt >= TOTAL_DEADLINE_MS - 1000;

  type ProviderSlot = 'render' | 'groq' | 'openrouter' | 'pollinations' | 'ollama' | 'local';
  const order: ProviderSlot[] =
    settings.providerPreference === 'auto'
      ? ['groq', 'openrouter', 'pollinations', 'render', 'ollama', 'local']
      : [settings.providerPreference, 'local'];

  for (const candidate of order) {
    if (signal?.aborted) {
      throw new DOMException('Pedido cancelado pelo utilizador.', 'AbortError');
    }
    if (candidate !== 'local' && isOutOfBudget()) {
      failureReasons.push('Limite rápido (7.8s)');
      break;
    }

    if (candidate === 'groq' && settings.groqKey.trim() && !isProviderCoolingDown('groq')) {
      onStatus?.('A ligar a Groq (streaming)…');
      const primaryModel = settings.groqModel || 'llama-3.3-70b-versatile';
      const modelsToTry = Array.from(new Set([primaryModel, 'llama-3.1-8b-instant']));

      for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
        const model = modelsToTry[mIdx];
        if (mIdx > 0 && isOutOfBudget()) break;
        const label = `Groq (${model.split('-')[0]})`;
        const res = await streamOpenAICompatibleChat({
          url: 'https://api.groq.com/openai/v1/chat/completions',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${settings.groqKey.trim()}`,
          },
          body: {
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              ...formattedHistory,
              { role: 'user', content: finalUserText },
            ],
            temperature: 0.5,
            max_tokens: 1800,
          },
          providerLabel: label,
          connectTimeoutMs: remainingBudget(mIdx === 0 ? 3600 : 2800),
          signal,
          onPartialText,
        });

        if (res.ok && res.content) {
          markProviderHealthy('groq');
          return { content: res.content, providerLabel: label, sources, previews, searchNote };
        }
        failureReasons.push(res.status ? `Groq HTTP ${res.status}` : 'Groq timeout');
        if (res.errorKind === 'auth') {
          markProviderFailed('groq', 180_000);
          break;
        }
        if (res.errorKind === 'timeout') {
          markProviderFailed('groq', 60_000);
          break;
        }
      }
    }

    if (candidate === 'openrouter' && settings.openRouterKey.trim() && !isProviderCoolingDown('openrouter')) {
      onStatus?.('A ligar a OpenRouter (streaming)…');
      const primaryOr = settings.openRouterModel || 'meta-llama/llama-3.3-70b-instruct:free';
      const orModels = Array.from(new Set([primaryOr, 'openrouter/free']));

      for (let mIdx = 0; mIdx < orModels.length; mIdx++) {
        const model = orModels[mIdx];
        if (mIdx > 0 && isOutOfBudget()) break;

        const visionUrls: string[] = [];
        for (const a of attachments) {
          if (a.kind === 'image' && a.dataUrl) visionUrls.push(a.dataUrl);
          if (a.kind === 'video' && a.videoFrames?.length) {
            a.videoFrames.slice(0, 4).forEach((f) => visionUrls.push(f.dataUrl));
          }
        }
        const userPayload =
          visionUrls.length > 0
            ? [
                {
                  type: 'text',
                  text: finalUserText || 'Analisa estas imagens/fotogramas do vídeo em português de Portugal.',
                },
                ...visionUrls.map((url) => ({
                  type: 'image_url',
                  image_url: { url },
                })),
              ]
            : finalUserText;

        const res = await streamOpenAICompatibleChat({
          url: 'https://openrouter.ai/api/v1/chat/completions',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${settings.openRouterKey.trim()}`,
            'HTTP-Referer': window.location.origin,
            'X-Title': 'Space Memory',
          },
          body: {
            model,
            max_tokens: 1800,
            messages: [
              { role: 'system', content: systemPrompt },
              ...formattedHistory,
              { role: 'user', content: userPayload },
            ],
          },
          providerLabel: 'OpenRouter',
          connectTimeoutMs: remainingBudget(mIdx === 0 ? 3600 : 2800),
          signal,
          onPartialText,
        });

        if (res.ok && res.content) {
          markProviderHealthy('openrouter');
          return { content: res.content, providerLabel: 'OpenRouter', sources, previews, searchNote };
        }
        failureReasons.push(res.status ? `OpenRouter HTTP ${res.status}` : 'OpenRouter lento');
        if (res.errorKind === 'auth') {
          markProviderFailed('openrouter', 180_000);
          break;
        }
        if (res.errorKind === 'timeout') {
          markProviderFailed('openrouter', 60_000);
          break;
        }
      }
    }

    if (
      candidate === 'pollinations' &&
      !isProviderCoolingDown('pollinations') &&
      attachments.every((a) => a.kind !== 'image')
    ) {
      onStatus?.('A consultar IA gratuita rápida…');
      const res = await streamOpenAICompatibleChat({
        url: 'https://text.pollinations.ai/openai',
        headers: { 'Content-Type': 'application/json' },
        body: {
          model: 'openai',
          messages: [
            { role: 'system', content: systemPrompt },
            ...formattedHistory.slice(-6),
            { role: 'user', content: finalUserText },
          ],
        },
        providerLabel: 'IA Gratuita Web',
        connectTimeoutMs: remainingBudget(3400),
        signal,
        onPartialText,
      });

      if (res.ok && res.content && res.content.length > 4) {
        markProviderHealthy('pollinations');
        return { content: res.content, providerLabel: 'IA Gratuita Web', sources, previews, searchNote };
      }
      failureReasons.push('IA Web indisponível');
      markProviderFailed('pollinations', 90_000);
    }

    if (candidate === 'render' && settings.renderApiUrl.trim() && !isProviderCoolingDown('render')) {
      onStatus?.('A contactar servidor Render…');
      try {
        const base = settings.renderApiUrl.trim().replace(/\/$/, '');
        const res = await fetchWithTimeout(
          `${base}/chat`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: finalUserText,
              system: systemPrompt,
              history: formattedHistory,
            }),
          },
          remainingBudget(2400),
          signal
        );
        if (res.ok) {
          const data = (await res.json()) as { reply?: string; response?: string; content?: string };
          const text = data.reply || data.response || data.content;
          if (text) {
            markProviderHealthy('render');
            return { content: text, providerLabel: 'API Render', sources, previews, searchNote };
          }
        }
        failureReasons.push(`Render HTTP ${res.status}`);
        markProviderFailed('render', 180_000);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) throw err;
        failureReasons.push('Render a dormir/indisponível');
        markProviderFailed('render', 180_000);
      }
    }

    if (candidate === 'ollama' && settings.ollamaUrl.trim() && !isProviderCoolingDown('ollama')) {
      const base = settings.ollamaUrl.trim().replace(/\/$/, '');
      const isLocalTarget = /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(base);
      if (isRemoteHttpsOrigin() && isLocalTarget && settings.providerPreference === 'auto') {
        continue;
      }
      onStatus?.('A tentar Ollama local…');
      try {
        const imageBase64s = attachments
          .filter((a) => a.kind === 'image' && a.dataUrl)
          .map((a) => a.dataUrl!.split(',')[1])
          .filter(Boolean);

        const res = await fetchWithTimeout(
          `${base}/api/chat`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: settings.ollamaModel || 'llama3.2',
              stream: false,
              messages: [
                { role: 'system', content: systemPrompt },
                ...formattedHistory,
                {
                  role: 'user',
                  content: finalUserText,
                  ...(imageBase64s.length > 0 ? { images: imageBase64s } : {}),
                },
              ],
            }),
          },
          remainingBudget(2600),
          signal
        );
        if (res.ok) {
          const data = (await res.json()) as { message?: { content?: string } };
          if (data.message?.content) {
            markProviderHealthy('ollama');
            return { content: data.message.content, providerLabel: 'Ollama PC', sources, previews, searchNote };
          }
        }
        markProviderFailed('ollama', 120_000);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) throw err;
        markProviderFailed('ollama', 120_000);
      }
    }

    if (candidate === 'local') {
      return buildLocalIntelligentResponse(
        prompt,
        attachments,
        rules,
        lessons,
        sources,
        searchNote,
        settings.userName,
        memoryProfile,
        activeProject,
        failureReasons,
        previews,
        history
      );
    }
  }

  return buildLocalIntelligentResponse(
    prompt,
    attachments,
    rules,
    lessons,
    sources,
    searchNote,
    settings.userName,
    memoryProfile,
    activeProject,
    failureReasons,
    previews,
    history
  );
}

/**
 * Transcrição de voz de alta precisão em português usando Groq Whisper gratuito (whisper-large-v3-turbo).
 */
export async function transcribeAudioWithGroq(audioBlob: Blob, groqKey: string): Promise<string> {
  const ext = audioBlob.type.includes('mp4') ? 'm4a' : 'webm';
  const form = new FormData();
  form.append('file', audioBlob, `voz.${ext}`);
  form.append('model', 'whisper-large-v3-turbo');
  form.append('language', 'pt');
  form.append(
    'prompt',
    'Transcrição literal e exata em português de Portugal, sem corrigir nem alterar palavras ditas: Space Memory.'
  );
  form.append('temperature', '0');
  form.append('response_format', 'json');

  const res = await fetchWithTimeout(
    'https://api.groq.com/openai/v1/audio/transcriptions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey.trim()}`,
      },
      body: form,
    },
    18000
  );

  if (!res.ok) {
    throw new Error(`Groq Whisper HTTP ${res.status}`);
  }
  const data = (await res.json()) as { text?: string };
  return (data.text || '').trim();
}

/**
 * Chama um Space Gradio público no Hugging Face via gradio_api SSE gratuito.
 */
async function callHuggingFaceSpaceGradio(
  spaceOrigin: string,
  apiName: string,
  payloadData: unknown[],
  hfToken: string,
  signal?: AbortSignal
): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (hfToken.trim()) {
    headers.Authorization = `Bearer ${hfToken.trim()}`;
  }

  const submitRes = await fetchWithTimeout(
    `${spaceOrigin}/gradio_api/call/${apiName}`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: payloadData }),
    },
    9000,
    signal
  );

  if (!submitRes.ok) {
    throw new Error(`HTTP ${submitRes.status}`);
  }

  const submitData = (await submitRes.json()) as { event_id?: string };
  if (!submitData.event_id) {
    throw new Error('sem event_id');
  }

  const sseRes = await fetchWithTimeout(
    `${spaceOrigin}/gradio_api/call/${apiName}/${submitData.event_id}`,
    {
      headers: hfToken.trim() ? { Authorization: `Bearer ${hfToken.trim()}` } : {},
    },
    20000,
    signal
  );

  if (!sseRes.ok) {
    throw new Error(`SSE HTTP ${sseRes.status}`);
  }

  const rawText = await sseRes.text();
  const blocks = rawText.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    if (block.includes('event: error')) {
      const dataLine = block.split(/\r?\n/).find((l) => l.startsWith('data:'));
      throw new Error(dataLine ? dataLine.slice(5).trim() : 'Erro no worker Hugging Face');
    }
    if (block.includes('event: complete')) {
      const dataLine = block.split(/\r?\n/).find((l) => l.startsWith('data:'));
      if (!dataLine) continue;
      const parsed = JSON.parse(dataLine.slice(5).trim()) as Array<
        { url?: string; path?: string } | string
      >;
      const first = parsed?.[0];
      if (typeof first === 'string' && first) return first;
      if (first && typeof first === 'object' && first.url) return first.url;
      if (first && typeof first === 'object' && first.path) {
        return `${spaceOrigin}/gradio_api/file=${first.path}`;
      }
    }
  }

  throw new Error('resposta SSE sem imagem');
}

function verifyImageElementLoads(
  url: string,
  timeoutMs = 16000,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Geração cancelada.', 'AbortError'));
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      reject(new Error('timeout ao carregar imagem'));
    }, timeoutMs);
    const onAbort = () => {
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      reject(new DOMException('Geração cancelada.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    img.onload = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (img.naturalWidth > 0) resolve();
      else reject(new Error('imagem vazia'));
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('erro ao carregar imagem'));
    };
    img.src = url;
  });
}

export async function generateRealImageFree(
  prompt: string,
  settings: AppSettings,
  onProgress?: (status: string) => void,
  signal?: AbortSignal
): Promise<RealImageResult> {
  const errors: string[] = [];
  const encodedPrompt = encodeURIComponent(prompt.slice(0, 420));
  const seed = Math.floor(Math.random() * 999999);

  for (const engine of settings.imagePriority) {
    if (signal?.aborted) {
      throw new DOMException('Geração cancelada.', 'AbortError');
    }

    if (engine === 'pollinations') {
      const candidates = [
        {
          label: 'Pollinations FLUX',
          url: `https://image.pollinations.ai/prompt/${encodedPrompt}?width=768&height=768&model=flux&nologo=true&seed=${seed}`,
        },
        {
          label: 'Pollinations Gen',
          url: `https://gen.pollinations.ai/image/${encodedPrompt}?width=768&height=768&model=flux&nologo=true&seed=${seed}`,
        },
        {
          label: 'Pollinations Turbo',
          url: `https://image.pollinations.ai/prompt/${encodedPrompt}?width=768&height=768&model=turbo&nologo=true&seed=${seed}`,
        },
      ];

      for (const cand of candidates) {
        onProgress?.(`A gerar imagem grátis via ${cand.label}…`);
        try {
          const res = await fetchWithTimeout(cand.url, { mode: 'cors' }, 17000, signal);
          if (res.ok) {
            const ctype = res.headers.get('content-type') || '';
            if (ctype.includes('image/')) {
              const blob = await res.blob();
              if (blob.size > 1500) {
                const dataUrl = await blobToDataUrl(blob);
                return { imageUrl: dataUrl, provider: cand.label, width: 768, height: 768 };
              }
            }
          }
          errors.push(`${cand.label}: HTTP ${res.status}`);
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) throw err;
          try {
            await verifyImageElementLoads(cand.url, 15000, signal);
            return { imageUrl: cand.url, provider: cand.label, width: 768, height: 768 };
          } catch (imgErr) {
            if (imgErr instanceof DOMException && imgErr.name === 'AbortError' && signal?.aborted) {
              throw imgErr;
            }
            errors.push(`${cand.label}: indisponível`);
          }
        }
      }
    }

    if (engine === 'hfspace') {
      const spaces = [
        {
          label: 'HF FLUX.1 Schnell',
          origin: 'https://black-forest-labs-flux-1-schnell.hf.space',
          apiName: 'infer',
          data: [prompt, 0, true, 768, 768, 4],
          w: 768,
          h: 768,
        },
        {
          label: 'HF SDXL',
          origin: 'https://hysts-sdxl.hf.space',
          apiName: 'predict',
          data: [prompt, 'blurry, low quality, distorted, watermark', '', 'None', 20, 7.5, 768, 768, 0],
          w: 768,
          h: 768,
        },
        {
          label: 'HF SD 3.5',
          origin: 'https://stabilityai-stable-diffusion-3-5-large.hf.space',
          apiName: 'infer',
          data: [prompt, 'blurry, low quality, distorted, watermark', 0, true, 768, 768, 4.5, 20],
          w: 768,
          h: 768,
        },
      ];

      for (const sp of spaces) {
        onProgress?.(`A gerar via ${sp.label} gratuito…`);
        try {
          const rawUrl = await callHuggingFaceSpaceGradio(
            sp.origin,
            sp.apiName,
            sp.data,
            settings.hfToken || '',
            signal
          );
          try {
            const imgRes = await fetchWithTimeout(rawUrl, {}, 10000, signal);
            if (imgRes.ok) {
              const blob = await imgRes.blob();
              const dataUrl = await blobToDataUrl(blob);
              return { imageUrl: dataUrl, provider: sp.label, width: sp.w, height: sp.h };
            }
          } catch {
            // Se CORS bloquear download binário, devolve o URL direto da imagem
          }
          return { imageUrl: rawUrl, provider: sp.label, width: sp.w, height: sp.h };
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) throw err;
          const msg = err instanceof Error ? err.message : 'ocupado';
          errors.push(`${sp.label}: ${msg}`);
        }
      }
    }

    if (engine === 'aihorde') {
      onProgress?.('A entrar na fila gratuita AI Horde…');
      try {
        const hordeKey = settings.aiHordeKey?.trim() || '0000000000';
        const startRes = await fetchWithTimeout(
          'https://aihorde.net/api/v2/generate/async',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: hordeKey,
              'Client-Agent': 'SpaceMemory:3.0:personal-mobile',
            },
            body: JSON.stringify({
              prompt,
              params: {
                width: 512,
                height: 512,
                steps: 14,
                n: 1,
                sampler_name: 'k_euler_a',
              },
              models: [
                'Deliberate',
                'AlbedoBase XL (SDXL)',
                'SDXL 1.0',
                'Anything Diffusion',
                'stable_diffusion',
              ],
              nsfw: false,
              r2: true,
            }),
          },
          10000,
          signal
        );

        if (!startRes.ok) {
          errors.push(`AI Horde: HTTP ${startRes.status} ao iniciar pedido`);
          continue;
        }

        const startData = (await startRes.json()) as { id?: string; message?: string };
        if (!startData.id) {
          errors.push(`AI Horde: ${startData.message || 'não devolveu ID de fila'}`);
          continue;
        }

        const jobId = startData.id;
        let finished = false;
        for (let attempt = 0; attempt < 11; attempt++) {
          if (signal?.aborted) {
            throw new DOMException('Geração cancelada.', 'AbortError');
          }
          await new Promise((r) => setTimeout(r, 2000));
          const checkRes = await fetchWithTimeout(
            `https://aihorde.net/api/v2/generate/check/${jobId}`,
            {},
            6500,
            signal
          );
          if (!checkRes.ok) continue;
          const check = (await checkRes.json()) as {
            done?: boolean;
            faulted?: boolean;
            wait_time?: number;
            queue_position?: number;
          };
          if (check.faulted) {
            errors.push('AI Horde: o worker reportou falha na geração.');
            break;
          }
          if (check.done) {
            finished = true;
            break;
          }
          onProgress?.(
            `AI Horde: fila #${check.queue_position ?? '?'} (~${check.wait_time ?? '?'}s)…`
          );
        }

        if (finished) {
          const statusRes = await fetchWithTimeout(
            `https://aihorde.net/api/v2/generate/status/${jobId}`,
            {},
            8000,
            signal
          );
          if (statusRes.ok) {
            const statusData = (await statusRes.json()) as {
              generations?: Array<{ img?: string; model?: string }>;
            };
            const gen = statusData.generations?.[0];
            if (gen?.img) {
              return {
                imageUrl: gen.img,
                provider: `AI Horde (${gen.model || 'SD'})`,
                width: 512,
                height: 512,
              };
            }
          }
        }
        errors.push('AI Horde: fila pública demorou mais de 22s.');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) throw err;
        const msg = err instanceof Error ? err.message : 'erro de rede';
        errors.push(`AI Horde: ${msg}`);
      }
    }

    if (engine === 'render' && settings.renderApiUrl.trim()) {
      onProgress?.('A gerar via servidor Python Render…');
      try {
        const base = settings.renderApiUrl.trim().replace(/\/$/, '');
        const res = await fetchWithTimeout(
          `${base}/image`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt, width: 768, height: 768 }),
          },
          18000,
          signal
        );
        if (!res.ok) {
          errors.push(`Render /image: HTTP ${res.status}`);
        } else {
          const ctype = res.headers.get('content-type') || '';
          if (ctype.includes('image/')) {
            const blob = await res.blob();
            const dataUrl = await blobToDataUrl(blob);
            return { imageUrl: dataUrl, provider: 'Servidor Render', width: 768, height: 768 };
          }
          const data = (await res.json()) as {
            imageUrl?: string;
            url?: string;
            image_base64?: string;
          };
          if (data.image_base64) {
            const src = data.image_base64.startsWith('data:')
              ? data.image_base64
              : `data:image/png;base64,${data.image_base64}`;
            return { imageUrl: src, provider: 'Servidor Render', width: 768, height: 768 };
          }
          if (data.imageUrl || data.url) {
            return {
              imageUrl: (data.imageUrl || data.url)!,
              provider: 'Servidor Render',
              width: 768,
              height: 768,
            };
          }
          errors.push('Render /image: resposta sem imagem');
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) throw err;
        errors.push(`Render /image: ${err instanceof Error ? err.message : 'indisponível'}`);
      }
    }
  }

  throw new RealImageError(
    'Os motores gratuitos de imagem real estão ocupados ou indisponíveis neste momento.',
    errors.length > 0 ? errors : ['Nenhum motor gratuito respondeu.']
  );
}

export async function syncTrainingToKaggle(
  settings: AppSettings,
  datasetJsonl: string,
  metadataJson: string
): Promise<{ ok: boolean; message: string }> {
  const user = settings.kaggleUsername.trim();
  const key = settings.kaggleKey.trim();
  const slug = (settings.kaggleDatasetSlug || 'space-memory-training').trim();

  if (!user || !key) {
    return { ok: false, message: 'Preenche o utilizador e a chave Kaggle nas Definições.' };
  }

  if (settings.renderApiUrl.trim()) {
    try {
      const base = settings.renderApiUrl.trim().replace(/\/$/, '');
      const res = await fetchWithTimeout(
        `${base}/kaggle/sync`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kaggle_username: user,
            kaggle_key: key,
            dataset_slug: slug,
            metadata: JSON.parse(metadataJson),
            dataset_jsonl: datasetJsonl,
          }),
        },
        12000
      );
      if (res.ok) {
        return {
          ok: true,
          message: `Dados enviados para Kaggle (${user}/${slug}) via servidor Render.`,
        };
      }
    } catch {
      // Segue para tentativa direta
    }
  }

  try {
    const auth = btoa(`${user}:${key}`);
    const res = await fetchWithTimeout(
      `https://www.kaggle.com/api/v1/datasets/view/${encodeURIComponent(user)}/${encodeURIComponent(slug)}`,
      {
        headers: { Authorization: `Basic ${auth}` },
      },
      7000
    );
    if (res.ok) {
      return {
        ok: true,
        message: `Ligação Kaggle confirmada (${user}/${slug}). Descarrega o pacote JSONL/Notebook abaixo para atualizar a versão.`,
      };
    }
    return {
      ok: false,
      message: `Kaggle respondeu HTTP ${res.status}. Podes descarregar o pacote pronto abaixo para carregar manualmente ou via Render.`,
    };
  } catch {
    return {
      ok: false,
      message:
        'O browser bloqueou o envio direto por CORS do Kaggle. Usa "Descarregar pacote Kaggle" abaixo ou liga o endpoint /kaggle/sync no Render.',
    };
  }
}

export async function testConnection(
  kind: 'groq' | 'openrouter' | 'render' | 'ollama' | 'kaggle',
  settings: AppSettings
): Promise<{ ok: boolean; message: string }> {
  resetProviderCooldowns();
  try {
    if (kind === 'groq') {
      if (!settings.groqKey.trim()) return { ok: false, message: 'Sem chave Groq guardada.' };
      const res = await fetchWithTimeout('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${settings.groqKey.trim()}` },
      });
      return res.ok
        ? { ok: true, message: 'Groq ligado e operacional (chat + voz Whisper).' }
        : { ok: false, message: `Groq respondeu HTTP ${res.status}.` };
    }

    if (kind === 'openrouter') {
      if (!settings.openRouterKey.trim()) return { ok: false, message: 'Sem chave OpenRouter guardada.' };
      const res = await fetchWithTimeout('https://openrouter.ai/api/v1/auth/key', {
        headers: { Authorization: `Bearer ${settings.openRouterKey.trim()}` },
      });
      return res.ok
        ? { ok: true, message: 'OpenRouter validado.' }
        : { ok: false, message: `OpenRouter respondeu HTTP ${res.status}.` };
    }

    if (kind === 'render') {
      if (!settings.renderApiUrl.trim()) return { ok: false, message: 'Sem URL Render definido.' };
      const base = settings.renderApiUrl.trim().replace(/\/$/, '');
      const res = await fetchWithTimeout(`${base}/health`, {}, 8000);
      return res.ok
        ? { ok: true, message: 'Servidor Render ativo.' }
        : { ok: false, message: `Render respondeu HTTP ${res.status} (pode estar a acordar).` };
    }

    if (kind === 'ollama') {
      const base = (settings.ollamaUrl || 'http://localhost:11434').trim().replace(/\/$/, '');
      const res = await fetchWithTimeout(`${base}/api/tags`, {}, 4000);
      if (!res.ok) return { ok: false, message: `Ollama HTTP ${res.status}.` };
      const data = (await res.json()) as { models?: Array<{ name: string }> };
      const count = data.models?.length ?? 0;
      return { ok: true, message: `Ollama detetado (${count} modelos).` };
    }

    if (kind === 'kaggle') {
      if (!settings.kaggleUsername.trim() || !settings.kaggleKey.trim()) {
        return { ok: false, message: 'Indica o utilizador e a chave API do Kaggle.' };
      }
      const auth = btoa(`${settings.kaggleUsername.trim()}:${settings.kaggleKey.trim()}`);
      const res = await fetchWithTimeout(
        'https://www.kaggle.com/api/v1/datasets/list?mine=true',
        { headers: { Authorization: `Basic ${auth}` } },
        7000
      );
      return res.ok
        ? { ok: true, message: `Kaggle ligado (${settings.kaggleUsername}).` }
        : { ok: false, message: `Kaggle respondeu HTTP ${res.status}.` };
    }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Sem ligação direta (CORS ou rede).',
    };
  }
  return { ok: false, message: 'Provedor desconhecido.' };
}
