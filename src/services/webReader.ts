import { AppSettings, ChatAttachment, VideoKeyframe, WebPreviewItem } from '../types/spaceMemory';

const sessionVideoUrls = new Map<string, string>();

export function getSessionVideoUrl(attachmentId: string): string | undefined {
  return sessionVideoUrls.get(attachmentId);
}

async function fetchTimed(
  url: string,
  init: RequestInit = {},
  timeoutMs = 7500,
  externalSignal?: AbortSignal
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new DOMException('Cancelado pelo utilizador.', 'AbortError');
  }
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  externalSignal?.addEventListener('abort', onAbort, { once: true });
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

export function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
  return Array.from(new Set(matches.map((u) => u.replace(/[),.;!?]+$/, '')))).slice(0, 3);
}

export function extractYouTubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0];
      return seg && seg.length >= 6 ? seg : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (parsed.pathname === '/watch') {
        return parsed.searchParams.get('v');
      }
      const match = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      if (match?.[1]) return match[1];
    }
  } catch {
    return null;
  }
  return null;
}

export function extractGoogleQuery(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('google.') && parsed.pathname.startsWith('/search')) {
      return parsed.searchParams.get('q') || parsed.searchParams.get('query');
    }
  } catch {
    return null;
  }
  return null;
}

function getDomainName(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function parseReadableHtml(html: string, fallbackUrl: string): { title: string; text: string } {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const title = (doc.querySelector('title')?.textContent || '').trim() || getDomainName(fallbackUrl);
    const metaDesc =
      doc.querySelector('meta[name="description"]')?.getAttribute('content') ||
      doc.querySelector('meta[property="og:description"]')?.getAttribute('content') ||
      '';

    doc
      .querySelectorAll('script, style, noscript, svg, nav, footer, header, iframe, aside')
      .forEach((el) => el.remove());

    const blocks: string[] = [];
    if (metaDesc.trim()) blocks.push(metaDesc.trim());

    doc.querySelectorAll('h1, h2, h3, p, li, pre, blockquote').forEach((el) => {
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt.length >= 20 && !blocks.includes(txt)) {
        blocks.push(txt);
      }
    });

    const combined = blocks.join('\n\n').slice(0, 5200);
    return {
      title,
      text: combined || (doc.body?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 4500),
    };
  } catch {
    return { title: getDomainName(fallbackUrl), text: '' };
  }
}

async function fetchJinaMarkdown(
  targetUrl: string,
  signal?: AbortSignal,
  timeoutMs = 7500
): Promise<{ title?: string; content: string } | null> {
  try {
    const res = await fetchTimed(
      `https://r.jina.ai/${targetUrl}`,
      { headers: { Accept: 'application/json' } },
      timeoutMs,
      signal
    );
    if (!res.ok) return null;
    const ctype = res.headers.get('content-type') || '';
    if (ctype.includes('application/json')) {
      const data = (await res.json()) as {
        data?: { title?: string; content?: string };
      };
      const content = (data.data?.content || '').trim();
      if (!content) return null;
      return { title: data.data?.title?.trim(), content: content.slice(0, 5500) };
    }
    const text = (await res.text()).trim();
    if (!text) return null;
    return { content: text.slice(0, 5500) };
  } catch {
    return null;
  }
}

