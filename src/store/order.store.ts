import { create } from 'zustand';
import { Order } from '../types/order.types';
import { collection, onSnapshot, query, orderBy, limit, where, getCountFromServer, getAggregateFromServer, count, sum } from 'firebase/firestore';
import { db } from '../services/firebase/config';
import { useTenantStore } from './tenant.store';

// Initial lightweight live window (auto-expands if Today has >150 orders; All Orders loads full history)
const DEFAULT_LIVE_ORDER_LIMIT: number | null = 150;

const getOrderCreatedMs = (o: any): number => {
  const raw = o?.createdAt;
  if (!raw) return 0;
  if (typeof raw.toMillis === 'function') return raw.toMillis();
  if (typeof raw.toDate === 'function') return raw.toDate().getTime();
  if (raw.seconds !== undefined) return raw.seconds * 1000;
  if (typeof raw === 'number') return raw;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
};

export interface ServerOrderStats {
  totalOrdersCount: number;
  totalRevenue: number;
  totalDiscount: number;
  dineInCount: number;
  pickupCount: number;
  takeawayCount: number;
  counterCount: number;
  onlineCount: number;
}

interface OrderState {
  orders: Order[];
  isLoading: boolean;
  totalOrdersCount: number | null;
  serverStats: ServerOrderStats | null;
  currentLimit: number | null;
  setOrders: (orders: Order[]) => void;
  setLoading: (isLoading: boolean) => void;
  subscribeToOrders: (specificLocationId?: string | null, customLimit?: number | null) => () => void;
  loadMoreOrders: () => void;
  loadAllOrders: (specificLocationId?: string | null) => void;
  fetchTotalOrdersCount: (locationId?: string | null, forceRefresh?: boolean) => Promise<number>;
  resetOrders: () => void;
}

// Singleton listener state to prevent duplicate listeners & redundant aggregate queries
let activeOrdersUnsub: (() => void) | null = null;
let currentSubscribedKey: string | null = null;
let currentSubscribedLocId: string | null = null;
let orderSubscribersCount = 0;
let lastStatsFetchKey: string | null = null;
let lastStatsFetchAt = 0;
let inFlightStatsFetch: Promise<number> | null = null;
const STATS_CACHE_TTL_MS = 60000;

