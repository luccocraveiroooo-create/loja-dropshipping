'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  BackgroundMedia,
  LogoSettings,
  StudioPreferences,
  getAllBackgrounds,
  addBackground,
  deleteBackground,
  saveLogoSettings,
  getLogoSettings,
  savePreferences,
  getPreferences
} from '@/lib/studioStorage';
import {
  SubtitleBlock,
  parseScriptToSubtitles,
  drawStudioFrame
} from '@/lib/studioRenderer';

// Pre-packaged high quality dark backgrounds (Unsplash public copyright-free)
const DEFAULT_PRESET_BACKGROUNDS = [
  {
    name: 'Câmara Escura / Silêncio',
    url: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1080&auto=format&fit=crop'
  },
  {
    name: 'Névoa e Mistério',
    url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?q=80&w=1080&auto=format&fit=crop'
  },
  {
    name: 'Espaço & Galáxia',
    url: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?q=80&w=1080&auto=format&fit=crop'
  }
];

const DEFAULT_SCRIPT = `Aposto que você não sabia que o lugar mais silencioso da Terra pode te levar à loucura em menos de uma hora. 
Esse lugar existe e fica na sede da Microsoft, nos Estados Unidos. 
É uma câmara tão silenciosa que o nível de ruído é de quase menos 20 decibéis!
Lá dentro, você começa a ouvir o barulho do seu próprio coração batendo bem alto, o sangue correndo pelas veias e até o som dos ossos se movendo.
Sem nenhum som de fundo para se orientar, as pessoas perdem o equilíbrio e começam a ter alucinações.
O recorde que alguém conseguiu ficar ali dentro foi de apenas 45 minutos.
Você aguentaria ficar meia hora nessa sala sozinho? 
Comenta aí e segue o perfil para mais mistérios!`;

