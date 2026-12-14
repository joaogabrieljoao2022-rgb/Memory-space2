import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Menu, MessageSquare, Settings } from 'lucide-react';
import { ChatView } from './components/ChatView';
import { ImageEditorModal } from './components/ImageEditorModal';
import { ImagesView } from './components/ImagesView';
import { Mascot } from './components/Mascot';
import { MenuDrawer } from './components/MenuDrawer';
import { SettingsModal, SettingsSectionId } from './components/SettingsModal';
import {
  buildLocalIntelligentResponse,
  generateRealImageFree,
  RealImageError,
  resetProviderCooldowns,
  sendChatMessage,
} from './services/aiRouter';
import {
  buildUpdatedProjectSummary,
  detectChatProjectCommand,
  extractPersistentMemories,
} from './services/memoryEngine';
import {
  createDefaultConversation,
  createDefaultProjects,
  deriveConversationTitle,
  getActiveConversation,
  loadActiveProjectId,
  loadGallery,
  loadLessons,
  loadMemoryProfile,
  loadProjects,
  loadRules,
  loadSettings,
  normalizeProject,
  saveActiveProjectId,
  saveGallery,
  saveLessons,
  saveMemoryProfile,
  saveProjects,
  saveRules,
  saveSettings,
} from './services/storage';
import {
  generateProgrammaticSvg,
  parseImportedSvgToLayers,
  vectorizeCanvasToFullSvg,
} from './services/svgStudio';
import {
  AppSettings,
  AppTab,
  ChatAttachment,
  ChatMessage,
  GalleryItem,
  ImageGenerationMode,
  LearnedLesson,
  MemoryFact,
  MemoryProfile,
  Project,
  RuleScope,
  SpaceMemoryBackup,
  UserRule,
} from './types/spaceMemory';

