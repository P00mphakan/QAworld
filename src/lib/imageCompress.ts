/**
 * Compresses an uploaded image file client-side via <canvas> to <= 1100px JPEG
 * Data URL <= 180 KB so Pin on Image slides save fast to Redis and load quickly on phones.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1100,
  maxBytes = 180 * 1024,
): Promise<string> {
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
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const q of [0.72, 0.58, 0.44, 0.32]) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= maxBytes) {
        return dataUrl;
      }
    }

    // Final resize down if still above maxBytes
    const smallerCanvas = document.createElement('canvas');
    smallerCanvas.width = Math.max(1, Math.round(targetW * 0.65));
    smallerCanvas.height = Math.max(1, Math.round(targetH * 0.65));
    const sCtx = smallerCanvas.getContext('2d');
    if (!sCtx) throw new Error('Canvas not supported');
    sCtx.drawImage(canvas, 0, 0, smallerCanvas.width, smallerCanvas.height);
    return smallerCanvas.toDataURL('image/jpeg', 0.6);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
