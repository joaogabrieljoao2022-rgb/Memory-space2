import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Clock,
  Copy,
  Crop,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileCode2,
  FlipHorizontal,
  Layers,
  Move,
  Paintbrush,
  Plus,
  Redo2,
  RefreshCw,
  RotateCw,
  ScanSearch,
  Scissors,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Wand2,
  WandSparkles,
  X,
} from 'lucide-react';
import {
  createSingleObjectDataUrl,
  decomposeCanvasIntoRealLayers,
  detectBackgroundType,
  detectObjectsFromCanvas,
  renderBackgroundSvg,
  svgToDataUrl,
  vectorizeCanvasToFullSvg,
} from '../services/svgStudio';
import { BlendMode, EditorLayer, GalleryItem, ImageAdjustments } from '../types/spaceMemory';

interface ImageEditorModalProps {
  item: GalleryItem | null;
  onClose: () => void;
  onSave: (updated: GalleryItem) => void;
  onSaveAsSvgCopy: (svgItem: GalleryItem) => void;
}

type EditorTool =
  | 'prompt'
  | 'objects'
  | 'clean'
  | 'adjust'
  | 'effects'
  | 'layers'
  | 'draw'
  | 'text'
  | 'transform';

const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  effect: 'none',
  rotation: 0,
  flipH: false,
};

const BLEND_OPTIONS: { value: BlendMode; label: string }[] = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiplicar' },
  { value: 'screen', label: 'Ecrã' },
  { value: 'overlay', label: 'Sobrepor' },
  { value: 'darken', label: 'Escurecer' },
  { value: 'lighten', label: 'Clarear' },
];

const QUICK_OBJECTS = [
  'Gato laranja',
  'Cão castanho',
  'Stickman a acenar',
  'Foguetão',
  'Árvore',
  'Casa',
  'Carro vermelho',
  'Robô',
];

interface HistorySnapshot {
  label: string;
  timestamp: number;
  layers: EditorLayer[];
  adjustments: ImageAdjustments;
}

const PROMPT_COLORS_PT: Record<string, string> = {
  branco: '#ffffff',
  branca: '#ffffff',
  preto: '#111827',
  preta: '#111827',
  azul: '#38bdf8',
  verde: '#10b981',
  vermelho: '#ef4444',
  vermelha: '#ef4444',
  amarelo: '#facc15',
  amarela: '#facc15',
  laranja: '#f97316',
  roxo: '#a855f7',
  roxa: '#a855f7',
  rosa: '#f472b6',
  dourado: '#eab308',
};

function normalizeMatchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function parseColorFromPrompt(lower: string, fallback: string): string {
  for (const [word, hex] of Object.entries(PROMPT_COLORS_PT)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(lower)) return hex;
  }
  return fallback;
}

function parsePlacementFromPrompt(lower: string): { x: number; y: number; scale: number } {
  let x = 256;
  let y = 276;
  let scale = 1;

  if (/esquerda|lado esquerdo/.test(lower)) x = 138;
  else if (/direita|lado direito/.test(lower)) x = 374;

  if (/em cima|no topo|topo|acima/.test(lower)) y = 112;
  else if (/em baixo|embaixo|rodap[ée]/.test(lower)) y = 392;
  else if (/centro|meio/.test(lower)) y = 256;

  if (/grande|enorme|maior/.test(lower)) scale = 1.45;
  else if (/pequen[oa]|mini|menor/.test(lower)) scale = 0.65;

  return { x, y, scale };
}

