/**
 * Compresses an uploaded image file client-side via <canvas> into a sharp, lightweight
 * WebP (with JPEG fallback) Data URL so slides save fast to Redis and load crisply on
 * both projector screens and mobile phones.
 */

export interface CompressedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
}

function supportsCanvasWebp(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    return c.toDataURL('image/webp', 0.8).startsWith('data:image/webp');
  } catch {
    return false;
  }
}

export async function compressImageWithStats(
  file: File,
  maxDimension = 1280,
  maxBytes = 220 * 1024,
): Promise<CompressedImageResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพนี้ได้'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas not supported');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const mime = supportsCanvasWebp() ? 'image/webp' : 'image/jpeg';
    const qualities = mime === 'image/webp' ? [0.86, 0.76, 0.66, 0.56] : [0.8, 0.68, 0.56, 0.44];

    for (const q of qualities) {
      const dataUrl = canvas.toDataURL(mime, q);
      if (dataUrl.length <= maxBytes) {
        return { dataUrl, width: targetW, height: targetH, bytes: dataUrl.length };
      }
    }

    // Gentle step-down resize if still above maxBytes
    const smallerCanvas = document.createElement('canvas');
    smallerCanvas.width = Math.max(1, Math.round(targetW * 0.72));
    smallerCanvas.height = Math.max(1, Math.round(targetH * 0.72));
    const sCtx = smallerCanvas.getContext('2d');
    if (!sCtx) throw new Error('Canvas not supported');
    sCtx.imageSmoothingEnabled = true;
    sCtx.imageSmoothingQuality = 'high';
    sCtx.drawImage(canvas, 0, 0, smallerCanvas.width, smallerCanvas.height);

    const finalUrl = smallerCanvas.toDataURL(mime, 0.72);
    return {
      dataUrl: finalUrl,
      width: smallerCanvas.width,
      height: smallerCanvas.height,
      bytes: finalUrl.length,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1100,
  maxBytes = 180 * 1024,
): Promise<string> {
  const res = await compressImageWithStats(file, maxDimension, maxBytes);
  return res.dataUrl;
}
