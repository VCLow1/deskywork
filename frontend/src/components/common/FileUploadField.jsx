// components/common/FileUploadField.jsx — Composant d'upload unique DeskyWork (RG-73)
import React, { useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { API_URL } from '../../services/api/_core';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function FileUploadField({
  accept = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx',
  maxSizeMb = 5,
  folder = 'documents',
  label = 'Déposer un fichier',
  hint = 'PDF, JPG, PNG, WebP ou Word — 5 Mo maximum',
  uploadedFileName = '',
  compact = false,
  disabled = false,
  onUploaded,
  onError,
}) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [localFileName, setLocalFileName] = useState(uploadedFileName);

  const reportError = (msg) => {
    if (typeof onError === 'function') onError(msg);
  };

  const processFile = async (file) => {
    if (!file || disabled || uploading) return;

    const maxBytes = maxSizeMb * 1024 * 1024;
    if (file.size > maxBytes) {
      reportError(`Le fichier dépasse la taille maximale autorisée (${maxSizeMb} Mo).`);
      return;
    }

    if (accept && accept !== '*') {
      const allowedList = accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const ext = `.${(file.name.split('.').pop() || '').toLowerCase()}`;
      const mime = String(file.type || '').toLowerCase();
      const matches = allowedList.some((rule) => {
        if (rule.endsWith('/*')) return mime.startsWith(rule.slice(0, -1));
        if (rule.startsWith('.')) return ext === rule;
        return mime === rule;
      });
      if (!matches) {
        reportError('Format de fichier non pris en charge.');
        return;
      }
    }

    setUploading(true);
    reportError('');

    try {
      let publicUrl = null;

      // 1. Upload sécurisé via API backend (/api/upload)
      try {
        const base64Data = await fileToBase64(file);
        const token = (await supabase.auth.getSession()).data.session?.access_token;
        const res = await fetch(`${API_URL}/api/upload`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            base64Data,
            fileName: file.name,
            fileType: file.type || 'application/octet-stream',
            folder,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.publicUrl) {
          publicUrl = data.publicUrl;
        }
      } catch (_) {}

      // 2. Fallback Supabase Storage direct si l'API n'a pas renvoyé d'URL
      if (!publicUrl) {
        const bucket = folder === 'avatars' ? 'avatars' : 'documents';
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${folder}/${Date.now()}_${safeName}`;
        const { error: upErr } = await supabase.storage.from(bucket).upload(path, file, { upsert: true });
        if (!upErr) {
          const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(path);
          publicUrl = urlData?.publicUrl || null;
        } else if (bucket !== 'avatars') {
          const { error: fbErr } = await supabase.storage.from('avatars').upload(path, file, { upsert: true });
          if (fbErr) throw fbErr;
          const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
          publicUrl = urlData?.publicUrl || null;
        } else {
          throw upErr;
        }
      }

      if (!publicUrl) {
        throw new Error('Échec du téléversement du fichier.');
      }

      setLocalFileName(file.name);
      if (typeof onUploaded === 'function') {
        await onUploaded({
          publicUrl,
          fileName: file.name,
          fileType: file.type,
          fileSize: file.size,
        });
      }
    } catch (err) {
      reportError(err?.message || 'Erreur lors du téléversement du fichier.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  if (compact) {
    return (
      <div className="inline-flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          disabled={disabled || uploading}
          onChange={(e) => processFile(e.target.files?.[0])}
          className="hidden"
        />
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#f95d00]/35 bg-[#f95d00]/10 hover:bg-[#f95d00]/15 text-[#c2410c] dark:text-[#ffb07c] text-xs font-bold transition disabled:opacity-50 cursor-pointer"
        >
          <span className={`material-symbols-outlined ${uploading ? 'animate-spin' : ''}`} style={{ fontSize: 16 }}>
            {uploading ? 'progress_activity' : 'upload_file'}
          </span>
          <span>{uploading ? 'Téléversement…' : label}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => !disabled && !uploading && inputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled && !uploading) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled && !uploading) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer?.files?.[0];
        if (f) processFile(f);
      }}
      className={`w-full rounded-2xl border-2 border-dashed p-5 text-center transition cursor-pointer ${
        dragging
          ? 'border-[#f95d00] bg-[#f95d00]/8'
          : 'border-outline-variant/35 bg-surface-container-low/40 hover:border-[#f95d00]/60 hover:bg-[#f95d00]/[0.03]'
      } ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled || uploading}
        onChange={(e) => processFile(e.target.files?.[0])}
        className="hidden"
      />
      <div className="flex flex-col items-center justify-center gap-1.5">
        <span className="w-11 h-11 rounded-2xl bg-[#f95d00]/10 text-[#f95d00] flex items-center justify-center mb-1">
          <span className={`material-symbols-outlined ${uploading ? 'animate-spin' : ''}`} style={{ fontSize: 22 }}>
            {uploading ? 'progress_activity' : 'cloud_upload'}
          </span>
        </span>
        <p className="text-sm font-bold text-primary">
          {uploading ? 'Téléversement en cours…' : label}
        </p>
        <p className="text-xs text-on-surface-variant">{hint}</p>
        {(uploadedFileName || localFileName) && !uploading && (
          <span className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold max-w-full truncate">
            <span className="material-symbols-outlined shrink-0" style={{ fontSize: 14 }}>check_circle</span>
            <span className="truncate">{uploadedFileName || localFileName}</span>
          </span>
        )}
      </div>
    </div>
  );
}