async function fetchViaAllOriginsHtml(
  targetUrl: string,
  signal?: AbortSignal
): Promise<{ title: string; rawHtml: string; cleanText: string } | null> {
  try {
    const res = await fetchTimed(
      `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
      {},
      6500,
      signal
    );
    if (!res.ok) return null;
    const rawHtml = await res.text();
    if (!rawHtml || rawHtml.length < 60) return null;
    const parsed = parseReadableHtml(rawHtml, targetUrl);
    return { title: parsed.title, rawHtml, cleanText: parsed.text };
  } catch {
    return null;
  }
}

async function fetchYouTubeTimedTranscript(
  videoId: string,
  signal?: AbortSignal
): Promise<{
  transcript: string;
  description: string;
  durationSec?: number;
}> {
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetchTimed(
      `https://api.allorigins.win/raw?url=${encodeURIComponent(watchUrl)}`,
      {},
      6500,
      signal
    );
    if (!res.ok) return { transcript: '', description: '' };
    const html = await res.text();

    let description = '';
    let durationSec: number | undefined;
    const descMatch = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
    if (descMatch?.[1]) {
      try {
        description = JSON.parse(`"${descMatch[1]}"`) as string;
      } catch {
        description = descMatch[1].replace(/\\n/g, '\n');
      }
    }

    const lenMatch = html.match(/"lengthSeconds":"(\d+)"/);
    if (lenMatch?.[1]) {
      durationSec = Number(lenMatch[1]);
    }

    // Extrai faixas de legendas públicas (PT ou primeiro idioma disponível)
    const tracksMatch = html.match(/"captionTracks":(\[[^\]]+\])/);
    if (tracksMatch?.[1]) {
      try {
        const tracks = JSON.parse(tracksMatch[1]) as Array<{
          baseUrl?: string;
          languageCode?: string;
        }>;
        const preferred =
          tracks.find((t) => t.languageCode?.startsWith('pt')) ||
          tracks.find((t) => t.languageCode?.startsWith('en')) ||
          tracks[0];

        if (preferred?.baseUrl) {
          const capRes = await fetchTimed(
            `https://api.allorigins.win/raw?url=${encodeURIComponent(preferred.baseUrl)}`,
            {},
            5500,
            signal
          );
          if (capRes.ok) {
            const xmlText = await capRes.text();
            const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
            const nodes = Array.from(doc.querySelectorAll('text'));
            if (nodes.length > 0) {
              const lines = nodes
                .map((n) => {
                  const start = Number(n.getAttribute('start') || '0');
                  const txt = (n.textContent || '')
                    .replace(/&#39;/g, "'")
                    .replace(/&quot;/g, '"')
                    .replace(/&amp;/g, '&')
                    .replace(/\s+/g, ' ')
                    .trim();
                  return txt ? `[${formatSec(start)}] ${txt}` : '';
                })
                .filter(Boolean);

              return {
                transcript: lines.join('\n').slice(0, 5200),
                description: description.slice(0, 1200),
                durationSec,
              };
            }
          }
        }
      } catch {
        // Segue apenas com descrição
      }
    }

    return {
      transcript: '',
      description: description.slice(0, 1400),
      durationSec,
    };
  } catch {
    return { transcript: '', description: '' };
  }
}