export const useOrderStore = create<OrderState>((set, get) => ({
  orders: [],
  isLoading: true,
  totalOrdersCount: null,
  serverStats: null,
  currentLimit: DEFAULT_LIVE_ORDER_LIMIT,
  setOrders: (orders) => set({ orders }),
  setLoading: (isLoading) => set({ isLoading }),
  resetOrders: () => {
    if (activeOrdersUnsub) {
      try { activeOrdersUnsub(); } catch (_) { }
      activeOrdersUnsub = null;
    }
    currentSubscribedKey = null;
    currentSubscribedLocId = null;
    orderSubscribersCount = 0;
    lastStatsFetchKey = null;
    lastStatsFetchAt = 0;
    inFlightStatsFetch = null;
    set({
      orders: [],
      isLoading: false,
      totalOrdersCount: null,
      serverStats: null,
      currentLimit: DEFAULT_LIVE_ORDER_LIMIT,
    });
  },

  fetchTotalOrdersCount: async (locationId?: string | null, forceRefresh: boolean = false) => {
    const { tenant, activeLocationId, locations } = useTenantStore.getState();
    const targetLocId = locationId !== undefined ? locationId : activeLocationId;
    if (!tenant?.id) return 0;

    const statsCacheKey = `${tenant.id}::${targetLocId || 'NONE'}`;
    if (!forceRefresh && lastStatsFetchKey === statsCacheKey && Date.now() - lastStatsFetchAt < STATS_CACHE_TTL_MS) {
      return get().totalOrdersCount ?? 0;
    }
    if (!forceRefresh && inFlightStatsFetch && lastStatsFetchKey === statsCacheKey) {
      return inFlightStatsFetch;
    }

    lastStatsFetchKey = statsCacheKey;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const fetchColStats = async (colRef: any) => {
      const [
        allAgg,
        cancelAgg,
        todayC,
        dineUpper,
        dineLower,
        pickUpper,
        pickLower,
        takeC,
        counterC,
        quickC,
        zomC,
        swigC,
      ] = await Promise.all([
        getAggregateFromServer(colRef, { c: count(), r: sum('totalAmount'), d: sum('discount') }).catch(() => null),
        getAggregateFromServer(query(colRef, where('status', 'in', ['CANCELLED', 'cancelled', 'RUNNING', 'running'])), { c: count(), r: sum('totalAmount'), d: sum('discount') }).catch(() => null),
        getCountFromServer(query(colRef, where('createdAt', '>=', startOfToday))).catch(() => null),
        getCountFromServer(query(colRef, where('orderType', '==', 'DINE_IN'))).catch(() => null),
        getCountFromServer(query(colRef, where('orderType', '==', 'dine-in'))).catch(() => null),
        getCountFromServer(query(colRef, where('orderType', '==', 'PICKUP'))).catch(() => null),
        getCountFromServer(query(colRef, where('orderType', '==', 'pickup'))).catch(() => null),
        getCountFromServer(query(colRef, where('orderType', '==', 'TAKEAWAY'))).catch(() => null),
        getCountFromServer(query(colRef, where('orderType', '==', 'COUNTER'))).catch(() => null),
        getCountFromServer(query(colRef, where('orderType', '==', 'QUICK_SALE'))).catch(() => null),
        getCountFromServer(query(colRef, where('orderType', '==', 'ONLINE_ZOMATO'))).catch(() => null),
        getCountFromServer(query(colRef, where('orderType', '==', 'ONLINE_SWIGGY'))).catch(() => null),
      ]);

      const rawTotal = Number(allAgg?.data()?.c || 0);
      const cancelled = Number(cancelAgg?.data()?.c || 0);
      const validTotal = Math.max(0, rawTotal - cancelled);
      const netRevenue = Math.max(0, Number(allAgg?.data()?.r || 0) - Number(cancelAgg?.data()?.r || 0));
      const totalDiscount = Math.max(0, Number(allAgg?.data()?.d || 0) - Number(cancelAgg?.data()?.d || 0));
      // Gross revenue does not subtract discount
      const totalRevenue = netRevenue + totalDiscount;
      const todayCount = Number(todayC?.data()?.count || 0);

      return {
        totalOrdersCount: validTotal,
        totalRevenue,
        totalDiscount,
        todayCount,
        dineInCount: Number(dineUpper?.data()?.count || 0) + Number(dineLower?.data()?.count || 0),
        pickupCount: Number(pickUpper?.data()?.count || 0) + Number(pickLower?.data()?.count || 0),
        takeawayCount: Number(takeC?.data()?.count || 0),
        counterCount: Number(counterC?.data()?.count || 0) + Number(quickC?.data()?.count || 0),
        onlineCount: Number(zomC?.data()?.count || 0) + Number(swigC?.data()?.count || 0),
      };
    };

    const workPromise = (async () => {
      try {
        let combined: ServerOrderStats & { todayCount: number };
        let maxBranchTodayCount = 0;

        if (targetLocId === 'ALL') {
          const activeLocs = locations.filter(l => l.status !== 'DISABLED');
          if (activeLocs.length === 0) {
            set({
              totalOrdersCount: 0,
              serverStats: { totalOrdersCount: 0, totalRevenue: 0, totalDiscount: 0, dineInCount: 0, pickupCount: 0, takeawayCount: 0, counterCount: 0, onlineCount: 0 },
            });
            lastStatsFetchAt = Date.now();
            return 0;
          }
          const perLoc = await Promise.all(
            activeLocs.map(loc =>
              fetchColStats(collection(db, 'tenants', tenant.id, 'locations', loc.id, 'orders')).catch(() => ({
                totalOrdersCount: 0, totalRevenue: 0, totalDiscount: 0, todayCount: 0,
                dineInCount: 0, pickupCount: 0, takeawayCount: 0, counterCount: 0, onlineCount: 0,
              }))
            )
          );
          maxBranchTodayCount = perLoc.reduce((m, cur) => Math.max(m, cur.todayCount), 0);
          combined = perLoc.reduce(
            (acc, cur) => ({
              totalOrdersCount: acc.totalOrdersCount + cur.totalOrdersCount,
              totalRevenue: acc.totalRevenue + cur.totalRevenue,
              totalDiscount: acc.totalDiscount + cur.totalDiscount,
              todayCount: acc.todayCount + cur.todayCount,
              dineInCount: acc.dineInCount + cur.dineInCount,
              pickupCount: acc.pickupCount + cur.pickupCount,
              takeawayCount: acc.takeawayCount + cur.takeawayCount,
              counterCount: acc.counterCount + cur.counterCount,
              onlineCount: acc.onlineCount + cur.onlineCount,
            }),
            { totalOrdersCount: 0, totalRevenue: 0, totalDiscount: 0, todayCount: 0, dineInCount: 0, pickupCount: 0, takeawayCount: 0, counterCount: 0, onlineCount: 0 }
          );
        } else {
          const effectiveLocId = targetLocId || (locations.length > 0 ? locations[0].id : null);
          const colRef = effectiveLocId
            ? collection(db, 'tenants', tenant.id, 'locations', effectiveLocId, 'orders')
            : collection(db, 'tenants', tenant.id, 'orders');
          combined = await fetchColStats(colRef);
          maxBranchTodayCount = combined.todayCount;
        }

        const { todayCount, ...statsOnly } = combined;
        set({
          totalOrdersCount: statsOnly.totalOrdersCount,
          serverStats: statsOnly,
        });
        lastStatsFetchAt = Date.now();

        // Expand live window if any branch's Today count reaches/exceeds current numeric limit
        const currentLim = get().currentLimit;
        if (currentLim !== null && maxBranchTodayCount >= currentLim) {
          const expandedLimit = Math.max(maxBranchTodayCount + 150, currentLim + 150);
          set({ currentLimit: expandedLimit });
          if (activeOrdersUnsub) {
            activeOrdersUnsub();
            activeOrdersUnsub = null;
            orderSubscribersCount = 0;
          }
          get().subscribeToOrders(targetLocId, expandedLimit);
        }

        return statsOnly.totalOrdersCount;
      } catch (e) {
        console.warn('Error fetching total orders count:', e);
        return 0;
      } finally {
        inFlightStatsFetch = null;
      }
    })();

    inFlightStatsFetch = workPromise;
    return workPromise;
  },

  loadMoreOrders: () => {
    const current = get().currentLimit;
    if (current === null) return;
    const nextLimit = current + 500;
    set({ currentLimit: nextLimit });
    if (activeOrdersUnsub) {
      activeOrdersUnsub();
      activeOrdersUnsub = null;
      orderSubscribersCount = 0;
    }
    const loc = currentSubscribedLocId === 'NONE' ? undefined : (currentSubscribedLocId || undefined);
    get().subscribeToOrders(loc, nextLimit);
  },

  loadAllOrders: (specificLocationId?: string | null) => {
    if (get().currentLimit === null && activeOrdersUnsub) {
      return;
    }
    set({ currentLimit: null });
    if (activeOrdersUnsub) {
      activeOrdersUnsub();
      activeOrdersUnsub = null;
      orderSubscribersCount = 0;
    }
    const loc = specificLocationId !== undefined
      ? specificLocationId
      : (currentSubscribedLocId === 'NONE' ? undefined : (currentSubscribedLocId || undefined));
    get().subscribeToOrders(loc, null);
  },

  subscribeToOrders: (specificLocationId?: string | null, customLimit?: number | null) => {
    const { tenant, activeLocationId, locations } = useTenantStore.getState();
    const targetLocId = specificLocationId !== undefined ? specificLocationId : activeLocationId;
    const isNewTenant = Boolean(tenant?.id && currentSubscribedKey && !currentSubscribedKey.startsWith(`${tenant.id}::`));
    const baseLimit = isNewTenant ? DEFAULT_LIVE_ORDER_LIMIT : get().currentLimit;
    // Unlimited (null) by default unless a positive customLimit is explicitly passed
    const orderLimit = customLimit === undefined ? baseLimit : customLimit;

    if (!tenant?.id) {
      set({ orders: [], isLoading: false, totalOrdersCount: 0, serverStats: null });
      return () => { };
    }

    const subKey = `${tenant.id}::${targetLocId || 'NONE'}::${orderLimit === null ? 'ALL' : orderLimit}`;

    // If already subscribed to this exact tenant + location + limit, reuse listener cleanly
    if (activeOrdersUnsub && currentSubscribedKey === subKey) {
      orderSubscribersCount++;
      if (orderLimit !== null) {
        void get().fetchTotalOrdersCount(targetLocId, false);
      }
      return () => {
        orderSubscribersCount--;
        if (orderSubscribersCount <= 0 && activeOrdersUnsub) {
          activeOrdersUnsub();
          activeOrdersUnsub = null;
          currentSubscribedKey = null;
          currentSubscribedLocId = null;
          orderSubscribersCount = 0;
        }
      };
    }

    // Only run server-side aggregates when an explicit numeric limit is active
    if (orderLimit !== null) {
      void get().fetchTotalOrdersCount(targetLocId, true);
    }

    // Clean up previous subscription if tenant or location changed
    if (activeOrdersUnsub) {
      activeOrdersUnsub();
      activeOrdersUnsub = null;
      orderSubscribersCount = 0;
    }

    const isSameTenant = currentSubscribedKey?.startsWith(`${tenant.id}::`);
    set({
      isLoading: true,
      ...(isSameTenant ? { currentLimit: orderLimit } : { orders: [], serverStats: null, currentLimit: orderLimit }),
    });
    currentSubscribedKey = subKey;
    currentSubscribedLocId = targetLocId || 'NONE';
    orderSubscribersCount = 1;

    // If 'ALL' is requested across all locations
    if (targetLocId === 'ALL') {
      const activeLocs = locations.filter(l => l.status !== 'DISABLED');
      if (activeLocs.length === 0) {
        set({ orders: [], isLoading: false });
        return () => { };
      }

      const unsubs: (() => void)[] = [];
      const branchOrdersMap: Record<string, Order[]> = {};

      activeLocs.forEach(loc => {
        const queryConstraints: any[] = [orderBy('createdAt', 'desc')];
        if (orderLimit && orderLimit > 0) {
          queryConstraints.push(limit(orderLimit));
        }

        const q = query(
          collection(db, 'tenants', tenant.id, 'locations', loc.id, 'orders'),
          ...queryConstraints
        );
        const unsub = onSnapshot(
          q,
          (snapshot) => {
            const locOrders: Order[] = [];
            snapshot.forEach(d => locOrders.push({ ...d.data(), id: d.id, locationName: loc.name } as any));
            branchOrdersMap[loc.id] = locOrders;

            const allMerged = Object.values(branchOrdersMap).flat().sort((a: any, b: any) => getOrderCreatedMs(b) - getOrderCreatedMs(a));
            set({ orders: allMerged, isLoading: false });

            // Safety net: if this branch hit the numeric limit and its oldest loaded doc is still from today, auto-expand so Today never truncates
            if (orderLimit && orderLimit > 0 && locOrders.length >= orderLimit) {
              const todayStart = new Date();
              todayStart.setHours(0, 0, 0, 0);
              const oldestMs = getOrderCreatedMs(locOrders[locOrders.length - 1]);
              if (oldestMs >= todayStart.getTime() && get().currentLimit === orderLimit) {
                const expandedLimit = orderLimit + 150;
                set({ currentLimit: expandedLimit });
                get().subscribeToOrders(targetLocId, expandedLimit);
              }
            }
          },
          (err) => {
            console.warn(`Error fetching orders for ${loc.name}:`, err);
            set({ isLoading: false });
          }
        );
        unsubs.push(unsub);
      });

      const cleanupAll = () => {
        unsubs.forEach(u => u());
      };
      activeOrdersUnsub = cleanupAll;

      return () => {
        orderSubscribersCount--;
        if (orderSubscribersCount <= 0 && activeOrdersUnsub) {
          activeOrdersUnsub();
          activeOrdersUnsub = null;
          currentSubscribedKey = null;
          currentSubscribedLocId = null;
          orderSubscribersCount = 0;
        }
      };
    }

    // Branch specific subscription
    if (!targetLocId) {
      set({ orders: [], isLoading: false });
      return () => { };
    }

    const locObj = locations.find(l => l.id === targetLocId);
    const branchOrdersCol = collection(db, 'tenants', tenant.id, 'locations', targetLocId, 'orders');
    const queryConstraints: any[] = [orderBy('createdAt', 'desc')];
    if (orderLimit && orderLimit > 0) {
      queryConstraints.push(limit(orderLimit));
    }

    const q = query(branchOrdersCol, ...queryConstraints);

    let recentDocs: Order[] = [];
    let activeRunningDocs: Order[] = [];
    let recentLoaded = false;

    const emitMergedBranchOrders = () => {
      if (!recentLoaded) return;
      const byId = new Map<string, Order>();
      for (const o of recentDocs) {
        if (o?.id) byId.set(o.id, o);
      }
      // Guarantee active RUNNING tables never drop out even if >150 newer orders are created
      for (const ro of activeRunningDocs) {
        if (!ro?.id) continue;
        const existing = byId.get(ro.id);
        const existingStatus = String(existing?.status || '').toUpperCase();
        if (!existing || existingStatus === 'RUNNING') {
          byId.set(ro.id, ro);
        }
      }
      const merged = Array.from(byId.values()).sort((a, b) => getOrderCreatedMs(b) - getOrderCreatedMs(a));
      set({ orders: merged, isLoading: false });
    };

    const unsubscribeRecent = onSnapshot(
      q,
      (snapshot) => {
        const nextRecent: Order[] = [];
        snapshot.forEach((docSnap) => {
          nextRecent.push({ ...docSnap.data(), id: docSnap.id, locationName: locObj?.name } as any);
        });
        recentDocs = nextRecent;
        recentLoaded = true;
        emitMergedBranchOrders();

        // Safety net: if today's orders fill the numeric limit, auto-expand so Today never truncates
        if (orderLimit && orderLimit > 0 && nextRecent.length >= orderLimit) {
          const todayStart = new Date();
          todayStart.setHours(0, 0, 0, 0);
          const oldestMs = getOrderCreatedMs(nextRecent[nextRecent.length - 1]);
          if (oldestMs >= todayStart.getTime() && get().currentLimit === orderLimit) {
            const expandedLimit = orderLimit + 150;
            set({ currentLimit: expandedLimit });
            get().subscribeToOrders(targetLocId, expandedLimit);
          }
        }
      },
      (error) => {
        console.warn("Error fetching branch orders:", error);
        set({ isLoading: false });
      }
    );

    // Companion live query for active RUNNING tables when a numeric limit is used
    let unsubscribeRunning: (() => void) | null = null;
    if (orderLimit && orderLimit > 0) {
      const qRunning = query(branchOrdersCol, where('status', 'in', ['RUNNING', 'running']));
      unsubscribeRunning = onSnapshot(
        qRunning,
        (snapshot) => {
          const nextRunning: Order[] = [];
          snapshot.forEach((docSnap) => {
            nextRunning.push({ ...docSnap.data(), id: docSnap.id, locationName: locObj?.name } as any);
          });
          activeRunningDocs = nextRunning;
          emitMergedBranchOrders();
        },
        (err) => {
          console.warn('Error watching active running tables:', err);
        }
      );
    }

    activeOrdersUnsub = () => {
      unsubscribeRecent();
      if (unsubscribeRunning) unsubscribeRunning();
    };

    return () => {
      orderSubscribersCount--;
      if (orderSubscribersCount <= 0 && activeOrdersUnsub) {
        activeOrdersUnsub();
        activeOrdersUnsub = null;
        currentSubscribedKey = null;
        currentSubscribedLocId = null;
        orderSubscribersCount = 0;
      }
    };
  },
}));
