import {
  ChatAttachment,
  ChatMessage,
  LearnedLesson,
  MemoryProfile,
  Project,
  UserRule,
  WebPreviewItem,
  WebSource,
} from '../types/spaceMemory';

export interface LocalEngineResponse {
  content: string;
  providerLabel: string;
  sources?: WebSource[];
  previews?: WebPreviewItem[];
  searchNote?: string;
}

function buildShooterPrototypeHtml(): string {
  return `<!doctype html>
<html lang="pt-PT">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <title>Space Shooter Tático</title>
  <style>
    * { box-sizing: border-box; user-select: none; }
    body { margin: 0; background: #050706; color: #f4f4f5; font-family: system-ui, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; overflow: hidden; }
    .hud { width: min(94vw, 480px); display: flex; justify-content: space-between; padding: 8px 4px; font-size: 14px; font-weight: 700; }
    canvas { width: min(94vw, 480px); height: min(70vh, 480px); background: radial-gradient(circle at center, #0e1a15, #050706); border: 1px solid rgba(16,185,129,0.35); border-radius: 16px; touch-action: none; }
    .hint { margin-top: 8px; font-size: 12px; color: #9ca3af; }
  </style>
</head>
<body>
  <div class="hud">
    <span id="score">Pontos: 0</span>
    <span id="hp" style="color:#38bdf8">Vida: 100%</span>
  </div>
  <canvas id="game" width="480" height="480"></canvas>
  <div class="hint">Toca/arrasta no ecrã ou usa WASD + Espaço para disparar</div>
  <script>
    const c = document.getElementById('game');
    const ctx = c.getContext('2d');
    let score = 0, hp = 100, over = false, frame = 0;
    const player = { x: 240, y: 410, r: 14 };
    const bullets = [], enemies = [];
    const keys = {};
    window.addEventListener('keydown', e => keys[e.key.toLowerCase()] = true);
    window.addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);
    c.addEventListener('pointermove', e => {
      const rect = c.getBoundingClientRect();
      player.x = ((e.clientX - rect.left) / rect.width) * 480;
      player.y = ((e.clientY - rect.top) / rect.height) * 480;
    });
    function shoot() { if (!over) bullets.push({ x: player.x, y: player.y - 16, vy: -9 }); }
    c.addEventListener('pointerdown', shoot);
    function loop() {
      ctx.clearRect(0, 0, 480, 480);
      if (!over) {
        frame++;
        if (keys['a'] || keys['arrowleft']) player.x -= 5;
        if (keys['d'] || keys['arrowright']) player.x += 5;
        if (keys['w'] || keys['arrowup']) player.y -= 5;
        if (keys['s'] || keys['arrowdown']) player.y += 5;
        if (keys[' '] && frame % 8 === 0) shoot();
        if (frame % 16 === 0) shoot();
        player.x = Math.max(20, Math.min(460, player.x));
        player.y = Math.max(40, Math.min(460, player.y));
        if (frame % 42 === 0) enemies.push({ x: 30 + Math.random() * 420, y: -20, vy: 2 + Math.random() * 2, r: 15 });
        for (let i = bullets.length - 1; i >= 0; i--) {
          bullets[i].y += bullets[i].vy;
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(bullets[i].x - 2, bullets[i].y - 6, 4, 12);
          if (bullets[i].y < -20) bullets.splice(i, 1);
        }
        for (let i = enemies.length - 1; i >= 0; i--) {
          const en = enemies[i];
          en.y += en.vy;
          ctx.fillStyle = '#ef4444';
          ctx.beginPath(); ctx.arc(en.x, en.y, en.r, 0, Math.PI * 2); ctx.fill();
          if (Math.hypot(en.x - player.x, en.y - player.y) < en.r + player.r) {
            hp = Math.max(0, hp - 25);
            enemies.splice(i, 1);
            document.getElementById('hp').textContent = 'Vida: ' + hp + '%';
            if (hp <= 0) over = true;
            continue;
          }
          for (let j = bullets.length - 1; j >= 0; j--) {
            if (Math.hypot(en.x - bullets[j].x, en.y - bullets[j].y) < en.r + 6) {
              score += 10;
              document.getElementById('score').textContent = 'Pontos: ' + score;
              enemies.splice(i, 1); bullets.splice(j, 1); break;
            }
          }
          if (en && en.y > 500) enemies.splice(i, 1);
        }
      } else {
        ctx.fillStyle = '#fff'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('Fim de Jogo — Pontos: ' + score, 240, 240);
      }
      ctx.fillStyle = '#10b981';
      ctx.beginPath(); ctx.moveTo(player.x, player.y - 16); ctx.lineTo(player.x - 13, player.y + 12); ctx.lineTo(player.x + 13, player.y + 12); ctx.closePath(); ctx.fill();
      requestAnimationFrame(loop);
    }
    loop();
  </script>
</body>
</html>`;
}