export default function App() {
  const [projects, setProjects] = useState<Project[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string>(() =>
    loadActiveProjectId(projects)
  );
  const [rules, setRules] = useState<UserRule[]>(() => loadRules());
  const [lessons, setLessons] = useState<LearnedLesson[]>(() => loadLessons());
  const [memoryProfile, setMemoryProfile] = useState<MemoryProfile>(() => loadMemoryProfile());
  const [gallery, setGallery] = useState<GalleryItem[]>(() => loadGallery());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [activeTab, setActiveTab] = useState<AppTab>('chat');
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId | null>(null);
  const [editingImage, setEditingImage] = useState<GalleryItem | null>(null);

  const [isThinking, setIsThinking] = useState(false);
  const [thinkingStatus, setThinkingStatus] = useState('');
  const [streamingMessage, setStreamingMessage] = useState<{
    content: string;
    providerLabel: string;
  } | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageProgress, setImageProgress] = useState('');
  const [highlightedImageId, setHighlightedImageId] = useState<string | null>(null);
  const [imageError, setImageError] = useState<{
    message: string;
    details: string[];
    prompt: string;
    mode: ImageGenerationMode;
  } | null>(null);

  const chatAbortRef = useRef<AbortController | null>(null);
  const imageAbortRef = useRef<AbortController | null>(null);
  const pendingLocalRef = useRef<{
    projectId: string;
    convId: string;
    text: string;
    attachments: ChatAttachment[];
    rules: UserRule[];
    lessons: LearnedLesson[];
    userName: string;
    memoryProfile: MemoryProfile;
    project: Project;
    history: ChatMessage[];
  } | null>(null);
  const forcedLocalAbortRef = useRef(false);

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveActiveProjectId(activeProjectId);
  }, [activeProjectId]);

  useEffect(() => {
    saveRules(rules);
  }, [rules]);

  useEffect(() => {
    saveLessons(lessons);
  }, [lessons]);

  useEffect(() => {
    saveMemoryProfile(memoryProfile);
  }, [memoryProfile]);

  useEffect(() => {
    saveGallery(gallery);
  }, [gallery]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const activeProject = useMemo(
    () => normalizeProject(projects.find((p) => p.id === activeProjectId) ?? projects[0]),
    [projects, activeProjectId]
  );

  const activeConversation = useMemo(
    () => getActiveConversation(activeProject),
    [activeProject]
  );

  const applicableRules = useMemo(
    () =>
      rules.filter((r) => {
        if (!r.active) return false;
        if (r.scope === 'general') return true;
        if (r.scope === 'project') return r.projectId === activeProject.id;
        return r.chatId === activeConversation.id || r.chatId === activeProject.id;
      }),
    [rules, activeProject.id, activeConversation.id]
  );

  const addLessonSilently = (lesson: Omit<LearnedLesson, 'id' | 'createdAt'>) => {
    if (!settings.autoLearnEnabled) return;
    setLessons((prev) => [
      {
        ...lesson,
        id: `lesson_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      },
      ...prev,
    ]);
  };

  const mutateProjectConversation = (
    projectId: string,
    conversationId: string,
    mutateMessages: (msgs: ChatMessage[]) => ChatMessage[],
    extra?: {
      autoTitle?: string;
      memorySummary?: string;
      topicKeywords?: string[];
    }
  ) => {
    const now = Date.now();
    setProjects((prev) =>
      prev.map((rawProj) => {
        if (rawProj.id !== projectId) return rawProj;
        const proj = normalizeProject(rawProj);
        const nextConvs = (proj.conversations || []).map((c) => {
          if (c.id !== conversationId) return c;
          const nextMsgs = mutateMessages(c.messages);
          const shouldAutoTitle =
            extra?.autoTitle &&
            c.messages.length === 0 &&
            /^(conversa geral|nova conversa(?:\s+\d+)?)$/i.test(c.title.trim());
          return {
            ...c,
            title: shouldAutoTitle ? extra.autoTitle! : c.title,
            messages: nextMsgs,
            updatedAt: now,
          };
        });
        const nextActive =
          nextConvs.find((c) => c.id === proj.activeConversationId) ?? nextConvs[0];
        return {
          ...proj,
          conversations: nextConvs,
          activeConversationId: nextActive.id,
          messages: nextActive.messages,
          memorySummary: extra?.memorySummary ?? proj.memorySummary,
          topicKeywords: extra?.topicKeywords ?? proj.topicKeywords,
          updatedAt: now,
        };
      })
    );
  };

  const handleCreateProject = (name: string) => {
    const id = `proj_${Date.now()}`;
    const baseConv = createDefaultConversation('Conversa geral', []);
    const nextProject: Project = {
      id,
      name,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
      conversations: [baseConv],
      activeConversationId: baseConv.id,
    };
    setProjects((prev) => [...prev, nextProject]);
    setActiveProjectId(id);
  };

  const handleRenameProject = (id: string, newName: string) => {
    const clean = newName.trim();
    if (!clean) return;
    setProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name: clean, updatedAt: Date.now() } : p))
    );
  };

  const handleDeleteProject = (id: string) => {
    setProjects((prev) => {
      const remaining = prev.filter((p) => p.id !== id);
      if (remaining.length === 0) {
        const fresh = createDefaultProjects();
        setActiveProjectId(fresh[0].id);
        return fresh;
      }
      if (activeProjectId === id) {
        setActiveProjectId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleCreateConversation = (customTitle?: string) => {
    const cleanTitle = customTitle?.trim() || 'Nova conversa';
    const nextConv = createDefaultConversation(cleanTitle, []);
    setProjects((prev) =>
      prev.map((rawProj) => {
        if (rawProj.id !== activeProject.id) return rawProj;
        const proj = normalizeProject(rawProj);
        return {
          ...proj,
          conversations: [nextConv, ...(proj.conversations || [])],
          activeConversationId: nextConv.id,
          messages: [],
          updatedAt: Date.now(),
        };
      })
    );
    setActiveTab('chat');
  };

  const handleSelectConversation = (convId: string) => {
    setProjects((prev) =>
      prev.map((rawProj) => {
        if (rawProj.id !== activeProject.id) return rawProj;
        const proj = normalizeProject(rawProj);
        const found = (proj.conversations || []).find((c) => c.id === convId);
        if (!found) return proj;
        return {
          ...proj,
          activeConversationId: found.id,
          messages: found.messages,
        };
      })
    );
    setActiveTab('chat');
  };

  const handleRenameConversation = (convId: string, newTitle: string) => {
    const clean = newTitle.trim();
    if (!clean) return;
    setProjects((prev) =>
      prev.map((rawProj) => {
        if (rawProj.id !== activeProject.id) return rawProj;
        const proj = normalizeProject(rawProj);
        return {
          ...proj,
          conversations: (proj.conversations || []).map((c) =>
            c.id === convId ? { ...c, title: clean, updatedAt: Date.now() } : c
          ),
          updatedAt: Date.now(),
        };
      })
    );
  };

  const handleDeleteConversation = (convId: string) => {
    if (convId === activeConversation.id && isThinking) {
      handleStopThinking();
    }
    setProjects((prev) =>
      prev.map((rawProj) => {
        if (rawProj.id !== activeProject.id) return rawProj;
        const proj = normalizeProject(rawProj);
        const remaining = (proj.conversations || []).filter((c) => c.id !== convId);
        if (remaining.length === 0) {
          const fresh = createDefaultConversation('Conversa geral', []);
          return {
            ...proj,
            conversations: [fresh],
            activeConversationId: fresh.id,
            messages: [],
            updatedAt: Date.now(),
          };
        }
        const nextActive =
          proj.activeConversationId === convId
            ? remaining[0]
            : remaining.find((c) => c.id === proj.activeConversationId) ?? remaining[0];
        return {
          ...proj,
          conversations: remaining,
          activeConversationId: nextActive.id,
          messages: nextActive.messages,
          updatedAt: Date.now(),
        };
      })
    );
  };

  const handleStopThinking = () => {
    forcedLocalAbortRef.current = false;
    pendingLocalRef.current = null;
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsThinking(false);
    setThinkingStatus('');
    setStreamingMessage(null);
  };

  const handleForceLocalNow = () => {
    const pending = pendingLocalRef.current;
    forcedLocalAbortRef.current = true;
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsThinking(false);
    setThinkingStatus('');
    setStreamingMessage(null);
    if (!pending) return;
    pendingLocalRef.current = null;

    const instant = buildLocalIntelligentResponse(
      pending.text,
      pending.attachments,
      pending.rules,
      pending.lessons,
      [],
      undefined,
      pending.userName,
      pending.memoryProfile,
      pending.project,
      ['Alternado para motor local instantâneo'],
      [],
      pending.history
    );

    const instantMsg: ChatMessage = {
      id: `msg_${Date.now()}_loc`,
      role: 'assistant',
      content: instant.content,
      createdAt: Date.now(),
      providerLabel: instant.providerLabel,
    };
    mutateProjectConversation(pending.projectId, pending.convId, (msgs) => [...msgs, instantMsg]);
  };

  const handleSendMessage = async (text: string, attachments: ChatAttachment[]) => {
    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: text,
      createdAt: Date.now(),
      attachments: attachments.length > 0 ? attachments : undefined,
    };

    const currentProject = activeProject;
    const projectId = currentProject.id;
    const convId = activeConversation.id;
    const priorHistory = activeConversation.messages;

    // 1. Extrai memória persistente automática (estilo de trabalho, ferramentas e factos)
    let latestProfile = memoryProfile;
    let projectKeywords = currentProject.topicKeywords || [];
    if (settings.autoLearnEnabled) {
      const memUpdate = extractPersistentMemories(text, currentProject, memoryProfile);
      latestProfile = memUpdate.nextProfile;
      projectKeywords = memUpdate.projectKeywords;
      if (memUpdate.newFactsCount > 0 || memUpdate.nextProfile !== memoryProfile) {
        setMemoryProfile(memUpdate.nextProfile);
      }
    }

    // 2. Deteta pedido direto no chat para montar/criar/abrir projeto
    const projCmd = detectChatProjectCommand(text, priorHistory, projects, currentProject);
    if (projCmd) {
      if (projCmd.type === 'create') {
        const newProjId = `proj_${Date.now()}`;
        const seedSummary = projCmd.inferredContext
          ? `Projeto iniciado a partir do chat: ${projCmd.inferredContext}`
          : `Projeto "${projCmd.projectName}" em construção.`;

        const confirmMsg: ChatMessage = {
          id: `msg_${Date.now()}_a`,
          role: 'assistant',
          content: `Criei e abri o projeto **${projCmd.projectName}** com o contexto guardado na memória persistente.\n\nTudo o que pedires ou gerares a partir de agora fica organizado dentro deste projeto.`,
          createdAt: Date.now(),
          providerLabel: 'Memória de Projeto',
          projectAction: {
            projectId: newProjId,
            projectName: projCmd.projectName,
            action: 'created',
          },
        };

        const initConv = createDefaultConversation(deriveConversationTitle(text), [
          userMessage,
          confirmMsg,
        ]);

        const createdProj: Project = {
          id: newProjId,
          name: projCmd.projectName,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          memorySummary: seedSummary,
          topicKeywords: projectKeywords,
          messages: initConv.messages,
          conversations: [initConv],
          activeConversationId: initConv.id,
        };

        setProjects((prev) => [...prev, createdProj]);
        setActiveProjectId(newProjId);
        addLessonSilently({
          category: 'fact',
          sentiment: 'positive',
          summary: `Projeto criado pelo chat: "${projCmd.projectName}"`,
        });
        return;
      }

      if (projCmd.type === 'switch' && projCmd.targetProjectId) {
        const targetId = projCmd.targetProjectId;
        const confirmMsg: ChatMessage = {
          id: `msg_${Date.now()}_a`,
          role: 'assistant',
          content: `Abri o projeto **${projCmd.projectName}** para continuares de onde paraste.`,
          createdAt: Date.now(),
          providerLabel: 'Memória de Projeto',
          projectAction: {
            projectId: targetId,
            projectName: projCmd.projectName,
            action: 'switched',
          },
        };
        setProjects((prev) =>
          prev.map((raw) => {
            if (raw.id !== targetId) return raw;
            const p = normalizeProject(raw);
            const targetConvId = p.activeConversationId!;
            const nextConvs = (p.conversations || []).map((c) =>
              c.id === targetConvId
                ? { ...c, messages: [...c.messages, userMessage, confirmMsg], updatedAt: Date.now() }
                : c
            );
            const activeC = nextConvs.find((c) => c.id === targetConvId) ?? nextConvs[0];
            return {
              ...p,
              conversations: nextConvs,
              messages: activeC.messages,
              updatedAt: Date.now(),
            };
          })
        );
        setActiveProjectId(targetId);
        return;
      }
    }

    mutateProjectConversation(
      projectId,
      convId,
      (msgs) => [...msgs, userMessage],
      {
        autoTitle: deriveConversationTitle(text),
        topicKeywords: projectKeywords,
        memorySummary: buildUpdatedProjectSummary(currentProject, text),
      }
    );

    let updatedRules = rules;
    if (settings.autoLearnEnabled) {
      const extracted = extractRulesFromPromptLocal(text, projectId);
      if (extracted.length > 0) {
        const newRules: UserRule[] = extracted
          .filter(
            (e) =>
              !rules.some((existing) => existing.text.toLowerCase() === e.text.toLowerCase())
          )
          .map((e) => ({
            id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: e.text,
            scope: e.scope,
            projectId: e.scope === 'project' ? projectId : undefined,
            chatId: e.scope === 'chat' ? projectId : undefined,
            active: true,
            source: 'auto',
            createdAt: Date.now(),
          }));

        if (newRules.length > 0) {
          updatedRules = [...newRules, ...rules];
          setRules(updatedRules);
          addLessonSilently({
            category: 'preference',
            summary: `Preferência detetada: ${newRules[0].text}`,
            sentiment: 'neutral',
          });
        }
      }
    }

    chatAbortRef.current?.abort();
    const abortCtrl = new AbortController();
    chatAbortRef.current = abortCtrl;
    forcedLocalAbortRef.current = false;
    setIsThinking(true);
    setThinkingStatus('A pensar…');
    setStreamingMessage(null);

    const scopedRules = updatedRules.filter(
      (r) =>
        r.active &&
        (r.scope === 'general' ||
          (r.scope === 'project' && r.projectId === projectId) ||
          (r.scope === 'chat' && (r.chatId === convId || r.chatId === projectId)))
    );

    pendingLocalRef.current = {
      projectId,
      convId,
      text,
      attachments,
      rules: scopedRules,
      lessons,
      userName: settings.userName,
      memoryProfile: latestProfile,
      project: currentProject,
      history: priorHistory,
    };

    try {
      const chatImageMatch = text.match(
        /^(?:gera|cria|faz|desenha|produz|quero)\s+(?:uma\s+|um\s+)?(?:imagem|foto|ilustra[çc][ãa]o|desenho|cen[áa]rio|avatar|log[óo]tipo)\b[\s:,]*(.*)$/i
      );

      if (chatImageMatch) {
        const lower = text.toLowerCase();
        const imgPrompt = (chatImageMatch[1] || text).trim() || text.trim();
        const wantsCode = /\b(?:c[óo]digo|svg|desenho|stickman|vetorial)\b/i.test(lower);

        if (wantsCode) {
          const svgResult = generateProgrammaticSvg(imgPrompt);
          const newItem: GalleryItem = {
            id: `img_${Date.now()}`,
            projectId,
            prompt: imgPrompt,
            mode: 'code',
            provider: 'SVG Programático',
            imageUrl: svgResult.dataUrl,
            svgCode: svgResult.svgCode,
            createdAt: Date.now(),
            width: svgResult.width,
            height: svgResult.height,
            layers: svgResult.layers,
          };
          setGallery((prev) => [newItem, ...prev]);
          setHighlightedImageId(newItem.id);

          const assistantMsg: ChatMessage = {
            id: `msg_${Date.now()}_a`,
            role: 'assistant',
            content: `Criei o desenho por código e guardei-o na galeria do projeto **${currentProject.name}**.`,
            createdAt: Date.now(),
            providerLabel: 'Estúdio SVG',
            generatedImage: {
              id: newItem.id,
              url: newItem.imageUrl,
              prompt: newItem.prompt,
              mode: 'code',
              projectId,
            },
          };
          mutateProjectConversation(projectId, convId, (msgs) => [...msgs, assistantMsg]);
          return;
        }

        try {
          const realResult = await generateRealImageFree(
            imgPrompt,
            settings,
            (status) => setThinkingStatus(status),
            abortCtrl.signal
          );
          const newItem: GalleryItem = {
            id: `img_${Date.now()}`,
            projectId,
            prompt: imgPrompt,
            mode: 'real',
            provider: realResult.provider,
            imageUrl: realResult.imageUrl,
            createdAt: Date.now(),
            width: realResult.width,
            height: realResult.height,
          };
          setGallery((prev) => [newItem, ...prev]);
          setHighlightedImageId(newItem.id);

          const assistantMsg: ChatMessage = {
            id: `msg_${Date.now()}_a`,
            role: 'assistant',
            content: `Gerei a imagem via **${realResult.provider}** e guardei-a na galeria do projeto **${currentProject.name}**.`,
            createdAt: Date.now(),
            providerLabel: realResult.provider,
            generatedImage: {
              id: newItem.id,
              url: newItem.imageUrl,
              prompt: newItem.prompt,
              mode: 'real',
              projectId,
            },
          };
          mutateProjectConversation(projectId, convId, (msgs) => [...msgs, assistantMsg]);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          const details = err instanceof RealImageError ? err.details.join(' · ') : '';
          const assistantMsg: ChatMessage = {
            id: `msg_${Date.now()}_a`,
            role: 'assistant',
            content: `Não foi possível gerar a imagem real gratuita neste momento${
              details ? ` (${details})` : ''
            }. Se quiseres desenho imediato por código offline, escreve «desenha ${imgPrompt} em SVG» ou gera na aba **Imagens**.`,
            createdAt: Date.now(),
            providerLabel: 'Estúdio de Imagem',
          };
          mutateProjectConversation(projectId, convId, (msgs) => [...msgs, assistantMsg]);
          return;
        }
      }

      const response = await sendChatMessage({
        prompt: text,
        history: priorHistory,
        attachments,
        rules: scopedRules,
        lessons,
        settings,
        memoryProfile: latestProfile,
        activeProject: currentProject,
        allProjects: projects,
        signal: abortCtrl.signal,
        onStatus: (status) => setThinkingStatus(status),
        onPartialText: (partial, providerLabel) => {
          if (!abortCtrl.signal.aborted) {
            setStreamingMessage({ content: partial, providerLabel });
          }
        },
      });

      if (forcedLocalAbortRef.current || abortCtrl.signal.aborted) return;

      const assistantMsg: ChatMessage = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        content: response.content,
        createdAt: Date.now(),
        providerLabel: response.providerLabel,
        sources: response.sources,
        previews: response.previews,
        searchNote: response.searchNote,
      };

      mutateProjectConversation(
        projectId,
        convId,
        (msgs) => [...msgs, assistantMsg],
        {
          memorySummary: buildUpdatedProjectSummary(currentProject, text, response.content),
        }
      );

      addLessonSilently({
        category: 'fact',
        sentiment: 'neutral',
        summary: `Interação registada em ${currentProject.name}: "${text.slice(0, 80)}"`,
      });
    } catch (err) {
      if (forcedLocalAbortRef.current) return;
      const isUserAbort =
        (err instanceof DOMException && err.name === 'AbortError') || abortCtrl.signal.aborted;

      if (isUserAbort) {
        const stoppedMsg: ChatMessage = {
          id: `msg_${Date.now()}_stop`,
          role: 'assistant',
          content: 'Resposta interrompida a teu pedido.',
          createdAt: Date.now(),
          providerLabel: 'Space Memory',
        };
        mutateProjectConversation(projectId, convId, (msgs) => [...msgs, stoppedMsg]);
      } else {
        const fallback = buildLocalIntelligentResponse(
          text,
          attachments,
          updatedRules,
          lessons,
          [],
          undefined,
          settings.userName,
          latestProfile,
          currentProject,
          [err instanceof Error ? err.message : 'erro de rede'],
          [],
          priorHistory
        );
        const recoveryMsg: ChatMessage = {
          id: `msg_${Date.now()}_rec`,
          role: 'assistant',
          content: fallback.content,
          createdAt: Date.now(),
          providerLabel: fallback.providerLabel,
        };
        mutateProjectConversation(projectId, convId, (msgs) => [...msgs, recoveryMsg]);
      }
    } finally {
      pendingLocalRef.current = null;
      if (chatAbortRef.current === abortCtrl) {
        chatAbortRef.current = null;
      }
      setStreamingMessage(null);
      setIsThinking(false);
      setThinkingStatus('');
    }
  };

  const handleSubmitFeedback = (messageId: string, vote: 'up' | 'down', note?: string) => {
    const targetMsg = activeConversation.messages.find((m) => m.id === messageId);
    mutateProjectConversation(activeProject.id, activeConversation.id, (msgs) =>
      msgs.map((m) =>
        m.id === messageId && !m.feedback
          ? { ...m, feedback: { vote, note, savedAt: Date.now() } }
          : m
      )
    );

    addLessonSilently({
      category: 'feedback',
      sentiment: vote === 'up' ? 'positive' : 'negative',
      summary:
        note ||
        (vote === 'up'
          ? 'Resposta aprovada pelo utilizador.'
          : 'Resposta marcada para melhoria.'),
      context: targetMsg?.content.slice(0, 140),
    });
  };

  const handleCancelImageGeneration = () => {
    imageAbortRef.current?.abort();
    imageAbortRef.current = null;
    setIsGeneratingImage(false);
    setImageProgress('');
  };

  const handleGenerateImage = async (
    prompt: string,
    mode: ImageGenerationMode,
    referenceDataUrl?: string
  ) => {
    setImageError(null);
    imageAbortRef.current?.abort();
    const imgCtrl = new AbortController();
    imageAbortRef.current = imgCtrl;
    setIsGeneratingImage(true);

    try {
      if (mode === 'code') {
        setImageProgress('A construir desenho vetorial por código…');
        const svgResult = generateProgrammaticSvg(prompt);
        const newItem: GalleryItem = {
          id: `img_${Date.now()}`,
          projectId: activeProject.id,
          prompt,
          mode: 'code',
          provider: 'SVG Programático',
          imageUrl: svgResult.dataUrl,
          svgCode: svgResult.svgCode,
          createdAt: Date.now(),
          width: svgResult.width,
          height: svgResult.height,
          layers: svgResult.layers,
        };
        setGallery((prev) => [newItem, ...prev]);
        setHighlightedImageId(newItem.id);
        addLessonSilently({
          category: 'style',
          sentiment: 'positive',
          summary: `Desenho por código gerado: "${prompt}"`,
        });
      } else {
        const finalPrompt = referenceDataUrl
          ? `${prompt} (inspirado na imagem de referência anexada)`
          : prompt;
        const result = await generateRealImageFree(
          finalPrompt,
          settings,
          (status) => setImageProgress(status),
          imgCtrl.signal
        );
        const newItem: GalleryItem = {
          id: `img_${Date.now()}`,
          projectId: activeProject.id,
          prompt,
          mode: 'real',
          provider: result.provider,
          imageUrl: result.imageUrl,
          createdAt: Date.now(),
          width: result.width,
          height: result.height,
        };
        setGallery((prev) => [newItem, ...prev]);
        setHighlightedImageId(newItem.id);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof RealImageError) {
        setImageError({
          message: err.message,
          details: err.details,
          prompt,
          mode,
        });
      } else {
        setImageError({
          message: err instanceof Error ? err.message : 'Erro ao gerar imagem.',
          details: [],
          prompt,
          mode,
        });
      }
    } finally {
      if (imageAbortRef.current === imgCtrl) {
        imageAbortRef.current = null;
      }
      setIsGeneratingImage(false);
      setImageProgress('');
    }
  };

  const handleVectorizeGalleryItem = async (item: GalleryItem) => {
    const loadSafeImage = async (src: string): Promise<HTMLImageElement> => {
      try {
        return await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });
      } catch {
        const res = await fetch(src);
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        try {
          return await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = objUrl;
          });
        } finally {
          URL.revokeObjectURL(objUrl);
        }
      }
    };

    try {
      const w = 512;
      const h = 512;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;

      const adj = item.adjustments;
      if (adj) {
        let effectFilter = '';
        if (adj.effect === 'grayscale') effectFilter = 'grayscale(100%)';
        else if (adj.effect === 'sepia') effectFilter = 'sepia(85%)';
        else if (adj.effect === 'invert') effectFilter = 'invert(100%)';
        else if (adj.effect === 'blur') effectFilter = 'blur(2.5px)';
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate((adj.rotation * Math.PI) / 180);
        ctx.scale(adj.flipH ? -1 : 1, 1);
        ctx.translate(-w / 2, -h / 2);
        ctx.filter = `brightness(${100 + adj.brightness}%) contrast(${100 + adj.contrast}%) saturate(${100 + adj.saturation}%) ${effectFilter}`.trim();
      }

      const rasterLayers =
        item.layers && item.layers.length > 0
          ? item.layers.filter((l) => l.visible && l.type === 'image' && l.dataUrl)
          : [];

      if (rasterLayers.length > 0) {
        for (const layer of rasterLayers) {
          if (!layer.dataUrl) continue;
          const img = await loadSafeImage(layer.dataUrl);
          ctx.save();
          ctx.globalAlpha = layer.opacity;
          ctx.globalCompositeOperation = layer.blendMode;
          ctx.drawImage(img, 0, 0, w, h);
          ctx.restore();
        }
      } else {
        const img = await loadSafeImage(item.imageUrl);
        ctx.drawImage(img, 0, 0, w, h);
      }

      if (adj) ctx.restore();

      const overlayLayers =
        item.layers?.filter(
          (l) => l.visible && (l.type === 'object' || l.type === 'text' || l.type === 'paint')
        ) || [];

      const vec = vectorizeCanvasToFullSvg(c, 128, overlayLayers);
      const newSvgItem: GalleryItem = {
        id: `img_vec_${Date.now()}`,
        projectId: item.projectId || activeProject.id,
        prompt: `${item.prompt} (SVG completo)`,
        mode: 'code',
        provider: `SVG · ${vec.colorCount} cores · ${vec.layers.length} camadas`,
        imageUrl: vec.dataUrl,
        svgCode: vec.svgCode,
        layers: vec.layers,
        createdAt: Date.now(),
        width: w,
        height: h,
      };
      setGallery((prev) => [newSvgItem, ...prev]);
      setHighlightedImageId(newSvgItem.id);
      addLessonSilently({
        category: 'style',
        sentiment: 'positive',
        summary: `Imagem convertida em SVG completo (${vec.colorCount} cores, ${vec.layers.length} camadas): "${item.prompt.slice(0, 60)}"`,
      });
    } catch {
      setImageError({
        message: 'Não foi possível aceder aos píxeis desta imagem remota para vetorizar.',
        details: ['Abre a imagem em Editar e usa "Vetorizar SVG completo na galeria".'],
        prompt: item.prompt,
        mode: item.mode,
      });
    }
  };

  const handleImportFilesToGallery = async (files: File[]) => {
    const imported: GalleryItem[] = [];
    for (const file of files.slice(0, 8)) {
      if (file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml') {
        const svgText = await file.text().catch(() => '');
        if (!svgText.includes('<svg')) continue;
        const parsed = parseImportedSvgToLayers(svgText);
        imported.push({
          id: `img_imp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          projectId: activeProject.id,
          prompt: file.name.replace(/\.svg$/i, ''),
          mode: 'code',
          provider:
            parsed.layers.length > 0
              ? `SVG importado · ${parsed.layers.length} camadas`
              : 'SVG importado',
          imageUrl: parsed.dataUrl,
          svgCode: svgText,
          layers: parsed.layers.length > 0 ? parsed.layers : undefined,
          createdAt: Date.now(),
          width: 512,
          height: 512,
        });
      } else if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.readAsDataURL(file);
        });
        imported.push({
          id: `img_imp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          projectId: activeProject.id,
          prompt: file.name.replace(/\.[^.]+$/, ''),
          mode: 'real',
          provider: 'Importada do aparelho',
          imageUrl: dataUrl,
          createdAt: Date.now(),
          width: 512,
          height: 512,
        });
      }
    }

    if (imported.length > 0) {
      setGallery((prev) => [...imported, ...prev]);
      setHighlightedImageId(imported[0].id);
    }
  };

  const handleSaveEditedImage = (updated: GalleryItem) => {
    setGallery((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    setHighlightedImageId(updated.id);
  };

  const handleAddRule = (text: string, scope: RuleScope) => {
    const newRule: UserRule = {
      id: `rule_${Date.now()}`,
      text,
      scope,
      projectId: scope === 'project' ? activeProject.id : undefined,
      chatId: scope === 'chat' ? activeConversation.id : undefined,
      active: true,
      source: 'manual',
      createdAt: Date.now(),
    };
    setRules((prev) => [newRule, ...prev]);
  };

  const handleImportBackup = (backup: SpaceMemoryBackup) => {
    if (Array.isArray(backup.projects) && backup.projects.length > 0) {
      const normalized = backup.projects.map(normalizeProject);
      setProjects(normalized);
      setActiveProjectId(backup.activeProjectId || normalized[0].id);
    }
    if (Array.isArray(backup.rules)) setRules(backup.rules);
    if (Array.isArray(backup.lessons)) setLessons(backup.lessons);
    if (backup.memoryProfile) setMemoryProfile(backup.memoryProfile);
    if (Array.isArray(backup.gallery)) setGallery(backup.gallery);
    if (backup.settings) {
      setSettings((prev) => ({ ...prev, ...backup.settings }));
    }
  };

  const handleAddMemoryFact = (label: string, value: string, category: MemoryFact['category']) => {
    const newFact: MemoryFact = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      value,
      category,
      source: 'manual',
      updatedAt: Date.now(),
    };
    setMemoryProfile((prev) => ({
      ...prev,
      facts: [newFact, ...prev.facts].slice(0, 40),
      updatedAt: Date.now(),
    }));
  };

  const handleDeleteMemoryFact = (id: string) => {
    setMemoryProfile((prev) => ({
      ...prev,
      facts: prev.facts.filter((f) => f.id !== id),
      updatedAt: Date.now(),
    }));
  };

  const handleRemoveWorkStyle = (label: string) => {
    setMemoryProfile((prev) => ({
      ...prev,
      workStyle: prev.workStyle.filter((w) => w !== label),
      updatedAt: Date.now(),
    }));
  };

  const statusText = isThinking
    ? 'A pensar'
    : isGeneratingImage
      ? 'A gerar'
      : 'Pronto';

  return (
    <div className="h-[100dvh] w-full bg-[#050706] text-zinc-100 flex flex-col overflow-hidden">
      <header className="h-[52px] px-2.5 border-b border-white/8 bg-[#070b09]/95 backdrop-blur-md flex items-center justify-between gap-2 shrink-0 pt-safe z-30">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Abrir menu"
          className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-white/6 text-zinc-200 flex items-center justify-center shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <Mascot size={26} className="shrink-0" />
          <span className="font-display text-sm font-semibold text-zinc-100 whitespace-nowrap truncate">
            Space Memory
          </span>
          <span className="text-xs text-zinc-400 whitespace-nowrap shrink-0">
            · {statusText}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setSettingsSection(null);
            setSettingsOpen(true);
          }}
          aria-label="Abrir definições"
          className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-white/6 text-zinc-200 flex items-center justify-center shrink-0"
        >
          <Settings className="w-5 h-5" />
        </button>
      </header>

      <main className="flex-1 min-h-0 overflow-hidden">
        {activeTab === 'chat' ? (
          <ChatView
            userName={settings.userName || 'João'}
            groqKey={settings.groqKey}
            projects={projects}
            activeProject={activeProject}
            activeConversation={activeConversation}
            activeRulesCount={applicableRules.length}
            lessonsCount={lessons.length}
            memoryFactsCount={memoryProfile.facts.length}
            webSearchEnabled={settings.webSearchEnabled}
            isThinking={isThinking}
            thinkingStatus={thinkingStatus}
            streamingMessage={streamingMessage}
            onToggleWebSearch={() =>
              setSettings((prev) => ({ ...prev, webSearchEnabled: !prev.webSearchEnabled }))
            }
            onStopThinking={handleStopThinking}
            onForceLocalNow={handleForceLocalNow}
            onSelectProject={setActiveProjectId}
            onCreateProject={handleCreateProject}
            onRenameProject={handleRenameProject}
            onSelectConversation={handleSelectConversation}
            onCreateConversation={handleCreateConversation}
            onRenameConversation={handleRenameConversation}
            onDeleteConversation={handleDeleteConversation}
            onOpenGalleryImage={(imageId, projectId) => {
              setActiveProjectId(projectId);
              setHighlightedImageId(imageId);
              setActiveTab('images');
            }}
            onOpenProjectImages={(projectId) => {
              setActiveProjectId(projectId);
              setActiveTab('images');
            }}
            onEditGalleryImage={(imageId) => {
              const found = gallery.find((g) => g.id === imageId);
              if (found) setEditingImage(found);
            }}
            onSendMessage={handleSendMessage}
            onSubmitFeedback={handleSubmitFeedback}
          />
        ) : (
          <ImagesView
            projects={projects}
            activeProject={activeProject}
            gallery={gallery}
            highlightedId={highlightedImageId}
            isGenerating={isGeneratingImage}
            progressText={imageProgress}
            errorState={imageError}
            onSelectProject={setActiveProjectId}
            onCreateProject={handleCreateProject}
            onRenameProject={handleRenameProject}
            onImportFiles={(files) => void handleImportFilesToGallery(files)}
            onGenerate={handleGenerateImage}
            onCancelGenerate={handleCancelImageGeneration}
            onEditItem={setEditingImage}
            onVectorizeItem={handleVectorizeGalleryItem}
            onDeleteItem={(id) => setGallery((prev) => prev.filter((item) => item.id !== id))}
            onClearError={() => setImageError(null)}
            onUpdateFeedback={(id, feedback) =>
              setGallery((prev) =>
                prev.map((item) => (item.id === id ? { ...item, feedback } : item))
              )
            }
            onTogglePin={(id) =>
              setGallery((prev) =>
                prev.map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item))
              )
            }
          />
        )}
      </main>

      <nav
        aria-label="Navegação principal"
        className="h-[58px] border-t border-white/10 bg-[#070b09]/95 backdrop-blur-md grid grid-cols-2 shrink-0 pb-safe z-30"
      >
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
            activeTab === 'chat' ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>Conversa</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('images')}
          className={`flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
            activeTab === 'images' ? 'text-sky-400' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>Imagens</span>
        </button>
      </nav>

      <MenuDrawer
        open={menuOpen}
        projects={projects}
        activeProject={activeProject}
        activeConversationId={activeConversation.id}
        memoryFactsCount={memoryProfile.facts.length}
        onClose={() => setMenuOpen(false)}
        onNewConversation={() => handleCreateConversation()}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          setActiveTab('chat');
        }}
        onCreateProject={handleCreateProject}
        onRenameProject={handleRenameProject}
        onDeleteProject={handleDeleteProject}
        onOpenSettingsSection={(sec) => {
          setSettingsSection(sec === 'all' ? null : sec);
          setSettingsOpen(true);
        }}
        onDeleteCurrentConversation={() => handleDeleteConversation(activeConversation.id)}
      />

      <ImageEditorModal
        item={editingImage}
        onClose={() => setEditingImage(null)}
        onSave={handleSaveEditedImage}
        onSaveAsSvgCopy={(svgItem) => {
          const withProj: GalleryItem = {
            ...svgItem,
            projectId: svgItem.projectId || editingImage?.projectId || activeProject.id,
          };
          setGallery((prev) => [withProj, ...prev]);
          setHighlightedImageId(withProj.id);
        }}
      />

      <SettingsModal
        open={settingsOpen}
        initialSection={settingsSection}
        settings={settings}
        projects={projects}
        activeProjectId={activeProject.id}
        rules={rules}
        lessons={lessons}
        memoryProfile={memoryProfile}
        gallery={gallery}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={(next) => {
          resetProviderCooldowns();
          setSettings(next);
        }}
        onAddRule={handleAddRule}
        onToggleRule={(id) =>
          setRules((prev) => prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r)))
        }
        onDeleteRule={(id) => setRules((prev) => prev.filter((r) => r.id !== id))}
        onAddMemoryFact={handleAddMemoryFact}
        onDeleteMemoryFact={handleDeleteMemoryFact}
        onRemoveWorkStyle={handleRemoveWorkStyle}
        onImportBackup={handleImportBackup}
        onResetLessons={() => setLessons([])}
      />
    </div>
  );
}

function extractRulesFromPromptLocal(
  text: string,
  _projectId: string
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
    if (/(neste projeto|para este projeto|no projeto)/i.test(clause)) scope = 'project';
    else if (/(nesta conversa|neste chat|agora|só aqui)/i.test(clause)) scope = 'chat';
    const normalized = clause.charAt(0).toUpperCase() + clause.slice(1);
    if (!results.some((r) => r.text.toLowerCase() === normalized.toLowerCase())) {
      results.push({ text: normalized, scope });
    }
  }
  return results;
}