function splitPromptClauses(raw: string): string[] {
  const PLACEHOLDER = '__PEB_AND__';
  const protectedStr = raw.replace(/\bpreto\s+e\s+branco\b/gi, PLACEHOLDER);
  const rawParts = protectedStr
    .split(/\s*(?:;|,|\be\s+depois\b|\bdepois\b)\s*/i)
    .flatMap((chunk) =>
      chunk.split(
        /\s+\be\b\s+(?=(?:remov\w*|apag\w*|tir\w*|elimin\w*|limp\w*|mud\w*|troc\w*|adicion\w*|coloc\w*|desenh\w*|met\w*|cri\w*|escrev\w*|convert\w*|vetoriz\w*|rod\w*|gir\w*|espelh\w*|p[õo]e|deix\w*|aplic\w*)\b)/i
      )
    );
  return rawParts
    .map((p) => p.replace(new RegExp(PLACEHOLDER, 'g'), 'preto e branco').trim())
    .filter(Boolean);
}

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({
  item,
  onClose,
  onSave,
  onSaveAsSvgCopy,
}) => {
  const [layers, setLayers] = useState<EditorLayer[]>([]);
  const [activeLayerId, setActiveLayerId] = useState<string>('');
  const [adjustments, setAdjustments] = useState<ImageAdjustments>(DEFAULT_ADJUSTMENTS);
  const [activeTool, setActiveTool] = useState<EditorTool>('prompt');
  const [sheetCollapsed, setSheetCollapsed] = useState(false);

  // Prompt no editor
  const [editPrompt, setEditPrompt] = useState('');
  const [promptFeedback, setPromptFeedback] = useState('');

  // Objetos, deteção e troca em tempo real
  const [objectPrompt, setObjectPrompt] = useState('');
  const [swapPrompt, setSwapPrompt] = useState('');
  const [objectStatus, setObjectStatus] = useState('');

  // Limpeza: remover textos/logos (inpainting) & remover fundo
  const [cleanMode, setCleanMode] = useState<'inpaint' | 'bg-auto' | 'bg-pick'>('inpaint');
  const [cleanBrushSize, setCleanBrushSize] = useState(18);
  const [bgTolerance, setBgTolerance] = useState(42);

  // Desenho e texto
  const [drawMode, setDrawMode] = useState<'brush' | 'eraser'>('brush');
  const [brushColor, setBrushColor] = useState('#10b981');
  const [brushSize, setBrushSize] = useState(8);
  const [newTextValue, setNewTextValue] = useState('Space Memory');
  const [newTextColor, setNewTextColor] = useState('#ffffff');
  const [cropAspect, setCropAspect] = useState<'1:1' | '4:3' | '16:9'>('1:1');

  // Linha do tempo / histórico
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [svgConvertStatus, setSvgConvertStatus] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paintBufferRef = useRef<HTMLCanvasElement | null>(null);
  const inpaintMaskRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const dragModeRef = useRef<'none' | 'paint' | 'inpaint' | 'move'>('none');
  const dragLayerIdRef = useRef<string>('');
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const dragMovedRef = useRef<boolean>(false);
  const latestLayersRef = useRef<EditorLayer[]>([]);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const pushHistory = useCallback(
    (nextLayers: EditorLayer[], nextAdj: ImageAdjustments, label: string) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const updated = [
          ...sliced,
          {
            label,
            timestamp: Date.now(),
            layers: nextLayers.map((l) => ({ ...l })),
            adjustments: { ...nextAdj },
          },
        ].slice(-24);
        setHistoryIndex(updated.length - 1);
        return updated;
      });
    },
    [historyIndex]
  );

  useEffect(() => {
    if (!item) return;
    const baseLayers: EditorLayer[] =
      item.layers && item.layers.length > 0
        ? item.layers.map((l) => ({ ...l }))
        : [
            {
              id: `layer_base_${item.id}`,
              name: 'Imagem base',
              type: 'image',
              visible: true,
              opacity: 1,
              blendMode: 'source-over',
              dataUrl: item.imageUrl,
            },
          ];

    if (!baseLayers.some((l) => l.type === 'paint')) {
      baseLayers.push({
        id: `layer_paint_${Date.now()}`,
        name: 'Camada de pincel',
        type: 'paint',
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
      });
    }

    const initAdj = item.adjustments ? { ...item.adjustments } : { ...DEFAULT_ADJUSTMENTS };
    const firstObj = [...baseLayers].reverse().find((l) => l.type === 'object' || l.type === 'text');
    setLayers(baseLayers);
    latestLayersRef.current = baseLayers;
    setActiveLayerId(firstObj ? firstObj.id : baseLayers[0].id);
    setAdjustments(initAdj);
    setHistory([
      {
        label: 'Base',
        timestamp: Date.now(),
        layers: baseLayers.map((l) => ({ ...l })),
        adjustments: { ...initAdj },
      },
    ]);
    setHistoryIndex(0);
    setActiveTool('prompt');
    setSheetCollapsed(false);
    setPromptFeedback('');
    setObjectStatus('');
    setSwapPrompt('');
    setSvgConvertStatus('');
  }, [item]);

  useEffect(() => {
    latestLayersRef.current = layers;
  }, [layers]);

  const loadImage = async (src: string): Promise<HTMLImageElement> => {
    const cached = imageCacheRef.current.get(src);
    if (cached && cached.complete) return cached;

    try {
      return await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          imageCacheRef.current.set(src, img);
          resolve(img);
        };
        img.onerror = reject;
        img.src = src;
      });
    } catch {
      try {
        const res = await fetch(src);
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        return await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            imageCacheRef.current.set(src, img);
            resolve(img);
          };
          img.onerror = reject;
          img.src = objUrl;
        });
      } catch {
        return await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            imageCacheRef.current.set(src, img);
            resolve(img);
          };
          img.onerror = reject;
          img.src = src;
        });
      }
    }
  };

  const renderSceneToCanvas = useCallback(
    async (targetCanvas: HTMLCanvasElement, showSelectionOverlay: boolean) => {
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      const w = targetCanvas.width;
      const h = targetCanvas.height;
      ctx.clearRect(0, 0, w, h);

      // Padrão discreto para mostrar zonas transparentes após remoção de fundo
      const tile = 16;
      for (let y = 0; y < h; y += tile) {
        for (let x = 0; x < w; x += tile) {
          ctx.fillStyle = (x / tile + y / tile) % 2 === 0 ? '#0b100e' : '#111815';
          ctx.fillRect(x, y, tile, tile);
        }
      }

      const b = 100 + adjustments.brightness;
      const c = 100 + adjustments.contrast;
      const s = 100 + adjustments.saturation;
      let effectFilter = '';
      if (adjustments.effect === 'grayscale') effectFilter = 'grayscale(100%)';
      else if (adjustments.effect === 'sepia') effectFilter = 'sepia(85%)';
      else if (adjustments.effect === 'invert') effectFilter = 'invert(100%)';
      else if (adjustments.effect === 'blur') effectFilter = 'blur(2.5px)';

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((adjustments.rotation * Math.PI) / 180);
      ctx.scale(adjustments.flipH ? -1 : 1, 1);
      ctx.translate(-w / 2, -h / 2);

      ctx.filter = `brightness(${b}%) contrast(${c}%) saturate(${s}%) ${effectFilter}`.trim();

      for (const layer of layers) {
        if (!layer.visible) continue;
        ctx.save();
        ctx.globalAlpha = layer.opacity;
        ctx.globalCompositeOperation = layer.blendMode;

        const lb = 100 + adjustments.brightness + (layer.brightness ?? 0);
        const lc = 100 + adjustments.contrast + (layer.contrast ?? 0);
        const ls = 100 + adjustments.saturation + (layer.saturation ?? 0);
        const lHue = layer.hueRotate ?? 0;
        const lBlur = layer.blur ?? 0;
        const layerFilterParts = [
          `brightness(${Math.max(10, lb)}%)`,
          `contrast(${Math.max(10, lc)}%)`,
          `saturate(${Math.max(0, ls)}%)`,
        ];
        if (lHue !== 0) layerFilterParts.push(`hue-rotate(${lHue}deg)`);
        if (lBlur > 0) layerFilterParts.push(`blur(${lBlur}px)`);
        if (effectFilter) layerFilterParts.push(effectFilter);
        ctx.filter = layerFilterParts.join(' ');

        if ((layer.type === 'image' || layer.type === 'paint') && layer.dataUrl) {
          try {
            const img = await loadImage(layer.dataUrl);
            const lScale = layer.scale ?? 1;
            const lw = (layer.width ?? w) * lScale;
            const lh = (layer.height ?? h) * lScale;
            const cx = layer.x ?? w / 2;
            const cy = layer.y ?? h / 2;
            const rot = ((layer.rotation ?? 0) * Math.PI) / 180;
            if (rot !== 0) {
              ctx.translate(cx, cy);
              ctx.rotate(rot);
              ctx.drawImage(img, -lw / 2, -lh / 2, lw, lh);
            } else {
              ctx.drawImage(img, cx - lw / 2, cy - lh / 2, lw, lh);
            }
          } catch {
            // Ignora falha individual de camada
          }
        } else if (layer.type === 'object' && layer.dataUrl) {
          try {
            const img = await loadImage(layer.dataUrl);
            const scale = layer.scale ?? 1;
            const ow = (layer.width ?? 180) * scale;
            const oh = (layer.height ?? 180) * scale;
            const cx = layer.x ?? w / 2;
            const cy = layer.y ?? h / 2;
            const rot = ((layer.rotation ?? 0) * Math.PI) / 180;
            if (rot !== 0) {
              ctx.translate(cx, cy);
              ctx.rotate(rot);
              ctx.drawImage(img, -ow / 2, -oh / 2, ow, oh);
            } else {
              ctx.drawImage(img, cx - ow / 2, cy - oh / 2, ow, oh);
            }
          } catch {
            // Ignora falha
          }
        } else if (layer.type === 'text' && layer.text) {
          const size = layer.fontSize ?? 32;
          ctx.font = `700 ${size}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = Math.max(3, size * 0.14);
          ctx.strokeStyle = 'rgba(0,0,0,0.78)';
          const tx = layer.x ?? w / 2;
          const ty = layer.y ?? h / 2;
          const rot = ((layer.rotation ?? 0) * Math.PI) / 180;
          ctx.save();
          if (rot !== 0) {
            ctx.translate(tx, ty);
            ctx.rotate(rot);
            ctx.strokeText(layer.text, 0, 0);
            ctx.fillStyle = layer.color || '#ffffff';
            ctx.fillText(layer.text, 0, 0);
          } else {
            ctx.strokeText(layer.text, tx, ty);
            ctx.fillStyle = layer.color || '#ffffff';
            ctx.fillText(layer.text, tx, ty);
          }
          ctx.restore();
        }

        ctx.restore();
      }

      ctx.restore();

      if (adjustments.effect === 'vignette') {
        const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.68)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      // Guia visual não destrutiva volta do objeto/texto selecionado para facilitar mover/editar
      if (showSelectionOverlay && activeTool !== 'draw' && activeTool !== 'clean') {
        const activeLayer = layers.find((l) => l.id === activeLayerId && l.visible);
        if (
          activeLayer &&
          (activeLayer.type === 'object' ||
            activeLayer.type === 'text' ||
            (activeLayer.type === 'image' && activeLayer.id !== layers[0]?.id))
        ) {
          const cx = activeLayer.x ?? w / 2;
          const cy = activeLayer.y ?? h / 2;
          let bw = 180;
          let bh = 180;
          if (activeLayer.type === 'object') {
            bw = (activeLayer.width ?? 180) * (activeLayer.scale ?? 1);
            bh = (activeLayer.height ?? 180) * (activeLayer.scale ?? 1);
          } else if (activeLayer.type === 'text' && activeLayer.text) {
            const fsize = activeLayer.fontSize ?? 32;
            bw = Math.max(88, activeLayer.text.length * fsize * 0.62);
            bh = fsize * 1.45;
          } else if (activeLayer.type === 'image') {
            bw = (activeLayer.width ?? w) * (activeLayer.scale ?? 1);
            bh = (activeLayer.height ?? h) * (activeLayer.scale ?? 1);
          }

          ctx.save();
          ctx.translate(w / 2, h / 2);
          ctx.rotate((adjustments.rotation * Math.PI) / 180);
          ctx.scale(adjustments.flipH ? -1 : 1, 1);
          ctx.translate(-w / 2, -h / 2);

          ctx.translate(cx, cy);
          ctx.rotate(((activeLayer.rotation ?? 0) * Math.PI) / 180);
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(-bw / 2 - 4, -bh / 2 - 4, bw + 8, bh + 8);
          ctx.setLineDash([]);
          const corners = [
            [-bw / 2 - 4, -bh / 2 - 4],
            [bw / 2 + 4, -bh / 2 - 4],
            [-bw / 2 - 4, bh / 2 + 4],
            [bw / 2 + 4, bh / 2 + 4],
          ];
          ctx.fillStyle = '#34d399';
          for (const [kx, ky] of corners) {
            ctx.beginPath();
            ctx.arc(kx, ky, 4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Mostra máscara de borracha mágica enquanto o utilizador passa o dedo
      if (
        showSelectionOverlay &&
        activeTool === 'clean' &&
        cleanMode === 'inpaint' &&
        inpaintMaskRef.current &&
        isDrawingRef.current
      ) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.drawImage(inpaintMaskRef.current, 0, 0, w, h);
        ctx.restore();
      }
    },
    [activeLayerId, activeTool, adjustments, cleanMode, layers]
  );

  const renderCanvas = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    await renderSceneToCanvas(canvas, true);
  }, [renderSceneToCanvas]);

  useEffect(() => {
    void renderCanvas();
  }, [renderCanvas]);

  if (!item) return null;

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  const jumpToHistory = (index: number) => {
    const snap = history[index];
    if (!snap) return;
    setLayers(snap.layers.map((l) => ({ ...l })));
    setAdjustments({ ...snap.adjustments });
    setHistoryIndex(index);
  };

  const getTargetImageLayer = (): EditorLayer | undefined => {
    const sel = layers.find((l) => l.id === activeLayerId && l.type === 'image' && l.dataUrl);
    if (sel) return sel;
    return layers.find((l) => l.type === 'image' && l.dataUrl);
  };

  const getActivePaintLayer = (): EditorLayer => {
    const found = layers.find((l) => l.id === activeLayerId && l.type === 'paint');
    if (found) return found;
    const anyPaint = layers.find((l) => l.type === 'paint');
    if (anyPaint) return anyPaint;
    const created: EditorLayer = {
      id: `layer_paint_${Date.now()}`,
      name: 'Camada de pincel',
      type: 'paint',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
    };
    setLayers((prev) => [...prev, created]);
    setActiveLayerId(created.id);
    return created;
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(canvas.width - 1, ((e.clientX - rect.left) / rect.width) * canvas.width)),
      y: Math.max(0, Math.min(canvas.height - 1, ((e.clientY - rect.top) / rect.height) * canvas.height)),
    };
  };

  const getTargetImageLayerIn = (sourceLayers: EditorLayer[]): EditorLayer | undefined => {
    const sel = sourceLayers.find((l) => l.id === activeLayerId && l.type === 'image' && l.dataUrl);
    if (sel) return sel;
    return sourceLayers.find((l) => l.type === 'image' && l.dataUrl);
  };

  /**
   * Remoção de fundo em imagem real por amostra de cor (bordas automáticas ou cor tocada).
   */
  const computeRemovedBackgroundLayers = async (
    sourceLayers: EditorLayer[],
    samplePoint?: { x: number; y: number }
  ): Promise<{ nextLayers: EditorLayer[]; changed: boolean }> => {
    const target = getTargetImageLayerIn(sourceLayers);
    if (!target?.dataUrl) return { nextLayers: sourceLayers, changed: false };
    const img = await loadImage(target.dataUrl);
    const off = document.createElement('canvas');
    off.width = 512;
    off.height = 512;
    const octx = off.getContext('2d')!;
    octx.drawImage(img, 0, 0, 512, 512);
    const imgData = octx.getImageData(0, 0, 512, 512);
    const px = imgData.data;

    const seeds: Array<[number, number, number]> = [];
    if (samplePoint) {
      const ix = (Math.floor(samplePoint.y) * 512 + Math.floor(samplePoint.x)) * 4;
      seeds.push([px[ix], px[ix + 1], px[ix + 2]]);
    } else {
      const coords = [
        [4, 4],
        [507, 4],
        [4, 507],
        [507, 507],
        [256, 4],
        [4, 256],
        [507, 256],
      ];
      for (const [cx, cy] of coords) {
        const ix = (cy * 512 + cx) * 4;
        if (px[ix + 3] > 20) seeds.push([px[ix], px[ix + 1], px[ix + 2]]);
      }
    }

    if (seeds.length === 0) return { nextLayers: sourceLayers, changed: false };

    const tolSq = bgTolerance * bgTolerance * 3;
    const featherSq = (bgTolerance + 18) * (bgTolerance + 18) * 3;

    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] === 0) continue;
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      let minDist = Infinity;
      for (const [sr, sg, sb] of seeds) {
        const d = (r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2;
        if (d < minDist) minDist = d;
      }
      if (minDist <= tolSq) {
        px[i + 3] = 0;
      } else if (minDist < featherSq) {
        const ratio = (minDist - tolSq) / (featherSq - tolSq);
        px[i + 3] = Math.round(px[i + 3] * ratio);
      }
    }

    octx.putImageData(imgData, 0, 0);
    const nextDataUrl = off.toDataURL('image/png');
    const nextLayers = sourceLayers.map((l) =>
      l.id === target.id ? { ...l, dataUrl: nextDataUrl } : l
    );
    return { nextLayers, changed: true };
  };

  const removeBackgroundFromLayer = async (samplePoint?: { x: number; y: number }) => {
    const { nextLayers, changed } = await computeRemovedBackgroundLayers(layers, samplePoint);
    if (!changed) return;
    setLayers(nextLayers);
    pushHistory(nextLayers, adjustments, 'Remover fundo');
  };

  /**
   * Executa inpainting por difusão de vizinhos sobre uma máscara numa lista de camadas.
   */
  const computeInpaintedLayers = async (
    sourceLayers: EditorLayer[],
    maskCanvas: HTMLCanvasElement
  ): Promise<{ nextLayers: EditorLayer[]; changed: boolean }> => {
    const target = getTargetImageLayerIn(sourceLayers);
    if (!target?.dataUrl) return { nextLayers: sourceLayers, changed: false };

    const img = await loadImage(target.dataUrl);
    const w = 512;
    const h = 512;
    const work = document.createElement('canvas');
    work.width = w;
    work.height = h;
    const wctx = work.getContext('2d')!;
    wctx.drawImage(img, 0, 0, w, h);

    const imgData = wctx.getImageData(0, 0, w, h);
    const mctx = maskCanvas.getContext('2d')!;
    const maskData = mctx.getImageData(0, 0, w, h).data;

    const px = imgData.data;
    const masked = new Uint8Array(w * h);
    let maskedCount = 0;
    for (let i = 0; i < w * h; i++) {
      if (maskData[i * 4 + 3] > 20) {
        masked[i] = 1;
        maskedCount++;
      }
    }

    if (maskedCount === 0) return { nextLayers: sourceLayers, changed: false };

    for (let pass = 0; pass < 30; pass++) {
      let remaining = 0;
      const updates: Array<[number, number, number, number, number]> = [];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          if (masked[idx] !== 1) continue;

          let sr = 0;
          let sg = 0;
          let sb = 0;
          let sa = 0;
          let n = 0;

          const neighbors = [
            idx - 1,
            idx + 1,
            idx - w,
            idx + w,
            idx - w - 1,
            idx - w + 1,
            idx + w - 1,
            idx + w + 1,
          ];
          for (const nb of neighbors) {
            if (masked[nb] === 0) {
              const p = nb * 4;
              sr += px[p];
              sg += px[p + 1];
              sb += px[p + 2];
              sa += px[p + 3];
              n++;
            }
          }

          if (n > 0) {
            updates.push([
              idx,
              Math.round(sr / n),
              Math.round(sg / n),
              Math.round(sb / n),
              Math.round(sa / n),
            ]);
          } else {
            remaining++;
          }
        }
      }

      for (const [idx, r, g, b, a] of updates) {
        const p = idx * 4;
        px[p] = r;
        px[p + 1] = g;
        px[p + 2] = b;
        px[p + 3] = a;
        masked[idx] = 0;
      }

      if (remaining === 0) break;
    }

    wctx.putImageData(imgData, 0, 0);
    mctx.clearRect(0, 0, w, h);
    const nextDataUrl = work.toDataURL('image/png');
    const nextLayers = sourceLayers.map((l) =>
      l.id === target.id ? { ...l, dataUrl: nextDataUrl } : l
    );
    return { nextLayers, changed: true };
  };

  /**
   * Limpa textos, logos ou marcas pintadas pelo utilizador usando difusão de pixels vizinhos (inpainting).
   */
  const applyInpaintRemoval = async () => {
    const maskCanvas = inpaintMaskRef.current;
    if (!maskCanvas) return;
    const { nextLayers, changed } = await computeInpaintedLayers(layers, maskCanvas);
    if (!changed) return;
    setLayers(nextLayers);
    pushHistory(nextLayers, adjustments, 'Limpar texto/logo');
  };

  const applyInpaintOnRegion = async (
    sourceLayers: EditorLayer[],
    region: 'top' | 'bottom' | 'center' | 'corners'
  ): Promise<{ nextLayers: EditorLayer[]; changed: boolean }> => {
    const mask = document.createElement('canvas');
    mask.width = 512;
    mask.height = 512;
    const mctx = mask.getContext('2d')!;
    mctx.fillStyle = '#38bdf8';
    if (region === 'top') {
      mctx.fillRect(16, 12, 480, 110);
    } else if (region === 'bottom') {
      mctx.fillRect(16, 392, 480, 108);
    } else if (region === 'center') {
      mctx.fillRect(72, 194, 368, 124);
    } else {
      mctx.fillRect(8, 396, 150, 108);
      mctx.fillRect(354, 396, 150, 108);
    }
    return computeInpaintedLayers(sourceLayers, mask);
  };

  const findHitLayerAtPoint = (pt: { x: number; y: number }): EditorLayer | undefined => {
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      if (!layer.visible || layer.type === 'paint') continue;
      if (layer.type === 'image') {
        const isBaseFull =
          i === 0 &&
          (layer.scale ?? 1) >= 0.96 &&
          Math.abs((layer.x ?? 256) - 256) < 8 &&
          Math.abs((layer.y ?? 256) - 256) < 8;
        if (isBaseFull) continue;
      }

      const cx = layer.x ?? 256;
      const cy = layer.y ?? 256;
      let bw = 180;
      let bh = 180;
      if (layer.type === 'object') {
        bw = (layer.width ?? 180) * (layer.scale ?? 1);
        bh = (layer.height ?? 180) * (layer.scale ?? 1);
      } else if (layer.type === 'text' && layer.text) {
        const fs = layer.fontSize ?? 32;
        bw = Math.max(96, layer.text.length * fs * 0.65);
        bh = fs * 1.5;
      } else if (layer.type === 'image') {
        bw = (layer.width ?? 512) * (layer.scale ?? 1);
        bh = (layer.height ?? 512) * (layer.scale ?? 1);
      }

      const rad = -((layer.rotation ?? 0) * Math.PI) / 180;
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(rx) <= bw / 2 + 12 && Math.abs(ry) <= bh / 2 + 12) {
        return layer;
      }
    }
    return undefined;
  };

  const handlePointerDown = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);

    if (activeTool === 'clean' && cleanMode === 'bg-pick') {
      await removeBackgroundFromLayer(pt);
      return;
    }

    if (activeTool === 'clean' && cleanMode === 'inpaint') {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (!inpaintMaskRef.current) {
        inpaintMaskRef.current = document.createElement('canvas');
        inpaintMaskRef.current.width = 512;
        inpaintMaskRef.current.height = 512;
      }
      const mctx = inpaintMaskRef.current.getContext('2d')!;
      isDrawingRef.current = true;
      dragModeRef.current = 'inpaint';
      lastPointRef.current = pt;
      mctx.fillStyle = '#38bdf8';
      mctx.beginPath();
      mctx.arc(pt.x, pt.y, cleanBrushSize / 2, 0, Math.PI * 2);
      mctx.fill();
      void renderCanvas();
      return;
    }

    if (activeTool !== 'draw') {
      const hit = findHitLayerAtPoint(pt);
      if (hit) {
        e.currentTarget.setPointerCapture(e.pointerId);
        setActiveLayerId(hit.id);
        dragModeRef.current = 'move';
        dragLayerIdRef.current = hit.id;
        dragOffsetRef.current = {
          dx: pt.x - (hit.x ?? 256),
          dy: pt.y - (hit.y ?? 256),
        };
        dragMovedRef.current = false;
        setObjectStatus(`Selecionado: ${hit.name} — arrasta para mover em tempo real.`);
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const paintLayer = getActivePaintLayer();
    const canvas = canvasRef.current!;

    if (!paintBufferRef.current) {
      paintBufferRef.current = document.createElement('canvas');
    }
    const buf = paintBufferRef.current;
    buf.width = canvas.width;
    buf.height = canvas.height;
    const bctx = buf.getContext('2d')!;
    bctx.clearRect(0, 0, buf.width, buf.height);

    if (paintLayer.dataUrl) {
      try {
        const img = await loadImage(paintLayer.dataUrl);
        bctx.drawImage(img, 0, 0, buf.width, buf.height);
      } catch {
        // Sem camada prévia
      }
    }

    isDrawingRef.current = true;
    dragModeRef.current = 'paint';
    lastPointRef.current = pt;

    bctx.save();
    bctx.globalCompositeOperation = drawMode === 'eraser' ? 'destination-out' : 'source-over';
    bctx.fillStyle = brushColor;
    bctx.beginPath();
    bctx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();

    const dataUrl = buf.toDataURL('image/png');
    setLayers((prev) => prev.map((l) => (l.id === paintLayer.id ? { ...l, dataUrl } : l)));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);

    if (dragModeRef.current === 'move' && dragLayerIdRef.current) {
      const nextX = Math.round(Math.max(12, Math.min(500, pt.x - dragOffsetRef.current.dx)));
      const nextY = Math.round(Math.max(12, Math.min(500, pt.y - dragOffsetRef.current.dy)));
      dragMovedRef.current = true;
      const targetId = dragLayerIdRef.current;
      setLayers((prev) =>
        prev.map((l) => (l.id === targetId ? { ...l, x: nextX, y: nextY } : l))
      );
      return;
    }

    if (!isDrawingRef.current) return;
    const prevPt = lastPointRef.current || pt;

    if (activeTool === 'clean' && cleanMode === 'inpaint' && inpaintMaskRef.current) {
      const mctx = inpaintMaskRef.current.getContext('2d')!;
      mctx.strokeStyle = '#38bdf8';
      mctx.lineWidth = cleanBrushSize;
      mctx.lineCap = 'round';
      mctx.lineJoin = 'round';
      mctx.beginPath();
      mctx.moveTo(prevPt.x, prevPt.y);
      mctx.lineTo(pt.x, pt.y);
      mctx.stroke();
      lastPointRef.current = pt;
      void renderCanvas();
      return;
    }

    if (activeTool !== 'draw' || !paintBufferRef.current) return;
    const buf = paintBufferRef.current;
    const bctx = buf.getContext('2d')!;

    bctx.save();
    bctx.globalCompositeOperation = drawMode === 'eraser' ? 'destination-out' : 'source-over';
    bctx.strokeStyle = brushColor;
    bctx.lineWidth = brushSize;
    bctx.lineCap = 'round';
    bctx.lineJoin = 'round';
    bctx.beginPath();
    bctx.moveTo(prevPt.x, prevPt.y);
    bctx.lineTo(pt.x, pt.y);
    bctx.stroke();
    bctx.restore();

    lastPointRef.current = pt;
    const paintLayer = getActivePaintLayer();
    const dataUrl = buf.toDataURL('image/png');
    setLayers((prev) => prev.map((l) => (l.id === paintLayer.id ? { ...l, dataUrl } : l)));
  };

  const handlePointerUp = async () => {
    if (dragModeRef.current === 'move') {
      const moved = dragMovedRef.current;
      const movedLayer = latestLayersRef.current.find((l) => l.id === dragLayerIdRef.current);
      dragModeRef.current = 'none';
      dragLayerIdRef.current = '';
      dragMovedRef.current = false;
      if (moved && movedLayer) {
        pushHistory(latestLayersRef.current, adjustments, `Mover ${movedLayer.name}`);
      }
      return;
    }

    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    dragModeRef.current = 'none';
    lastPointRef.current = null;

    if (activeTool === 'clean' && cleanMode === 'inpaint') {
      await applyInpaintRemoval();
      return;
    }

    pushHistory(latestLayersRef.current, adjustments, drawMode === 'eraser' ? 'Borracha' : 'Pincel');
  };

  const handleAddObjectLayer = (promptDesc: string) => {
    const clean = promptDesc.trim();
    if (!clean) return;
    const obj = createSingleObjectDataUrl(clean);
    const newLayer: EditorLayer = {
      id: `layer_obj_${Date.now()}`,
      name: `Objeto: ${obj.label}`,
      type: 'object',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      dataUrl: obj.dataUrl,
      x: 256,
      y: 280,
      width: 192,
      height: 192,
      scale: 1,
      rotation: 0,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      hueRotate: 0,
      blur: 0,
      sourcePrompt: clean,
    };
    const nextLayers = [...layers, newLayer];
    setLayers(nextLayers);
    setActiveLayerId(newLayer.id);
    setObjectStatus(`Objeto adicionado: ${obj.label}. Toca e arrasta na imagem!`);
    pushHistory(nextLayers, adjustments, `Objeto: ${obj.label}`);
  };

  const handleSwapObjectLayer = (newDesc: string, targetId = activeLayerId) => {
    const clean = newDesc.trim();
    if (!clean) return;
    const target = layers.find((l) => l.id === targetId && l.type === 'object');
    if (!target) return;
    const obj = createSingleObjectDataUrl(clean);
    const prevSpan = Math.max(target.width ?? 180, target.height ?? 180) * (target.scale ?? 1);
    const nextScale = Number(Math.max(0.45, Math.min(2.2, prevSpan / 192)).toFixed(2));
    const nextLayers = layers.map((l) =>
      l.id === target.id
        ? {
            ...l,
            name: `Objeto: ${obj.label}`,
            dataUrl: obj.dataUrl,
            width: 192,
            height: 192,
            scale: nextScale,
            sourcePrompt: clean,
          }
        : l
    );
    setLayers(nextLayers);
    setObjectStatus(`Objeto trocado para "${obj.label}" sem alterar o resto da imagem.`);
    pushHistory(nextLayers, adjustments, `Trocar para ${obj.label}`);
  };

  const handleDuplicateSelectedLayer = () => {
    const target = layers.find((l) => l.id === activeLayerId);
    if (!target) return;
    const copy: EditorLayer = {
      ...target,
      id: `layer_dup_${Date.now()}`,
      name: `${target.name} (cópia)`,
      x: Math.min(476, (target.x ?? 256) + 28),
      y: Math.min(476, (target.y ?? 256) + 24),
    };
    const next = [...layers, copy];
    setLayers(next);
    setActiveLayerId(copy.id);
    pushHistory(next, adjustments, `Duplicar ${target.name}`);
  };

  const handleBringLayerToFront = () => {
    const target = layers.find((l) => l.id === activeLayerId);
    if (!target) return;
    const next = [...layers.filter((l) => l.id !== target.id), target];
    setLayers(next);
    pushHistory(next, adjustments, `Frente: ${target.name}`);
  };

  const buildVectorizedFromLayers = async (
    targetLayers: EditorLayer[] = layers,
    targetAdj: ImageAdjustments = adjustments
  ) => {
    const w = 512;
    const h = 512;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d')!;

    const b = 100 + targetAdj.brightness;
    const c = 100 + targetAdj.contrast;
    const s = 100 + targetAdj.saturation;
    let effectFilter = '';
    if (targetAdj.effect === 'grayscale') effectFilter = 'grayscale(100%)';
    else if (targetAdj.effect === 'sepia') effectFilter = 'sepia(85%)';
    else if (targetAdj.effect === 'invert') effectFilter = 'invert(100%)';
    else if (targetAdj.effect === 'blur') effectFilter = 'blur(2.5px)';

    octx.save();
    octx.translate(w / 2, h / 2);
    octx.rotate((targetAdj.rotation * Math.PI) / 180);
    octx.scale(targetAdj.flipH ? -1 : 1, 1);
    octx.translate(-w / 2, -h / 2);
    const rasterLayers = targetLayers.filter((l) => l.visible && l.type === 'image' && l.dataUrl);
    for (const layer of rasterLayers) {
      if (!layer.dataUrl) continue;
      try {
        const img = await loadImage(layer.dataUrl);
        octx.save();
        octx.globalAlpha = layer.opacity;
        octx.globalCompositeOperation = layer.blendMode;
        const lb = Math.max(10, b + (layer.brightness ?? 0));
        const lc = Math.max(10, c + (layer.contrast ?? 0));
        const ls = Math.max(0, s + (layer.saturation ?? 0));
        const lHue = layer.hueRotate ?? 0;
        const lBlur = layer.blur ?? 0;
        const filterParts = [`brightness(${lb}%)`, `contrast(${lc}%)`, `saturate(${ls}%)`];
        if (lHue !== 0) filterParts.push(`hue-rotate(${lHue}deg)`);
        if (lBlur > 0) filterParts.push(`blur(${lBlur}px)`);
        if (effectFilter) filterParts.push(effectFilter);
        octx.filter = filterParts.join(' ');
        const lScale = layer.scale ?? 1;
        const lw = w * lScale;
        const lh = h * lScale;
        const lx = (layer.x ?? w / 2) - lw / 2;
        const ly = (layer.y ?? h / 2) - lh / 2;
        octx.drawImage(img, lx, ly, lw, lh);
        octx.restore();
      } catch {
        // Ignora camada inacessível
      }
    }
    octx.restore();

    const rawOverlayLayers = targetLayers.filter(
      (l) => l.visible && (l.type === 'object' || l.type === 'text' || l.type === 'paint')
    );

    const overlayLayers = await Promise.all(
      rawOverlayLayers.map(async (layer) => {
        if (
          layer.type === 'object' &&
          layer.dataUrl &&
          ((layer.brightness ?? 0) !== 0 ||
            (layer.contrast ?? 0) !== 0 ||
            (layer.saturation ?? 0) !== 0 ||
            (layer.hueRotate ?? 0) !== 0 ||
            (layer.blur ?? 0) > 0)
        ) {
          try {
            const img = await loadImage(layer.dataUrl);
            const cW = Math.max(32, Math.round(layer.width ?? 180));
            const cH = Math.max(32, Math.round(layer.height ?? 180));
            const buf = document.createElement('canvas');
            buf.width = cW;
            buf.height = cH;
            const bctx = buf.getContext('2d')!;
            const lb = Math.max(10, 100 + (layer.brightness ?? 0));
            const lc = Math.max(10, 100 + (layer.contrast ?? 0));
            const ls = Math.max(0, 100 + (layer.saturation ?? 0));
            const parts = [`brightness(${lb}%)`, `contrast(${lc}%)`, `saturate(${ls}%)`];
            if (layer.hueRotate) parts.push(`hue-rotate(${layer.hueRotate}deg)`);
            if (layer.blur && layer.blur > 0) parts.push(`blur(${layer.blur}px)`);
            bctx.filter = parts.join(' ');
            bctx.drawImage(img, 0, 0, cW, cH);
            return { ...layer, dataUrl: buf.toDataURL('image/png') };
          } catch {
            return layer;
          }
        }
        return layer;
      })
    );

    return vectorizeCanvasToFullSvg(off, 128, overlayLayers);
  };

  const handleConvertToFullSvg = async (
    customLayers?: EditorLayer[],
    customAdj?: ImageAdjustments
  ) => {
    const result = await buildVectorizedFromLayers(customLayers || layers, customAdj || adjustments);
    const svgItem: GalleryItem = {
      id: `img_svg_${Date.now()}`,
      prompt: `${item.prompt} (SVG completo)`,
      mode: 'code',
      provider: `SVG · ${result.colorCount} cores · ${result.layers.length} camadas`,
      imageUrl: result.dataUrl,
      svgCode: result.svgCode,
      layers: result.layers,
      createdAt: Date.now(),
      width: 512,
      height: 512,
    };
    onSaveAsSvgCopy(svgItem);
    const msg = `SVG completo (${result.colorCount} cores, ${result.layers.length} camadas exatas) guardado na galeria!`;
    setSvgConvertStatus(msg);
    return msg;
  };

  const composeRasterLayersToCanvas = async (sourceLayers: EditorLayer[]): Promise<HTMLCanvasElement | null> => {
    const rasterTargets = sourceLayers.filter((l) => l.visible && l.type === 'image' && l.dataUrl);
    if (rasterTargets.length === 0) return null;

    const off = document.createElement('canvas');
    off.width = 512;
    off.height = 512;
    const octx = off.getContext('2d')!;

    for (const layer of rasterTargets) {
      if (!layer.dataUrl) continue;
      try {
        const img = await loadImage(layer.dataUrl);
        octx.save();
        octx.globalAlpha = layer.opacity;
        octx.globalCompositeOperation = layer.blendMode;
        const sc = layer.scale ?? 1;
        const lw = (layer.width ?? 512) * sc;
        const lh = (layer.height ?? 512) * sc;
        octx.drawImage(img, (layer.x ?? 256) - lw / 2, (layer.y ?? 256) - lh / 2, lw, lh);
        octx.restore();
      } catch {
        // Ignora
      }
    }
    return off;
  };

  const computeDetectedObjectsLayers = async (
    sourceLayers: EditorLayer[]
  ): Promise<{ nextLayers: EditorLayer[]; objectCount: number; summary: string }> => {
    const off = await composeRasterLayersToCanvas(sourceLayers);
    if (!off) {
      const existingObjs = sourceLayers.filter((l) => l.type === 'object');
      return {
        nextLayers: sourceLayers,
        objectCount: existingObjs.length,
        summary:
          existingObjs.length > 0
            ? `Esta imagem já tem ${existingObjs.length} objetos separados por camadas.`
            : 'Sem camada base detetável.',
      };
    }

    const res = detectObjectsFromCanvas(off, bgTolerance);
    if (res.layers.length === 0) {
      return { nextLayers: sourceLayers, objectCount: 0, summary: res.summary };
    }

    const nonImageLayers = sourceLayers.filter((l) => l.type !== 'image');
    const nextLayers = [...res.layers, ...nonImageLayers];
    return {
      nextLayers,
      objectCount: res.objectCount,
      summary: res.summary,
    };
  };

  const handleDetectObjects = async () => {
    const res = await computeDetectedObjectsLayers(layers);
    if (res.nextLayers === layers) {
      setObjectStatus(res.summary);
      return;
    }
    const firstObj = res.nextLayers.find((l) => l.type === 'object') || res.nextLayers[0];
    setLayers(res.nextLayers);
    if (firstObj) setActiveLayerId(firstObj.id);
    setObjectStatus(res.summary);
    setActiveTool('objects');
    pushHistory(res.nextLayers, adjustments, `Detetar ${res.objectCount} objetos`);
  };

  const computeDecomposedRealLayers = async (
    sourceLayers: EditorLayer[],
    mode: 'subject-bg' | 'color-regions'
  ): Promise<{ nextLayers: EditorLayer[]; count: number }> => {
    const off = await composeRasterLayersToCanvas(sourceLayers);
    if (!off) return { nextLayers: sourceLayers, count: 0 };

    const decomposed = decomposeCanvasIntoRealLayers(off, mode, bgTolerance);
    if (decomposed.length === 0) return { nextLayers: sourceLayers, count: 0 };

    const nonImageLayers = sourceLayers.filter((l) => l.type !== 'image');
    const nextLayers = [...decomposed, ...nonImageLayers];
    return { nextLayers, count: decomposed.length };
  };

  const handleDecomposeRealLayers = async (mode: 'subject-bg' | 'color-regions') => {
    const { nextLayers, count } = await computeDecomposedRealLayers(layers, mode);
    if (count === 0) return;
    setLayers(nextLayers);
    setActiveLayerId(nextLayers[Math.max(0, count - 1)].id);
    pushHistory(
      nextLayers,
      adjustments,
      mode === 'subject-bg' ? 'Separar Fundo/Frente' : `Separar ${count} regiões`
    );
  };

  /**
   * Editor por Prompt: interpreta pedidos simples ou compostos em português diretamente por camadas.
   */
  const handleRunPromptEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = editPrompt.trim();
    if (!raw) return;

    const clauses = splitPromptClauses(raw);
    let workingLayers = layers.map((l) => ({ ...l }));
    let workingAdj = { ...adjustments };
    let nextActiveId = activeLayerId;
    const steps: string[] = [];
    let shouldVectorize = false;
    let switchToInpaint = false;

    for (const clause of clauses) {
      const lower = clause.toLowerCase();

      // 1. Remover fundo
      if (/remov\w*.*fundo|tir\w*.*fundo|apag\w*.*fundo|sem fundo|limp\w*.*fundo/.test(lower)) {
        const res = await computeRemovedBackgroundLayers(workingLayers);
        if (res.changed) {
          workingLayers = res.nextLayers;
          steps.push('Fundo removido');
        }
        continue;
      }

      // 2. Remover textos, logos ou marcas d'água
      if (
        /(remov\w*|apag\w*|tir\w*|elimin\w*|limp\w*).*(texto|textos|frase|t[íi]tulo|legenda|letras|logo|log[óo]tipo|marca)/.test(
          lower
        )
      ) {
        const textLayers = workingLayers.filter((l) => l.type === 'text');
        let removedTextLayer = false;

        if (textLayers.length > 0) {
          const quoted = clause.match(/["“']([^"”']+)["”']/);
          if (quoted && quoted[1]) {
            const qNorm = normalizeMatchText(quoted[1]);
            const beforeLen = workingLayers.length;
            workingLayers = workingLayers.filter(
              (l) => l.type !== 'text' || !normalizeMatchText(l.text || l.name).includes(qNorm)
            );
            removedTextLayer = workingLayers.length < beforeLen;
          } else {
            workingLayers = workingLayers.filter((l) => l.type !== 'text');
            removedTextLayer = true;
          }
          if (removedTextLayer) {
            steps.push('Texto das camadas removido');
          }
        }

        const hasExplicitBand =
          /em cima|topo|em baixo|embaixo|rodap[ée]|centro|meio|canto|cantos/.test(lower);
        if (hasExplicitBand) {
          const region: 'top' | 'bottom' | 'center' | 'corners' = /em cima|topo/.test(lower)
            ? 'top'
            : /em baixo|embaixo|rodap[ée]/.test(lower)
              ? 'bottom'
              : /canto|cantos/.test(lower)
                ? 'corners'
                : 'center';
          const res = await applyInpaintOnRegion(workingLayers, region);
          if (res.changed) {
            workingLayers = res.nextLayers;
            steps.push(`Área limpa (${region})`);
          }
        } else if (!removedTextLayer) {
          if (/logo|marca/.test(lower)) {
            const res = await applyInpaintOnRegion(workingLayers, 'corners');
            if (res.changed) {
              workingLayers = res.nextLayers;
              steps.push('Cantos/logo limpos');
            }
          } else {
            switchToInpaint = true;
          }
        }
        continue;
      }

      // 3. Remover objeto ou camada específica pelo nome
      const removeObjMatch = clause.match(
        /^(?:remov\w*|apag\w*|tir\w*|elimin\w*)\s+(?:o|a|os|as|esta|este)?\s*(.+)$/i
      );
      if (removeObjMatch && removeObjMatch[1]) {
        const targetNorm = normalizeMatchText(removeObjMatch[1]);
        const beforeLen = workingLayers.length;
        const removable = workingLayers.filter((l) => l.id !== workingLayers[0]?.id);
        const matchedIds = new Set(
          removable
            .filter((l) => {
              const hay = normalizeMatchText(`${l.name} ${l.text || ''}`);
              return targetNorm
                .split(/\s+/)
                .filter((w) => w.length >= 3)
                .some((w) => hay.includes(w));
            })
            .map((l) => l.id)
        );
        if (matchedIds.size > 0) {
          workingLayers = workingLayers.filter((l) => !matchedIds.has(l.id));
          if (workingLayers.length < beforeLen) {
            steps.push(`Camada removida (${removeObjMatch[1].trim()})`);
            continue;
          }
        }
      }

      // 3b. Detetar objetos estilo Nano Banana 3 (separar cada objeto para camada móvel)
      if (/detet\w*.*objet|nano\s*banana|separ\w*.*objet|camadas.*objet/.test(lower)) {
        const res = await computeDetectedObjectsLayers(workingLayers);
        if (res.nextLayers !== workingLayers) {
          workingLayers = res.nextLayers;
          const firstObj = workingLayers.find((l) => l.type === 'object');
          if (firstObj) nextActiveId = firstObj.id;
          steps.push(`${res.objectCount} objetos detetados`);
        }
        continue;
      }

      // 3c. Trocar objeto selecionado em tempo real sem alterar o resto da imagem
      const swapSelectedMatch = clause.match(
        /(?:troc\w*|mud\w*|substit\w*|alter\w*)\s+(?:o\s+)?(?:objeto|camada|selecionad[oa])(?:\s+(?:atual|selecionad[oa]))?\s+(?:para|por)\s+(.+)/i
      );
      if (swapSelectedMatch && swapSelectedMatch[1]) {
        const targetObj =
          workingLayers.find((l) => l.id === nextActiveId && l.type === 'object') ||
          [...workingLayers].reverse().find((l) => l.type === 'object');
        if (targetObj) {
          const obj = createSingleObjectDataUrl(swapSelectedMatch[1]);
          const prevSpan = Math.max(targetObj.width ?? 180, targetObj.height ?? 180) * (targetObj.scale ?? 1);
          const nextScale = Number(Math.max(0.45, Math.min(2.2, prevSpan / 192)).toFixed(2));
          workingLayers = workingLayers.map((l) =>
            l.id === targetObj.id
              ? {
                  ...l,
                  name: `Objeto: ${obj.label}`,
                  dataUrl: obj.dataUrl,
                  width: 192,
                  height: 192,
                  scale: nextScale,
                  sourcePrompt: swapSelectedMatch[1].trim(),
                }
              : l
          );
          nextActiveId = targetObj.id;
          steps.push(`Trocar para ${obj.label}`);
          continue;
        }
      }

      // 3d. Separar imagem real em camadas editáveis (Fundo/Frente ou Regiões de Cor)
      if (/separ\w*.*(camada|fundo.*frente|sujeito|cor|regi)|decomp\w*.*camada/.test(lower)) {
        const decompMode: 'subject-bg' | 'color-regions' = /cor|regi/.test(lower)
          ? 'color-regions'
          : 'subject-bg';
        const res = await computeDecomposedRealLayers(workingLayers, decompMode);
        if (res.count > 0) {
          workingLayers = res.nextLayers;
          nextActiveId = res.nextLayers[Math.max(0, res.count - 1)].id;
          steps.push(
            decompMode === 'subject-bg'
              ? 'Separado em Fundo + Sujeito'
              : `Separado em ${res.count} regiões`
          );
        }
        continue;
      }

      // 4. Converter para SVG completo
      if (/svg|vetoriza|converter.*svg/.test(lower)) {
        shouldVectorize = true;
        steps.push('Vetorizar SVG');
        continue;
      }

      // 5. Mudar fundo
      if (/muda.*fundo|novo fundo|fundo (?:para|de|no|na|estilo)|troca.*fundo/.test(lower)) {
        const bgType = detectBackgroundType(lower);
        const bgSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${renderBackgroundSvg(bgType, 512, 512)}</svg>`;
        const bgLayer: EditorLayer = {
          id: `layer_bg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: `Fundo (${bgType})`,
          type: 'image',
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          dataUrl: svgToDataUrl(bgSvg),
          x: 256,
          y: 256,
          width: 512,
          height: 512,
          scale: 1,
          rotation: 0,
        };
        const withoutOldBg = workingLayers.filter((l) => !l.name.toLowerCase().includes('fundo'));
        workingLayers = [bgLayer, ...withoutOldBg];
        nextActiveId = bgLayer.id;
        steps.push(`Fundo: ${bgType}`);
        continue;
      }

      // 6. Adicionar texto por camada
      const quotedTxt = clause.match(
        /(?:texto|escrev\w*|frase|t[íi]tulo|escrito)\s*[:\-]?\s*["“']([^"”']+)["”']/i
      );
      const unquotedTxt = quotedTxt
        ? null
        : clause.match(/(?:adicion\w*|coloc\w*|met\w*|cri\w*)?\s*(?:o\s+)?(?:texto|escrev\w*)\s+(.+)$/i);
      const txtCandidate = quotedTxt?.[1] || unquotedTxt?.[1];
      if (txtCandidate && txtCandidate.trim()) {
        const cleanedTxt = txtCandidate
          .replace(/\b(em cima|no topo|em baixo|no centro|em (?:azul|verde|preto|branco|amarelo|vermelho|rosa|laranja|roxo))\b/gi, '')
          .trim();
        const finalTxt = cleanedTxt || txtCandidate.trim();
        const placement = parsePlacementFromPrompt(lower);
        const color = parseColorFromPrompt(lower, '#ffffff');
        const newTextLayer: EditorLayer = {
          id: `layer_text_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: `Texto: ${finalTxt.slice(0, 12)}`,
          type: 'text',
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          text: finalTxt,
          x: placement.x,
          y: /em cima|topo|em baixo|centro|meio/.test(lower) ? placement.y : 88,
          fontSize: Math.round(32 * placement.scale),
          color,
          rotation: 0,
        };
        workingLayers = [...workingLayers, newTextLayer];
        nextActiveId = newTextLayer.id;
        steps.push(`Texto "${finalTxt}"`);
        continue;
      }

      // 7. Adicionar objeto / desenho por camada
      if (
        /(?:adicion\w*|coloc\w*|desenh\w*|met\w*|cri\w*|p[õo]e|inser\w*)\b/.test(lower) &&
        !/brilho|luz|contraste|preto e branco|s[ée]pia|vinheta/.test(lower)
      ) {
        const obj = createSingleObjectDataUrl(clause);
        const placement = parsePlacementFromPrompt(lower);
        const newObjLayer: EditorLayer = {
          id: `layer_obj_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: `Objeto: ${obj.label}`,
          type: 'object',
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          dataUrl: obj.dataUrl,
          x: placement.x,
          y: placement.y,
          width: 192,
          height: 192,
          scale: placement.scale,
          rotation: 0,
          brightness: 0,
          contrast: 0,
          saturation: 0,
          hueRotate: 0,
          blur: 0,
          sourcePrompt: clause,
        };
        workingLayers = [...workingLayers, newObjLayer];
        nextActiveId = newObjLayer.id;
        steps.push(`+${obj.label}`);
        continue;
      }

      // 7b. Edição isolada apenas no objeto/camada selecionado
      const targetSelectedLayer = workingLayers.find((l) => l.id === nextActiveId);
      if (
        targetSelectedLayer &&
        /(?:objeto|camada)\s+(?:selecionad[oa]|atual)|(?:este|neste|só\s+o)\s+objeto/.test(lower)
      ) {
        let layerChanged = false;
        const patch: Partial<EditorLayer> = {};

        if (/preto e branco|pb|cinza/.test(lower)) {
          patch.saturation = -100;
          layerChanged = true;
        }
        if (/mais luz|clarear|brilho/.test(lower)) {
          patch.brightness = Math.min(60, (targetSelectedLayer.brightness ?? 0) + 25);
          layerChanged = true;
        }
        if (/escurec|menos luz/.test(lower)) {
          patch.brightness = Math.max(-60, (targetSelectedLayer.brightness ?? 0) - 25);
          layerChanged = true;
        }
        if (/contraste/.test(lower)) {
          patch.contrast = Math.min(60, (targetSelectedLayer.contrast ?? 0) + 25);
          layerChanged = true;
        }
        if (/desfoc|suaviz/.test(lower)) {
          patch.blur = Math.min(12, (targetSelectedLayer.blur ?? 0) + 3);
          layerChanged = true;
        }
        if (/maior|aument|grande/.test(lower)) {
          patch.scale = Math.min(2.2, Number(((targetSelectedLayer.scale ?? 1) + 0.25).toFixed(2)));
          layerChanged = true;
        }
        if (/menor|diminu|pequen/.test(lower)) {
          patch.scale = Math.max(0.4, Number(((targetSelectedLayer.scale ?? 1) - 0.2).toFixed(2)));
          layerChanged = true;
        }
        if (/rodar|girar/.test(lower)) {
          patch.rotation = (((targetSelectedLayer.rotation ?? 0) + 45 + 180) % 360) - 180;
          layerChanged = true;
        }
        if (/azul|verde|vermelh|roxo|laranja|amarel|rosa/.test(lower)) {
          patch.hueRotate = /azul/.test(lower)
            ? 190
            : /verde/.test(lower)
              ? 100
              : /roxo|rosa/.test(lower)
                ? -65
                : /amarel/.test(lower)
                  ? 40
                  : 0;
          layerChanged = true;
        }

        if (layerChanged) {
          workingLayers = workingLayers.map((l) =>
            l.id === targetSelectedLayer.id ? { ...l, ...patch } : l
          );
          steps.push(`Só ${targetSelectedLayer.name}`);
          continue;
        }
      }

      // 8. Filtros, luz e transformações globais
      let adjChanged = false;
      if (/preto e branco|pb|cinza/.test(lower)) {
        workingAdj = { ...workingAdj, effect: 'grayscale' };
        adjChanged = true;
      } else if (/s[ée]pia|antigo|vintage/.test(lower)) {
        workingAdj = { ...workingAdj, effect: 'sepia' };
        adjChanged = true;
      } else if (/vinheta|escuro nas bordas/.test(lower)) {
        workingAdj = { ...workingAdj, effect: 'vignette' };
        adjChanged = true;
      } else if (/suaviz|desfoc|blur/.test(lower)) {
        workingAdj = { ...workingAdj, effect: 'blur' };
        adjChanged = true;
      } else if (/invert/.test(lower)) {
        workingAdj = { ...workingAdj, effect: 'invert' };
        adjChanged = true;
      }

      if (/mais luz|mais claro|clarear|aument.*brilho/.test(lower)) {
        workingAdj = { ...workingAdj, brightness: Math.min(70, workingAdj.brightness + 22) };
        adjChanged = true;
      }
      if (/mais escuro|menos luz|escurecer/.test(lower)) {
        workingAdj = { ...workingAdj, brightness: Math.max(-70, workingAdj.brightness - 22) };
        adjChanged = true;
      }
      if (/contraste/.test(lower)) {
        workingAdj = { ...workingAdj, contrast: Math.min(70, workingAdj.contrast + 22) };
        adjChanged = true;
      }
      if (/satura|mais cor|vivas/.test(lower)) {
        workingAdj = { ...workingAdj, saturation: Math.min(100, workingAdj.saturation + 28) };
        adjChanged = true;
      }
      if (/rodar|girar/.test(lower)) {
        workingAdj = { ...workingAdj, rotation: (workingAdj.rotation + 90) % 360 };
        adjChanged = true;
      }
      if (/espelhar|inverter horizontal/.test(lower)) {
        workingAdj = { ...workingAdj, flipH: !workingAdj.flipH };
        adjChanged = true;
      }

      if (adjChanged) {
        steps.push('Ajustes/efeitos');
      } else {
        // Interpretação visual direta por camada caso seja apenas o nome de um objeto ("gato azul")
        const obj = createSingleObjectDataUrl(clause);
        const placement = parsePlacementFromPrompt(lower);
        const fallbackLayer: EditorLayer = {
          id: `layer_obj_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: `Objeto: ${obj.label}`,
          type: 'object',
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          dataUrl: obj.dataUrl,
          x: placement.x,
          y: placement.y,
          width: 192,
          height: 192,
          scale: placement.scale,
          rotation: 0,
          brightness: 0,
          contrast: 0,
          saturation: 0,
          hueRotate: 0,
          blur: 0,
          sourcePrompt: clause,
        };
        workingLayers = [...workingLayers, fallbackLayer];
        nextActiveId = fallbackLayer.id;
        steps.push(`+${obj.label}`);
      }
    }

    if (steps.length > 0) {
      setLayers(workingLayers);
      setAdjustments(workingAdj);
      setActiveLayerId(nextActiveId);
      pushHistory(workingLayers, workingAdj, steps.slice(0, 2).join(' · '));
      setPromptFeedback(`Aplicado por camadas: ${steps.join(' · ')}.`);
    }

    if (switchToInpaint) {
      setActiveTool('clean');
      setCleanMode('inpaint');
      setPromptFeedback(
        'Para apagar texto ou logo desenhado na foto, passa o dedo por cima ou escreve ex.: "apaga texto em cima".'
      );
    }

    if (shouldVectorize) {
      const svgMsg = await handleConvertToFullSvg(workingLayers, workingAdj);
      setPromptFeedback(svgMsg);
    }

    setEditPrompt('');
  };

  const handleApplyCrop = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    let cw = w;
    let ch = h;
    if (cropAspect === '4:3') ch = Math.round((w * 3) / 4);
    else if (cropAspect === '16:9') ch = Math.round((w * 9) / 16);
    const sy = Math.round((h - ch) / 2);

    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    out.getContext('2d')!.drawImage(canvas, 0, sy, cw, ch, 0, 0, cw, ch);

    const croppedLayer: EditorLayer = {
      id: `layer_crop_${Date.now()}`,
      name: `Recorte ${cropAspect}`,
      type: 'image',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      dataUrl: out.toDataURL('image/png'),
    };
    const nextLayers = [
      croppedLayer,
      {
        id: `layer_paint_${Date.now() + 1}`,
        name: 'Camada de pincel',
        type: 'paint' as const,
        visible: true,
        opacity: 1,
        blendMode: 'source-over' as BlendMode,
      },
    ];
    setLayers(nextLayers);
    setAdjustments({ ...DEFAULT_ADJUSTMENTS });
    pushHistory(nextLayers, DEFAULT_ADJUSTMENTS, `Recorte ${cropAspect}`);
  };

  const handleAddTextLayer = () => {
    const clean = newTextValue.trim();
    if (!clean) return;
    const newLayer: EditorLayer = {
      id: `layer_text_${Date.now()}`,
      name: `Texto: ${clean.slice(0, 12)}`,
      type: 'text',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      text: clean,
      x: 256,
      y: 92,
      fontSize: 32,
      color: newTextColor,
    };
    const nextLayers = [...layers, newLayer];
    setLayers(nextLayers);
    setActiveLayerId(newLayer.id);
    pushHistory(nextLayers, adjustments, 'Adicionar texto');
  };

  const renderCleanSnapshotDataUrl = async (): Promise<string> => {
    const cleanCanvas = document.createElement('canvas');
    cleanCanvas.width = 512;
    cleanCanvas.height = 512;
    await renderSceneToCanvas(cleanCanvas, false);
    return cleanCanvas.toDataURL('image/png');
  };

  const handleExportPng = async () => {
    const url = await renderCleanSnapshotDataUrl();
    const a = document.createElement('a');
    a.href = url;
    a.download = `space-memory-${item.id}.png`;
    a.click();
  };

  const handleExportSvg = async () => {
    const vec = await buildVectorizedFromLayers(layers, adjustments);
    const blob = new Blob([vec.svgCode], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `space-memory-${item.id}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveAndClose = async () => {
    const finalUrl = await renderCleanSnapshotDataUrl();
    onSave({
      ...item,
      imageUrl: finalUrl,
      layers,
      adjustments,
    });
    onClose();
  };

  const selectedLayer = layers.find((l) => l.id === activeLayerId);
  const objectLayers = layers.filter((l) => l.type === 'object');

  return (
    <div className="fixed inset-0 z-50 bg-[#050706] flex flex-col pt-safe pb-safe">
      {/* Cabeçalho do Editor */}
      <header className="h-auto min-h-[52px] px-2 py-1.5 border-b border-white/10 bg-[#0a0f0d] flex flex-wrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-2.5 rounded-xl bg-white/8 hover:bg-white/14 text-zinc-100 text-xs font-semibold flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            Fechar
          </button>

          <button
            type="button"
            onClick={() => canUndo && jumpToHistory(historyIndex - 1)}
            disabled={!canUndo}
            aria-label="Desfazer"
            className="min-h-[36px] min-w-[36px] rounded-xl bg-white/6 disabled:opacity-30 text-zinc-200 flex items-center justify-center"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => canRedo && jumpToHistory(historyIndex + 1)}
            disabled={!canRedo}
            aria-label="Refazer"
            className="min-h-[36px] min-w-[36px] rounded-xl bg-white/6 disabled:opacity-30 text-zinc-200 flex items-center justify-center"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setTimelineOpen((v) => !v)}
            aria-label="Linha do tempo"
            className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center ${
              timelineOpen ? 'bg-sky-500/20 text-sky-300' : 'bg-white/6 text-zinc-300'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (!item) return;
              const updated: GalleryItem = { ...item, pinned: !item.pinned };
              onSave(updated);
            }}
            title={item.pinned ? 'Estética fixada' : 'Fixar estética'}
            className={`min-h-[36px] px-2 rounded-xl text-[11px] font-bold border flex items-center gap-1 ${
              item.pinned
                ? 'bg-amber-400 text-zinc-950 border-amber-300'
                : 'bg-white/6 text-zinc-300 border-white/10'
            }`}
          >
            {item.pinned ? '★ Fixado' : '☆ Fixar'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!item) return;
              const updated: GalleryItem = { ...item, feedback: item.feedback === 'ok' ? undefined : 'ok' };
              onSave(updated);
            }}
            title="Avaliar edição como OK"
            className={`min-h-[36px] px-2 rounded-xl text-[11px] font-semibold ${
              item.feedback === 'ok' ? 'bg-emerald-500 text-zinc-950' : 'bg-white/6 text-zinc-300'
            }`}
          >
            ✓ OK
          </button>
          <button
            type="button"
            onClick={() => {
              if (!item) return;
              const updated: GalleryItem = { ...item, feedback: item.feedback === 'nok' ? undefined : 'nok' };
              onSave(updated);
            }}
            title="Avaliar edição como Não OK"
            className={`min-h-[36px] px-2 rounded-xl text-[11px] font-semibold ${
              item.feedback === 'nok' ? 'bg-red-500 text-white' : 'bg-white/6 text-zinc-300'
            }`}
          >
            ✗
          </button>
          <button
            type="button"
            onClick={() => void handleExportPng()}
            className="min-h-[36px] px-2 rounded-xl bg-sky-500/20 text-sky-300 text-[11px] font-semibold flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            PNG
          </button>
          <button
            type="button"
            onClick={() => void handleSaveAndClose()}
            className="min-h-[36px] px-2.5 rounded-xl bg-emerald-500 text-zinc-950 text-[11px] font-bold flex items-center gap-1"
          >
            <Check className="w-3.5 h-3.5" />
            Guardar
          </button>
        </div>
      </header>

      {/* Linha do tempo visual da imagem */}
      {timelineOpen && (
        <div className="px-3 py-1.5 border-b border-white/8 bg-[#070b09] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap mr-1">
            Linha do tempo:
          </span>
          {history.map((snap, idx) => {
            const current = idx === historyIndex;
            return (
              <button
                key={`${snap.timestamp}_${idx}`}
                type="button"
                onClick={() => jumpToHistory(idx)}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] whitespace-nowrap shrink-0 border transition-colors ${
                  current
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200 font-semibold'
                    : 'bg-white/4 border-white/8 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {idx + 1}. {snap.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Canvas central responsivo com seleção e arrasto direto em tempo real */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 bg-[#040605] overflow-hidden relative">
        <canvas
          ref={canvasRef}
          width={512}
          height={512}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`max-h-full max-w-full aspect-square rounded-2xl border border-white/12 shadow-2xl touch-none ${
            activeTool === 'draw' || (activeTool === 'clean' && cleanMode !== 'bg-auto')
              ? 'cursor-crosshair'
              : 'cursor-grab active:cursor-grabbing'
          }`}
        />
        {selectedLayer &&
          (selectedLayer.type === 'object' || selectedLayer.type === 'text') &&
          activeTool !== 'draw' &&
          activeTool !== 'clean' && (
            <div className="mt-1.5 px-2.5 py-1 rounded-full bg-black/75 border border-emerald-500/35 flex items-center gap-2 text-[11px] text-zinc-200 max-w-full">
              <Move className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="truncate max-w-[170px] font-medium">{selectedLayer.name}</span>
              <button
                type="button"
                onClick={() => {
                  setActiveTool('objects');
                  setSheetCollapsed(false);
                }}
                className="text-emerald-300 font-semibold whitespace-nowrap hover:underline"
              >
                Editar só objeto
              </button>
            </div>
          )}
      </div>

      {/* Folha flutuante estilo Photoshop com Edição por Prompt, Objetos Nano Banana 3 e controlos por camadas */}
      <div className="rounded-t-3xl border-t border-white/15 bg-[#0a0f0d]/95 backdrop-blur-md shadow-[0_-14px_36px_rgba(0,0,0,0.72)] px-3 pt-2 pb-2.5 shrink-0">
        <button
          type="button"
          onClick={() => setSheetCollapsed((v) => !v)}
          aria-label={sheetCollapsed ? 'Expandir folha do editor' : 'Recolher folha do editor'}
          className="w-full flex flex-col items-center pb-1.5"
        >
          <span className="w-10 h-1.5 rounded-full bg-white/20" />
        </button>

        {!sheetCollapsed && (
          <div className="max-h-[255px] overflow-y-auto">
        {activeTool === 'prompt' && (
          <div className="max-w-lg mx-auto space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
                Edição por Prompt
              </span>
              <button
                type="button"
                onClick={() => void handleDetectObjects()}
                className="min-h-[30px] px-2.5 rounded-lg bg-sky-500/20 border border-sky-400/35 text-sky-200 text-[11px] font-semibold flex items-center gap-1 shrink-0"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                Detetar objetos
              </button>
            </div>

            <form onSubmit={handleRunPromptEdit} className="flex items-center gap-2">
              <input
                type="text"
                value={editPrompt}
                onChange={(e) => setEditPrompt(e.target.value)}
                placeholder="Ex.: remove o fundo, apaga texto, troca objeto selecionado por cão…"
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-black/60 border border-white/12 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-bold whitespace-nowrap"
              >
                Aplicar
              </button>
            </form>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {[
                'Detetar objetos por camadas',
                'Remove o fundo',
                'Apaga o texto em cima',
                'Adiciona gato laranja',
                'Trocar objeto selecionado por robô azul',
                'Deixar objeto selecionado a preto e branco',
                'Muda o fundo para espaço',
                'Escreve "Space Memory" em azul',
                'Converter para SVG',
              ].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={() => setEditPrompt(quick)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-white/5 border border-white/8 hover:border-emerald-500/35 text-[11px] text-zinc-300 whitespace-nowrap shrink-0"
                >
                  {quick}
                </button>
              ))}
            </div>
            {promptFeedback && <p className="text-xs text-emerald-400">{promptFeedback}</p>}
          </div>
        )}

        {activeTool === 'objects' && (
          <div className="max-w-lg mx-auto space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDetectObjects()}
                className="min-h-[40px] px-3 rounded-xl bg-sky-500/20 border border-sky-400/35 text-sky-200 text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                Detetar objetos
              </button>
              <input
                type="text"
                value={objectPrompt}
                onChange={(e) => setObjectPrompt(e.target.value)}
                placeholder="Novo objeto (ex.: carro azul)…"
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs text-zinc-100"
              />
              <button
                type="button"
                onClick={() => {
                  handleAddObjectLayer(objectPrompt || 'Stickman');
                  setObjectPrompt('');
                }}
                className="min-h-[40px] px-3 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-bold flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Criar
              </button>
            </div>

            {objectLayers.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-400 block">
                  Objetos separados ({objectLayers.length}) — toca num objeto para mover ou editar isolado:
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {objectLayers.map((objLayer) => {
                    const isActive = objLayer.id === activeLayerId;
                    return (
                      <button
                        key={objLayer.id}
                        type="button"
                        onClick={() => setActiveLayerId(objLayer.id)}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-xl border shrink-0 transition-colors ${
                          isActive
                            ? 'bg-emerald-500/18 border-emerald-400 text-emerald-200'
                            : 'bg-white/5 border-white/10 text-zinc-300'
                        }`}
                      >
                        {objLayer.dataUrl && (
                          <img
                            src={objLayer.dataUrl}
                            alt={objLayer.name}
                            className="w-7 h-7 rounded-lg object-contain bg-black/50 p-0.5"
                          />
                        )}
                        <span className="text-[11px] font-medium max-w-[115px] truncate">
                          {objLayer.name.replace(/^Objeto:\s*/i, '')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {QUICK_OBJECTS.map((objName) => (
                <button
                  key={objName}
                  type="button"
                  onClick={() => handleAddObjectLayer(objName)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-white/6 border border-white/8 text-[11px] text-zinc-200 whitespace-nowrap shrink-0"
                >
                  + {objName}
                </button>
              ))}
            </div>

            {selectedLayer?.type === 'object' && (
              <div className="p-2.5 rounded-xl bg-white/4 border border-emerald-500/25 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-300 truncate">
                    A editar só: {selectedLayer.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={handleDuplicateSelectedLayer}
                      aria-label="Duplicar objeto"
                      className="min-h-[28px] px-2 rounded-lg bg-white/8 text-zinc-200 text-[11px] flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={handleBringLayerToFront}
                      aria-label="Trazer objeto para a frente"
                      className="min-h-[28px] px-2 rounded-lg bg-white/8 text-zinc-200 text-[11px] flex items-center gap-1"
                    >
                      <ArrowUp className="w-3 h-3" /> Frente
                    </button>
                  </div>
                </div>

                {/* Trocar objeto selecionado em tempo real */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={swapPrompt}
                    onChange={(e) => setSwapPrompt(e.target.value)}
                    placeholder="Trocar este objeto por (ex.: gato azul, robô)…"
                    className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-black/60 border border-white/10 text-[11px] text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (swapPrompt.trim()) {
                        handleSwapObjectLayer(swapPrompt);
                        setSwapPrompt('');
                      }
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-sky-400 text-zinc-950 text-[11px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" /> Trocar
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-zinc-300">
                  <label className="flex flex-col gap-0.5">
                    <span>Tamanho</span>
                    <input
                      type="range"
                      min={0.35}
                      max={2.4}
                      step={0.05}
                      value={selectedLayer.scale ?? 1}
                      onChange={(e) => {
                        const scale = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, scale } : l))
                        );
                      }}
                      className="accent-emerald-500"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span>Rodar ({selectedLayer.rotation ?? 0}°)</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={5}
                      value={selectedLayer.rotation ?? 0}
                      onChange={(e) => {
                        const rotation = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, rotation } : l))
                        );
                      }}
                      className="accent-sky-400"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span>Cor / Matiz</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      value={selectedLayer.hueRotate ?? 0}
                      onChange={(e) => {
                        const hueRotate = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, hueRotate } : l))
                        );
                      }}
                      className="accent-emerald-500"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span>Luz (só objeto)</span>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      value={selectedLayer.brightness ?? 0}
                      onChange={(e) => {
                        const brightness = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, brightness } : l))
                        );
                      }}
                      className="accent-emerald-500"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span>Contraste</span>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      value={selectedLayer.contrast ?? 0}
                      onChange={(e) => {
                        const contrast = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, contrast } : l))
                        );
                      }}
                      className="accent-emerald-500"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span>Saturação</span>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={selectedLayer.saturation ?? 0}
                      onChange={(e) => {
                        const saturation = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, saturation } : l))
                        );
                      }}
                      className="accent-sky-400"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span>Posição X</span>
                    <input
                      type="range"
                      min={24}
                      max={488}
                      value={selectedLayer.x ?? 256}
                      onChange={(e) => {
                        const x = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, x } : l))
                        );
                      }}
                      className="accent-sky-400"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span>Posição Y</span>
                    <input
                      type="range"
                      min={24}
                      max={488}
                      value={selectedLayer.y ?? 280}
                      onChange={(e) => {
                        const y = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, y } : l))
                        );
                      }}
                      className="accent-sky-400"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span>Desfoque</span>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={selectedLayer.blur ?? 0}
                      onChange={(e) => {
                        const blur = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, blur } : l))
                        );
                      }}
                      className="accent-sky-400"
                    />
                  </label>
                </div>
              </div>
            )}
            {objectStatus && <p className="text-[11px] text-sky-300">{objectStatus}</p>}
          </div>
        )}

        {activeTool === 'clean' && (
          <div className="max-w-lg mx-auto space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setCleanMode('inpaint')}
                className={`min-h-[38px] px-2 rounded-xl text-[11px] font-semibold ${
                  cleanMode === 'inpaint'
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'bg-white/6 text-zinc-200'
                }`}
              >
                Apagar texto/logo
              </button>
              <button
                type="button"
                onClick={() => setCleanMode('bg-auto')}
                className={`min-h-[38px] px-2 rounded-xl text-[11px] font-semibold ${
                  cleanMode === 'bg-auto'
                    ? 'bg-sky-400 text-zinc-950'
                    : 'bg-white/6 text-zinc-200'
                }`}
              >
                Remover fundo auto
              </button>
              <button
                type="button"
                onClick={() => setCleanMode('bg-pick')}
                className={`min-h-[38px] px-2 rounded-xl text-[11px] font-semibold ${
                  cleanMode === 'bg-pick'
                    ? 'bg-sky-400 text-zinc-950'
                    : 'bg-white/6 text-zinc-200'
                }`}
              >
                Tocar cor do fundo
              </button>
            </div>

            {cleanMode === 'inpaint' ? (
              <div className="space-y-1.5">
                <p className="text-[11px] text-zinc-400">
                  Passa o dedo por cima do texto, marca d&apos;água ou logo na imagem para o apagar mantendo o fundo.
                </p>
                <label className="flex items-center gap-3 text-xs text-zinc-300">
                  <span>Tamanho</span>
                  <input
                    type="range"
                    min={8}
                    max={44}
                    value={cleanBrushSize}
                    onChange={(e) => setCleanBrushSize(Number(e.target.value))}
                    className="flex-1 accent-emerald-500"
                  />
                  <span className="font-mono w-10 text-right">{cleanBrushSize}px</span>
                </label>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="flex items-center gap-3 text-xs text-zinc-300">
                  <span>Tolerância</span>
                  <input
                    type="range"
                    min={15}
                    max={95}
                    value={bgTolerance}
                    onChange={(e) => setBgTolerance(Number(e.target.value))}
                    className="flex-1 accent-sky-400"
                  />
                  <span className="font-mono w-10 text-right">{bgTolerance}</span>
                </label>
                {cleanMode === 'bg-auto' ? (
                  <button
                    type="button"
                    onClick={() => void removeBackgroundFromLayer()}
                    className="w-full min-h-[40px] rounded-xl bg-sky-400 text-zinc-950 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Scissors className="w-4 h-4" />
                    Remover fundo automaticamente
                  </button>
                ) : (
                  <p className="text-[11px] text-sky-300">
                    Toca diretamente na cor do fundo da foto para a tornar transparente.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {activeTool === 'adjust' && (
          <div className="max-w-lg mx-auto space-y-2.5">
            <label className="flex items-center justify-between gap-3 text-xs text-zinc-300">
              <span className="w-20">Luz</span>
              <input
                type="range"
                min={-70}
                max={70}
                value={adjustments.brightness}
                onChange={(e) =>
                  setAdjustments((a) => ({ ...a, brightness: Number(e.target.value) }))
                }
                onMouseUp={() => pushHistory(layers, adjustments, 'Ajuste luz')}
                onTouchEnd={() => pushHistory(layers, adjustments, 'Ajuste luz')}
                className="flex-1 accent-emerald-500"
              />
              <span className="w-10 text-right font-mono">{adjustments.brightness}</span>
            </label>
            <label className="flex items-center justify-between gap-3 text-xs text-zinc-300">
              <span className="w-20">Contraste</span>
              <input
                type="range"
                min={-70}
                max={70}
                value={adjustments.contrast}
                onChange={(e) =>
                  setAdjustments((a) => ({ ...a, contrast: Number(e.target.value) }))
                }
                onMouseUp={() => pushHistory(layers, adjustments, 'Ajuste contraste')}
                onTouchEnd={() => pushHistory(layers, adjustments, 'Ajuste contraste')}
                className="flex-1 accent-emerald-500"
              />
              <span className="w-10 text-right font-mono">{adjustments.contrast}</span>
            </label>
            <label className="flex items-center justify-between gap-3 text-xs text-zinc-300">
              <span className="w-20">Saturação</span>
              <input
                type="range"
                min={-100}
                max={100}
                value={adjustments.saturation}
                onChange={(e) =>
                  setAdjustments((a) => ({ ...a, saturation: Number(e.target.value) }))
                }
                onMouseUp={() => pushHistory(layers, adjustments, 'Ajuste saturação')}
                onTouchEnd={() => pushHistory(layers, adjustments, 'Ajuste saturação')}
                className="flex-1 accent-emerald-500"
              />
              <span className="w-10 text-right font-mono">{adjustments.saturation}</span>
            </label>
          </div>
        )}

        {activeTool === 'effects' && (
          <div className="max-w-lg mx-auto flex flex-wrap gap-2">
            {(
              [
                { id: 'none', label: 'Original' },
                { id: 'grayscale', label: 'Preto e Branco' },
                { id: 'sepia', label: 'Sépia' },
                { id: 'vignette', label: 'Vinheta' },
                { id: 'blur', label: 'Suavizar' },
                { id: 'invert', label: 'Inverter' },
              ] as const
            ).map((ef) => (
              <button
                key={ef.id}
                type="button"
                onClick={() => {
                  const next = { ...adjustments, effect: ef.id };
                  setAdjustments(next);
                  pushHistory(layers, next, `Efeito: ${ef.label}`);
                }}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium border ${
                  adjustments.effect === ef.id
                    ? 'bg-emerald-500 text-zinc-950 border-emerald-400 font-semibold'
                    : 'bg-white/5 text-zinc-200 border-white/10'
                }`}
              >
                {ef.label}
              </button>
            ))}
          </div>
        )}

        {activeTool === 'layers' && (
          <div className="max-w-lg mx-auto space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-zinc-300">
                Camadas ({layers.length})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleDetectObjects()}
                  className="min-h-[34px] px-2.5 rounded-lg bg-sky-500/20 border border-sky-400/35 text-sky-200 text-[11px] font-semibold flex items-center gap-1"
                >
                  <ScanSearch className="w-3.5 h-3.5" /> Detetar Objetos
                </button>
                <button
                  type="button"
                  onClick={() => void handleDecomposeRealLayers('subject-bg')}
                  className="min-h-[34px] px-2.5 rounded-lg bg-sky-500/15 border border-sky-400/25 text-sky-300 text-[11px] font-semibold"
                >
                  Fundo/Frente
                </button>
                <button
                  type="button"
                  onClick={() => void handleDecomposeRealLayers('color-regions')}
                  className="min-h-[34px] px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-300 text-[11px] font-semibold"
                >
                  Cores
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTool('objects')}
                  className="min-h-[34px] px-2 rounded-lg bg-white/8 text-zinc-200 text-[11px] font-medium flex items-center gap-1"
                >
                  <Shapes className="w-3.5 h-3.5" /> +Objeto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const newPaint: EditorLayer = {
                      id: `layer_paint_${Date.now()}`,
                      name: `Pintura ${layers.length + 1}`,
                      type: 'paint',
                      visible: true,
                      opacity: 1,
                      blendMode: 'source-over',
                    };
                    const next = [...layers, newPaint];
                    setLayers(next);
                    setActiveLayerId(newPaint.id);
                    pushHistory(next, adjustments, 'Nova camada');
                  }}
                  className="min-h-[34px] px-2 rounded-lg bg-white/8 text-zinc-200 text-[11px] font-medium flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> +Pintura
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {[...layers].reverse().map((layer) => (
                <div
                  key={layer.id}
                  onClick={() => setActiveLayerId(layer.id)}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border cursor-pointer ${
                    layer.id === activeLayerId
                      ? 'bg-emerald-500/12 border-emerald-500/40'
                      : 'bg-white/4 border-white/8'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = layers.map((l) =>
                        l.id === layer.id ? { ...l, visible: !l.visible } : l
                      );
                      setLayers(next);
                      pushHistory(next, adjustments, `Visibilidade ${layer.name}`);
                    }}
                    className="p-1 text-zinc-300"
                    aria-label="Alternar visibilidade"
                  >
                    {layer.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-zinc-500" />}
                  </button>
                  <span className="flex-1 text-xs text-zinc-100 truncate">{layer.name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const remaining = layers.filter((l) => l.id !== layer.id);
                      const next =
                        remaining.length > 0
                          ? remaining
                          : [
                              {
                                id: `layer_empty_${Date.now()}`,
                                name: 'Camada livre',
                                type: 'paint' as const,
                                visible: true,
                                opacity: 1,
                                blendMode: 'source-over' as BlendMode,
                              },
                            ];
                      setLayers(next);
                      setActiveLayerId(next[next.length - 1].id);
                      pushHistory(next, adjustments, `Apagar ${layer.name}`);
                      if (remaining.length === 0) {
                        setActiveTool('objects');
                      }
                    }}
                    className="p-1 text-zinc-500 hover:text-red-400"
                    aria-label="Remover camada"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {selectedLayer && (
              <div className="pt-2 border-t border-white/8 space-y-2">
                <p className="text-[11px] text-emerald-300 font-medium truncate">
                  A editar só a camada: {selectedLayer.name}
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-zinc-300 flex items-center gap-2">
                    <span className="w-14">Opacidade</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedLayer.opacity}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id ? { ...l, opacity: val } : l))
                        );
                      }}
                      className="flex-1 accent-sky-400"
                    />
                  </label>

                  <select
                    value={selectedLayer.blendMode}
                    onChange={(e) => {
                      const blendMode = e.target.value as BlendMode;
                      const next = layers.map((l) =>
                        l.id === selectedLayer.id ? { ...l, blendMode } : l
                      );
                      setLayers(next);
                      pushHistory(next, adjustments, 'Modo de mistura');
                    }}
                    className="min-h-[34px] px-2 rounded-lg bg-black/60 border border-white/10 text-xs text-zinc-100"
                  >
                    {BLEND_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        Mistura: {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedLayer.type !== 'text' && (
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-300">
                    <label className="flex items-center gap-2">
                      <span className="w-14">Cor/Matiz</span>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={selectedLayer.hueRotate ?? 0}
                        onChange={(e) => {
                          const hueRotate = Number(e.target.value);
                          setLayers((prev) =>
                            prev.map((l) =>
                              l.id === selectedLayer.id ? { ...l, hueRotate } : l
                            )
                          );
                        }}
                        className="flex-1 accent-emerald-500"
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      <span className="w-14">Luz</span>
                      <input
                        type="range"
                        min={-60}
                        max={60}
                        value={selectedLayer.brightness ?? 0}
                        onChange={(e) => {
                          const brightness = Number(e.target.value);
                          setLayers((prev) =>
                            prev.map((l) =>
                              l.id === selectedLayer.id ? { ...l, brightness } : l
                            )
                          );
                        }}
                        className="flex-1 accent-emerald-500"
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      <span className="w-14">Desfoque</span>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={0.5}
                        value={selectedLayer.blur ?? 0}
                        onChange={(e) => {
                          const blur = Number(e.target.value);
                          setLayers((prev) =>
                            prev.map((l) => (l.id === selectedLayer.id ? { ...l, blur } : l))
                          );
                        }}
                        className="flex-1 accent-sky-400"
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      <span className="w-14">Tamanho</span>
                      <input
                        type="range"
                        min={0.5}
                        max={1.8}
                        step={0.05}
                        value={selectedLayer.scale ?? 1}
                        onChange={(e) => {
                          const scale = Number(e.target.value);
                          setLayers((prev) =>
                            prev.map((l) => (l.id === selectedLayer.id ? { ...l, scale } : l))
                          );
                        }}
                        className="flex-1 accent-sky-400"
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      <span className="w-14">Mover X</span>
                      <input
                        type="range"
                        min={60}
                        max={452}
                        value={selectedLayer.x ?? 256}
                        onChange={(e) => {
                          const x = Number(e.target.value);
                          setLayers((prev) =>
                            prev.map((l) => (l.id === selectedLayer.id ? { ...l, x } : l))
                          );
                        }}
                        className="flex-1 accent-sky-400"
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      <span className="w-14">Mover Y</span>
                      <input
                        type="range"
                        min={60}
                        max={452}
                        value={selectedLayer.y ?? 256}
                        onChange={(e) => {
                          const y = Number(e.target.value);
                          setLayers((prev) =>
                            prev.map((l) => (l.id === selectedLayer.id ? { ...l, y } : l))
                          );
                        }}
                        className="flex-1 accent-sky-400"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTool === 'draw' && (
          <div className="max-w-lg mx-auto space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDrawMode('brush')}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                  drawMode === 'brush' ? 'bg-emerald-500 text-zinc-950' : 'bg-white/6 text-zinc-200'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" /> Pincel
              </button>
              <button
                type="button"
                onClick={() => setDrawMode('eraser')}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                  drawMode === 'eraser' ? 'bg-sky-400 text-zinc-950' : 'bg-white/6 text-zinc-200'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" /> Borracha
              </button>
              <input
                type="color"
                value={brushColor}
                onChange={(e) => setBrushColor(e.target.value)}
                aria-label="Cor do pincel"
                className="w-10 h-10 rounded-xl bg-transparent border border-white/15 cursor-pointer"
              />
            </div>

            <label className="flex items-center gap-3 text-xs text-zinc-300">
              <span>Espessura</span>
              <input
                type="range"
                min={2}
                max={32}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="flex-1 accent-emerald-500"
              />
              <span className="font-mono w-10 text-right">{brushSize}px</span>
            </label>
          </div>
        )}

        {activeTool === 'text' && (
          <div className="max-w-lg mx-auto space-y-2.5">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newTextValue}
                onChange={(e) => setNewTextValue(e.target.value)}
                placeholder="Texto a adicionar…"
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/60 border border-white/10 text-xs text-zinc-100"
              />
              <input
                type="color"
                value={newTextColor}
                onChange={(e) => setNewTextColor(e.target.value)}
                aria-label="Cor do texto"
                className="w-10 h-10 rounded-xl bg-transparent border border-white/15"
              />
              <button
                type="button"
                onClick={handleAddTextLayer}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-semibold"
              >
                Adicionar
              </button>
            </div>

            {selectedLayer?.type === 'text' && (
              <div className="grid grid-cols-2 gap-2 text-xs text-zinc-300">
                <label className="flex items-center gap-2">
                  <span>Posição Y</span>
                  <input
                    type="range"
                    min={36}
                    max={480}
                    value={selectedLayer.y ?? 92}
                    onChange={(e) => {
                      const y = Number(e.target.value);
                      setLayers((prev) =>
                        prev.map((l) => (l.id === selectedLayer.id ? { ...l, y } : l))
                      );
                    }}
                    className="flex-1 accent-sky-400"
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span>Tamanho</span>
                  <input
                    type="range"
                    min={16}
                    max={64}
                    value={selectedLayer.fontSize ?? 32}
                    onChange={(e) => {
                      const fontSize = Number(e.target.value);
                      setLayers((prev) =>
                        prev.map((l) => (l.id === selectedLayer.id ? { ...l, fontSize } : l))
                      );
                    }}
                    className="flex-1 accent-sky-400"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {activeTool === 'transform' && (
          <div className="max-w-lg mx-auto space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = { ...adjustments, rotation: (adjustments.rotation + 90) % 360 };
                  setAdjustments(next);
                  pushHistory(layers, next, 'Rodar 90°');
                }}
                className="min-h-[40px] px-3 rounded-xl bg-white/6 text-zinc-100 text-xs font-medium flex items-center gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5" /> Rodar 90°
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = { ...adjustments, flipH: !adjustments.flipH };
                  setAdjustments(next);
                  pushHistory(layers, next, 'Espelhar');
                }}
                className="min-h-[40px] px-3 rounded-xl bg-white/6 text-zinc-100 text-xs font-medium flex items-center gap-1.5"
              >
                <FlipHorizontal className="w-3.5 h-3.5" /> Espelhar
              </button>
              <select
                value={cropAspect}
                onChange={(e) => setCropAspect(e.target.value as '1:1' | '4:3' | '16:9')}
                className="min-h-[40px] px-2.5 rounded-xl bg-black/60 border border-white/10 text-xs text-zinc-100"
              >
                <option value="1:1">Recorte 1:1</option>
                <option value="4:3">Recorte 4:3</option>
                <option value="16:9">Recorte 16:9</option>
              </select>
              <button
                type="button"
                onClick={handleApplyCrop}
                className="min-h-[40px] px-3 rounded-xl bg-sky-500/20 text-sky-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <Crop className="w-3.5 h-3.5" /> Aplicar recorte
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/8">
              <button
                type="button"
                onClick={() => void handleConvertToFullSvg()}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500/18 border border-emerald-500/35 text-emerald-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <FileCode2 className="w-3.5 h-3.5" /> Vetorizar SVG completo na galeria
              </button>
              <button
                type="button"
                onClick={() => void handleExportSvg()}
                className="min-h-[40px] px-3 rounded-xl bg-white/6 text-zinc-200 text-xs font-medium flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Exportar .SVG
              </button>
            </div>
            {svgConvertStatus && <p className="text-xs text-emerald-400">{svgConvertStatus}</p>}
          </div>
        )}
          </div>
        )}
      </div>

      {/* Barra de ferramentas inferior do Editor com scroll horizontal suave */}
      <div className="border-t border-white/10 bg-[#070a09] px-1.5 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
        {(
          [
            { id: 'prompt', label: 'Prompt', icon: Wand2 },
            { id: 'objects', label: 'Objetos', icon: Shapes },
            { id: 'clean', label: 'Limpar', icon: WandSparkles },
            { id: 'layers', label: 'Camadas', icon: Layers },
            { id: 'draw', label: 'Pincel', icon: Paintbrush },
            { id: 'text', label: 'Texto', icon: Type },
            { id: 'adjust', label: 'Luz', icon: SlidersHorizontal },
            { id: 'effects', label: 'Efeitos', icon: Sparkles },
            { id: 'transform', label: 'SVG/Rodar', icon: Crop },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTool === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTool(tab.id);
                setSheetCollapsed(false);
              }}
              className={`min-h-[48px] min-w-[64px] px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium shrink-0 transition-colors ${
                active ? 'bg-emerald-500/18 text-emerald-300' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
