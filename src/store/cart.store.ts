import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OrderAuditEntry, OrderItem, RemovedOrderItemLog } from '../types/order.types';
import { DBServices } from '../services/firebase/db';
import { useTenantStore } from './tenant.store';

export type CartItem = Omit<OrderItem, 'id' | 'orderId'> & { sentQty?: number };

export interface CartMutationAuditContext {
  reason?: string;
  actorName?: string;
  actorRole?: string;
  stage?: 'PRE_PRINT' | 'POST_PRINT';
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const getCartItemKey = (item: {
  itemId?: string;
  variantId?: string | null;
  variantName?: string | null;
  itemName?: string;
  name?: string;
  selectedOptions?: { optionId: string }[];
  customizationKey?: string;
}): string => {
  const variant = (item.variantId || item.variantName || 'base').trim().toLowerCase();
  const variantLabel = (item.variantName || '').trim().toLowerCase();
  const rawName = (item.itemName || (item as any).name || '').trim();
  let stripped = rawName;
  if (variant && variant !== 'base') {
    stripped = stripped.replace(new RegExp(`\\s*\\(${escapeRegex(variant)}\\)\\s*$`, 'i'), '').trim();
  }
  if (variantLabel && variantLabel !== variant) {
    stripped = stripped.replace(new RegExp(`\\s*\\(${escapeRegex(variantLabel)}\\)\\s*$`, 'i'), '').trim();
  }
  const cleanName = stripped.toLowerCase();
  const id = (item.itemId || '').trim();

  let optKey = item.customizationKey || '';
  if (!optKey && item.selectedOptions && item.selectedOptions.length > 0) {
    optKey = item.selectedOptions.map(o => o.optionId).sort().join('_');
  }
  const customSuffix = optKey ? `:::${optKey}` : '';

  if (cleanName) {
    return `${cleanName}:::${variant}${customSuffix}`;
  }
  return `${id}:::${variant}${customSuffix}`;
};

export const consolidateCartItems = (items: CartItem[]): CartItem[] => {
  if (!Array.isArray(items)) return [];
  const map = new Map<string, CartItem>();
  for (const item of items) {
    if (!item) continue;
    const key = getCartItemKey(item);
    if (!key || key === ':::base') continue;
    if (!map.has(key)) {
      map.set(key, { ...item });
    } else {
      const existing = map.get(key)!;
      existing.qty = (existing.qty || 0) + (item.qty || 0);
      existing.sentQty = (existing.sentQty || 0) + (item.sentQty || 0);
      if (item.note && !existing.note) {
        existing.note = item.note;
      }
      // Prefer master itemId over generic item-0
      if ((!existing.itemId || existing.itemId.startsWith('item-')) && item.itemId && !item.itemId.startsWith('item-')) {
        existing.itemId = item.itemId;
      }
      if (!existing.baseItemId && (item as any).baseItemId) {
        (existing as any).baseItemId = (item as any).baseItemId;
      }
    }
  }
  return Array.from(map.values());
};

const areCartArraysEqual = (a: CartItem[], b: CartItem[]): boolean => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.itemId !== y.itemId ||
      Number(x.qty || 0) !== Number(y.qty || 0) ||
      Number(x.sentQty || 0) !== Number(y.sentQty || 0) ||
      Number(x.price || 0) !== Number(y.price || 0) ||
      (x.variantId || null) !== (y.variantId || null) ||
      (x.customizationKey || null) !== (y.customizationKey || null) ||
      (x.note || '') !== (y.note || '')
    ) {
      return false;
    }
  }
  return true;
};

const syncTimeouts: Record<number, any> = {};
const lastLocalWriteTime: Record<number, number> = {};

const recordLocalWrite = (tableNo: number) => {
  lastLocalWriteTime[tableNo] = Date.now();
};

const shouldIgnoreFirestoreUpdate = (tableNo: number, windowMs: number = 5000): boolean => {
  const lastWrite = lastLocalWriteTime[tableNo] || 0;
  // Ignore Firestore echo while local edit + Firestore persistence settle
  return Date.now() - lastWrite < windowMs;
};

export const wasTableClearedRemotely = (tableNo: number, remoteUpdatedMs: number): boolean => {
  const lastWrite = lastLocalWriteTime[tableNo] || 0;
  if (lastWrite === 0) return true;
  if (remoteUpdatedMs > lastWrite) return true;
  return Date.now() - lastWrite >= 5000;
};