function buildSnakeGameHtml(): string {
  return `<!doctype html>
<html lang="pt-PT">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <title>Snake Tático</title>
  <style>
    * { box-sizing: border-box; user-select: none; }
    body { margin: 0; background: #050706; color: #f4f4f5; font-family: system-ui, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; gap: 10px; }
    .top { width: min(92vw, 360px); display: flex; justify-content: space-between; font-weight: 700; font-size: 14px; }
    canvas { background: #0b110e; border: 1px solid rgba(16,185,129,0.4); border-radius: 14px; touch-action: none; }
    .pad { display: grid; grid-template-columns: repeat(3, 54px); gap: 6px; }
    .pad button { height: 46px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.12); background: #101915; color: #e4e4e7; font-size: 16px; font-weight: 700; }
    .pad button:active { background: #10b981; color: #052e16; }
  </style>
</head>
<body>
  <div class="top"><span id="pts">Pontos: 0</span><button onclick="reset()" style="background:#10b981;color:#052e16;border:0;border-radius:8px;padding:4px 10px;font-weight:700">Reiniciar</button></div>
  <canvas id="c" width="320" height="320"></canvas>
  <div class="pad">
    <span></span><button onclick="dir(0,-1)">▲</button><span></span>
    <button onclick="dir(-1,0)">◀</button><button onclick="dir(0,1)">▼</button><button onclick="dir(1,0)">▶</button>
  </div>
  <script>
    const ctx = document.getElementById('c').getContext('2d');
    const S = 16, N = 20;
    let snake, food, dx, dy, pts, dead;
    function reset() {
      snake = [{x:10,y:10},{x:9,y:10},{x:8,y:10}];
      dx = 1; dy = 0; pts = 0; dead = false;
      food = { x: Math.floor(Math.random()*N), y: Math.floor(Math.random()*N) };
      document.getElementById('pts').textContent = 'Pontos: 0';
    }
    function dir(nx, ny) { if (nx !== -dx || ny !== -dy) { dx = nx; dy = ny; } }
    window.addEventListener('keydown', e => {
      if (e.key === 'ArrowUp' || e.key === 'w') dir(0,-1);
      if (e.key === 'ArrowDown' || e.key === 's') dir(0,1);
      if (e.key === 'ArrowLeft' || e.key === 'a') dir(-1,0);
      if (e.key === 'ArrowRight' || e.key === 'd') dir(1,0);
    });
    reset();
    setInterval(() => {
      if (dead) return;
      const head = { x: (snake[0].x + dx + N) % N, y: (snake[0].y + dy + N) % N };
      if (snake.some(s => s.x === head.x && s.y === head.y)) { dead = true; ctx.fillStyle='#fff'; ctx.font='bold 18px sans-serif'; ctx.fillText('Fim! Pontos: '+pts, 95, 160); return; }
      snake.unshift(head);
      if (head.x === food.x && head.y === food.y) {
        pts += 10; document.getElementById('pts').textContent = 'Pontos: ' + pts;
        food = { x: Math.floor(Math.random()*N), y: Math.floor(Math.random()*N) };
      } else snake.pop();
      ctx.clearRect(0,0,320,320);
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(food.x*S+2, food.y*S+2, S-4, S-4);
      snake.forEach((p, i) => { ctx.fillStyle = i === 0 ? '#34d399' : '#10b981'; ctx.fillRect(p.x*S+1, p.y*S+1, S-2, S-2); });
    }, 125);
  </script>
</body>
</html>`;
}

