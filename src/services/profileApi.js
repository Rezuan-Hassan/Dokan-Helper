import { supabase, isSupabaseConfigured } from '../lib/supabase';

const ALLOWED_PROFILE_COLUMNS = [
  'user_id',
  'shop_name',
  'owner_name',
  'shop_type',
  'phone',
  'address',
  'bkash_number',
  'nagad_number',
  'memo_footer',
  'logo_url',
  'updated_at',
];

function sanitizeProfilePayload(data = {}) {
  const clean = {};
  for (const key of ALLOWED_PROFILE_COLUMNS) {
    if (data[key] !== undefined) {
      clean[key] = data[key];
    }
  }
  return clean;
}

/**
 * Compresses and square-resizes a logo file to max 256x256px (WebP with JPEG fallback).
 * Returns { blob, dataUrl, ext, mimeType }.
 */
export function compressSquareLogo(file, maxSize = 256, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = Math.max(0, Math.floor((img.width - side) / 2));
        const sy = Math.max(0, Math.floor((img.height - side) / 2));
        const target = Math.min(maxSize, side || maxSize);

        const canvas = document.createElement('canvas');
        canvas.width = target;
        canvas.height = target;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);

        const tryWebp = () => {
          const dataUrl = canvas.toDataURL('image/webp', quality);
          const isWebp = dataUrl.startsWith('data:image/webp');
          const mimeType = isWebp ? 'image/webp' : 'image/jpeg';
          const ext = isWebp ? 'webp' : 'jpg';
          const finalDataUrl = isWebp ? dataUrl : canvas.toDataURL('image/jpeg', quality);

          canvas.toBlob(
            (blob) => {
              resolve({ blob, dataUrl: finalDataUrl, ext, mimeType });
            },
            mimeType,
            quality
          );
        };
        tryWebp();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function getPersonalWaStorageKey(userId) {
  return `dokan_personal_whatsapp_${userId}`;
}

export function getSavedPersonalWhatsApp(userId) {
  if (!userId) return '';
  try {
    return localStorage.getItem(getPersonalWaStorageKey(userId)) || '';
  } catch {
    return '';
  }
}

export function savePersonalWhatsAppLocal(userId, phone) {
  if (!userId) return;
  try {
    const clean = String(phone || '').trim();
    if (clean) {
      localStorage.setItem(getPersonalWaStorageKey(userId), clean);
    } else {
      localStorage.removeItem(getPersonalWaStorageKey(userId));
    }
  } catch {
    // ignore storage errors
  }
}

export async function getShopProfile(userId) {
  if (!userId || !isSupabaseConfigured || !supabase) return null;

  const { data, error } = await supabase
    .from('shop_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.warn('getShopProfile warning:', error.message);
    return null;
  }
  const personal_whatsapp = getSavedPersonalWhatsApp(userId);
  return data ? { ...data, personal_whatsapp } : null;
}

export async function upsertShopProfile(userId, profileData = {}) {
  if (!userId || !isSupabaseConfigured || !supabase) {
    throw new Error('Authentication required to save shop profile.');
  }

  // Persist optional personal WhatsApp in user-scoped localStorage without touching shop_profiles schema
  if (profileData.personal_whatsapp !== undefined) {
    savePersonalWhatsAppLocal(userId, profileData.personal_whatsapp);
  }
  const personal_whatsapp =
    profileData.personal_whatsapp !== undefined
      ? String(profileData.personal_whatsapp || '').trim()
      : getSavedPersonalWhatsApp(userId);

  const nowIso = new Date().toISOString();
  const payload = sanitizeProfilePayload({
    ...profileData,
    user_id: userId,
    updated_at: nowIso,
  });

  const { data, error } = await supabase
    .from('shop_profiles')
    .upsert(payload, { onConflict: 'user_id' })
    .select()
    .single();

  if (error) throw error;

  // Keep public.shops in sync best-effort
  try {
    await supabase.from('shops').upsert({
      id: userId,
      shop_name: payload.shop_name || 'My Shop',
      owner_name: payload.owner_name || '',
      phone: payload.phone || null,
    });
  } catch {
    // non-fatal
  }

  return { ...data, personal_whatsapp };
}

export async function uploadShopLogo(userId, file) {
  if (!userId || !file) {
    throw new Error('User ID and image file are required.');
  }

  const { blob, dataUrl, ext, mimeType } = await compressSquareLogo(file, 256, 0.85);

  if (!isSupabaseConfigured || !supabase || !blob) {
    return dataUrl;
  }

  try {
    const filePath = `${userId}/logo-${Date.now()}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from('shop-logos')
      .upload(filePath, blob, {
        contentType: mimeType,
        upsert: true,
      });

    if (uploadErr) {
      console.warn('Storage upload failed, falling back to compressed data URL:', uploadErr.message);
      return dataUrl;
    }

    const { data: urlData } = supabase.storage
      .from('shop-logos')
      .getPublicUrl(filePath);

    return urlData?.publicUrl || dataUrl;
  } catch (err) {
    console.warn('Storage upload exception, using compressed data URL fallback:', err);
    return dataUrl;
  }
}
