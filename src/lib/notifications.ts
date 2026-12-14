import { Order, ZOM_LOGO_URL } from '../types';

export function playNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(660, now);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain1.gain.setValueAtTime(0.14, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.36);
  } catch {
    // Audio playback blocked before user gesture
  }
}

export async function requestOutsideNotifications(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function showOutsideAppNotification(title: string, body: string, tag?: string) {
  playNotificationChime();
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: tag || `zom_${Date.now()}`,
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: tag || `zom_${Date.now()}`,
    });
  } catch {
    // Notification blocked by environment
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawTopRightZomWatermark(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement,
  canvasWidth: number,
  canvasHeight: number
) {
  const size = Math.max(36, Math.min(84, Math.round(Math.min(canvasWidth, canvasHeight) * 0.11)));
  const pad = Math.max(12, Math.round(size * 0.3));
  const x = canvasWidth - size - pad;
  const y = pad;

  ctx.save();
  ctx.globalAlpha = 0.52;
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(logo, x, y, size, size);
  ctx.restore();
}

export async function downloadImageWithZomWatermark(imageUrl: string, filenameBase: string) {
  const safeName = filenameBase.replace(/[^a-zA-Z0-9_-]/g, '_') || 'ZOM';
  try {
    const [photo, logo] = await Promise.all([loadImage(imageUrl), loadImage(ZOM_LOGO_URL)]);
    const canvas = document.createElement('canvas');
    const w = photo.naturalWidth || 960;
    const h = photo.naturalHeight || 720;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(photo, 0, 0, w, h);
    drawTopRightZomWatermark(ctx, logo, w, h);

    const link = document.createElement('a');
    link.download = `${safeName}_ZOM.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  } catch {
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = `${safeName}_ZOM`;
    link.click();
  }
}

export async function downloadVideoWithZomWatermark(
  videoUrl: string,
  filenameBase: string,
  onProgress?: (percent: number) => void
) {
  const safeName = filenameBase.replace(/[^a-zA-Z0-9_-]/g, '_') || 'ZOM_Video';
  const fallbackDirectDownload = () => {
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `${safeName}_ZOM.mp4`;
    a.click();
  };

  if (
    typeof window === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    typeof HTMLCanvasElement === 'undefined' ||
    !HTMLCanvasElement.prototype.captureStream
  ) {
    fallbackDirectDownload();
    return;
  }

  let videoEl: HTMLVideoElement | null = null;
  try {
    const logo = await loadImage(ZOM_LOGO_URL);
    videoEl = document.createElement('video');
    videoEl.crossOrigin = 'anonymous';
    videoEl.src = videoUrl;
    videoEl.playsInline = true;
    videoEl.preload = 'auto';
    videoEl.muted = true;
    videoEl.style.position = 'fixed';
    videoEl.style.left = '-9999px';
    videoEl.style.width = '2px';
    videoEl.style.height = '2px';
    document.body.appendChild(videoEl);

    await new Promise<void>((resolve, reject) => {
      if (!videoEl) return reject(new Error('No video element'));
      const onLoaded = () => resolve();
      const onErr = () => reject(new Error('Video load failed'));
      videoEl.addEventListener('loadedmetadata', onLoaded, { once: true });
      videoEl.addEventListener('error', onErr, { once: true });
    });

    const duration = videoEl.duration;
    // If very long video (> 45s) or invalid duration, fall back promptly to direct download
    if (!Number.isFinite(duration) || duration <= 0 || duration > 45) {
      videoEl.remove();
      fallbackDirectDownload();
      return;
    }

    const srcW = videoEl.videoWidth || 720;
    const srcH = videoEl.videoHeight || 1280;
    const scale = Math.min(1, 1080 / Math.max(srcW, srcH));
    const w = Math.max(2, Math.round(srcW * scale));
    const h = Math.max(2, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      videoEl.remove();
      fallbackDirectDownload();
      return;
    }

    const canvasStream = canvas.captureStream(24);
    const vWithCapture = videoEl as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    const mediaStreamSrc = vWithCapture.captureStream?.() || vWithCapture.mozCaptureStream?.();
    if (mediaStreamSrc) {
      mediaStreamSrc.getAudioTracks().forEach((track) => {
        canvasStream.addTrack(track);
      });
    }

    const mimeCandidate = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';

    const recorder = mimeCandidate
      ? new MediaRecorder(canvasStream, { mimeType: mimeCandidate })
      : new MediaRecorder(canvasStream);

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
      };
      recorder.onerror = () => reject(new Error('Recorder error'));
    });

    let rafId = 0;
    const renderFrame = () => {
      if (!videoEl) return;
      ctx.drawImage(videoEl, 0, 0, w, h);
      drawTopRightZomWatermark(ctx, logo, w, h);
      if (onProgress && duration > 0) {
        onProgress(Math.min(99, Math.round((videoEl.currentTime / duration) * 100)));
      }
      if (!videoEl.ended && !videoEl.paused) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    recorder.start(250);
    await videoEl.play();
    renderFrame();

    await new Promise<void>((resolve) => {
      if (!videoEl) return resolve();
      videoEl.addEventListener('ended', () => resolve(), { once: true });
      setTimeout(resolve, Math.ceil(duration * 1000) + 1500);
    });

    cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    const recordedBlob = await donePromise;
    onProgress?.(100);
    const blobUrl = URL.createObjectURL(recordedBlob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `${safeName}_ZOM.webm`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 8000);
  } catch {
    fallbackDirectDownload();
  } finally {
    if (videoEl) {
      videoEl.pause();
      videoEl.remove();
    }
  }
}

export async function downloadReceiptWithZomLogo(order: Order) {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 980;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 760, 980);

  // Header band
  ctx.fillStyle = '#0A2540';
  ctx.fillRect(0, 0, 760, 150);

  try {
    const logo = await loadImage(ZOM_LOGO_URL);
    ctx.save();
    ctx.beginPath();
    ctx.arc(85, 75, 48, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logo, 37, 27, 96, 96);
    ctx.restore();
  } catch {
    // Ignore logo load error
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('ZANZIBAR ONLINE MARKET (ZOM)', 155, 68);
  ctx.fillStyle = '#93C5FD';
  ctx.font = '18px sans-serif';
  ctx.fillText(`RISITI RASMI YA MALIPO · ${order.receiptNumber}`, 155, 102);

  let y = 210;
  const drawRow = (label: string, val: string, bold = false) => {
    ctx.fillStyle = '#64748B';
    ctx.font = '18px sans-serif';
    ctx.fillText(label, 50, y);
    ctx.fillStyle = '#0F172A';
    ctx.font = bold ? 'bold 20px sans-serif' : '18px sans-serif';
    ctx.fillText(val, 290, y);
    y += 42;
  };

  drawRow('Tarehe:', new Date(order.updatedAt).toLocaleString('sw-TZ'));
  drawRow('Mteja:', `${order.customerName} (${order.customerPhone})`);
  drawRow('Mahali pa Mteja:', order.customerLocation);
  drawRow('Mfanyabiashara:', order.merchantName);
  drawRow('Lipa Namba:', `${order.lipaNumber}${order.lipaNetwork ? ` (${order.lipaNetwork})` : ''}`);
  drawRow('Simu ya Muuzaji:', order.merchantPhone);

  y += 12;
  ctx.strokeStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(50, y);
  ctx.lineTo(710, y);
  ctx.stroke();
  y += 42;

  drawRow('Bidhaa:', order.productName, true);
  drawRow('Kipimo / Size:', order.selectedSize);
  drawRow('Bei ya Moja:', `TZS ${order.unitPriceTzs.toLocaleString()}`);
  drawRow('Idadi:', `${order.quantity}`);
  drawRow('JUMLA YA MALIPO:', `TZS ${order.totalTzs.toLocaleString()}`, true);
  drawRow('Hali ya Malipo:', order.paymentStatus === 'paid_confirmed' ? 'YAMETHIBITISHWA' : 'INASUBIRI');
  drawRow('Muda wa Kufika (ETA):', order.deliveryEta);

  ctx.fillStyle = '#ECFDF5';
  ctx.fillRect(50, 820, 660, 84);
  ctx.fillStyle = '#065F46';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Asante kwa kununua Zanzibar Online Market (ZOM)!', 80, 870);

  const link = document.createElement('a');
  link.download = `Risiti_${order.receiptNumber}_ZOM.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