function buildTodoAppHtml(): string {
  return `<!doctype html>
<html lang="pt-PT">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Lista de Tarefas</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #050706; color: #f4f4f5; font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; padding: 16px; }
    .box { width: min(94vw, 400px); background: #0c120f; border: 1px solid rgba(255,255,255,0.1); border-radius: 18px; padding: 18px; }
    h2 { margin: 0 0 12px; font-size: 18px; }
    form { display: flex; gap: 8px; margin-bottom: 12px; }
    input { flex: 1; padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.12); background: #050706; color: #fff; }
    button { padding: 10px 14px; border-radius: 10px; border: 0; background: #10b981; color: #052e16; font-weight: 700; cursor: pointer; }
    ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
    li { display: flex; justify-content: space-between; align-items: center; padding: 10px 12px; border-radius: 10px; background: rgba(255,255,255,0.04); gap: 8px; }
    li.done span { text-decoration: line-through; color: #71717a; }
    .del { background: rgba(239,68,68,0.2); color: #fca5a5; padding: 6px 10px; font-size: 12px; }
  </style>
</head>
<body>
  <div class="box">
    <h2>Tarefas do Projeto</h2>
    <form onsubmit="add(event)">
      <input id="inp" placeholder="Nova tarefa..." required />
      <button type="submit">Juntar</button>
    </form>
    <ul id="list"></ul>
  </div>
  <script>
    const items = JSON.parse(localStorage.getItem('sm_tasks') || '[]');
    function save() { localStorage.setItem('sm_tasks', JSON.stringify(items)); render(); }
    function add(e) { e.preventDefault(); const v = inp.value.trim(); if (!v) return; items.unshift({ txt: v, done: false }); inp.value = ''; save(); }
    function toggle(i) { items[i].done = !items[i].done; save(); }
    function del(i) { items.splice(i, 1); save(); }
    function render() {
      list.innerHTML = items.map((t, i) => '<li class="'+(t.done?'done':'')+'"><span onclick="toggle('+i+')" style="cursor:pointer;flex:1">'+t.txt.replace(/</g,'&lt;')+'</span><button class="del" onclick="del('+i+')">X</button></li>').join('');
    }
    render();
  </script>
</body>
</html>`;
}

function buildCalculatorHtml(): string {
  return `<!doctype html>
<html lang="pt-PT">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Calculadora Rápida</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #050706; color: #f4f4f5; font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; }
    .calc { width: 280px; background: #0c120f; border: 1px solid rgba(255,255,255,0.12); border-radius: 20px; padding: 14px; }
    #disp { width: 100%; height: 56px; border: 0; border-radius: 12px; background: #050706; color: #34d399; font-size: 24px; text-align: right; padding: 0 12px; margin-bottom: 10px; font-family: monospace; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    button { height: 48px; border: 0; border-radius: 12px; background: rgba(255,255,255,0.07); color: #fff; font-size: 16px; font-weight: 600; cursor: pointer; }
    button.op { background: rgba(56,189,248,0.2); color: #7dd3fc; }
    button.eq { background: #10b981; color: #052e16; grid-column: span 2; font-weight: 800; }
  </style>
</head>
<body>
  <div class="calc">
    <input id="disp" value="0" readonly />
    <div class="grid">
      <button onclick="clr()">C</button><button onclick="put('/')" class="op">÷</button><button onclick="put('*')" class="op">×</button><button onclick="bk()">⌫</button>
      <button onclick="put('7')">7</button><button onclick="put('8')">8</button><button onclick="put('9')">9</button><button onclick="put('-')" class="op">−</button>
      <button onclick="put('4')">4</button><button onclick="put('5')">5</button><button onclick="put('6')">6</button><button onclick="put('+')" class="op">+</button>
      <button onclick="put('1')">1</button><button onclick="put('2')">2</button><button onclick="put('3')">3</button><button onclick="put('.')">.</button>
      <button onclick="put('0')">0</button><button onclick="calc()" class="eq">=</button>
    </div>
  </div>
  <script>
    const d = document.getElementById('disp');
    function put(v) { d.value = d.value === '0' || d.value === 'Erro' ? v : d.value + v; }
    function clr() { d.value = '0'; }
    function bk() { d.value = d.value.length > 1 ? d.value.slice(0, -1) : '0'; }
    function calc() {
      try { d.value = String(Function('"use strict";return (' + d.value.replace(/[^0-9+\\-*/.()]/g, '') + ')')()); }
      catch { d.value = 'Erro'; }
    }
  </script>
</body>
</html>`;
}

