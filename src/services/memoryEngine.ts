import { ChatMessage, MemoryFact, MemoryProfile, Project } from '../types/spaceMemory';

const STACK_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bhtml5?\b|\bp[áa]gina web\b/i, label: 'HTML5' },
  { pattern: /\bcanvas\b|\b2d\b/i, label: 'HTML5 Canvas' },
  { pattern: /\bthree\.?js\b|\bwebgl\b|\b3d\b/i, label: 'Three.js / 3D' },
  { pattern: /\bpython\b/i, label: 'Python' },
  { pattern: /\breact\b/i, label: 'React' },
  { pattern: /\btailwind\b/i, label: 'Tailwind CSS' },
  { pattern: /\bjavascript\b|\btypescript\b|\bjs\b/i, label: 'JavaScript / TypeScript' },
  { pattern: /\bsvg\b|\bvetorial\b/i, label: 'SVG Vetorial' },
  { pattern: /\bandroid\b|\btelem[óo]vel\b|\bmobile\b/i, label: 'Android / Mobile' },
  { pattern: /\boffline\b|\bficheiro [úu]nico\b/i, label: 'App Offline' },
  { pattern: /\bkaggle\b/i, label: 'Kaggle' },
];

const WORKSTYLE_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(?:direto|curto|resumido|sem enrolar)\b/i, label: 'Respostas diretas e práticas' },
  { pattern: /\b(?:passo a passo|passos|explica)\b/i, label: 'Explicação clara por passos' },
  { pattern: /\b(?:portugu[êe]s de portugal|pt-pt)\b/i, label: 'Português de Portugal (pt-PT)' },
  { pattern: /\b(?:c[óo]digo completo|pronto a testar|funcional)\b/i, label: 'Código completo pronto a testar' },
  { pattern: /\b(?:gr[áa]tis|gratuito|sem pagar|open.?source)\b/i, label: 'Preferência por ferramentas gratuitas' },
];

