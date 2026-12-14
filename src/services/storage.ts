import {
  AppSettings,
  ChatMessage,
  Conversation,
  FreeImageEngineId,
  GalleryItem,
  LearnedLesson,
  MemoryProfile,
  Project,
  RuleScope,
  SpaceMemoryBackup,
  UserRule,
} from '../types/spaceMemory';

const STORAGE_KEYS = {
  PROJECTS: 'sm_projects_v2',
  ACTIVE_PROJECT: 'sm_active_project_v2',
  RULES: 'sm_rules_v2',
  LESSONS: 'sm_lessons_v2',
  MEMORY_PROFILE: 'sm_memory_profile_v1',
  GALLERY: 'sm_gallery_v2',
  SETTINGS: 'sm_settings_v2',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  userName: 'João',
  providerPreference: 'auto',
  groqKey: '',
  groqModel: 'llama-3.3-70b-versatile',
  openRouterKey: '',
  openRouterModel: 'meta-llama/llama-3.3-70b-instruct:free',
  renderApiUrl: 'https://space-memory-api.onrender.com',
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  githubToken: '',
  githubRepo: 'joao12gabrel/Space-Memory',
  kaggleUsername: '',
  kaggleKey: '',
  kaggleDatasetSlug: 'space-memory-training',
  hfToken: '',
  aiHordeKey: '',
  webSearchEnabled: true,
  autoLearnEnabled: true,
  imagePriority: ['pollinations', 'hfspace', 'aihorde', 'render'],
};