function buildTimerHtml(): string {
  return `<!doctype html>
<html lang="pt-PT">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Temporizador Pomodoro</title>
  <style>
    body { margin: 0; background: #050706; color: #f4f4f5; font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; }
    .card { width: 300px; background: #0c120f; border: 1px solid rgba(255,255,255,0.1); border-radius: 20px; padding: 24px; text-align: center; }
    #clock { font-size: 46px; font-weight: 800; font-family: monospace; color: #34d399; margin: 14px 0; }
    .row { display: flex; gap: 8px; justify-content: center; }
    button { padding: 10px 16px; border: 0; border-radius: 12px; font-weight: 700; cursor: pointer; }
    .start { background: #10b981; color: #052e16; }
    .reset { background: rgba(255,255,255,0.1); color: #e4e4e7; }
  </style>
</head>
<body>
  <div class="card">
    <div style="font-size:13px;color:#9ca3af">Foco Tático · 25 min</div>
    <div id="clock">25:00</div>
    <div class="row">
      <button class="start" onclick="toggle()" id="btn">Iniciar</button>
      <button class="reset" onclick="reset()">Repor</button>
    </div>
  </div>
  <script>
    let sec = 25 * 60, timer = null;
    function draw() {
      const m = String(Math.floor(sec / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      document.getElementById('clock').textContent = m + ':' + s;
    }
    function toggle() {
      if (timer) { clearInterval(timer); timer = null; btn.textContent = 'Retomar'; return; }
      btn.textContent = 'Pausar';
      timer = setInterval(() => { if (sec > 0) { sec--; draw(); } else { clearInterval(timer); timer = null; btn.textContent = 'Concluído'; } }, 1000);
    }
    function reset() { clearInterval(timer); timer = null; sec = 25 * 60; btn.textContent = 'Iniciar'; draw(); }
  </script>
</body>
</html>`;
}

function buildPythonScript(lower: string): { title: string; code: string } {
  if (/(json|ficheiro|arquivo|csv|ler|guardar|dados)/i.test(lower)) {
    return {
      title: 'ler e guardar dados em JSON em Python',
      code: `import json
from pathlib import Path
from datetime import datetime

FICHEIRO = Path("registos.json")

def carregar_registos() -> list[dict]:
    if not FICHEIRO.exists():
        return []
    return json.loads(FICHEIRO.read_text(encoding="utf-8"))

def guardar_registo(titulo: str, valor: str) -> list[dict]:
    dados = carregar_registos()
    dados.append({
        "titulo": titulo.strip(),
        "valor": valor.strip(),
        "data": datetime.now().strftime("%d/%m/%Y %H:%M"),
    })
    FICHEIRO.write_text(json.dumps(dados, ensure_ascii=False, indent=2), encoding="utf-8")
    return dados

if __name__ == "__main__":
    print(guardar_registo("Space Memory", "Guardado localmente"))`,
    };
  }

  if (/(api|http|fetch|site|request|web|servidor|flask|fastapi)/i.test(lower)) {
    return {
      title: 'consultar uma API pública ou servir JSON em Python',
      code: `import json
from urllib.request import urlopen

def obter_dados(url: str) -> dict:
    with urlopen(url, timeout=8) as resp:
        return json.loads(resp.read().decode("utf-8"))

if __name__ == "__main__":
    resultado = obter_dados("https://api.github.com/repos/python/cpython")
    print("Repositório:", resultado.get("full_name"))
    print("Estrelas:", resultado.get("stargazers_count"))`,
    };
  }

  return {
    title: 'registar notas com data em Python',
    code: `from datetime import datetime

def registar_memoria(nota: str, categoria: str = "geral") -> dict:
    return {
        "categoria": categoria,
        "nota": nota.strip(),
        "data": datetime.now().strftime("%d/%m/%Y %H:%M"),
    }

if __name__ == "__main__":
    item = registar_memoria("Testar Space Memory offline", "ideia")
    print(item)`,
  };
}

