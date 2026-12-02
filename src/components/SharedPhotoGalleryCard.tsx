import React, { useRef, useState } from 'react';
import {
  Camera,
  FileText,
  ImagePlus,
  LogIn,
  RefreshCw,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SharedPhotoCategory, SharedPhotoRecord, UserAccountRecord } from '../types/hrms';
import { deleteSharedPhoto, toJsDate, uploadSharedPhoto } from '../services/hrmsFirestore';
import { formatDateDMY, formatTimeHM } from '../utils/dateFormat';
import { compressImageFileToDataUrl, detectDeviceLabel } from '../utils/imageCompress';
import { SelfieCameraModal } from './SelfieCameraModal';

interface SharedPhotoGalleryCardProps {
  photos: SharedPhotoRecord[];
  currentUser: UserAccountRecord;
  companyId?: string;
  fallbackAvatarUrl?: string;
  isDemoMode?: boolean;
  compact?: boolean;
  onSwitchToLiveLogin?: () => void;
}

export const SharedPhotoGalleryCard: React.FC<SharedPhotoGalleryCardProps> = ({
  photos,
  currentUser,
  companyId,
  fallbackAvatarUrl,
  isDemoMode = false,
  compact = false,
  onSwitchToLiveLogin,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState<SharedPhotoCategory>('Galeri Tim');
  const [uploading, setUploading] = useState(false);
  const [liveCameraOpen, setLiveCameraOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<SharedPhotoRecord | null>(null);

  const canDeletePhoto = (photo: SharedPhotoRecord) =>
    photo.uploaderUid === currentUser.uid ||
    currentUser.role === 'Super Admin' ||
    currentUser.role === 'HR Admin';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 520,
        quality: 0.74,
      });
      const chosenCategory = category === 'Data & Catatan' ? 'Galeri Tim' : category;
      await uploadSharedPhoto({
        photoDataUrl: dataUrl,
        caption: caption.trim() || `Diunggah oleh ${currentUser.displayName}`,
        category: chosenCategory,
        uploaderName: currentUser.displayName,
        uploaderRole: currentUser.role,
        companyId: companyId || currentUser.companyId,
        sourceDevice: detectDeviceLabel(),
      });
      setCaption('');
      setNotice(
        isDemoMode
          ? 'Foto tersimpan di Demo Lokal (browser ini). Masuk Google/Email agar terlihat di device orang lain.'
          : 'Foto berhasil diunggah & langsung tampil real-time di semua device pengguna lain.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah foto.');
    } finally {
      setUploading(false);
    }
  };

  const handleLiveCameraConfirm = async (photoDataUrl: string, note: string) => {
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const chosenCategory = category === 'Data & Catatan' ? 'Galeri Tim' : category;
      await uploadSharedPhoto({
        photoDataUrl,
        caption: note.trim() || caption.trim() || `Foto live dari ${currentUser.displayName}`,
        category: chosenCategory,
        uploaderName: currentUser.displayName,
        uploaderRole: currentUser.role,
        companyId: companyId || currentUser.companyId,
        gpsVerified: true,
        sourceDevice: `Kamera Live · ${detectDeviceLabel()}`,
      });
      setCaption('');
      setLiveCameraOpen(false);
      setNotice(
        isDemoMode
          ? 'Foto live tersimpan di Demo Lokal. Masuk Google/Email agar terlihat di device orang lain.'
          : 'Foto live berhasil dibagikan & langsung tampil di seluruh device.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membagikan foto live.');
      throw err;
    } finally {
      setUploading(false);
    }
  };

  const handleShareDataOnly = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanText = caption.trim();
    if (cleanText.length < 2) {
      setError('Tulis minimal 2 karakter data/catatan untuk dibagikan ke device lain.');
      return;
    }
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      await uploadSharedPhoto({
        photoDataUrl: '',
        caption: cleanText,
        category: 'Data & Catatan',
        uploaderName: currentUser.displayName,
        uploaderRole: currentUser.role,
        companyId: companyId || currentUser.companyId,
        sourceDevice: detectDeviceLabel(),
      });
      setCaption('');
      setNotice(
        isDemoMode
          ? 'Data/catatan tersimpan di Demo Lokal. Masuk Google/Email agar terlihat di device orang lain.'
          : 'Data/catatan berhasil dibagikan & langsung tampil real-time di semua device.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membagikan data.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (photo: SharedPhotoRecord) => {
    try {
      await deleteSharedPhoto(photo.photoId);
      if (selectedPhoto?.photoId === photo.photoId) {
        setSelectedPhoto(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus kiriman.');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ImagePlus className="h-4 w-4 text-emerald-700 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Bagikan Foto Live &amp; Data · Sinkron Semua Device
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isDemoMode
              ? 'Mode Demo Lokal: masuk Google/Email di kedua device agar foto & data tampil di device orang lain.'
              : 'Foto live, upload file, bukti absensi selfie, dan catatan data langsung tampil real-time di semua device.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={uploading}
            onClick={() => setLiveCameraOpen(true)}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Camera className="h-3.5 w-3.5 text-emerald-400" />
            <span>Foto Live</span>
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
          >
            {uploading ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            <span>{uploading ? 'Mengirim...' : 'Upload Foto'}</span>
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {isDemoMode && onSwitchToLiveLogin && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <span>
            Sedang di Mode Demo Lokal — data tidak dikirim ke device orang lain.
          </span>
          <button
            type="button"
            onClick={onSwitchToLiveLogin}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-950"
          >
            <LogIn className="h-3 w-3" />
            <span>Masuk Google (Sinkron Lintas Device)</span>
          </button>
        </div>
      )}

      <form onSubmit={handleShareDataOnly} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          maxLength={280}
          placeholder="Tulis data, laporan, atau keterangan foto untuk dibagikan..."
          className="flex-1 min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
        />
        <div className="flex items-center gap-2 shrink-0">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as SharedPhotoCategory)}
            className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="Galeri Tim">Galeri Tim</option>
            <option value="Data & Catatan">Data &amp; Catatan</option>
            <option value="Profil">Foto Profil / Update</option>
            <option value="Clock-In">Dokumentasi Kerja</option>
          </select>
          <button
            type="submit"
            disabled={uploading || caption.trim().length < 2}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-45 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Bagikan Data</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="font-semibold">
            Tutup
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold">
            Tutup
          </button>
        </div>
      )}

      {photos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
          Belum ada foto atau data bersama. Tekan <strong>Foto Live</strong>, <strong>Upload Foto</strong>, atau{' '}
          <strong>Bagikan Data</strong> untuk sinkronisasi real-time ke seluruh device.
        </div>
      ) : (
        <div
          className={
            compact
              ? 'grid grid-cols-2 gap-2.5'
              : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3'
          }
        >
          {photos.slice(0, compact ? 8 : 16).map((p) => {
            const dt = toJsDate(p.createdAt);
            const hasPhoto = Boolean(p.photoDataUrl && p.photoDataUrl.length >= 10);
            return (
              <div
                key={p.photoId}
                className="group relative rounded-xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col"
              >
                {hasPhoto ? (
                  <button
                    type="button"
                    onClick={() => setSelectedPhoto(p)}
                    className="aspect-[4/3] w-full bg-slate-200 overflow-hidden text-left"
                  >
                    <img
                      src={p.photoDataUrl}
                      alt={p.caption || p.uploaderName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform"
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedPhoto(p)}
                    className="aspect-[4/3] w-full bg-gradient-to-br from-emerald-50 to-slate-100 p-3 text-left flex flex-col justify-between hover:from-emerald-100/70 transition-colors"
                  >
                    <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800">
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      <span>Data Dibagikan</span>
                    </div>
                    <p className="text-xs font-medium text-slate-800 line-clamp-3 leading-snug">
                      {p.caption}
                    </p>
                  </button>
                )}

                <div className="p-2.5 space-y-0.5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {p.uploaderName}
                      </p>
                      <span className="text-[10px] font-medium text-emerald-700 shrink-0">
                        {p.category}
                      </span>
                    </div>
                    {hasPhoto && p.caption && (
                      <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">{p.caption}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1 pt-1">
                    <p className="text-[10px] font-mono text-slate-400 truncate">
                      {dt
                        ? `${formatDateDMY(dt)} · ${formatTimeHM(dt)}`
                        : p.workDate
                        ? formatDateDMY(p.workDate)
                        : 'Baru saja'}
                    </p>
                    {canDeletePhoto(p) && (
                      <button
                        type="button"
                        onClick={() => handleDelete(p)}
                        title="Hapus kiriman"
                        aria-label="Hapus kiriman"
                        className="text-slate-400 hover:text-rose-700 p-0.5 shrink-0"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {liveCameraOpen && (
        <SelfieCameraModal
          mode="live-share"
          isSubmitting={uploading}
          employeeName={currentUser.displayName}
          fallbackAvatarUrl={fallbackAvatarUrl}
          gpsHint={detectDeviceLabel()}
          onClose={() => setLiveCameraOpen(false)}
          onConfirm={handleLiveCameraConfirm}
        />
      )}

      {selectedPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 truncate">
                  {selectedPhoto.uploaderName} · {selectedPhoto.category}
                </h4>
                <p className="text-[11px] text-slate-500 font-mono truncate">
                  {selectedPhoto.sourceDevice || 'Web App'} ·{' '}
                  {toJsDate(selectedPhoto.createdAt)
                    ? `${formatDateDMY(toJsDate(selectedPhoto.createdAt))} ${formatTimeHM(
                        toJsDate(selectedPhoto.createdAt)
                      )}`
                    : selectedPhoto.workDate
                    ? formatDateDMY(selectedPhoto.workDate)
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPhoto(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              {selectedPhoto.photoDataUrl && selectedPhoto.photoDataUrl.length >= 10 && (
                <div className="rounded-xl overflow-hidden bg-slate-950 max-h-[60vh] flex items-center justify-center">
                  <img
                    src={selectedPhoto.photoDataUrl}
                    alt={selectedPhoto.caption || selectedPhoto.uploaderName}
                    referrerPolicy="no-referrer"
                    className="max-h-[60vh] w-auto object-contain"
                  />
                </div>
              )}
              {selectedPhoto.caption && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {selectedPhoto.caption}
                  </p>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Camera className="h-3.5 w-3.5 text-emerald-700" />
                  <span>{selectedPhoto.uploaderRole || 'Karyawan'}</span>
                </span>
                {canDeletePhoto(selectedPhoto) && (
                  <button
                    type="button"
                    onClick={() => handleDelete(selectedPhoto)}
                    className="inline-flex items-center gap-1 text-rose-700 font-semibold hover:text-rose-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus Kiriman</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