export default function TikTokAutoVideoStudio() {
  // State: Background Media Library
  const [backgrounds, setBackgrounds] = useState<BackgroundMedia[]>([]);
  const [selectedBgId, setSelectedBgId] = useState<string>('random');
  const [isUploadingBg, setIsUploadingBg] = useState(false);

  // State: Logo & Branding
  const [logoSettings, setLogoSettingsState] = useState<LogoSettings>({
    dataUrl: '',
    position: 'top-center',
    size: 20,
    opacity: 0.95
  });

  // State: Preferences
  const [prefs, setPrefs] = useState<StudioPreferences>({
    voiceSpeed: 1.05,
    voicePitch: 1.0,
    subtitleSize: 68,
    subtitleHighlightColor: '#FFE500'
  });

  // State: Script & Creation
  const [script, setScript] = useState<string>(DEFAULT_SCRIPT);
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [audioFileName, setAudioFileName] = useState<string>('');
  const [audioDuration, setAudioDuration] = useState<number>(46.7);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>('');

  // State: Rendering & Playback
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);

  // Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const activeBgImgRef = useRef<HTMLImageElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const subtitlesRef = useRef<SubtitleBlock[]>([]);

  // 1. Initialize from IndexedDB
  useEffect(() => {
    async function loadSavedData() {
      try {
        const savedBgs = await getAllBackgrounds();
        if (savedBgs.length === 0) {
          // Preload default presets
          for (const p of DEFAULT_PRESET_BACKGROUNDS) {
            await addBackground(p.name, p.url, 'image');
          }
          const loaded = await getAllBackgrounds();
          setBackgrounds(loaded);
        } else {
          setBackgrounds(savedBgs);
        }

        const savedLogo = await getLogoSettings();
        if (savedLogo) setLogoSettingsState(savedLogo);

        const savedPrefs = await getPreferences();
        if (savedPrefs) setPrefs(savedPrefs);
      } catch (err) {
        console.error('Error loading IndexedDB data:', err);
      }
    }

    loadSavedData();

    // Load browser speech voices
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const updateVoices = () => {
        const list = window.speechSynthesis.getVoices();
        const ptVoices = list.filter(v => v.lang.startsWith('pt') || v.lang.startsWith('PT'));
        setVoices(ptVoices.length > 0 ? ptVoices : list);
        if (ptVoices.length > 0 && !selectedVoice) {
          setSelectedVoice(ptVoices[0].voiceURI);
        }
      };
      updateVoices();
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
  }, []);

  // Update parsed subtitles whenever script or duration changes
  useEffect(() => {
    subtitlesRef.current = parseScriptToSubtitles(script, audioDuration);
  }, [script, audioDuration]);

  // Load active background image element
  useEffect(() => {
    let chosenBg: BackgroundMedia | undefined;
    if (selectedBgId === 'random' && backgrounds.length > 0) {
      chosenBg = backgrounds[Math.floor(Math.random() * backgrounds.length)];
    } else {
      chosenBg = backgrounds.find(b => b.id === selectedBgId) || backgrounds[0];
    }

    if (chosenBg) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = chosenBg.dataUrl;
      img.onload = () => {
        activeBgImgRef.current = img;
        renderCanvasFrame(currentTime);
      };
    }
  }, [selectedBgId, backgrounds]);

  // Load logo image element
  useEffect(() => {
    if (logoSettings.dataUrl) {
      const img = new Image();
      img.src = logoSettings.dataUrl;
      img.onload = () => {
        logoImgRef.current = img;
        renderCanvasFrame(currentTime);
      };
    } else {
      logoImgRef.current = null;
      renderCanvasFrame(currentTime);
    }
  }, [logoSettings]);

  // Render frame helper
  const renderCanvasFrame = (time: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawStudioFrame(
      ctx,
      canvas.width,
      canvas.height,
      time,
      audioDuration,
      activeBgImgRef.current,
      logoImgRef.current,
      logoSettings.dataUrl ? logoSettings : null,
      subtitlesRef.current,
      prefs.subtitleHighlightColor
    );
  };

  // Playback Loop for Preview
  useEffect(() => {
    if (isPlaying) {
      const startTime = performance.now() - currentTime * 1000;

      const loop = () => {
        const now = (performance.now() - startTime) / 1000;
        if (now >= audioDuration) {
          setCurrentTime(0);
          setIsPlaying(false);
          if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current.currentTime = 0;
          }
          renderCanvasFrame(0);
          return;
        }

        setCurrentTime(now);
        renderCanvasFrame(now);
        animationFrameRef.current = requestAnimationFrame(loop);
      };

      animationFrameRef.current = requestAnimationFrame(loop);

      if (audioRef.current && audioUrl) {
        audioRef.current.play().catch(e => console.log('Audio autoplay blocked:', e));
      }
    } else {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
    }

    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [isPlaying, audioDuration, audioUrl]);

  // Handle Background Uploads
  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    setIsUploadingBg(true);
    try {
      const files = Array.from(e.target.files);
      for (const file of files) {
        const reader = new FileReader();
        await new Promise<void>((resolve) => {
          reader.onload = async () => {
            if (typeof reader.result === 'string') {
              const added = await addBackground(file.name, reader.result, 'image');
              setBackgrounds(prev => [...prev, added]);
            }
            resolve();
          };
          reader.readAsDataURL(file);
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsUploadingBg(false);
    }
  };

  const handleDeleteBg = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteBackground(id);
    setBackgrounds(prev => prev.filter(b => b.id !== id));
  };

  // Handle Logo Upload
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const newLogo: LogoSettings = {
          ...logoSettings,
          dataUrl: reader.result
        };
        setLogoSettingsState(newLogo);
        await saveLogoSettings(newLogo);
      }
    };
    reader.readAsDataURL(file);
  };

  const updateLogoSetting = async (key: keyof LogoSettings, val: any) => {
    const updated = { ...logoSettings, [key]: val };
    setLogoSettingsState(updated);
    await saveLogoSettings(updated);
  };

  // Handle Audio Upload (.mp3 / .wav)
  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAudioFileName(file.name);
    const url = URL.createObjectURL(file);
    setAudioUrl(url);

    // Read audio duration
    const tempAudio = new Audio(url);
    tempAudio.onloadedmetadata = () => {
      if (tempAudio.duration && !isNaN(tempAudio.duration)) {
        setAudioDuration(tempAudio.duration);
        subtitlesRef.current = parseScriptToSubtitles(script, tempAudio.duration);
      }
    };
  };

  // Fallback: Estimate duration if no audio uploaded (average speaking speed ~140 wpm)
  const handleEstimateSpeaking = () => {
    const wordCount = script.trim().split(/\s+/).length;
    const estimatedSeconds = Math.max(5, (wordCount / (140 * prefs.voiceSpeed)) * 60);
    setAudioDuration(parseFloat(estimatedSeconds.toFixed(1)));
    subtitlesRef.current = parseScriptToSubtitles(script, estimatedSeconds);
  };

  // Render & Export Video (HTML5 Canvas + MediaRecorder API)
  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    setIsExporting(true);
    setExportProgress(0);
    setExportedVideoUrl(null);

    // Stop live preview if playing
    setIsPlaying(false);

    try {
      // Setup MediaStream from Canvas
      const canvasStream = canvas.captureStream(30); // 30 FPS
      const combinedTracks = [...canvasStream.getVideoTracks()];

      // If audio file exists, route audio track to stream
      let audioContext: AudioContext | null = null;
      let audioSourceNode: AudioBufferSourceNode | null = null;

      if (audioUrl) {
        audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
        const response = await fetch(audioUrl);
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

        const dest = audioContext.createMediaStreamDestination();
        audioSourceNode = audioContext.createBufferSource();
        audioSourceNode.buffer = audioBuffer;
        audioSourceNode.connect(dest);

        const audioTrack = dest.stream.getAudioTracks()[0];
        if (audioTrack) combinedTracks.push(audioTrack);
      }

      const combinedStream = new MediaStream(combinedTracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';

      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 8000000 // 8 Mbps high quality
      });

      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        const videoBlob = new Blob(chunks, { type: 'video/webm' });
        const videoDownloadUrl = URL.createObjectURL(videoBlob);
        setExportedVideoUrl(videoDownloadUrl);
        setIsExporting(false);
      };

      // Start recording
      recorder.start();
      if (audioSourceNode) audioSourceNode.start(0);

      // Render all frames sequentially at 30 fps
      const fps = 30;
      const totalFrames = Math.ceil(audioDuration * fps);

      for (let f = 0; f < totalFrames; f++) {
        const t = f / fps;
        renderCanvasFrame(t);
        setExportProgress(Math.round((f / totalFrames) * 100));
        // Small tick to let MediaRecorder encode
        await new Promise(r => setTimeout(r, 1000 / fps));
      }

      recorder.stop();
      if (audioContext) audioContext.close();
    } catch (err) {
      console.error('Export error:', err);
      alert('Erro na renderização. Tente novamente.');
      setIsExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100 flex flex-col font-sans">
      {/* Top Header */}
      <header className="border-b border-slate-800/80 bg-[#0c1017]/90 backdrop-blur px-6 py-4 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#fe2c55] to-[#25f4ee] flex items-center justify-center shadow-lg shadow-[#fe2c55]/20 font-black text-xl text-black">
            ▶
          </div>
          <div>
            <h1 className="font-extrabold text-xl tracking-tight text-white flex items-center gap-2">
              TikTok Auto-Video Studio
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#fe2c55]/20 text-[#fe2c55] border border-[#fe2c55]/30">
                PRO 9:16
              </span>
            </h1>
            <p className="text-xs text-slate-400">Geração automatizada de vídeos verticais a partir de roteiro</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-xs bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-lg text-slate-400 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Storage Local Ativo (IndexedDB)
          </div>
        </div>
      </header>

      {/* Main Studio Body: 2 Split Panels */}
      <main className="flex-1 max-w-[1700px] w-full mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* =========================================
            LEFT PANEL (col 12 to 5): Mídias Pré-Salvas & Configurações
        ========================================= */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          
          {/* Card 1: Biblioteca de Imagens de Fundo */}
          <div className="bg-[#0f141f] border border-slate-800/90 rounded-2xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-bold text-base text-white flex items-center gap-2">
                  <span>🖼️</span> Banco de Mídias de Fundo
                </h2>
                <p className="text-xs text-slate-400">Ficam salvas no seu navegador. O estúdio aplica efeito Ken Burns e overlay.</p>
              </div>

              <label className="cursor-pointer bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center gap-1.5 border border-slate-700">
                <span>➕ Upload</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleUploadBg}
                  className="hidden"
                />
              </label>
            </div>

            {/* Grid de Imagens */}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-56 overflow-y-auto pr-1">
              {/* Option: Aleatório */}
              <div
                onClick={() => setSelectedBgId('random')}
                className={`relative aspect-[9/16] rounded-xl border-2 flex flex-col items-center justify-center p-2 cursor-pointer transition ${
                  selectedBgId === 'random'
                    ? 'border-[#25f4ee] bg-[#25f4ee]/10 text-white shadow-lg shadow-[#25f4ee]/20'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700'
                }`}
              >
                <span className="text-2xl mb-1">🎲</span>
                <span className="text-[10px] font-bold text-center leading-tight">Alternar Aleatório</span>
              </div>

              {backgrounds.map((bg) => (
                <div
                  key={bg.id}
                  onClick={() => setSelectedBgId(bg.id)}
                  className={`group relative aspect-[9/16] rounded-xl border-2 overflow-hidden cursor-pointer transition ${
                    selectedBgId === bg.id
                      ? 'border-[#fe2c55] shadow-lg shadow-[#fe2c55]/20 ring-2 ring-[#fe2c55]/50'
                      : 'border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <img src={bg.dataUrl} alt={bg.name} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-end p-1 justify-between">
                    <span className="text-[9px] text-white truncate max-w-[50px]">{bg.name}</span>
                    <button
                      onClick={(e) => handleDeleteBg(bg.id, e)}
                      className="bg-red-500/80 hover:bg-red-600 text-white w-5 h-5 rounded-full flex items-center justify-center text-xs"
                      title="Excluir"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {isUploadingBg && <p className="text-xs text-amber-400 mt-2">Processando imagens...</p>}
          </div>

          {/* Card 2: Logo Fixa (Marca d'Água) */}
          <div className="bg-[#0f141f] border border-slate-800/90 rounded-2xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-bold text-base text-white flex items-center gap-2">
                  <span>✨</span> Logo Fixa (Marca d'Água)
                </h2>
                <p className="text-xs text-slate-400">Salva e aplicada automaticamente em todos os vídeos gerados.</p>
              </div>

              <label className="cursor-pointer bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center gap-1.5 border border-slate-700">
                <span>{logoSettings.dataUrl ? 'Trocar Logo' : 'Subir PNG'}</span>
                <input
                  type="file"
                  accept="image/png,image/webp,image/svg+xml"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
            </div>

            {logoSettings.dataUrl ? (
              <div className="space-y-3 pt-2 border-t border-slate-800/60">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-xl bg-slate-900 border border-slate-800 p-2 flex items-center justify-center relative">
                    <img src={logoSettings.dataUrl} alt="Logo" className="max-w-full max-h-full object-contain" />
                  </div>
                  <button
                    onClick={() => updateLogoSetting('dataUrl', '')}
                    className="text-xs text-red-400 hover:underline"
                  >
                    Remover logo
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1">Posição na Tela:</label>
                    <select
                      value={logoSettings.position}
                      onChange={(e) => updateLogoSetting('position', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200"
                    >
                      <option value="top-center">Topo Centro</option>
                      <option value="top-right">Topo Direito</option>
                      <option value="top-left">Topo Esquerdo</option>
                      <option value="bottom-center">Rodapé Centro</option>
                      <option value="bottom-right">Rodapé Direito</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Tamanho ({logoSettings.size}%):</label>
                    <input
                      type="range"
                      min={10}
                      max={35}
                      value={logoSettings.size}
                      onChange={(e) => updateLogoSetting('size', Number(e.target.value))}
                      className="w-full accent-[#fe2c55]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="border border-dashed border-slate-800 rounded-xl p-4 text-center text-xs text-slate-500">
                Nenhuma logo cadastrada. Suba um PNG transparente para proteger seus vídeos.
              </div>
            )}
          </div>

          {/* Card 3: Configurações de Voz & Legenda */}
          <div className="bg-[#0f141f] border border-slate-800/90 rounded-2xl p-5 shadow-xl">
            <h2 className="font-bold text-base text-white mb-3 flex items-center gap-2">
              <span>🎛️</span> Voz de IA & Estilo de Legenda
            </h2>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Cor de Destaque das Legendas (Palavra Ativa):</label>
                <div className="flex gap-2">
                  {[
                    { name: 'Amarelo TikTok', color: '#FFE500' },
                    { name: 'Ciano Neon', color: '#00F0FF' },
                    { name: 'Verde Elétrico', color: '#25F4EE' },
                    { name: 'Rosa Vibrante', color: '#FE2C55' }
                  ].map(c => (
                    <button
                      key={c.color}
                      onClick={async () => {
                        const updated = { ...prefs, subtitleHighlightColor: c.color };
                        setPrefs(updated);
                        await savePreferences(updated);
                        renderCanvasFrame(currentTime);
                      }}
                      className={`flex-1 py-1.5 px-2 rounded-lg border font-bold text-[11px] flex items-center justify-center gap-1.5 ${
                        prefs.subtitleHighlightColor === c.color
                          ? 'border-white text-black shadow-lg'
                          : 'border-slate-800 text-slate-300'
                      }`}
                      style={{ backgroundColor: prefs.subtitleHighlightColor === c.color ? c.color : '#161d2b' }}
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }}></span>
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Velocidade da Narração ({prefs.voiceSpeed}x):</label>
                  <input
                    type="range"
                    min={0.9}
                    max={1.3}
                    step={0.05}
                    value={prefs.voiceSpeed}
                    onChange={async (e) => {
                      const updated = { ...prefs, voiceSpeed: Number(e.target.value) };
                      setPrefs(updated);
                      await savePreferences(updated);
                      handleEstimateSpeaking();
                    }}
                    className="w-full accent-[#25f4ee]"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Duração Total ({audioDuration.toFixed(1)}s):</label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    step={0.5}
                    value={audioDuration}
                    onChange={(e) => setAudioDuration(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-slate-200"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* =========================================
            RIGHT PANEL (col 12 to 7): Criação, Roteiro, Preview 9:16 & Download
        ========================================= */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          
          {/* Card: Roteiro & Upload do Áudio */}
          <div className="bg-[#0f141f] border border-slate-800/90 rounded-2xl p-5 shadow-xl flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-lg text-white flex items-center gap-2">
                  <span>📝</span> Roteiro do Vídeo
                </h2>
                <p className="text-xs text-slate-400">Cole o texto que será narrado e transformado nas legendas sincronizadas.</p>
              </div>

              <button
                onClick={() => setScript(DEFAULT_SCRIPT)}
                className="text-xs text-[#25f4ee] hover:underline"
              >
                Roteiro de Exemplo
              </button>
            </div>

            <textarea
              rows={5}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Cole aqui o seu roteiro completo..."
              className="w-full bg-[#080b12] border border-slate-800 rounded-xl p-3.5 text-sm text-slate-100 focus:outline-none focus:border-[#fe2c55] transition resize-y font-mono leading-relaxed"
            />

            {/* Audio Section: Upload Audio or Recalculate */}
            <div className="bg-[#141a29] border border-slate-800/80 rounded-xl p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-2xl">🎙️</span>
                <div>
                  <h4 className="text-xs font-bold text-white">
                    {audioFileName ? `Áudio carregado: ${audioFileName}` : 'Áudio da Narração (MP3 / WAV)'}
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    {audioFileName
                      ? `Sincronia automática ativada (${audioDuration.toFixed(1)} segundos cravados)`
                      : 'Carregue a voz gerada no TTSMaker ou use a estimativa automática'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label className="cursor-pointer bg-[#fe2c55] hover:bg-[#e0264b] text-white text-xs font-bold px-3.5 py-2 rounded-xl transition shadow-lg shadow-[#fe2c55]/20 flex items-center gap-1.5">
                  <span>Subir Áudio</span>
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={handleAudioUpload}
                    className="hidden"
                  />
                </label>
                
                <button
                  onClick={handleEstimateSpeaking}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs px-3 py-2 rounded-xl transition border border-slate-700"
                  title="Calcular duração estimada com base no tamanho do texto"
                >
                  Recalcular Tempo
                </button>
              </div>
            </div>

            {/* Hidden Audio element for preview playback */}
            {audioUrl && <audio ref={audioRef} src={audioUrl} />}
          </div>

          {/* Card: Preview Vertical 9:16 & Botão Gigante de Exportação */}
          <div className="bg-[#0f141f] border border-slate-800/90 rounded-2xl p-6 shadow-xl flex flex-col items-center">
            
            <div className="w-full flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <span>📱</span> Preview Vertical 9:16 (1080 × 1920px)
              </h3>

              <div className="text-xs text-slate-400 font-mono">
                {currentTime.toFixed(1)}s / {audioDuration.toFixed(1)}s
              </div>
            </div>

            {/* 9:16 Phone Mockup Container */}
            <div className="relative w-[280px] sm:w-[320px] aspect-[9/16] bg-black rounded-3xl overflow-hidden shadow-2xl border-4 border-slate-800 flex items-center justify-center">
              
              {/* Internal HTML5 Canvas (1080x1920 real internal resolution) */}
              <canvas
                ref={canvasRef}
                width={1080}
                height={1920}
                className="w-full h-full object-cover"
              />

              {/* Play / Pause Overlay Button */}
              {!isPlaying && !isExporting && (
                <button
                  onClick={() => setIsPlaying(true)}
                  className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/60 hover:bg-[#fe2c55] text-white flex items-center justify-center backdrop-blur-sm transition shadow-2xl text-2xl border border-white/20"
                >
                  ▶
                </button>
              )}
            </div>

            {/* Controls Bar */}
            <div className="w-full max-w-md mt-6 flex flex-col gap-3">
              
              <div className="flex gap-3">
                <button
                  onClick={() => setIsPlaying(!isPlaying)}
                  disabled={isExporting}
                  className="flex-1 bg-slate-800 hover:bg-slate-700 text-white font-bold py-3 px-4 rounded-xl transition text-sm flex items-center justify-center gap-2 border border-slate-700 disabled:opacity-50"
                >
                  {isPlaying ? '⏸️ Pausar Preview' : '▶️ Assistir Preview'}
                </button>

                <button
                  onClick={handleExportVideo}
                  disabled={isExporting}
                  className="flex-[2] bg-gradient-to-r from-[#fe2c55] via-[#ff4d6d] to-[#25f4ee] hover:opacity-95 text-white font-black py-3 px-6 rounded-xl transition text-sm shadow-xl shadow-[#fe2c55]/25 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isExporting ? `⚡ Renderizando (${exportProgress}%)...` : '⚡ Gerar e Baixar Vídeo'}
                </button>
              </div>

              {/* Progress Bar during Export */}
              {isExporting && (
                <div className="w-full bg-slate-900 rounded-full h-3 overflow-hidden border border-slate-800 mt-2">
                  <div
                    className="bg-gradient-to-r from-[#fe2c55] to-[#25f4ee] h-full transition-all duration-200"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              )}

              {/* Download Ready Link */}
              {exportedVideoUrl && (
                <div className="mt-4 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center flex flex-col items-center gap-2">
                  <span className="text-emerald-400 font-bold text-sm">🎉 Seu vídeo está 100% pronto!</span>
                  <a
                    href={exportedVideoUrl}
                    download={`tiktok-studio-video-${Date.now()}.webm`}
                    className="w-full bg-emerald-500 hover:bg-emerald-600 text-black font-extrabold py-2.5 px-4 rounded-xl transition text-sm shadow-lg shadow-emerald-500/20"
                  >
                    ⬇️ Baixar Vídeo Agora (Pronto para o TikTok)
                  </a>
                </div>
              )}
            </div>

          </div>

        </div>

      </main>
    </div>
  );
}