function buildReactComponentCode(): string {
  return `import React, { useState } from 'react';

export function PainelRapido() {
  const [itens, setItens] = useState<string[]>(['Primeiro passo']);
  const [texto, setTexto] = useState('');

  const adicionar = (e: React.FormEvent) => {
    e.preventDefault();
    const limpo = texto.trim();
    if (!limpo) return;
    setItens((prev) => [limpo, ...prev]);
    setTexto('');
  };

  return (
    <div className="p-4 rounded-2xl bg-zinc-900 text-zinc-100 space-y-3">
      <form onSubmit={adicionar} className="flex gap-2">
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Escreve um item..."
          className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/10"
        />
        <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 font-bold">
          Guardar
        </button>
      </form>
      <ul className="space-y-1.5 text-sm">
        {itens.map((item, idx) => (
          <li key={idx} className="px-3 py-2 rounded-lg bg-white/5">{item}</li>
        ))}
      </ul>
    </div>
  );
}`;
}

export function buildLocalIntelligentResponse(
  prompt: string,
  attachments: ChatAttachment[],
  rules: UserRule[],
  lessons: LearnedLesson[],
  sources: WebSource[],
  searchNote: string | undefined,
  userName: string,
  memoryProfile?: MemoryProfile,
  activeProject?: Project,
  failureReasons: string[] = [],
  previews: WebPreviewItem[] = [],
  history: ChatMessage[] = []
): LocalEngineResponse {
  const cleanPrompt = prompt.trim();
  const lower = cleanPrompt.toLowerCase();

  // 1. Saudações e respostas diretas em 0ms
  if (/^(ol[áa]|oi|boas|bom dia|boa tarde|boa noite|tudo bem|est[áa]s a[íi])\b[!.? ]*$/i.test(lower)) {
    return {
      content: `Olá, ${userName}! Estou pronto e rápido neste aparelho${activeProject ? ` no projeto **${activeProject.name}**` : ''}. Diz-me o que queres programar, desenhar ou pesquisar.`,
      providerLabel: 'Motor local instantâneo',
      sources,
      previews,
      searchNote,
    };
  }

  // 2. Anexos locais (imagens, vídeos com fotogramas/transcrição, ficheiros de código)
  if (attachments.length > 0) {
    const attachmentLines = attachments.map((att) => {
      if (att.kind === 'image') {
        const dims = att.width && att.height ? `${att.width}×${att.height}px` : 'dimensões locais';
        return `- **Imagem**: ${att.name} (${dims}, ${Math.round(att.size / 1024)} KB)`;
      }
      if (att.kind === 'video') {
        const dur = att.durationSec ? `${Math.round(att.durationSec)}s` : 'duração lida';
        const framesInfo = att.videoFrames?.length
          ? `${att.videoFrames.length} cenas capturadas (${att.videoFrames.map((f) => f.timeLabel).join(' → ')})`
          : 'pré-visualização pronta';
        const trans = att.transcriptText
          ? `\n\n**O que foi dito no vídeo:**\n${att.transcriptText}`
          : '\n\n*(Para transcrever automaticamente a fala do vídeo, ativa uma chave Groq gratuita nas Definições.)*';
        return `- **Vídeo**: ${att.name} (${dur}, ${framesInfo})${trans}`;
      }
      const lineCount = att.textContent ? att.textContent.split(/\r?\n/).length : 0;
      const preview = att.textContent ? att.textContent.slice(0, 600).trim() : '';
      return `- **Ficheiro**: ${att.name} (${lineCount} linhas)\n\n\`\`\`txt\n${preview}\n\`\`\``;
    });

    return {
      content: `Analisei os teus anexos neste aparelho:\n\n${attachmentLines.join('\n\n')}`,
      providerLabel: 'Motor local instantâneo',
      sources,
      previews,
      searchNote,
    };
  }

  // 3. Links, YouTube e páginas Web lidas
  if (previews.length > 0) {
    const detalhes = previews
      .map((p, i) => {
        const label = p.kind === 'youtube' ? 'Vídeo YouTube' : p.kind === 'google' ? 'Pesquisa Google' : 'Site';
        return `**${i + 1}. [${label}] ${p.title}** (${p.authorOrDomain})\n${p.extractedText.slice(0, 1600)}${p.extractedText.length > 1600 ? '…' : ''}`;
      })
      .join('\n\n---\n\n');
    return {
      content: `Li o conteúdo abaixo para ti — podes também abrir o visualizador completo diretamente no cartão:\n\n${detalhes}`,
      providerLabel: 'Leitor Web e Vídeo',
      sources,
      previews,
      searchNote,
    };
  }

  // 4. Diagnóstico instantâneo de erros de programação colados no chat
  if (/(syntaxerror|typeerror|referenceerror|cors|404|500|undefined is not|cannot read prop|unexpected token|erro ao)/i.test(lower)) {
    const tips: string[] = [];
    if (/cors/i.test(lower)) {
      tips.push('**CORS**: O servidor remoto bloqueia chamadas diretas do browser. Usa uma API com `Access-Control-Allow-Origin: *` ou um endpoint intermédio no Render.');
    }
    if (/undefined|cannot read|typeerror/i.test(lower)) {
      tips.push('**Valor indefinido (`TypeError`)**: Usa encadeamento opcional (`obj?.campo`) e valida se os dados existem antes de aceder a propriedades ou `.map()`.');
    }
    if (/syntaxerror|unexpected token/i.test(lower)) {
      tips.push('**Erro de sintaxe (`SyntaxError`)**: Verifica parênteses, chavetas `{}` ou vírgulas em falta perto da linha indicada, ou se um `fetch` recebeu HTML em vez de JSON.');
    }
    if (tips.length === 0) {
      tips.push('Cola as 15 linhas à volta do erro para eu apontar a correção exata.');
    }

    return {
      content: `Detetei um erro técnico na tua mensagem. Eis os pontos mais prováveis para corrigir já:\n\n${tips.map((t) => `- ${t}`).join('\n')}`,
      providerLabel: 'Motor local (Diagnóstico)',
      sources,
      previews,
      searchNote,
    };
  }

  // 5. Jogos HTML5 instantâneos
  if (/(jogo de tiros|shooter|jogo.*tiro|fps|batalha|nave)/i.test(lower)) {
    const code = buildShooterPrototypeHtml();
    return {
      content: `Preparei um protótipo funcional de **jogo de tiros em HTML5 Canvas** pronto a jogar no telemóvel (por toque) e no PC (WASD + Espaço):\n\n\`\`\`html\n${code}\n\`\`\`\n\n**Passos seguintes:**\n1. Toca em **Testar no browser** para jogar já.\n2. Se quiseres guardar organizado, escreve: **«Monta agora um projeto com o nome Jogo de Tiros»**.`,
      providerLabel: 'Motor local (Código)',
      sources,
      previews,
      searchNote,
    };
  }

  if (/(snake|cobra|arcade|mini.?jogo)/i.test(lower)) {
    const code = buildSnakeGameHtml();
    return {
      content: `Criei o jogo **Snake Tático em HTML5 Canvas** com botões para telemóvel e setas no PC:\n\n\`\`\`html\n${code}\n\`\`\`\n\n**Passos seguintes:**\n1. Toca em **Testar no browser** para jogar imediatamente.\n2. Podes ajustar a velocidade alterando o intervalo em milissegundos no script.`,
      providerLabel: 'Motor local (Código)',
      sources,
      previews,
      searchNote,
    };
  }

  // 6. Apps Web específicas (To-Do, Calculadora, Temporizador)
  if (/(tarefa|to.?do|checklist|lista de compras|lista)/i.test(lower) && /(cria|faz|html|app|p[áa]gina|c[óo]digo)/i.test(lower)) {
    return {
      content: `Aqui tens uma **Lista de Tarefas** com gravação automática em \`localStorage\`:\n\n\`\`\`html\n${buildTodoAppHtml()}\n\`\`\`\n\n**Passos seguintes:**\n1. Toca em **Testar no browser** para usar já.\n2. Toca em qualquer tarefa para a riscar como concluída.`,
      providerLabel: 'Motor local (Código)',
      sources,
      previews,
      searchNote,
    };
  }

  if (/(calculadora)/i.test(lower)) {
    return {
      content: `Aqui tens uma **Calculadora** pronta a testar no telemóvel e PC:\n\n\`\`\`html\n${buildCalculatorHtml()}\n\`\`\`\n\n**Passos seguintes:**\n1. Toca em **Testar no browser** para abrir e calcular.\n2. Usa **Copiar** ou **Descarregar** para guardar.`,
      providerLabel: 'Motor local (Código)',
      sources,
      previews,
      searchNote,
    };
  }

  if (/(temporizador|pomodoro|cron[óo]metro|rel[óo]gio)/i.test(lower)) {
    return {
      content: `Preparei um **Temporizador Pomodoro** pronto a usar:\n\n\`\`\`html\n${buildTimerHtml()}\n\`\`\`\n\n**Passos seguintes:**\n1. Toca em **Testar no browser** para iniciar.\n2. Podes alterar os 25 minutos no início do script.`,
      providerLabel: 'Motor local (Código)',
      sources,
      previews,
      searchNote,
    };
  }

  // 7. Python, React/TS, JS ou HTML genérico
  if (/\bpython\b/i.test(lower)) {
    const py = buildPythonScript(lower);
    return {
      content: `Aqui tens um script Python limpo para **${py.title}**:\n\n\`\`\`python\n${py.code}\n\`\`\`\n\n**Passos para usar:**\n1. Toca em **Copiar** ou **Descarregar**.\n2. Executa com \`python3 space-memory-codigo.py\`.`,
      providerLabel: 'Motor local (Python)',
      sources,
      previews,
      searchNote,
    };
  }

  if (/\b(react|tsx|componente)\b/i.test(lower)) {
    return {
      content: `Aqui tens um componente React funcional com TypeScript e Tailwind:\n\n\`\`\`tsx\n${buildReactComponentCode()}\n\`\`\`\n\n**Passos seguintes:**\n1. Copia o componente para a tua pasta de componentes.\n2. Adapta os campos ao estado do teu projeto.`,
      providerLabel: 'Motor local (React)',
      sources,
      previews,
      searchNote,
    };
  }

  if (/(c[óo]digo|html|bot[ãa]o|contador|p[áa]gina|script|javascript|typescript|css|jogo|app|site)/i.test(lower)) {
    return {
      content: `Preparei uma página interativa em HTML e JavaScript pronta a testar:\n\n\`\`\`html\n<!doctype html>
<html lang="pt-PT">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body { font-family: system-ui, sans-serif; background: #050706; color: #f4f4f5; display: grid; place-items: center; min-height: 100vh; margin: 0; }
    .card { background: #0c110f; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 24px; text-align: center; width: 290px; }
    button { background: #10b981; color: #052e16; border: 0; border-radius: 10px; padding: 10px 18px; font-weight: 700; cursor: pointer; margin-top: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <h3>Space Memory Mini</h3>
    <p id="count">Toques: 0</p>
    <button onclick="inc()">Somar +1</button>
  </div>
  <script>
    let n = 0;
    function inc() { n++; document.getElementById('count').textContent = 'Toques: ' + n; }
  </script>
</body>
</html>\n\`\`\`\n\n**Passos seguintes:**\n1. Toca em **Testar no browser** para executar o código de imediato.\n2. Se quiseres outro tipo específico (ex.: calculadora, tarefas, Python, snake ou shooter), pede pelo nome.`,
      providerLabel: 'Motor local (Código)',
      sources,
      previews,
      searchNote,
    };
  }

  // 8. Memória / identidade
  if (/(quem [ée]s|mem[óo]ria|regras|li[çc][õo]es|lembras|aprendeste)/i.test(lower)) {
    const activeCount = rules.filter((r) => r.active).length;
    const recentRules = rules
      .filter((r) => r.active)
      .slice(0, 4)
      .map((r) => `- ${r.text}`)
      .join('\n');
    const styleLine =
      memoryProfile && memoryProfile.workStyle.length > 0
        ? `- Estilo de trabalho: ${memoryProfile.workStyle.join(', ')}\n`
        : '';
    const stackLine =
      memoryProfile && memoryProfile.preferredStack.length > 0
        ? `- Ferramentas habituais: ${memoryProfile.preferredStack.join(', ')}\n`
        : '';
    const projLine = activeProject?.memorySummary
      ? `- Projeto atual (${activeProject.name}): ${activeProject.memorySummary}\n`
      : '';

    return {
      content: `Olá, ${userName}. Sou a **Space Memory**, a tua assistente pessoal com memória persistente neste aparelho.\n\n**O que já guardo na memória:**\n- ${activeCount} regras ativas · ${lessons.length} lições · ${memoryProfile?.facts.length ?? 0} factos\n${styleLine}${stackLine}${projLine}${
        recentRules ? `\n**Regras atuais:**\n${recentRules}` : ''
      }\n\nPodes ver ou editar tudo em **Definições → Memória da IA**, ou pedir-me no chat: *«Monta agora um projeto com o nome …»*.`,
      providerLabel: 'Motor local instantâneo',
      sources,
      previews,
      searchNote,
    };
  }

  // 9. Fontes Web
  if (sources.length > 0) {
    const resumo = sources
      .map(
        (s, i) =>
          `**${i + 1}. ${s.title}** (${s.origin || 'Web'})\n${s.snippet}\nFonte: ${s.url}`
      )
      .join('\n\n');
    return {
      content: `Encontrei estas referências na internet para o teu pedido:\n\n${resumo}`,
      providerLabel: 'Pesquisa Web',
      sources,
      previews,
      searchNote,
    };
  }

  // 10. Resposta contextual com memória recente
  const ruleNotice =
    /^(quero que|sempre|nunca|prefiro|evita)/i.test(cleanPrompt)
      ? '\n\nRegistei a tua preferência na memória persistente para as próximas respostas.'
      : '';

  const prevUserTopic = [...history]
    .reverse()
    .find((m) => m.role === 'user' && m.content.trim() !== cleanPrompt)?.content;

  const contextHint = prevUserTopic
    ? `\n\n*Contexto recente:* «${prevUserTopic.slice(0, 90)}${prevUserTopic.length > 90 ? '…' : ''}»`
    : '';

  const reasonNote =
    failureReasons.length > 0
      ? `\n\n*Fallback local rápido:* ${failureReasons.slice(0, 2).join(' · ')}.`
      : '';

  return {
    content: `Recebi o teu pedido: «${cleanPrompt}».${ruleNotice}${contextHint}${reasonNote}${
      searchNote ? `\n\n**Pesquisa Web:** ${searchNote}` : ''
    }`,
    providerLabel: 'Motor local instantâneo',
    sources,
    previews,
    searchNote,
  };
}