function cleanTopicTitle(raw: string): string {
  return raw
    .replace(/["'«»]/g, '')
    .replace(/\b(?:com esse nome|com este nome|para este|para esse|chamado|com o nome)\b/gi, '')
    .replace(/[?!.,:;]+$/g, '')
    .trim();
}

function toTitleCase(input: string): string {
  const clean = input.trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Extrai factos persistentes, estilo de trabalho e contexto de projeto a partir das mensagens.
 */
export function extractPersistentMemories(
  userText: string,
  activeProject: Project,
  existing: MemoryProfile
): {
  nextProfile: MemoryProfile;
  newFactsCount: number;
  projectKeywords: string[];
} {
  const now = Date.now();
  const nextStyle = new Set(existing.workStyle);
  const nextStack = new Set(existing.preferredStack);
  const facts = [...existing.facts];
  let newFactsCount = 0;

  for (const item of WORKSTYLE_PATTERNS) {
    if (item.pattern.test(userText)) nextStyle.add(item.label);
  }
  for (const item of STACK_PATTERNS) {
    if (item.pattern.test(userText)) nextStack.add(item.label);
  }

  const upsertFact = (
    label: string,
    value: string,
    category: MemoryFact['category'],
    projectId?: string
  ) => {
    const valClean = value.trim().slice(0, 140);
    if (!valClean) return;
    const idx = facts.findIndex(
      (f) => f.label.toLowerCase() === label.toLowerCase() && f.projectId === projectId
    );
    if (idx >= 0) {
      if (facts[idx].value !== valClean) {
        facts[idx] = { ...facts[idx], value: valClean, updatedAt: now };
        newFactsCount++;
      }
    } else {
      facts.unshift({
        id: `mem_${now}_${Math.random().toString(36).slice(2, 6)}`,
        label,
        value: valClean,
        category,
        projectId,
        source: 'auto',
        updatedAt: now,
      });
      newFactsCount++;
    }
  };

  // Identifica tema/objetivo em desenvolvimento
  const creatingMatch = userText.match(
    /(?:estou a (?:criar|fazer|desenvolver)|vamos (?:criar|fazer)|consegues (?:criar|fazer)|quero (?:criar|fazer))\s+(?:um|uma)?\s*([^.!?\n]{4,70})/i
  );
  if (creatingMatch?.[1]) {
    const topic = cleanTopicTitle(creatingMatch[1]);
    if (topic.length >= 4) {
      upsertFact('Objetivo do projeto', toTitleCase(topic), 'projeto', activeProject.id);
    }
  }

  // Dispositivo ou ambiente mencionado
  if (/\b(?:android|samsung|telem[óo]vel|celular)\b/i.test(userText)) {
    upsertFact('Dispositivo principal', 'Telemóvel Android (modo retrato)', 'perfil');
  }

  // Preferência explícita para memorizar ("guarda na memória...", "lembra-te que...")
  const rememberMatch = userText.match(
    /(?:lembra-te(?:\s+sempre)?(?:\s+que)?|guarda\s+(?:na\s+mem[óo]ria|isto)\s*:?)\s+([^.!?\n]{5,140})/i
  );
  if (rememberMatch?.[1]) {
    upsertFact('Nota memorizada', rememberMatch[1].trim(), 'estilo');
  }

  // Keywords do projeto
  const kwSet = new Set(activeProject.topicKeywords || []);
  for (const item of STACK_PATTERNS) {
    if (item.pattern.test(userText)) kwSet.add(item.label);
  }
  if (creatingMatch?.[1]) {
    kwSet.add(toTitleCase(cleanTopicTitle(creatingMatch[1])).slice(0, 40));
  }

  return {
    nextProfile: {
      workStyle: Array.from(nextStyle).slice(0, 10),
      preferredStack: Array.from(nextStack).slice(0, 12),
      facts: facts.slice(0, 40),
      updatedAt: now,
    },
    newFactsCount,
    projectKeywords: Array.from(kwSet).slice(0, 10),
  };
}

/**
 * Atualiza um resumo vivo de 1-2 linhas sobre o que está a acontecer no projeto.
 */
export function buildUpdatedProjectSummary(
  project: Project,
  latestUserText: string,
  latestAssistantText?: string
): string {
  const existing = (project.memorySummary || '').trim();
  const cleanUser = latestUserText.replace(/\s+/g, ' ').trim();
  if (!cleanUser) return existing;

  // Evita poluir resumo com cumprimentos triviais
  if (/^(ol[áa]|oi|bom dia|boa tarde|boa noite|obrigado|ok|fixe)\.?$/i.test(cleanUser)) {
    return existing;
  }

  const snippet = cleanUser.slice(0, 110);
  const assistantHint =
    latestAssistantText && latestAssistantText.includes('```')
      ? ' (inclui código gerado)'
      : '';

  if (!existing) {
    return `Foco atual: ${snippet}${assistantHint}.`;
  }

  // Mantém a base inicial + último foco relevante
  const basePart = existing.split(' | Último passo:')[0].slice(0, 120);
  return `${basePart} | Último passo: ${snippet}${assistantHint}`.slice(0, 260);
}

/**
 * Deteta pedidos explícitos no chat para montar/criar/abrir um projeto com um nome dado ou inferido do contexto recente.
 */
export function detectChatProjectCommand(
  userText: string,
  history: ChatMessage[],
  projects: Project[],
  activeProject: Project
): {
  type: 'create' | 'switch';
  projectName: string;
  targetProjectId?: string;
  inferredContext?: string;
} | null {
  const text = userText.trim();
  if (!text) return null;

  // 1. Mudar para projeto existente
  const switchMatch = text.match(
    /(?:muda|troca|abre|vai)\s+(?:para\s+)?(?:o\s+)?projeto\s+["'«]?([^"'»\n.!?]{2,50})["'»]?/i
  );
  if (switchMatch?.[1] && !/novo|criar|montar/i.test(text)) {
    const query = switchMatch[1].trim().toLowerCase();
    const existing = projects.find((p) => p.name.toLowerCase() === query || p.name.toLowerCase().includes(query));
    if (existing) {
      return {
        type: 'switch',
        projectName: existing.name,
        targetProjectId: existing.id,
      };
    }
  }

  // 2. Criar / montar novo projeto
  const isCreateIntent =
    /(?:monta|cria|faz|abre|inicia|gera)\s+(?:agora\s+)?(?:um\s+|o\s+)?(?:novo\s+)?projeto\b/i.test(text) ||
    /\bnovo projeto\b/i.test(text);

  if (!isCreateIntent) return null;

  // Caso A: nome explícito ("com o nome X", "chamado X", "projeto: X")
  const explicitNameMatch = text.match(
    /(?:com\s+o\s+nome(?:\s+de)?|chamado(?:\s+de)?|nomeado|projeto\s*:)\s*["'«]?([^"'»\n.!?]{2,48})["'»]?/i
  );

  // Caso B: "para um jogo de tiros" / "projeto Jogo de Tiros"
  const forTopicMatch = text.match(
    /projeto\s+(?:para|de|sobre)\s+(?:um|uma|o|a|este|esse)?\s*([^.!?\n]{3,45})/i
  );
  const directAfterProjeto = text.match(
    /(?:monta|cria|faz|abre|inicia)\s+(?:agora\s+)?(?:um\s+|o\s+)?(?:novo\s+)?projeto\s+["'«]([A-Za-zÀ-ÿ0-9 _-]{2,45})["'»]/i
  );

  let resolvedName = '';
  if (explicitNameMatch?.[1] && !/esse nome|este nome|mesmo nome/i.test(explicitNameMatch[1])) {
    resolvedName = cleanTopicTitle(explicitNameMatch[1]);
  } else if (directAfterProjeto?.[1]) {
    resolvedName = cleanTopicTitle(directAfterProjeto[1]);
  } else if (forTopicMatch?.[1] && !/isto|isso|esse assunto|essa conversa/i.test(forTopicMatch[1])) {
    resolvedName = cleanTopicTitle(forTopicMatch[1]);
  }

  // Caso C: Referência contextual ("com esse nome", "desse jogo", "para isto") -> extrai das mensagens anteriores
  let inferredContext = '';
  const recentHistory = [...history].reverse();
  for (const msg of recentHistory) {
    if (msg.role === 'user') {
      const topicMatch = msg.content.match(
        /(?:criar|fazer|desenvolver|jogo\s+de|app\s+de|site\s+de|projeto\s+de)\s+(?:um|uma)?\s*([^.!?\n]{3,50})/i
      );
      if (topicMatch?.[1]) {
        inferredContext = cleanTopicTitle(topicMatch[1]);
        break;
      }
      // Se a mensagem for curta e descritiva
      if (!resolvedName && msg.content.trim().length >= 4 && msg.content.trim().length <= 45) {
        inferredContext = cleanTopicTitle(msg.content);
        break;
      }
    }
  }

  if (!resolvedName) {
    if (inferredContext) {
      resolvedName = toTitleCase(inferredContext);
    } else if (activeProject.topicKeywords && activeProject.topicKeywords.length > 0) {
      resolvedName = activeProject.topicKeywords[0];
    } else {
      resolvedName = `Projeto ${projects.length + 1}`;
    }
  }

  resolvedName = toTitleCase(resolvedName).slice(0, 42);

  // Evita duplicar se já existir exatamente igual — abre-o em vez de duplicar
  const already = projects.find((p) => p.name.toLowerCase() === resolvedName.toLowerCase());
  if (already) {
    return {
      type: 'switch',
      projectName: already.name,
      targetProjectId: already.id,
      inferredContext: inferredContext || activeProject.memorySummary,
    };
  }

  return {
    type: 'create',
    projectName: resolvedName,
    inferredContext: inferredContext || activeProject.memorySummary || text,
  };
}

/**
 * Constrói o bloco compacto de memória persistente para enviar ao modelo no prompt de sistema.
 */
export function buildMemoryPromptBlock(
  profile: MemoryProfile,
  activeProject: Project,
  allProjects: Project[]
): string {
  const lines: string[] = [];

  if (profile.workStyle.length > 0) {
    lines.push(`Estilo de trabalho do utilizador: ${profile.workStyle.join('; ')}.`);
  }
  if (profile.preferredStack.length > 0) {
    lines.push(`Tecnologias e ferramentas habituais: ${profile.preferredStack.join(', ')}.`);
  }

  const globalFacts = profile.facts.filter((f) => !f.projectId || f.projectId === activeProject.id).slice(0, 8);
  if (globalFacts.length > 0) {
    lines.push(
      'Memória persistente relevante:\n' +
        globalFacts.map((f) => `- ${f.label}: ${f.value}`).join('\n')
    );
  }

  if (activeProject.memorySummary) {
    lines.push(`Contexto do projeto ativo (${activeProject.name}): ${activeProject.memorySummary}`);
  }

  const otherProjects = allProjects
    .filter((p) => p.id !== activeProject.id && (p.memorySummary || p.messages.length > 0))
    .slice(0, 4);
  if (otherProjects.length > 0) {
    lines.push(
      'Outros projetos guardados:\n' +
        otherProjects
          .map((p) => `- ${p.name}: ${p.memorySummary || `${p.messages.length} mensagens`}`)
          .join('\n')
    );
  }

  return lines.join('\n\n');
}
