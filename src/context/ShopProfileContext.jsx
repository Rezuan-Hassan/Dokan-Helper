import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  getShopProfile,
  upsertShopProfile,
  uploadShopLogo,
  getSavedPersonalWhatsApp,
} from '../services/profileApi';

const ShopProfileContext = createContext({
  profile: null,
  loadingProfile: false,
  saveProfile: async () => null,
  uploadLogo: async () => '',
  refreshProfile: async () => null,
});

export function ShopProfileProvider({ user, children }) {
  const [profile, setProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const refreshProfile = useCallback(async () => {
    if (!user?.id) {
      setProfile(null);
      return null;
    }
    setLoadingProfile(true);
    try {
      const data = await getShopProfile(user.id);
      if (data) {
        setProfile(data);
        return data;
      }
      // Fallback initial shape from auth user_metadata if no row yet
      const meta = user.user_metadata || {};
      const fallback = {
        user_id: user.id,
        shop_name: meta.shop_name || '',
        owner_name: meta.owner_name || '',
        shop_type: 'Grocery',
        phone: meta.phone || '',
        personal_whatsapp: getSavedPersonalWhatsApp(user.id),
        address: '',
        bkash_number: '',
        nagad_number: '',
        memo_footer: '',
        logo_url: '',
      };
      setProfile(fallback);
      return fallback;
    } finally {
      setLoadingProfile(false);
    }
  }, [user?.id]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const saveProfile = useCallback(
    async (profileData) => {
      if (!user?.id) throw new Error('Authentication required.');
      const saved = await upsertShopProfile(user.id, profileData);
      setProfile(saved);
      return saved;
    },
    [user?.id]
  );

  const uploadLogo = useCallback(
    async (file) => {
      if (!user?.id) throw new Error('Authentication required.');
      return uploadShopLogo(user.id, file);
    },
    [user?.id]
  );

  return (
    <ShopProfileContext.Provider
      value={{ profile, loadingProfile, saveProfile, uploadLogo, refreshProfile }}
    >
      {children}
    </ShopProfileContext.Provider>
  );
}

export function useShopProfile() {
  return useContext(ShopProfileContext);
}
