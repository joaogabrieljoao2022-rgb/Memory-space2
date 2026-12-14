export type AppTab = 'chat' | 'images';

export type RuleScope = 'general' | 'project' | 'chat';

export interface UserRule {
  id: string;
  text: string;
  scope: RuleScope;
  projectId?: string;
  chatId?: string;
  active: boolean;
  source: 'manual' | 'auto';
  createdAt: number;
}

export interface LearnedLesson {
  id: string;
  category: 'preference' | 'feedback' | 'fact' | 'style';
  summary: string;
  context?: string;
  sentiment: 'positive' | 'negative' | 'neutral';
  createdAt: number;
}

export interface MemoryFact {
  id: string;
  label: string;
  value: string;
  category: 'perfil' | 'estilo' | 'ferramenta' | 'projeto';
  projectId?: string;
  source: 'auto' | 'manual';
  updatedAt: number;
}

export interface MemoryProfile {
  workStyle: string[];
  preferredStack: string[];
  facts: MemoryFact[];
  updatedAt: number;
}

export interface VideoKeyframe {
  timeLabel: string;
  dataUrl: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  kind: 'image' | 'file' | 'video';
  mimeType: string;
  size: number;
  dataUrl?: string;
  textContent?: string;
  transcriptText?: string;
  videoFrames?: VideoKeyframe[];
  durationSec?: number;
  width?: number;
  height?: number;
}

export interface WebSource {
  title: string;
  url: string;
  snippet: string;
  fullContent?: string;
  date: string;
  origin?: string;
}

export interface WebPreviewItem {
  id: string;
  kind: 'youtube' | 'website' | 'google';
  url: string;
  title: string;
  authorOrDomain: string;
  embedUrl?: string;
  thumbnailUrl?: string;
  extractedText: string;
  readStatus: 'full' | 'partial' | 'metadata';
  fetchedAt: number;
}

export interface MessageFeedback {
  vote: 'up' | 'down';
  note?: string;
  savedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  attachments?: ChatAttachment[];
  sources?: WebSource[];
  previews?: WebPreviewItem[];
  searchNote?: string;
  providerLabel?: string;
  feedback?: MessageFeedback;
  generatedImage?: {
    id: string;
    url: string;
    prompt: string;
    mode: ImageGenerationMode;
    projectId: string;
  };
  projectAction?: {
    projectId: string;
    projectName: string;
    action: 'created' | 'switched';
  };
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  conversations?: Conversation[];
  activeConversationId?: string;
  memorySummary?: string;
  topicKeywords?: string[];
}

export type ImageGenerationMode = 'real' | 'code';

export type BlendMode = 'source-over' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten';

export interface EditorLayer {
  id: string;
  name: string;
  type: 'image' | 'paint' | 'text' | 'object';
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  dataUrl?: string;
  text?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  scale?: number;
  rotation?: number;
  fontSize?: number;
  color?: string;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  hueRotate?: number;
  blur?: number;
  sourcePrompt?: string;
}

export interface ImageAdjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  effect: 'none' | 'grayscale' | 'sepia' | 'invert' | 'blur' | 'vignette';
  rotation: number;
  flipH: boolean;
}

export interface GalleryItem {
  id: string;
  projectId?: string;
  prompt: string;
  mode: ImageGenerationMode;
  provider: string;
  imageUrl: string;
  svgCode?: string;
  createdAt: number;
  width: number;
  height: number;
  layers?: EditorLayer[];
  adjustments?: ImageAdjustments;
  feedback?: 'ok' | 'nok';
  pinned?: boolean;
}

export type ChatProviderPreference = 'auto' | 'render' | 'groq' | 'openrouter' | 'ollama' | 'local';

export type FreeImageEngineId = 'pollinations' | 'hfspace' | 'aihorde' | 'render';

export interface AppSettings {
  userName: string;
  providerPreference: ChatProviderPreference;
  groqKey: string;
  groqModel: string;
  openRouterKey: string;
  openRouterModel: string;
  renderApiUrl: string;
  ollamaUrl: string;
  ollamaModel: string;
  githubToken: string;
  githubRepo: string;
  kaggleUsername: string;
  kaggleKey: string;
  kaggleDatasetSlug: string;
  hfToken: string;
  aiHordeKey: string;
  webSearchEnabled: boolean;
  autoLearnEnabled: boolean;
  imagePriority: FreeImageEngineId[];
}

export interface AutoTestResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
  durationMs: number;
}

export interface SpaceMemoryBackup {
  version: number;
  exportedAt: string;
  activeProjectId: string;
  projects: Project[];
  rules: UserRule[];
  lessons: LearnedLesson[];
  memoryProfile?: MemoryProfile;
  gallery: GalleryItem[];
  settings: Partial<AppSettings>;
}
