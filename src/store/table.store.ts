import { create } from 'zustand';
import { Table } from '../types/table.types';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { db } from '../services/firebase/config';
import { useTenantStore } from './tenant.store';

interface TableState {
  tables: Table[];
  isLoading: boolean;
  setTables: (tables: Table[]) => void;
  setLoading: (isLoading: boolean) => void;
  subscribeToTables: () => () => void;
  resetTables: () => void;
}

// Singleton listener state to prevent duplicate listeners
let activeTablesUnsub: (() => void) | null = null;
let currentSubscribedTableLoc: string | null = null;
let tableSubscribersCount = 0;

export const useTableStore = create<TableState>((set) => ({
  tables: [],
  isLoading: true,
  setTables: (tables) => set({ tables }),
  setLoading: (isLoading) => set({ isLoading }),
  resetTables: () => {
    if (activeTablesUnsub) {
      try { activeTablesUnsub(); } catch (_) {}
      activeTablesUnsub = null;
    }
    currentSubscribedTableLoc = null;
    tableSubscribersCount = 0;
    set({ tables: [], isLoading: false });
  },
  subscribeToTables: () => {
    const { tenant, activeLocationId } = useTenantStore.getState();

    // Tables are strictly branch/location-wise.
    if (!tenant?.id || !activeLocationId) {
      set({ tables: [], isLoading: false });
      return () => {};
    }

    const tableKey = `${tenant.id}::${activeLocationId}`;

    // Reuse existing listener if already active for this tenant + location
    if (activeTablesUnsub && currentSubscribedTableLoc === tableKey) {
      tableSubscribersCount++;
      return () => {
        tableSubscribersCount--;
        if (tableSubscribersCount <= 0 && activeTablesUnsub) {
          activeTablesUnsub();
          activeTablesUnsub = null;
          currentSubscribedTableLoc = null;
          tableSubscribersCount = 0;
        }
      };
    }

    if (activeTablesUnsub) {
      activeTablesUnsub();
      activeTablesUnsub = null;
      tableSubscribersCount = 0;
    }

    set({ isLoading: true });
    currentSubscribedTableLoc = tableKey;
    tableSubscribersCount = 1;

    const q = query(
      collection(db, 'tenants', tenant.id, 'locations', activeLocationId, 'tables'),
      orderBy('tableNo', 'asc')
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const tables: Table[] = [];
        const syncedCarts: Record<number, any[]> = {};
        const clearedTablesMeta: Record<number, { isAvailable: boolean; updatedMs: number }> = {};

        const getUpdatedMs = (raw: any): number => {
          if (!raw) return 0;
          if (typeof raw.toMillis === 'function') return raw.toMillis();
          if (typeof raw.toDate === 'function') return raw.toDate().getTime();
          if (raw.seconds !== undefined) return raw.seconds * 1000;
          if (typeof raw === 'number') return raw;
          const parsed = Date.parse(raw);
          return Number.isNaN(parsed) ? 0 : parsed;
        };

        snapshot.forEach((doc) => {
          const data = doc.data() as Table;
          tables.push({ ...data, id: doc.id });
          const remoteCart = (data as any).cartItems || [];
          syncedCarts[data.tableNo] = remoteCart;
          clearedTablesMeta[data.tableNo] = {
            isAvailable: data.status === 'available' && remoteCart.length === 0,
            updatedMs: getUpdatedMs((data as any).updatedAt),
          };
        });

        set({ tables, isLoading: false });

        // Synchronize remote table carts into useCartStore for real-time multi-device occupancy & cleared-table cleanup
        try {
          const { useCartStore } = require('./cart.store');
          useCartStore.getState().syncRemoteCarts(syncedCarts, clearedTablesMeta);
        } catch (e) {
          console.warn("Could not sync remote carts into cart store:", e);
        }
      },
      (error) => {
        console.warn("Error fetching tables:", error);
        set({ isLoading: false });
      }
    );

    activeTablesUnsub = unsubscribe;

    return () => {
      tableSubscribersCount--;
      if (tableSubscribersCount <= 0 && activeTablesUnsub) {
        activeTablesUnsub();
        activeTablesUnsub = null;
        currentSubscribedTableLoc = null;
        tableSubscribersCount = 0;
      }
    };
  },
}));