export function createDefaultConversation(
  title = 'Conversa geral',
  messages: ChatMessage[] = []
): Conversation {
  const now = Date.now();
  return {
    id: `conv_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title,
    createdAt: now,
    updatedAt: now,
    messages,
  };
}

export function normalizeProject(project: Project): Project {
  const rawConversations = Array.isArray(project.conversations) ? project.conversations : [];
  const conversations: Conversation[] =
    rawConversations.length > 0
      ? rawConversations.map((c, idx) => ({
          id: c.id || `conv_${project.id}_${idx}`,
          title: (c.title || '').trim() || (idx === 0 ? 'Conversa geral' : `Conversa ${idx + 1}`),
          createdAt: c.createdAt || project.createdAt || Date.now(),
          updatedAt: c.updatedAt || project.updatedAt || Date.now(),
          messages: Array.isArray(c.messages) ? c.messages : [],
        }))
      : [
          {
            id: `conv_${project.id}_geral`,
            title: 'Conversa geral',
            createdAt: project.createdAt || Date.now(),
            updatedAt: project.updatedAt || Date.now(),
            messages: Array.isArray(project.messages) ? project.messages : [],
          },
        ];

  const activeConv =
    conversations.find((c) => c.id === project.activeConversationId) ?? conversations[0];

  return {
    ...project,
    conversations,
    activeConversationId: activeConv.id,
    messages: activeConv.messages,
  };
}

export function getActiveConversation(project: Project): Conversation {
  const normalized = normalizeProject(project);
  return (
    normalized.conversations!.find((c) => c.id === normalized.activeConversationId) ??
    normalized.conversations![0]
  );
}

export function getAllProjectMessages(project: Project): ChatMessage[] {
  const normalized = normalizeProject(project);
  return (normalized.conversations || []).flatMap((c) => c.messages);
}

export function deriveConversationTitle(prompt: string): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Conversa geral';
  return clean.length > 36 ? `${clean.slice(0, 35).trim()}…` : clean;
}

export function createDefaultProjects(): Project[] {
  const now = Date.now();
  const baseConv: Conversation = {
    id: 'conv_geral',
    title: 'Conversa geral',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  return [
    {
      id: 'geral',
      name: 'Geral',
      createdAt: now,
      updatedAt: now,
      messages: [],
      conversations: [baseConv],
      activeConversationId: baseConv.id,
    },
  ];
}

export function createDefaultRules(): UserRule[] {
  return [
    {
      id: 'rule_pt_pt',
      text: 'Responder sempre em português de Portugal claro e objetivo.',
      scope: 'general',
      active: true,
      source: 'manual',
      createdAt: Date.now(),
    },
  ];
}

export function createDefaultMemoryProfile(): MemoryProfile {
  return {
    workStyle: ['Português de Portugal (pt-PT)', 'Preferência por ferramentas gratuitas'],
    preferredStack: ['Android / Mobile'],
    facts: [],
    updatedAt: Date.now(),
  };
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const pendingWrites = new Map<string, () => void>();
const pendingTimers = new Map<string, number>();

function flushPendingWrite(key: string): void {
  const timer = pendingTimers.get(key);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    pendingTimers.delete(key);
  }
  const task = pendingWrites.get(key);
  if (task) {
    pendingWrites.delete(key);
    task();
  }
}

if (typeof window !== 'undefined') {
  const flushAll = () => {
    for (const key of Array.from(pendingWrites.keys())) {
      flushPendingWrite(key);
    }
  };
  window.addEventListener('pagehide', flushAll);
  window.addEventListener('beforeunload', flushAll);
}

function scheduleWrite(key: string, writer: () => void, delayMs = 420): void {
  if (typeof window === 'undefined') {
    writer();
    return;
  }
  pendingWrites.set(key, writer);
  const existing = pendingTimers.get(key);
  if (existing !== undefined) {
    window.clearTimeout(existing);
  }
  const timer = window.setTimeout(() => {
    pendingTimers.delete(key);
    const task = pendingWrites.get(key);
    if (!task) return;
    pendingWrites.delete(key);
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
      .requestIdleCallback;
    if (ric) {
      ric(() => task(), { timeout: 500 });
    } else {
      task();
    }
  }, delayMs);
  pendingTimers.set(key, timer);
}

function compactProjectsForStorage(projects: Project[]): Project[] {
  return projects.map((p) => ({
    ...p,
    conversations: (p.conversations || []).map((c) => ({
      ...c,
      messages: c.messages.slice(-40).map((m, idx, arr) => {
        // Preserva anexos das últimas 8 mensagens; nas mais antigas remove base64 pesado
        if (idx < arr.length - 8 && m.attachments?.length) {
          return {
            ...m,
            attachments: m.attachments.map((a) => ({
              ...a,
              dataUrl: undefined,
              videoFrames: undefined,
            })),
          };
        }
        return m;
      }),
    })),
  }));
}

export function loadProjects(): Project[] {
  const parsed = safeParse<Project[]>(localStorage.getItem(STORAGE_KEYS.PROJECTS), []);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return createDefaultProjects();
  }
  return parsed.map(normalizeProject);
}

export function saveProjects(projects: Project[]): void {
  scheduleWrite(STORAGE_KEYS.PROJECTS, () => {
    try {
      localStorage.setItem(STORAGE_KEYS.PROJECTS, JSON.stringify(projects));
    } catch {
      try {
        localStorage.setItem(
          STORAGE_KEYS.PROJECTS,
          JSON.stringify(compactProjectsForStorage(projects))
        );
      } catch {
        // Evita bloquear a app se a quota estiver esgotada
      }
    }
  });
}

export function loadActiveProjectId(projects: Project[]): string {
  const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_PROJECT);
  if (saved && projects.some((p) => p.id === saved)) {
    return saved;
  }
  return projects[0]?.id ?? 'geral';
}

export function saveActiveProjectId(id: string): void {
  scheduleWrite(
    STORAGE_KEYS.ACTIVE_PROJECT,
    () => {
      try {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_PROJECT, id);
      } catch {
        // Ignora erro de quota
      }
    },
    120
  );
}

export function loadRules(): UserRule[] {
  const parsed = safeParse<UserRule[]>(localStorage.getItem(STORAGE_KEYS.RULES), []);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return createDefaultRules();
  }
  return parsed;
}

export function saveRules(rules: UserRule[]): void {
  scheduleWrite(STORAGE_KEYS.RULES, () => {
    try {
      localStorage.setItem(STORAGE_KEYS.RULES, JSON.stringify(rules));
    } catch {
      // Ignora erro de quota
    }
  });
}

export function loadLessons(): LearnedLesson[] {
  const parsed = safeParse<LearnedLesson[]>(localStorage.getItem(STORAGE_KEYS.LESSONS), []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveLessons(lessons: LearnedLesson[]): void {
  scheduleWrite(STORAGE_KEYS.LESSONS, () => {
    try {
      localStorage.setItem(STORAGE_KEYS.LESSONS, JSON.stringify(lessons.slice(0, 120)));
    } catch {
      // Ignora erro de quota
    }
  });
}

export function loadMemoryProfile(): MemoryProfile {
  const parsed = safeParse<Partial<MemoryProfile>>(
    localStorage.getItem(STORAGE_KEYS.MEMORY_PROFILE),
    {}
  );
  const def = createDefaultMemoryProfile();
  return {
    workStyle:
      Array.isArray(parsed.workStyle) && parsed.workStyle.length > 0
        ? parsed.workStyle
        : def.workStyle,
    preferredStack: Array.isArray(parsed.preferredStack) ? parsed.preferredStack : def.preferredStack,
    facts: Array.isArray(parsed.facts) ? parsed.facts : [],
    updatedAt: parsed.updatedAt || def.updatedAt,
  };
}

export function saveMemoryProfile(profile: MemoryProfile): void {
  scheduleWrite(STORAGE_KEYS.MEMORY_PROFILE, () => {
    try {
      localStorage.setItem(STORAGE_KEYS.MEMORY_PROFILE, JSON.stringify(profile));
    } catch {
      // Ignora erro de quota
    }
  });
}

export function loadGallery(): GalleryItem[] {
  const parsed = safeParse<GalleryItem[]>(localStorage.getItem(STORAGE_KEYS.GALLERY), []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveGallery(items: GalleryItem[]): void {
  scheduleWrite(STORAGE_KEYS.GALLERY, () => {
    try {
      localStorage.setItem(STORAGE_KEYS.GALLERY, JSON.stringify(items.slice(0, 40)));
    } catch {
      try {
        localStorage.setItem(STORAGE_KEYS.GALLERY, JSON.stringify(items.slice(0, 12)));
      } catch {
        // Ignora erro de quota
      }
    }
  });
}

export function loadSettings(): AppSettings {
  const parsed = safeParse<Partial<AppSettings> & { imagePriority?: string[] }>(
    localStorage.getItem(STORAGE_KEYS.SETTINGS),
    {}
  );
  const validEngines: FreeImageEngineId[] = ['pollinations', 'hfspace', 'aihorde', 'render'];
  const filtered = Array.isArray(parsed.imagePriority)
    ? parsed.imagePriority.filter((e): e is FreeImageEngineId =>
        validEngines.includes(e as FreeImageEngineId)
      )
    : [];

  // Migra prioridades antigas (ex.: ['aihorde']) para incluir Pollinations + Hugging Face + Render
  const upgradedPriority =
    filtered.includes('pollinations') && filtered.includes('hfspace')
      ? filtered
      : Array.from(new Set([...DEFAULT_SETTINGS.imagePriority, ...filtered]));

  return {
    ...DEFAULT_SETTINGS,
    ...parsed,
    hfToken: parsed.hfToken || '',
    aiHordeKey: parsed.aiHordeKey || '',
    imagePriority: upgradedPriority,
  };
}

export function saveSettings(settings: AppSettings): void {
  scheduleWrite(
    STORAGE_KEYS.SETTINGS,
    () => {
      try {
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
      } catch {
        // Ignora erro de quota
      }
    },
    180
  );
}

export function extractRulesFromPrompt(
  text: string,
  activeProjectId: string,
  activeChatId: string
): { text: string; scope: RuleScope }[] {
  const clean = text.trim();
  if (clean.length < 10 || clean.length > 260) return [];

  const clauses = clean
    .split(/(?<=[.!?;\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const triggers = /^(quero que|sempre\b|nunca\b|prefiro\b|responde sempre|evita\b|não uses\b)/i;
  const results: { text: string; scope: RuleScope }[] = [];

  for (const clause of clauses) {
    if (!triggers.test(clause)) continue;

    let scope: RuleScope = 'general';
    if (/(neste projeto|para este projeto|no projeto)/i.test(clause)) {
      scope = 'project';
    } else if (/(nesta conversa|neste chat|agora|só aqui)/i.test(clause)) {
      scope = 'chat';
    }

    const normalized = clause.charAt(0).toUpperCase() + clause.slice(1);
    if (!results.some((r) => r.text.toLowerCase() === normalized.toLowerCase())) {
      results.push({ text: normalized, scope });
    }
  }

  void activeProjectId;
  void activeChatId;
  return results;
}

export function exportFullBackup(
  activeProjectId: string,
  projects: Project[],
  rules: UserRule[],
  lessons: LearnedLesson[],
  gallery: GalleryItem[],
  settings: AppSettings,
  memoryProfile?: MemoryProfile
): SpaceMemoryBackup {
  const {
    groqKey: _g,
    openRouterKey: _o,
    githubToken: _gh,
    kaggleKey: _kk,
    hfToken: _hf,
    aiHordeKey: _ah,
    ...safeSettings
  } = settings;
  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    activeProjectId,
    projects,
    rules,
    lessons,
    memoryProfile,
    gallery,
    settings: safeSettings,
  };
}

export function exportTrainingJsonl(
  projects: Project[],
  lessons: LearnedLesson[],
  rules: UserRule[],
  gallery: GalleryItem[] = [],
  memoryProfile?: MemoryProfile
): string {
  const lines: string[] = [];
  const activeRules = rules.filter((r) => r.active).map((r) => r.text);

  if (memoryProfile) {
    lines.push(
      JSON.stringify({
        type: 'memory_profile',
        work_style: memoryProfile.workStyle,
        preferred_stack: memoryProfile.preferredStack,
        facts: memoryProfile.facts.map((f) => ({
          label: f.label,
          value: f.value,
          category: f.category,
        })),
        timestamp: new Date(memoryProfile.updatedAt).toISOString(),
      })
    );
  }

  for (const rawProject of projects) {
    const project = normalizeProject(rawProject);
    for (const conv of project.conversations || []) {
      for (let i = 0; i < conv.messages.length - 1; i++) {
        const current = conv.messages[i];
        const next = conv.messages[i + 1];
        if (current.role === 'user' && next.role === 'assistant') {
          lines.push(
            JSON.stringify({
              type: 'chat',
              project: project.name,
              conversation: conv.title,
              project_summary: project.memorySummary ?? null,
              system_rules: activeRules,
              prompt: current.content,
              response: next.content,
              feedback: next.feedback ?? null,
              timestamp: new Date(next.createdAt).toISOString(),
            })
          );
        }
      }
    }
  }

  for (const img of gallery) {
    lines.push(
      JSON.stringify({
        type: 'image_studio',
        prompt: img.prompt,
        mode: img.mode,
        provider: img.provider,
        width: img.width,
        height: img.height,
        has_svg_code: Boolean(img.svgCode),
        svg_code: img.svgCode ?? null,
        layers_count: img.layers?.length ?? 1,
        adjustments: img.adjustments ?? null,
        timestamp: new Date(img.createdAt).toISOString(),
      })
    );
  }

  for (const lesson of lessons) {
    lines.push(
      JSON.stringify({
        type: 'lesson',
        category: lesson.category,
        sentiment: lesson.sentiment,
        summary: lesson.summary,
        context: lesson.context ?? null,
        timestamp: new Date(lesson.createdAt).toISOString(),
      })
    );
  }

  return lines.join('\n');
}

export function exportDspyBundle(
  projects: Project[],
  lessons: LearnedLesson[],
  rules: UserRule[],
  gallery: GalleryItem[] = []
): string {
  const activeRules = rules.filter((r) => r.active).map((r) => r.text);
  const demos: Array<{ question: string; context_rules: string[]; answer: string; score: number }> = [];

  for (const rawProject of projects) {
    const project = normalizeProject(rawProject);
    for (const conv of project.conversations || []) {
      for (let i = 0; i < conv.messages.length - 1; i++) {
        const q = conv.messages[i];
        const a = conv.messages[i + 1];
        if (q.role === 'user' && a.role === 'assistant') {
          const score = a.feedback?.vote === 'up' ? 1.0 : a.feedback?.vote === 'down' ? 0.2 : 0.7;
          demos.push({
            question: q.content,
            context_rules: activeRules,
            answer: a.content,
            score,
          });
        }
      }
    }
  }

  return JSON.stringify(
    {
      framework: 'DSPy',
      signature: 'SpaceMemoryAssistant(question, context_rules, learned_lessons) -> answer',
      instructions: activeRules,
      learned_lessons: lessons.map((l) => ({
        category: l.category,
        sentiment: l.sentiment,
        summary: l.summary,
      })),
      image_examples: gallery.map((g) => ({
        prompt: g.prompt,
        mode: g.mode,
        provider: g.provider,
        svg_code: g.svgCode ?? null,
      })),
      trainset: demos,
    },
    null,
    2
  );
}

export function exportUnslothDataset(
  projects: Project[],
  lessons: LearnedLesson[],
  rules: UserRule[],
  gallery: GalleryItem[] = []
): string {
  const systemText = [
    'És a Space Memory, assistente pessoal em português de Portugal.',
    ...rules.filter((r) => r.active).map((r) => `- ${r.text}`),
    ...lessons.slice(0, 12).map((l) => `- Lição (${l.sentiment}): ${l.summary}`),
  ].join('\n');

  const lines: string[] = [];
  for (const rawProject of projects) {
    const project = normalizeProject(rawProject);
    for (const conv of project.conversations || []) {
      for (let i = 0; i < conv.messages.length - 1; i++) {
        const q = conv.messages[i];
        const a = conv.messages[i + 1];
        if (q.role === 'user' && a.role === 'assistant' && a.feedback?.vote !== 'down') {
          lines.push(
            JSON.stringify({
              conversations: [
                { from: 'system', value: systemText },
                { from: 'human', value: q.content },
                { from: 'gpt', value: a.content },
              ],
            })
          );
        }
      }
    }
  }

  for (const g of gallery) {
    if (g.svgCode) {
      lines.push(
        JSON.stringify({
          conversations: [
            { from: 'system', value: systemText },
            { from: 'human', value: `Desenha por código SVG: ${g.prompt}` },
            { from: 'gpt', value: g.svgCode },
          ],
        })
      );
    }
  }

  if (lines.length === 0) {
    lines.push(
      JSON.stringify({
        conversations: [
          { from: 'system', value: systemText },
          { from: 'human', value: 'Apresenta-te em português de Portugal.' },
          { from: 'gpt', value: 'Olá! Sou a Space Memory, a tua assistente pessoal com memória local.' },
        ],
      })
    );
  }

  return lines.join('\n');
}

export function exportAxolotlConfig(
  projects: Project[],
  lessons: LearnedLesson[],
  rules: UserRule[],
  gallery: GalleryItem[] = []
): string {
  const datasetJsonl = exportUnslothDataset(projects, lessons, rules, gallery);
  return [
    '# Configuração Axolotl gerada pela Space Memory (treino gratuito Kaggle / Colab / HF)',
    'base_model: Qwen/Qwen2.5-3B-Instruct',
    'model_type: AutoModelForCausalLM',
    'load_in_4bit: true',
    'adapter: qlora',
    'sequence_len: 2048',
    'sample_packing: true',
    'datasets:',
    '  - path: space_memory_unsloth.jsonl',
    '    type: sharegpt',
    '    conversation: chatml',
    'lora_r: 16',
    'lora_alpha: 32',
    'lora_dropout: 0.05',
    'micro_batch_size: 2',
    'gradient_accumulation_steps: 4',
    'num_epochs: 2',
    'learning_rate: 0.0002',
    'output_dir: ./space-memory-lora',
    '',
    '# Primeiras linhas do dataset (incluindo exemplos SVG da galeria):',
    ...datasetJsonl
      .split('\n')
      .slice(0, 6)
      .map((line) => `# ${line}`),
  ].join('\n');
}