export async function readYouTubePreview(
  rawUrl: string,
  videoId: string,
  settings: AppSettings,
  signal?: AbortSignal
): Promise<WebPreviewItem> {
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembedPromise = (async () => {
    try {
      const res = await fetchTimed(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
        {},
        4500,
        signal
      );
      if (!res.ok) return null;
      return (await res.json()) as { title?: string; author_name?: string };
    } catch {
      return null;
    }
  })();

  const jinaPromise = fetchJinaMarkdown(canonicalUrl, signal, 6500);
  const transcriptPromise = fetchYouTubeTimedTranscript(videoId, signal);

  const renderPromise = (async () => {
    if (!settings.renderApiUrl.trim()) return null;
    try {
      const base = settings.renderApiUrl.trim().replace(/\/$/, '');
      const res = await fetchTimed(
        `${base}/read?url=${encodeURIComponent(canonicalUrl)}`,
        {},
        4000,
        signal
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { title?: string; content?: string; transcript?: string };
      return data;
    } catch {
      return null;
    }
  })();

  const [oembed, jina, ytMeta, renderData] = await Promise.all([
    oembedPromise,
    jinaPromise,
    transcriptPromise,
    renderPromise,
  ]);

  const title =
    oembed?.title || renderData?.title || jina?.title || `Vídeo YouTube (${videoId})`;
  const author = oembed?.author_name || 'YouTube';

  const sections: string[] = [];
  sections.push(`Vídeo: ${title} · Canal: ${author}`);
  if (ytMeta.durationSec) {
    sections.push(`Duração aproximada: ${formatSec(ytMeta.durationSec)}`);
  }
  if (ytMeta.transcript) {
    sections.push(`Transcrição completa / legendas por minuto:\n${ytMeta.transcript}`);
  } else if (renderData?.transcript) {
    sections.push(`Transcrição extraída:\n${renderData.transcript.slice(0, 4800)}`);
  }

  if (ytMeta.description) {
    sections.push(`Descrição / capítulos do vídeo:\n${ytMeta.description}`);
  }
  if (!ytMeta.transcript && jina?.content) {
    sections.push(`Conteúdo da página do vídeo:\n${jina.content.slice(0, 3200)}`);
  } else if (!ytMeta.transcript && renderData?.content) {
    sections.push(`Contexto lido:\n${renderData.content.slice(0, 3200)}`);
  }

  const extractedText = sections.join('\n\n').slice(0, 5600);
  const readStatus: WebPreviewItem['readStatus'] = ytMeta.transcript || renderData?.transcript
    ? 'full'
    : ytMeta.description || jina?.content
      ? 'partial'
      : 'metadata';

  return {
    id: `prev_${Date.now()}_${videoId}`,
    kind: 'youtube',
    url: rawUrl,
    title,
    authorOrDomain: author,
    embedUrl: `https://www.youtube.com/embed/${videoId}?rel=0`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    extractedText,
    readStatus,
    fetchedAt: Date.now(),
  };
}

const linkPreviewCache = new Map<string, { item: WebPreviewItem; expiresAt: number }>();

export async function readLinkOrVideo(
  rawUrl: string,
  settings: AppSettings,
  signal?: AbortSignal
): Promise<WebPreviewItem> {
  const cached = linkPreviewCache.get(rawUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.item;
  }

  let result: WebPreviewItem;
  const ytId = extractYouTubeId(rawUrl);
  if (ytId) {
    result = await readYouTubePreview(rawUrl, ytId, settings, signal);
  } else {
    result = await readNonYoutubeLink(rawUrl, settings, signal);
  }

  if (linkPreviewCache.size >= 24) {
    const oldestKey = linkPreviewCache.keys().next().value;
    if (oldestKey) linkPreviewCache.delete(oldestKey);
  }
  linkPreviewCache.set(rawUrl, { item: result, expiresAt: Date.now() + 10 * 60 * 1000 });
  return result;
}

async function readNonYoutubeLink(
  rawUrl: string,
  settings: AppSettings,
  signal?: AbortSignal
): Promise<WebPreviewItem> {
  const googleQuery = extractGoogleQuery(rawUrl);
  if (googleQuery) {
    const wikiRes = await (async () => {
      try {
        const res = await fetchTimed(
          `https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            googleQuery
          )}&srlimit=3&utf8=1&format=json&origin=*`,
          {},
          4000,
          signal
        );
        if (!res.ok) return '';
        const data = (await res.json()) as {
          query?: { search?: Array<{ title: string; snippet: string }> };
        };
        return (data.query?.search || [])
          .map((item) => `• ${item.title}: ${item.snippet.replace(/<[^>]+>/g, '')}`)
          .join('\n');
      } catch {
        return '';
      }
    })();

    const jinaGoogle = await fetchJinaMarkdown(rawUrl, signal, 5000);
    const extractedText = [
      `Pesquisa Google: "${googleQuery}"`,
      jinaGoogle?.content || '',
      wikiRes ? `Resultados públicos relacionados:\n${wikiRes}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 4800);

    return {
      id: `prev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'google',
      url: rawUrl,
      title: `Pesquisa Google: ${googleQuery}`,
      authorOrDomain: 'google.com',
      extractedText:
        extractedText || `Pedido de pesquisa Google sobre "${googleQuery}".`,
      readStatus: wikiRes || jinaGoogle?.content ? 'partial' : 'metadata',
      fetchedAt: Date.now(),
    };
  }

  // Site / página normal
  const renderPromise = (async () => {
    if (!settings.renderApiUrl.trim()) return null;
    try {
      const base = settings.renderApiUrl.trim().replace(/\/$/, '');
      const res = await fetchTimed(
        `${base}/read?url=${encodeURIComponent(rawUrl)}`,
        {},
        3800,
        signal
      );
      if (!res.ok) return null;
      return (await res.json()) as { title?: string; content?: string };
    } catch {
      return null;
    }
  })();

  const [jina, renderData] = await Promise.all([
    fetchJinaMarkdown(rawUrl, signal, 7500),
    renderPromise,
  ]);

  if (jina?.content && jina.content.length >= 120) {
    return {
      id: `prev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'website',
      url: rawUrl,
      title: jina.title || renderData?.title || getDomainName(rawUrl),
      authorOrDomain: getDomainName(rawUrl),
      embedUrl: rawUrl,
      extractedText: jina.content,
      readStatus: 'full',
      fetchedAt: Date.now(),
    };
  }

  if (renderData?.content && renderData.content.length >= 80) {
    return {
      id: `prev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'website',
      url: rawUrl,
      title: renderData.title || getDomainName(rawUrl),
      authorOrDomain: getDomainName(rawUrl),
      embedUrl: rawUrl,
      extractedText: renderData.content.slice(0, 5200),
      readStatus: 'full',
      fetchedAt: Date.now(),
    };
  }

  const allOrigins = await fetchViaAllOriginsHtml(rawUrl, signal);
  if (allOrigins && allOrigins.cleanText.length >= 40) {
    return {
      id: `prev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'website',
      url: rawUrl,
      title: allOrigins.title,
      authorOrDomain: getDomainName(rawUrl),
      embedUrl: rawUrl,
      extractedText: allOrigins.cleanText,
      readStatus: 'partial',
      fetchedAt: Date.now(),
    };
  }

  return {
    id: `prev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'website',
    url: rawUrl,
    title: getDomainName(rawUrl),
    authorOrDomain: getDomainName(rawUrl),
    embedUrl: rawUrl,
    extractedText:
      'Este site restringiu a leitura automática externa (proteção anti-bot ou login), mas podes visualizá-lo diretamente no visualizador ou abrir no navegador.',
    readStatus: 'metadata',
    fetchedAt: Date.now(),
  };
}

/**
 * Extrai fotogramas ao longo de todo o vídeo (início ao fim) e transcreve áudio via Groq Whisper se configurado.
 */
export async function analyzeLocalVideoFile(
  file: File,
  groqKey: string,
  transcribeFn: (blob: Blob, key: string) => Promise<string>,
  onProgress?: (msg: string) => void
): Promise<ChatAttachment> {
  const id = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const objectUrl = URL.createObjectURL(file);
  sessionVideoUrls.set(id, objectUrl);

  let durationSec = 0;
  let width = 0;
  let height = 0;
  const videoFrames: VideoKeyframe[] = [];

  try {
    onProgress?.('A ler cenas do vídeo do início ao fim…');
    const videoEl = document.createElement('video');
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.preload = 'auto';
    videoEl.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('timeout')), 7000);
      videoEl.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      videoEl.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('erro de vídeo'));
      };
    });

    durationSec = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    width = videoEl.videoWidth || 640;
    height = videoEl.videoHeight || 360;

    const targetW = Math.min(360, width);
    const targetH = Math.max(180, Math.round((targetW / Math.max(1, width)) * height));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');

    if (ctx && durationSec > 0.3) {
      const ratios = [0.05, 0.35, 0.65, 0.92];
      for (const ratio of ratios) {
        const t = Math.min(Math.max(0.1, durationSec * ratio), Math.max(0.1, durationSec - 0.1));
        await new Promise<void>((resolve) => {
          const seekTimer = window.setTimeout(resolve, 1800);
          videoEl.onseeked = () => {
            window.clearTimeout(seekTimer);
            resolve();
          };
          videoEl.currentTime = t;
        });
        ctx.drawImage(videoEl, 0, 0, targetW, targetH);
        videoFrames.push({
          timeLabel: formatSec(t),
          dataUrl: canvas.toDataURL('image/jpeg', 0.62),
        });
      }
    }
  } catch {
    // Segue mesmo se o codec de captura de frame falhar
  }

  let transcriptText = '';
  if (groqKey.trim() && file.size <= 24 * 1024 * 1024) {
    try {
      onProgress?.('A transcrever fala do vídeo em PT-PT…');
      transcriptText = await transcribeFn(file, groqKey);
    } catch {
      // Sem transcrição automática se falhar
    }
  }

  return {
    id,
    name: file.name,
    kind: 'video',
    mimeType: file.type || 'video/mp4',
    size: file.size,
    dataUrl: videoFrames[0]?.dataUrl,
    videoFrames,
    durationSec: durationSec || undefined,
    transcriptText: transcriptText || undefined,
    width,
    height,
  };
}
