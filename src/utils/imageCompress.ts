/**
 * Compresses an uploaded image File on an offscreen HTML5 Canvas into a JPEG Data URL
 * small enough for fast real-time Cloud Firestore synchronization (well under 650 KB).
 */
export function compressImageFileToDataUrl(
  file: File,
  options?: { maxWidth?: number; quality?: number; stampText?: string }
): Promise<string> {
  const maxWidth = options?.maxWidth ?? 520;
  const quality = options?.quality ?? 0.74;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Format gambar tidak valid.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang didukung browser.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas browser tidak tersedia untuk memproses foto.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        if (options?.stampText) {
          const barH = 30;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
          ctx.fillRect(0, height - barH, width, barH);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '600 11px monospace';
          ctx.fillText(options.stampText.slice(0, 48), 10, height - 10);
        }

        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 600_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.52);
        }
        if (dataUrl.length > 645_000) {
          reject(new Error('Ukuran foto terlalu besar setelah kompresi. Pilih foto lain.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web App';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android Browser';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Mobile';
  if (/Mac/i.test(ua)) return 'Laptop Mac';
  if (/Windows/i.test(ua)) return 'Laptop Windows';
  if (/Linux/i.test(ua)) return 'Linux Desktop';
  return 'Web Browser';
}