export function buildKagglePackage(
  projects: Project[],
  lessons: LearnedLesson[],
  rules: UserRule[],
  gallery: GalleryItem[],
  settings: AppSettings
): {
  metadataJson: string;
  datasetJsonl: string;
  unslothJsonl: string;
  notebookIpynb: string;
} {
  const username = (settings.kaggleUsername || 'seu-utilizador').trim();
  const slug = (settings.kaggleDatasetSlug || 'space-memory-training').trim();

  const metadataJson = JSON.stringify(
    {
      title: 'Space Memory Personal Training Data',
      id: `${username}/${slug}`,
      licenses: [{ name: 'CC0-1.0' }],
    },
    null,
    2
  );

  const datasetJsonl = exportTrainingJsonl(projects, lessons, rules, gallery);
  const unslothJsonl = exportUnslothDataset(projects, lessons, rules, gallery);

  const notebookIpynb = JSON.stringify(
    {
      cells: [
        {
          cell_type: 'markdown',
          metadata: {},
          source: [
            '# Space Memory — Treino Gratuito no Kaggle (Unsloth + DSPy + Imagens SVG)\n',
            'Este notebook usa os dados exportados da tua app (conversas, lições, feedback e imagens SVG).\n',
          ],
        },
        {
          cell_type: 'code',
          execution_count: null,
          metadata: {},
          outputs: [],
          source: [
            'import json\n',
            `with open('space_memory_treino.jsonl', 'r', encoding='utf-8') as f:\n`,
            '    rows = [json.loads(line) for line in f if line.strip()]\n',
            `print('Total de registos carregados:', len(rows))\n`,
            `print('Imagens na amostra:', sum(1 for r in rows if r.get('type') == 'image_studio'))\n`,
          ],
        },
      ],
      metadata: {
        kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
        language_info: { name: 'python' },
      },
      nbformat: 4,
      nbformat_minor: 4,
    },
    null,
    2
  );

  return { metadataJson, datasetJsonl, unslothJsonl, notebookIpynb };
}