const flushSyncCartNow = (tableNo: number, items: CartItem[], resetBillPrinted: boolean = false) => {
  if (tableNo === 0) return;
  if (syncTimeouts[tableNo]) {
    clearTimeout(syncTimeouts[tableNo]);
    delete syncTimeouts[tableNo];
  }
  const tenantId = useTenantStore.getState().tenant?.id;
  const locationId = useTenantStore.getState().activeLocationId;
  DBServices.updateCart(tableNo, items, tenantId, locationId || undefined, resetBillPrinted).catch(err =>
    console.error(`Failed to flush cart for Table ${tableNo} to Firestore:`, err)
  );
};

const debounceSyncCart = (tableNo: number, items: CartItem[], resetBillPrinted: boolean = false) => {
  if (tableNo === 0) return;
  if (syncTimeouts[tableNo]) {
    clearTimeout(syncTimeouts[tableNo]);
  }
  syncTimeouts[tableNo] = setTimeout(() => {
    const tenantId = useTenantStore.getState().tenant?.id;
    const locationId = useTenantStore.getState().activeLocationId;
    DBServices.updateCart(tableNo, items, tenantId, locationId || undefined, resetBillPrinted).catch(err => 
      console.error(`Failed to sync cart for Table ${tableNo} to Firestore:`, err)
    );
    delete syncTimeouts[tableNo];
  }, 250);
};

