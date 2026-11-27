// TikTok Auto-Video Studio - Canvas & Audio Renderer Engine

import { LogoSettings } from './studioStorage';

export interface SubtitleWord {
  word: string;
  start: number;
  end: number;
}

export interface SubtitleBlock {
  words: SubtitleWord[];
  text: string;
  start: number;
  end: number;
}

// Splits script text into TikTok style short rhythmic blocks (2 to 4 words)
export function parseScriptToSubtitles(script: string, totalDuration: number): SubtitleBlock[] {
  const cleanScript = script
    .replace(/\[.*?\]/g, '') // remove script tags like [GANCHO]
    .replace(/\s+/g, ' ')
    .trim();

  const rawWords = cleanScript.split(' ').filter(w => w.length > 0);
  if (rawWords.length === 0) return [];

  // Group into chunks of 2-3 words (classic TikTok punchy style)
  const chunks: string[][] = [];
  let i = 0;
  while (i < rawWords.length) {
    const remaining = rawWords.length - i;
    let take = 3;
    if (remaining === 4) take = 2; // balance 2 + 2
    else if (remaining === 1 && chunks.length > 0) {
      chunks[chunks.length - 1].push(rawWords[i]);
      break;
    }
    chunks.push(rawWords.slice(i, i + take));
    i += take;
  }

  // Calculate weighted duration based on character count
  const chunkLengths = chunks.map(c => c.join(' ').length);
  const totalChars = chunkLengths.reduce((a, b) => a + b, 0);

  let currentTime = 0;
  const blocks: SubtitleBlock[] = [];

  chunks.forEach((chunkWords, idx) => {
    const chars = chunkLengths[idx];
    const blockDuration = (chars / totalChars) * totalDuration;
    const blockStart = currentTime;
    const blockEnd = currentTime + blockDuration;
    currentTime = blockEnd;

    // Distribute time per word inside chunk
    const totalWordChars = chunkWords.reduce((acc, w) => acc + w.length, 0);
    let wordTime = blockStart;
    const wordsWithTime: SubtitleWord[] = chunkWords.map(w => {
      const wDur = (w.length / totalWordChars) * blockDuration;
      const wStart = wordTime;
      const wEnd = wordTime + wDur;
      wordTime = wEnd;
      return { word: w.toUpperCase(), start: wStart, end: wEnd };
    });

    blocks.push({
      words: wordsWithTime,
      text: chunkWords.join(' ').toUpperCase(),
      start: blockStart,
      end: blockEnd
    });
  });

  return blocks;
}

// Draw a single frame on 1080x1920 canvas
export function drawStudioFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  totalDuration: number,
  bgImage: HTMLImageElement | null,
  logoImg: HTMLImageElement | null,
  logoSettings: LogoSettings | null,
  subtitles: SubtitleBlock[],
  highlightColor: string = '#FFE500'
) {
  const progress = totalDuration > 0 ? Math.min(time / totalDuration, 1) : 0;

  // 1. Clear background
  ctx.fillStyle = '#0a0b10';
  ctx.fillRect(0, 0, width, height);

  // 2. Draw Background Media with Smooth Ken Burns (Zoom 1.0 -> 1.15)
  if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    const scale = 1.0 + 0.15 * progress;
    const panX = Math.sin(progress * Math.PI) * 40;
    const panY = Math.cos(progress * Math.PI) * 20;

    // Cover calculation
    const imgRatio = bgImage.naturalWidth / bgImage.naturalHeight;
    const canvasRatio = width / height;
    let renderW = width;
    let renderH = height;

    if (imgRatio > canvasRatio) {
      renderH = height * scale;
      renderW = renderH * imgRatio;
    } else {
      renderW = width * scale;
      renderH = renderW / imgRatio;
    }

    const drawX = (width - renderW) / 2 + panX;
    const drawY = (height - renderH) / 2 + panY;

    ctx.save();
    ctx.drawImage(bgImage, drawX, drawY, renderW, renderH);
    ctx.restore();
  }

  // 3. Dark Cinematic Vignette & Overlay (ensures maximum subtitle readability)
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, 'rgba(8, 10, 16, 0.65)');
  gradient.addColorStop(0.35, 'rgba(8, 10, 16, 0.40)');
  gradient.addColorStop(0.70, 'rgba(8, 10, 16, 0.60)');
  gradient.addColorStop(1, 'rgba(6, 8, 14, 0.85)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // 4. Draw Logo (if configured)
  if (logoImg && logoImg.complete && logoSettings) {
    ctx.save();
    ctx.globalAlpha = logoSettings.opacity || 0.9;
    
    const targetW = width * ((logoSettings.size || 20) / 100);
    const aspect = logoImg.naturalWidth / logoImg.naturalHeight;
    const targetH = targetW / aspect;

    let lx = (width - targetW) / 2;
    let ly = 120;

    switch (logoSettings.position) {
      case 'top-left':
        lx = 60;
        ly = 120;
        break;
      case 'top-right':
        lx = width - targetW - 60;
        ly = 120;
        break;
      case 'top-center':
        lx = (width - targetW) / 2;
        ly = 120;
        break;
      case 'bottom-left':
        lx = 60;
        ly = height - targetH - 120;
        break;
      case 'bottom-right':
        lx = width - targetW - 60;
        ly = height - targetH - 120;
        break;
      case 'bottom-center':
        lx = (width - targetW) / 2;
        ly = height - targetH - 120;
        break;
    }

    ctx.drawImage(logoImg, lx, ly, targetW, targetH);
    ctx.restore();
  }

  // 5. Active Subtitle Block (TikTok Style with Word-by-Word Highlight)
  const activeBlock = subtitles.find(b => time >= b.start && time < b.end);

  if (activeBlock) {
    const centerY = height * 0.62; // Center-lower third
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 76px "Impact", "Montserrat", "Arial Black", sans-serif';

    // Measure total width of chunk to layout words inline
    const spaceWidth = ctx.measureText(' ').width;
    const wordWidths = activeBlock.words.map(w => ctx.measureText(w.word).width);
    const totalBlockWidth = wordWidths.reduce((a, b) => a + b, 0) + (activeBlock.words.length - 1) * spaceWidth;

    let startX = (width - totalBlockWidth) / 2;

    activeBlock.words.forEach((wObj, idx) => {
      const wWidth = wordWidths[idx];
      const posX = startX + wWidth / 2;
      const isWordActive = time >= wObj.start && time <= wObj.end;

      // Draw thick outline
      ctx.lineWidth = 18;
      ctx.lineJoin = 'miter';
      ctx.miterLimit = 2;
      ctx.strokeStyle = '#000000';
      ctx.strokeText(wObj.word, posX, centerY);

      // Shadow glow for extra depth
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = 12;

      // Fill color
      ctx.fillStyle = isWordActive ? highlightColor : '#FFFFFF';
      ctx.fillText(wObj.word, posX, centerY);

      startX += wWidth + spaceWidth;
    });

    ctx.restore();
  }

  // 6. Bottom Progress Retention Bar
  ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.fillRect(0, height - 16, width, 16);

  ctx.fillStyle = '#FE2C55'; // TikTok signature pink/red
  ctx.fillRect(0, height - 16, width * progress, 16);
}
