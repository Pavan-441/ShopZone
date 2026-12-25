import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../core/api';
import type { AddressInput, SavedAddress } from '../core/models';
import { useAuth } from './AuthContext';

export const MAX_ADDRESSES = 10;

interface AddressContextValue {
  addresses: SavedAddress[];
  loaded: boolean;
  error: string | null;
  defaultAddress: SavedAddress | null;
  canAdd: boolean;
  load: () => Promise<void>;
  add: (address: AddressInput) => Promise<SavedAddress>;
  update: (id: number, address: AddressInput) => Promise<SavedAddress>;
  makeDefault: (id: number) => Promise<void>;
  remove: (id: number) => Promise<void>;
}

const AddressContext = createContext<AddressContextValue | null>(null);

export function AddressProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const list = await api.getAddresses(user.id);
      setAddresses([...list].sort((a, b) => Number(b.defaultAddress) - Number(a.defaultAddress) || a.id - b.id));
    } catch {
      setError('Your saved addresses could not be loaded.');
    } finally {
      setLoaded(true);
    }
  }, [user]);

  useEffect(() => {
    setAddresses([]);
    setLoaded(false);
    if (user) void load();
  }, [user, load]);

  const add = useCallback(
    async (address: AddressInput) => {
      if (!user) throw new Error('NOT_LOGGED_IN');
      const created = await api.createAddress(user.id, address);
      await load();
      return created;
    },
    [user, load],
  );

  const update = useCallback(
    async (id: number, address: AddressInput) => {
      const updated = await api.updateAddress(id, address);
      await load();
      return updated;
    },
    [load],
  );

  const makeDefault = useCallback(
    async (id: number) => {
      await api.setDefaultAddress(id);
      await load();
    },
    [load],
  );

  const remove = useCallback(
    async (id: number) => {
      await api.deleteAddress(id);
      await load();
    },
    [load],
  );

  const defaultAddress = addresses.find((a) => a.defaultAddress) ?? addresses[0] ?? null;

  return (
    <AddressContext.Provider
      value={{
        addresses,
        loaded,
        error,
        defaultAddress,
        canAdd: addresses.length < MAX_ADDRESSES,
        load,
        add,
        update,
        makeDefault,
        remove,
      }}
    >
      {children}
    </AddressContext.Provider>
  );
}

export function useAddresses() {
  const ctx = useContext(AddressContext);
  if (!ctx) throw new Error('useAddresses must be used within AddressProvider');
  return ctx;
}
