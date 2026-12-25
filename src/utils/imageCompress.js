/**
 * Dokan Helper — Client-Side Image Compression Utility
 * Resizes and compresses photos using HTML5 <canvas> (max width 1280px, JPEG 0.75)
 * before uploading to /api/gemini so mobile photos stay well under Vercel's 4.5MB limit.
 */

export async function compressImageFile(file, { maxWidth = 1600, maxHeight = 1600, quality = 0.88 } = {}) {
  if (!file) throw new Error('No image file provided');

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        const maxDim = Math.max(maxWidth, maxHeight);
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({
          dataUrl,
          mimeType: 'image/jpeg',
          width,
          height,
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