const syncRunningOrderToFirestore = (
  tableNo: number,
  cartItems: CartItem[],
  auditDelta?: { removedLog?: RemovedOrderItemLog; auditEntry?: OrderAuditEntry }
) => {
  if (tableNo === 0) return;
  try {
    const { useOrderStore } = require('./order.store');
    const { useTableStore } = require('./table.store');
    const tenantId = useTenantStore.getState().tenant?.id;
    const locationId = useTenantStore.getState().activeLocationId;
    const currentOrders = useOrderStore.getState().orders;
    const runningOrders = currentOrders.filter(
      (o: any) => (o.status === 'RUNNING' || o.status === 'running') && Number(o.tableNo) === Number(tableNo)
    );
    const firestoreItems = cartItems.map(i => ({
      itemId: i.itemId,
      itemName: i.itemName,
      price: i.price,
      qty: i.qty,
      variantId: i.variantId || null,
      variantName: i.variantName || null,
      selectedOptions: i.selectedOptions || null,
      customizationKey: i.customizationKey || null,
      note: i.note || '',
      sentQty: typeof i.sentQty === 'number' ? Math.min(i.sentQty, i.qty) : 0,
    }));

    // Always update tableStore immediately (including cartItems) so stale table.cartItems never leaks back
    useTableStore.setState({
      tables: useTableStore.getState().tables.map((t: any) =>
        Number(t.tableNo) === Number(tableNo)
          ? {
              ...t,
              cartItems: firestoreItems,
              status: firestoreItems.length > 0 ? 'running' : 'available',
              billPrinted: false,
              billNo: null,
            }
          : t
      )
    });

    if (runningOrders.length > 0) {
      const { DBServices } = require('../services/firebase/db');

      if (firestoreItems.length === 0) {
        // Last item removed -> mark running orders CANCELLED while preserving audit & removed item logs
        const primaryOrder = runningOrders[0];
        const prevRemoved = Array.isArray(primaryOrder?.removedItems) ? primaryOrder.removedItems : [];
        const prevAudit = Array.isArray(primaryOrder?.auditLog) ? primaryOrder.auditLog : [];
        const nextRemoved = auditDelta?.removedLog ? [...prevRemoved, auditDelta.removedLog] : prevRemoved;
        const cancelReason = auditDelta?.removedLog?.reason || 'All items removed from order';
        const cancelledBy = auditDelta?.removedLog?.removedBy || 'Staff';
        const cancelledByRole = auditDelta?.removedLog?.removedByRole || 'MANAGER';
        const cancelAudit: OrderAuditEntry = {
          action: 'CANCELLED',
          message: `Order auto-cancelled after removing remaining item(s) by ${cancelledBy}`,
          reason: cancelReason,
          actorName: cancelledBy,
          actorRole: cancelledByRole,
          timestamp: new Date().toISOString(),
        };
        const nextAudit = [
          ...prevAudit,
          ...(auditDelta?.auditEntry ? [auditDelta.auditEntry] : []),
          cancelAudit,
        ];

        const runningIds = new Set(runningOrders.map((o: any) => o.id));
        useOrderStore.setState({
          orders: currentOrders.map((o: any) =>
            runningIds.has(o.id)
              ? {
                  ...o,
                  items: [],
                  totalAmount: 0,
                  subtotal: 0,
                  status: 'CANCELLED',
                  cancelReason,
                  cancelledBy,
                  cancelledByRole,
                  removedItems: o.id === primaryOrder.id ? nextRemoved : o.removedItems,
                  auditLog: o.id === primaryOrder.id ? nextAudit : o.auditLog,
                  billPrinted: false,
                  billNo: null,
                }
              : o
          ),
        });

        for (const ro of runningOrders) {
          if (ro && ro.id) {
            DBServices.updateOrder(ro.id, {
              items: [],
              totalAmount: 0,
              subtotal: 0,
              status: 'CANCELLED',
              cancelReason,
              cancelledBy,
              cancelledByRole,
              cancelledAt: new Date(),
              ...(ro.id === primaryOrder.id ? { removedItems: nextRemoved, auditLog: nextAudit } : {}),
              billPrinted: false,
              billNo: null,
            }, tenantId, ro.locationId || locationId || undefined).catch((err: any) => {
              console.warn('Failed to cancel empty running order:', err);
            });
          }
        }
        return;
      }

      const primaryOrder = runningOrders[0];
      const duplicateOrders = runningOrders.slice(1);
      const duplicateIds = new Set(duplicateOrders.map((o: any) => o.id));
      const newTotal = firestoreItems.reduce((s, i) => s + (i.price * i.qty), 0);
      const prevRemoved = Array.isArray(primaryOrder?.removedItems) ? primaryOrder.removedItems : [];
      const prevAudit = Array.isArray(primaryOrder?.auditLog) ? primaryOrder.auditLog : [];
      const nextRemoved = auditDelta?.removedLog ? [...prevRemoved, auditDelta.removedLog] : prevRemoved;
      const nextAudit = auditDelta?.auditEntry ? [...prevAudit, auditDelta.auditEntry] : prevAudit;

      // 1. Immediately update local order store optimistically so memory has fresh items
      // When items or quantities change, reset billPrinted to false so a fresh bill can be printed
      const updatedOrders = currentOrders
        .filter((o: any) => !duplicateIds.has(o.id))
        .map((o: any) =>
          o.id === primaryOrder.id
            ? {
                ...o,
                items: firestoreItems,
                removedItems: nextRemoved,
                auditLog: nextAudit,
                totalAmount: newTotal,
                subtotal: newTotal,
                billPrinted: false,
                billNo: null,
              }
            : o
        );
      useOrderStore.setState({ orders: updatedOrders });

      // 2. Persist primary running order to Firestore and cancel any duplicate running orders
      if (primaryOrder.id) {
        DBServices.updateOrder(primaryOrder.id, {
          items: firestoreItems,
          removedItems: nextRemoved,
          auditLog: nextAudit,
          totalAmount: newTotal,
          subtotal: newTotal,
          billPrinted: false,
          billNo: null,
        }, tenantId, primaryOrder.locationId || locationId || undefined).catch((err: any) => {
          console.warn('Failed to sync cart changes to running order:', err);
        });
      }

      for (const dup of duplicateOrders) {
        if (dup && dup.id) {
          DBServices.updateOrder(dup.id, {
            items: [],
            status: 'CANCELLED',
            billPrinted: false,
            billNo: null,
          }, tenantId, dup.locationId || locationId || undefined).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.warn('Failed to sync cart changes to running order:', err);
  }
};

export interface ClearCartOptions {
  cancelRunning?: boolean;
  skipRemote?: boolean;
}

export interface RemoteTableClearMeta {
  isAvailable: boolean;
  updatedMs: number;
}

interface CartState {
  carts: Record<number, CartItem[]>;
  setCarts: (carts: Record<number, CartItem[]>) => void;
  syncRemoteCarts: (remoteCarts: Record<number, CartItem[]>, clearedTablesMeta?: Record<number, RemoteTableClearMeta>) => void;
  syncRunningOrderItems: (tableNo: number, confirmedItems: CartItem[]) => void;
  addItem: (tableNo: number, item: Omit<OrderItem, 'id' | 'orderId'>) => void;
  removeItem: (tableNo: number, itemId: string, variantId?: string | null, customizationKey?: string | null, auditContext?: CartMutationAuditContext) => void;
  updateQuantity: (tableNo: number, itemId: string, qty: number, variantId?: string | null, customizationKey?: string | null, auditContext?: CartMutationAuditContext) => void;
  updateNote: (tableNo: number, itemId: string, note: string, variantId?: string | null, customizationKey?: string | null) => void;
  markAsSent: (tableNo: number) => void;
  discardDraftItems: (tableNo: number) => void;
  clearCart: (tableNo: number, options?: ClearCartOptions) => void;
  getCart: (tableNo: number) => CartItem[];
  resetLocalCarts: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      carts: {},
      resetLocalCarts: () => {
        Object.keys(syncTimeouts).forEach((k) => {
          clearTimeout(syncTimeouts[Number(k)]);
          delete syncTimeouts[Number(k)];
        });
        set({ carts: {} });
      },
      getCart: (tableNo) => consolidateCartItems(get().carts[tableNo] || []),
      setCarts: (carts) => {
        const currentCarts = get().carts;
        const updatedCarts = { ...currentCarts };
        let hasChanges = false;

        Object.keys(carts).forEach((tableKey) => {
          const tableNo = Number(tableKey);
          if (!shouldIgnoreFirestoreUpdate(tableNo)) {
            const rawIncoming = carts[tableNo] || [];
            const current = currentCarts[tableNo] || [];
            if (rawIncoming.length === 0 && current.length === 0) return;
            const incoming = consolidateCartItems(rawIncoming);
            if (!areCartArraysEqual(current, incoming)) {
              updatedCarts[tableNo] = incoming;
              hasChanges = true;
            }
          }
        });

        if (hasChanges) {
          set({ carts: updatedCarts });
        }
      },
      syncRemoteCarts: (remoteCarts, clearedTablesMeta) => {
        const currentCarts = get().carts;
        const updatedCarts = { ...currentCarts };
        let hasChanges = false;

        let runningOrdersByTable: Record<number, any[]> = {};
        try {
          const { useOrderStore } = require('./order.store');
          const allOrders = useOrderStore.getState().orders || [];
          for (const o of allOrders) {
            if ((o.status === 'RUNNING' || o.status === 'running') && o.tableNo !== undefined && o.tableNo !== null) {
              const tNo = Number(o.tableNo);
              if (!runningOrdersByTable[tNo]) runningOrdersByTable[tNo] = o.items || [];
            }
          }
        } catch (_) {}

        Object.keys(remoteCarts).forEach((tableKey) => {
          const tableNo = Number(tableKey);
          const rawIncoming = remoteCarts[tableNo] || [];
          const current = consolidateCartItems(currentCarts[tableNo] || []);
          const meta = clearedTablesMeta?.[tableNo];
          const runningItemsForTable = runningOrdersByTable[tableNo] || [];

          // If another device settled/freed this table AFTER our last local write, always force-clear stale items
          if (
            meta?.isAvailable &&
            rawIncoming.length === 0 &&
            current.length > 0 &&
            runningItemsForTable.length === 0 &&
            wasTableClearedRemotely(tableNo, meta.updatedMs || 0)
          ) {
            if (syncTimeouts[tableNo]) {
              clearTimeout(syncTimeouts[tableNo]);
              delete syncTimeouts[tableNo];
            }
            updatedCarts[tableNo] = [];
            hasChanges = true;
            return;
          }

          if (!shouldIgnoreFirestoreUpdate(tableNo)) {
            if (rawIncoming.length === 0 && current.length === 0) return;

            const existingSentMap = new Map<string, number>();
            for (const c of current) {
              existingSentMap.set(getCartItemKey(c), Number(c.sentQty || 0));
            }
            const runningSentMap = new Map<string, number>();
            for (const r of runningItemsForTable) {
              const k = getCartItemKey(r);
              runningSentMap.set(k, (runningSentMap.get(k) || 0) + Number(r.sentQty ?? 0));
            }

            // Never let a stale table.cartItems snapshot downgrade confirmed sentQty back to 0
            const incoming = consolidateCartItems(rawIncoming).map(item => {
              const key = getCartItemKey(item);
              const qty = Number(item.qty || 1);
              const incomingSent = Number(item.sentQty ?? 0);
              const prevSent = existingSentMap.get(key) || 0;
              const runSent = runningSentMap.get(key) || 0;
              const safeSent = Math.min(qty, Math.max(incomingSent, prevSent, runSent));
              return { ...item, sentQty: safeSent };
            });

            if (!areCartArraysEqual(current, incoming)) {
              updatedCarts[tableNo] = incoming;
              hasChanges = true;
            }
          }
        });

        if (hasChanges) {
          set({ carts: updatedCarts });
        }
      },
      syncRunningOrderItems: (tableNo, confirmedItems) => {
        if (tableNo === 0) return;
        const isLocalEditCooldown = shouldIgnoreFirestoreUpdate(tableNo);
        const currentCarts = get().carts;
        const rawTableCart = currentCarts[tableNo] || [];

        // If local cart is currently empty (e.g. freshly opening this table), initialize directly
        if (rawTableCart.length === 0) {
          if (confirmedItems.length > 0 && !isLocalEditCooldown) {
            set({
              carts: {
                ...currentCarts,
                [tableNo]: consolidateCartItems(confirmedItems),
              }
            });
          }
          return;
        }

        // 1. First consolidate any duplicate rows that might already exist in tableCart
        const consolidatedLocal = consolidateCartItems(rawTableCart);

        // Map existing local items by composite key (itemId + variant)
        const localMap = new Map<string, CartItem>();
        for (const item of consolidatedLocal) {
          localMap.set(getCartItemKey(item), item);
        }

        // Map confirmed items from running order by composite key
        const confirmedMap = new Map<string, CartItem>();
        for (const item of confirmedItems) {
          if (!item || !item.itemId) continue;
          const key = getCartItemKey(item);
          const confQty = item.qty || 1;
          const confSentQty = typeof item.sentQty === 'number' ? item.sentQty : 0;

          if (!confirmedMap.has(key)) {
            confirmedMap.set(key, {
              ...item,
              qty: confQty,
              sentQty: confSentQty,
            });
          } else {
            const existing = confirmedMap.get(key)!;
            existing.qty += confQty;
            existing.sentQty = (existing.sentQty || 0) + confSentQty;
          }
        }

        // 2. Build merged cart:
        // During active local edit cooldown, keep local quantities intact but ALWAYS upgrade sentQty from confirmed runningOrder.
        // When idle, sync quantities, confirmed sentQty, and items added by other devices (staff/admin/QR).
        const merged: CartItem[] = [];

        for (const [key, localItem] of localMap.entries()) {
          const confItem = confirmedMap.get(key);
          if (confItem) {
            const localQty = Number(localItem.qty || 1);
            const confQty = Number(confItem.qty || 1);
            const localSent = Number(localItem.sentQty || 0);
            const confSent = Number(confItem.sentQty ?? 0);
            const mergedQty = isLocalEditCooldown ? localQty : Math.max(localQty, confQty);
            const mergedSent = Math.min(mergedQty, Math.max(localSent, confSent));
            merged.push({
              ...confItem,
              ...localItem,
              qty: mergedQty,
              sentQty: mergedSent,
              note: localItem.note || confItem.note || '',
            });
          } else if (isLocalEditCooldown || Number(localItem.sentQty || 0) === 0) {
            // Keep unconfirmed draft addition (or any local item during active edit cooldown)
            merged.push({ ...localItem });
          }
        }

        // Merge items added or sent by another device (staff mobile, admin terminal, or QR self-order)
        if (!isLocalEditCooldown) {
          for (const [key, confItem] of confirmedMap.entries()) {
            if (!localMap.has(key)) {
              merged.push({
                ...confItem,
                sentQty: Number(confItem.sentQty ?? 0),
              });
            }
          }
        }

        // Only update if different (fast O(N) check without JSON serialization)
        const finalMerged = consolidateCartItems(merged);
        if (!areCartArraysEqual(rawTableCart, finalMerged)) {
          set({
            carts: {
              ...currentCarts,
              [tableNo]: finalMerged,
            }
          });
        }
      },
      addItem: (tableNo, item) => {
        recordLocalWrite(tableNo);
        const currentCarts = get().carts;
        const tableCart = consolidateCartItems(currentCarts[tableNo] || []);
        const itemKey = getCartItemKey(item);
        const existingIndex = tableCart.findIndex(i => getCartItemKey(i) === itemKey);
        const addQty = Math.max(1, Number(item.qty || 1));
        let newItems: CartItem[];
        if (existingIndex >= 0) {
          newItems = tableCart.map((i, idx) => 
            idx === existingIndex ? { ...i, qty: (i.qty || 0) + addQty } : i
          );
        } else {
          newItems = [...tableCart, { ...item, qty: addQty, sentQty: 0 }];
        }
        set({
          carts: {
            ...currentCarts,
            [tableNo]: newItems
          }
        });
        debounceSyncCart(tableNo, newItems);

        let addAuditDelta: { auditEntry?: OrderAuditEntry } | undefined;
        try {
          const { useAuthStore } = require('./auth.store');
          const actor = useAuthStore.getState().user;
          const nowIso = new Date().toISOString();
          addAuditDelta = {
            auditEntry: {
              action: existingIndex >= 0 ? 'ITEM_QTY_INCREASED' : 'ITEM_ADDED',
              message: `Added ${addQty}x ${item.itemName}${item.variantName ? ` (${item.variantName})` : ''}`,
              actorName: actor?.name || 'Staff',
              actorRole: actor?.role || undefined,
              timestamp: nowIso,
            },
          };
        } catch (_) {}

        // Also update the running order in Firestore so added items & audit trail persist
        syncRunningOrderToFirestore(tableNo, newItems, addAuditDelta);

        // Ensure table status is set to 'running' in local store and Firestore
        if (tableNo !== 0) {
          try {
            const { useTableStore } = require('./table.store');
            const tables = useTableStore.getState().tables;
            const targetTable = tables.find((t: any) => Number(t.tableNo) === Number(tableNo));
            if (targetTable && targetTable.status !== 'running') {
              useTableStore.setState({
                tables: tables.map((t: any) =>
                  Number(t.tableNo) === Number(tableNo) ? { ...t, status: 'running' } : t
                )
              });
              const tenantId = useTenantStore.getState().tenant?.id;
              const locationId = useTenantStore.getState().activeLocationId;
              DBServices.updateTableStatusByNo(tableNo, 'running', tenantId, locationId || undefined).catch(() => {});
            }
          } catch (_) {}
        }
      },
      removeItem: (tableNo, itemId, variantId, customizationKey, auditContext) => {
        recordLocalWrite(tableNo);
        const currentCarts = get().carts;
        const tableCart = consolidateCartItems(currentCarts[tableNo] || []);
        const hasVariantFilter = variantId !== undefined && variantId !== null && variantId !== '';
        const hasCustomFilter = customizationKey !== undefined && customizationKey !== null && customizationKey !== '';
        const checkItemMatches = (i: CartItem): boolean => {
          const vMatch = hasVariantFilter
            ? (i.variantId === variantId || i.variantName === variantId)
            : true;
          if (!vMatch) return false;
          const cMatch = hasCustomFilter
            ? (i.customizationKey === customizationKey)
            : true;
          if (!cMatch) return false;
          if (i.itemId === itemId) return true;
          if ((i as any).baseItemId === itemId) return true;
          if (i.itemName && itemId && i.itemName.trim().toLowerCase() === itemId.trim().toLowerCase()) return true;
          return false;
        };
        const removedMatched = tableCart.filter(checkItemMatches);
        const newItems = tableCart.filter(i => !checkItemMatches(i));
        set({
          carts: {
            ...currentCarts,
            [tableNo]: newItems
          }
        });
        // Flush immediately so navigating back or table snapshots never resurrect the removed item
        flushSyncCartNow(tableNo, newItems, true);
        let auditDelta: { removedLog?: RemovedOrderItemLog; auditEntry?: OrderAuditEntry } | undefined;
        if (auditContext?.reason && removedMatched.length > 0) {
          const primary = removedMatched[0];
          const removedQty = removedMatched.reduce((sum, it) => sum + (it.qty || 1), 0);
          const nowIso = new Date().toISOString();
          auditDelta = {
            removedLog: {
              itemId: primary.itemId,
              itemName: primary.itemName,
              variantName: primary.variantName || undefined,
              removedQty,
              price: Number(primary.price || 0),
              reason: auditContext.reason,
              removedBy: auditContext.actorName || 'Manager',
              removedByRole: auditContext.actorRole,
              removedAt: nowIso,
              stage: auditContext.stage,
            },
            auditEntry: {
              action: 'ITEM_REMOVED',
              message: `Removed ${removedQty}x ${primary.itemName}${primary.variantName ? ` (${primary.variantName})` : ''}`,
              reason: auditContext.reason,
              actorName: auditContext.actorName || 'Manager',
              actorRole: auditContext.actorRole,
              timestamp: nowIso,
            },
          };
        }
        // Also update the running order in Firestore so the removal & audit log persist
        syncRunningOrderToFirestore(tableNo, newItems, auditDelta);
      },
      updateQuantity: (tableNo, itemId, qty, variantId, customizationKey, auditContext) => {
        recordLocalWrite(tableNo);
        const currentCarts = get().carts;
        const tableCart = consolidateCartItems(currentCarts[tableNo] || []);
        const hasVariantFilter = variantId !== undefined && variantId !== null && variantId !== '';
        const hasCustomFilter = customizationKey !== undefined && customizationKey !== null && customizationKey !== '';

        const checkItemMatches = (i: CartItem): boolean => {
          const vMatch = hasVariantFilter
            ? (i.variantId === variantId || i.variantName === variantId)
            : true;
          if (!vMatch) return false;
          const cMatch = hasCustomFilter
            ? (i.customizationKey === customizationKey)
            : true;
          if (!cMatch) return false;
          if (i.itemId === itemId) return true;
          if ((i as any).baseItemId === itemId) return true;
          if (i.itemName && itemId && i.itemName.trim().toLowerCase() === itemId.trim().toLowerCase()) return true;
          return false;
        };

        const prevMatched = tableCart.find(checkItemMatches);
        let newItems: CartItem[];
        if (qty <= 0) {
          newItems = tableCart.filter(i => !checkItemMatches(i));
        } else {
          let updated = false;
          newItems = tableCart.map(i => {
            if (checkItemMatches(i) && !updated) {
              updated = true;
              const currentSent = typeof i.sentQty === 'number' ? i.sentQty : 0;
              // Preserve original sentQty baseline so decreasing and increasing does not falsely trigger Send KOT
              return { ...i, qty, sentQty: currentSent };
            }
            return i;
          });
        }

        set({
          carts: {
            ...currentCarts,
            [tableNo]: newItems
          }
        });
        flushSyncCartNow(tableNo, newItems, true);
        let auditDelta: { removedLog?: RemovedOrderItemLog; auditEntry?: OrderAuditEntry } | undefined;
        if (prevMatched && qty !== (prevMatched.qty || 1)) {
          if (auditContext?.reason && qty < (prevMatched.qty || 1)) {
            const removedQty = Math.max(1, (prevMatched.qty || 1) - Math.max(0, qty));
            const nowIso = new Date().toISOString();
            auditDelta = {
              removedLog: {
                itemId: prevMatched.itemId,
                itemName: prevMatched.itemName,
                variantName: prevMatched.variantName || undefined,
                removedQty,
                price: Number(prevMatched.price || 0),
                reason: auditContext.reason,
                removedBy: auditContext.actorName || 'Manager',
                removedByRole: auditContext.actorRole,
                removedAt: nowIso,
                stage: auditContext.stage,
              },
              auditEntry: {
                action: qty <= 0 ? 'ITEM_REMOVED' : 'ITEM_QTY_REDUCED',
                message: qty <= 0
                  ? `Removed ${removedQty}x ${prevMatched.itemName}${prevMatched.variantName ? ` (${prevMatched.variantName})` : ''}`
                  : `Reduced ${prevMatched.itemName}${prevMatched.variantName ? ` (${prevMatched.variantName})` : ''} from ${prevMatched.qty} to ${qty}`,
                reason: auditContext.reason,
                actorName: auditContext.actorName || 'Manager',
                actorRole: auditContext.actorRole,
                timestamp: nowIso,
              },
            };
          } else if (qty > (prevMatched.qty || 1)) {
            try {
              const { useAuthStore } = require('./auth.store');
              const actor = useAuthStore.getState().user;
              const addedDiff = qty - (prevMatched.qty || 1);
              auditDelta = {
                auditEntry: {
                  action: 'ITEM_QTY_INCREASED',
                  message: `Increased ${prevMatched.itemName}${prevMatched.variantName ? ` (${prevMatched.variantName})` : ''} from ${prevMatched.qty} to ${qty} (+${addedDiff})`,
                  actorName: actor?.name || 'Staff',
                  actorRole: actor?.role || undefined,
                  timestamp: new Date().toISOString(),
                },
              };
            } catch (_) {}
          }
        }
        // Also update the running order in Firestore so the quantity change & audit log persist
        syncRunningOrderToFirestore(tableNo, newItems, auditDelta);
      },
      updateNote: (tableNo, itemId, note, variantId, customizationKey) => {
        recordLocalWrite(tableNo);
        const currentCarts = get().carts;
        const tableCart = consolidateCartItems(currentCarts[tableNo] || []);
        let updated = false;
        const newItems = tableCart.map(i => {
          const vMatch = (variantId !== undefined && variantId !== null)
            ? (i.variantId === variantId || i.variantName === variantId)
            : true;
          const cMatch = (customizationKey !== undefined && customizationKey !== null)
            ? (i.customizationKey === customizationKey)
            : true;
          const idMatch = i.itemId === itemId || (i as any).baseItemId === itemId;
          if (idMatch && vMatch && cMatch && !updated) {
            updated = true;
            return { ...i, note };
          }
          return i;
        });
        set({
          carts: {
            ...currentCarts,
            [tableNo]: newItems
          }
        });
        debounceSyncCart(tableNo, newItems);
        // Also update the running order in Firestore so note changes persist
        syncRunningOrderToFirestore(tableNo, newItems);
      },
      markAsSent: (tableNo) => {
        recordLocalWrite(tableNo);
        const currentCarts = get().carts;
        const tableCart = consolidateCartItems(currentCarts[tableNo] || []);
        const newItems = tableCart.map(i => ({ ...i, sentQty: i.qty }));
        set({
          carts: {
            ...currentCarts,
            [tableNo]: newItems
          }
        });
        if (syncTimeouts[tableNo]) {
          clearTimeout(syncTimeouts[tableNo]);
          delete syncTimeouts[tableNo];
        }
        const tenantId = useTenantStore.getState().tenant?.id;
        const locationId = useTenantStore.getState().activeLocationId;
        DBServices.updateCart(tableNo, newItems, tenantId, locationId || undefined).catch(err => 
          console.error("Failed to sync markAsSent to Firestore:", err)
        );
        // Persist all items with sentQty = qty to Firestore running order & local orderStore
        syncRunningOrderToFirestore(tableNo, newItems);
      },
      discardDraftItems: (tableNo) => {
        recordLocalWrite(tableNo);
        const currentCarts = get().carts;
        const tableCart = consolidateCartItems(currentCarts[tableNo] || []);
        const confirmedOnly = tableCart
          .filter(i => Number(i.sentQty || 0) > 0)
          .map(i => ({ ...i, qty: Number(i.sentQty) }));
        set({
          carts: {
            ...currentCarts,
            [tableNo]: confirmedOnly,
          }
        });
        flushSyncCartNow(tableNo, confirmedOnly, true);
        syncRunningOrderToFirestore(tableNo, confirmedOnly);
      },
      clearCart: (tableNo, options) => {
        const cancelRunning = options?.cancelRunning !== false;
        const skipRemote = options?.skipRemote === true;
        recordLocalWrite(tableNo);
        const currentCarts = get().carts;
        set({
          carts: {
            ...currentCarts,
            [tableNo]: []
          }
        });
        if (syncTimeouts[tableNo]) {
          clearTimeout(syncTimeouts[tableNo]);
          delete syncTimeouts[tableNo];
        }
        if (skipRemote) return;

        const tenantId = useTenantStore.getState().tenant?.id;
        const locationId = useTenantStore.getState().activeLocationId;

        // 1. Clear remote draft cart in Firestore
        DBServices.updateCart(tableNo, [], tenantId, locationId || undefined).catch(err =>
          console.error("Failed to sync clearCart to Firestore:", err)
        );

        // 2. If tableNo !== 0, reset table to available (and only cancel running orders when explicitly requested)
        if (tableNo !== 0) {
          try {
            const { useOrderStore } = require('./order.store');
            const { useTableStore } = require('./table.store');

            if (cancelRunning) {
              const currentOrders = useOrderStore.getState().orders;
              const runningOrders = currentOrders.filter(
                (o: any) => (o.status === 'RUNNING' || o.status === 'running') && Number(o.tableNo) === Number(tableNo)
              );

              for (const ro of runningOrders) {
                if (ro && ro.id) {
                  DBServices.updateOrderStatus(ro.id, 'CANCELLED', tenantId, ro.locationId || locationId || undefined).catch((err: any) =>
                    console.warn('Failed to cancel running order on clearCart:', err)
                  );
                }
              }

              if (runningOrders.length > 0) {
                const runningIds = new Set(runningOrders.map((ro: any) => ro.id));
                useOrderStore.setState({
                  orders: currentOrders.map((o: any) =>
                    runningIds.has(o.id) ? { ...o, status: 'CANCELLED' } : o
                  )
                });
              }
            }

            // Reset table to available in local store & Firestore
            const currentTables = useTableStore.getState().tables;
            const targetTable = currentTables.find((t: any) => Number(t.tableNo) === Number(tableNo));
            useTableStore.setState({
              tables: currentTables.map((t: any) =>
                Number(t.tableNo) === Number(tableNo)
                  ? { ...t, status: 'available', billPrinted: false, billNo: null, cartItems: [] }
                  : t
              )
            });

            if (targetTable && targetTable.id) {
              DBServices.updateTableStatus(targetTable.id, 'available', tenantId, locationId || undefined).catch(() => {});
            }
            DBServices.updateTableStatusByNo(tableNo, 'available', tenantId, locationId || undefined).catch((err: any) =>
              console.warn('Failed to reset table status to available on clearCart:', err)
            );
          } catch (tableErr) {
            console.warn('Error resetting table on clearCart:', tableErr);
          }
        }
      },
    }),
    {
      name: 'cart-storage',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
