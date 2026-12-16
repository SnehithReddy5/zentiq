import {
  collection,
  addDoc,
  updateDoc,
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
  deleteDoc,
  query,
  where,
  getDocs,
  onSnapshot,
  orderBy,
  runTransaction,
  writeBatch,
  limit,
  arrayUnion,
} from 'firebase/firestore';
import { db } from './config';
export function cleanFirestoreData<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }
  if (Array.isArray(data)) {
    return data.map(item => cleanFirestoreData(item)) as unknown as T;
  }
  if (typeof data === 'object' && !(data instanceof Date)) {
    if ((data as any)._methodName || (data as any).constructor?.name === 'FieldValue') {
      return data;
    }
    const clean: Record<string, any> = {};
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        clean[key] = cleanFirestoreData(value);
      }
    }
    return clean as T;
  }
  return data;
}

import { Table } from '../../types/table.types';
import { MenuCategory, MenuItem } from '../../types/menu.types';
import { Order, OrderItem } from '../../types/order.types';
import { TenantProfile, TenantBranding, TenantFeatures, Location } from '../../types/tenant.types';
import { InventoryItem, InventoryLog } from '../../types/inventory.types';
import {
  CKProfile,
  CKPartner,
  CKMenuItem,
  CKOrder,
  CKOrderStatus,
  CKPaymentStatus,
  CKPartnerStatus,
} from '../../types/centralKitchen.types';

export const DBServices = {
  // Scoped path helpers
  getTenantRef(tenantId: string) {
    return doc(db, 'tenants', tenantId);
  },

  getLocationRef(tenantId: string, locationId: string) {
    return doc(db, 'tenants', tenantId, 'locations', locationId);
  },

  // 1. Tenant & Profile
  async getTenantProfile(tenantId: string): Promise<TenantProfile | null> {
    const snap = await getDoc(this.getTenantRef(tenantId));
    if (snap.exists()) {
      return { ...snap.data(), id: snap.id } as TenantProfile;
    }
    return null;
  },

  async updateTenantBranding(tenantId: string, branding: Partial<TenantBranding>): Promise<void> {
    const brandingRef = doc(db, 'tenants', tenantId, 'branding', 'config');
    await setDoc(brandingRef, branding, { merge: true });
  },

  async getTenantBranding(tenantId: string): Promise<TenantBranding | null> {
    const brandingRef = doc(db, 'tenants', tenantId, 'branding', 'config');
    const snap = await getDoc(brandingRef);
    if (snap.exists()) {
      return snap.data() as TenantBranding;
    }
    return null;
  },

  async getTenantFeatures(tenantId: string): Promise<TenantFeatures | null> {
    const featRef = doc(db, 'tenants', tenantId, 'features', 'config');
    const snap = await getDoc(featRef);
    if (snap.exists()) {
      return snap.data() as TenantFeatures;
    }
    return null;
  },

  async updateTenantFeatures(tenantId: string, features: Partial<TenantFeatures>): Promise<void> {
    const featRef = doc(db, 'tenants', tenantId, 'features', 'config');
    await setDoc(featRef, features, { merge: true });
  },

  async updateLocationFeatures(tenantId: string, locationId: string, features: Partial<TenantFeatures>): Promise<void> {
    const locRef = doc(db, 'tenants', tenantId, 'locations', locationId);
    await setDoc(locRef, { features, updatedAt: serverTimestamp() }, { merge: true });
    // Also save subcollection config for direct listeners/fallbacks
    const featRef = doc(db, 'tenants', tenantId, 'locations', locationId, 'features', 'config');
    await setDoc(featRef, { ...features, updatedAt: serverTimestamp() }, { merge: true });
  },

  async getLocationFeatures(tenantId: string, locationId: string): Promise<Partial<TenantFeatures> | null> {
    const locRef = doc(db, 'tenants', tenantId, 'locations', locationId);
    const snap = await getDoc(locRef);
    if (snap.exists() && snap.data()?.features) {
      return snap.data().features as Partial<TenantFeatures>;
    }
    const featRef = doc(db, 'tenants', tenantId, 'locations', locationId, 'features', 'config');
    const fSnap = await getDoc(featRef);
    if (fSnap.exists()) {
      return fSnap.data() as Partial<TenantFeatures>;
    }
    return null;
  },

  async updateLocationPrinterSettings(tenantId: string, locationId: string, settings: any): Promise<void> {
    const locRef = doc(db, 'tenants', tenantId, 'locations', locationId);
    await setDoc(locRef, { printerSettings: settings, updatedAt: serverTimestamp() }, { merge: true });
    const pRef = doc(db, 'tenants', tenantId, 'locations', locationId, 'settings', 'printer');
    await setDoc(pRef, { ...settings, updatedAt: serverTimestamp() }, { merge: true });
  },

  async getLocationPrinterSettings(tenantId: string, locationId: string): Promise<any | null> {
    const locRef = doc(db, 'tenants', tenantId, 'locations', locationId);
    const snap = await getDoc(locRef);
    if (snap.exists() && snap.data()?.printerSettings) {
      return snap.data().printerSettings;
    }
    const pRef = doc(db, 'tenants', tenantId, 'locations', locationId, 'settings', 'printer');
    const pSnap = await getDoc(pRef);
    if (pSnap.exists()) {
      return pSnap.data();
    }
    return null;
  },

  // 2. Locations & Licensing
  async requestLocation(tenantId: string, requestData: { locationName: string; address: string; phone: string; requestedByUserId: string }): Promise<void> {
    const reqRef = doc(collection(db, 'tenants', tenantId, 'locationRequests'));
    await setDoc(reqRef, {
      ...requestData,
      id: reqRef.id,
      tenantId,
      status: 'REQUESTED',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  },

  async createLocationWithAdmin(
    tenantId: string,
    locationData: {
      name: string;
      address: string;
      phone: string;
    },
    branchAdminData?: {
      name: string;
      mobile: string;
      password: string;
    },
    cloneFromLocationId?: string
  ): Promise<string> {
    const locCol = collection(db, 'tenants', tenantId, 'locations');
    const locRef = doc(locCol);
    const locId = locRef.id;

    // 1. Create Location document with isolated defaults
    const newLocationPayload = {
      id: locId,
      tenantId,
      name: locationData.name.trim(),
      address: locationData.address.trim(),
      phone: locationData.phone.trim(),
      status: 'ACTIVE',
      features: {
        tablesEnabled: true,
        dineInEnabled: true,
        pickupEnabled: true,
        paymentsEnabled: true,
        cashEnabled: true,
        upiEnabled: true,
        cardEnabled: true,
        customPaymentMethods: [],
        splitPaymentsEnabled: true,
        autoMenuImagesEnabled: false,
      },
      printerSettings: {
        printerType: 'LAN',
        printerWorkflowMode: 'RESTAURANT',
        printerName: 'Billing Thermal Printer',
        ipAddress: '',
        port: 9100,
        kitchenPrinterType: 'LAN',
        kitchenPrinterName: '',
        kitchenIpAddress: '',
        kitchenPort: 9100,
        paperWidth: '80mm_48',
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(locRef, newLocationPayload);

    // 2. Subcollections for features and printer
    const featRef = doc(db, 'tenants', tenantId, 'locations', locId, 'features', 'config');
    await setDoc(featRef, newLocationPayload.features);

    const printerRef = doc(db, 'tenants', tenantId, 'locations', locId, 'settings', 'printer');
    await setDoc(printerRef, newLocationPayload.printerSettings);

    // 3. Create dedicated Branch Admin account if provided
    if (branchAdminData && branchAdminData.mobile?.trim() && branchAdminData.password?.trim()) {
      const cleanUsername = branchAdminData.mobile.trim().toLowerCase();
      await this.addUser({
        name: branchAdminData.name.trim() || `${locationData.name} Admin`,
        mobile: cleanUsername,
        password: branchAdminData.password.trim(),
        role: 'ADMIN',
        tenantId,
        locationIds: [locId],
        assignedLocationId: locId,
      }, tenantId);
    }

    // 4. Optionally clone menu items as initial starter template
    if (cloneFromLocationId) {
      try {
        await this.copyMenuFromLocation(tenantId, cloneFromLocationId, locId);
      } catch (cloneErr) {
        console.warn('Could not copy menu items during branch creation:', cloneErr);
      }
    }

    return locId;
  },

  async copyMenuFromLocation(tenantId: string, sourceLocId: string, targetLocId: string): Promise<number> {
    const srcCatCol = collection(db, 'tenants', tenantId, 'locations', sourceLocId, 'menuCategories');
    const srcItemsCol = collection(db, 'tenants', tenantId, 'locations', sourceLocId, 'menuItems');
    const targetCatCol = collection(db, 'tenants', tenantId, 'locations', targetLocId, 'menuCategories');
    const targetItemsCol = collection(db, 'tenants', tenantId, 'locations', targetLocId, 'menuItems');

    const catSnap = await getDocs(srcCatCol);
    const catIdMap: Record<string, string> = {};

    const batch = writeBatch(db);
    catSnap.forEach(d => {
      const data = d.data();
      const newCatRef = doc(targetCatCol);
      catIdMap[d.id] = newCatRef.id;
      batch.set(newCatRef, { ...data, id: newCatRef.id });
    });

    const itemsSnap = await getDocs(srcItemsCol);
    let count = 0;
    itemsSnap.forEach(d => {
      const data = d.data();
      const newItemRef = doc(targetItemsCol);
      const mappedCatId = data.categoryId ? (catIdMap[data.categoryId] || data.categoryId) : '';
      batch.set(newItemRef, {
        ...data,
        id: newItemRef.id,
        categoryId: mappedCatId,
      });
      count++;
    });

    await batch.commit();
    return count;
  },

  async getApprovedLocations(tenantId: string): Promise<Location[]> {
    const q = query(
      collection(db, 'tenants', tenantId, 'locations'),
      where('status', '==', 'ACTIVE')
    );
    const snap = await getDocs(q);
    const locations: Location[] = [];
    snap.forEach((d) => locations.push({ ...d.data(), id: d.id } as Location));
    return locations;
  },

  // 3. Monotonic Sequence Counter (Atomic transaction with fast offline/timeout fallback)
  async getNextSequenceNumber(tenantId?: string, locationId?: string): Promise<number> {
    const seqRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'settings', 'sequence')
      : doc(db, 'settings', 'sequence');

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    let fallbackMode: 'CONTINUOUS' | 'DAILY_RESET' = 'CONTINUOUS';
    try {
      const { usePrinterStore } = require('../../store/printer.store');
      fallbackMode = usePrinterStore.getState().settings?.kotNumberMode || 'CONTINUOUS';
    } catch (_) {}

    const runTx = runTransaction(db, async (tx) => {
      const docSnap = await tx.get(seqRef);
      const data = docSnap.exists() ? docSnap.data() : {};
      const effectiveMode: 'CONTINUOUS' | 'DAILY_RESET' = data.kotNumberMode || fallbackMode;

      let nextSeq = 1;
      if (docSnap.exists()) {
        const prevVal = Number(data.value || 0);
        const lastDate = String(data.lastDate || '');
        if (effectiveMode === 'DAILY_RESET' && lastDate !== todayKey) {
          nextSeq = 1;
        } else {
          nextSeq = prevVal + 1;
        }
      }

      tx.set(seqRef, {
        value: nextSeq,
        lastDate: todayKey,
        kotNumberMode: effectiveMode,
      }, { merge: true });

      return nextSeq;
    });

    // Guard against slow network stalls so KOT printing never blocks indefinitely
    let timeoutHandle: any = null;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => reject(new Error('Sequence number timeout')), 3500);
    });

    try {
      return await Promise.race([runTx, timeoutPromise]);
    } catch (err) {
      console.warn('Atomic sequence fallback used due to slow/offline DB:', (err as any)?.message);
      return Number(String(Date.now()).slice(-5));
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }
  },

  async updateSequenceSettings(
    kotNumberMode: 'CONTINUOUS' | 'DAILY_RESET',
    tenantId?: string,
    locationId?: string,
    resetNow: boolean = false
  ): Promise<void> {
    const seqRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'settings', 'sequence')
      : doc(db, 'settings', 'sequence');

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    await setDoc(seqRef, {
      kotNumberMode,
      ...(resetNow ? { value: 0, lastDate: todayKey } : {}),
    }, { merge: true });
  },

  // 4. Tables with Concurrency Locking
  async claimTableTransaction(
    tableId: string,
    orderId: string,
    tenantId?: string,
    locationId?: string
  ): Promise<{ success: boolean; message?: string }> {
    let tableRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'tables', tableId)
      : doc(db, 'tables', tableId);

    try {
      await runTransaction(db, async (transaction) => {
        const tableDoc = await transaction.get(tableRef);
        if (!tableDoc.exists()) {
          throw new Error('Table does not exist');
        }
        const data = tableDoc.data();
        if (data.status === 'running' || data.status === 'OCCUPIED') {
          throw new Error('Table is already occupied by another staff member');
        }
        transaction.update(tableRef, {
          status: 'running',
          currentOrderId: orderId,
          updatedAt: serverTimestamp(),
        });
      });
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err.message };
    }
  },

  async addTable(
    tableNo: number,
    tenantId?: string,
    locationId?: string,
    section?: string,
    capacity?: number
  ): Promise<void> {
    const tableRef = (tenantId && locationId)
      ? doc(collection(db, 'tenants', tenantId, 'locations', locationId, 'tables'))
      : doc(collection(db, 'tables'));

    await setDoc(tableRef, {
      id: tableRef.id,
      tableNo,
      section: section?.trim() || 'Main Floor',
      capacity: capacity && capacity > 0 ? capacity : 4,
      status: 'available',
      currentOrderId: null,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  },

  async updateTableMetadata(
    id: string,
    updates: { section?: string; capacity?: number },
    tenantId?: string,
    locationId?: string
  ): Promise<void> {
    const tableRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'tables', id)
      : doc(db, 'tables', id);
    await updateDoc(tableRef, cleanFirestoreData({
      ...(updates.section !== undefined ? { section: updates.section.trim() || 'Main Floor' } : {}),
      ...(updates.capacity !== undefined ? { capacity: updates.capacity } : {}),
      updatedAt: serverTimestamp(),
    }));
  },

  async updateTableStatus(id: string, status: Table['status'], tenantId?: string, locationId?: string): Promise<void> {
    const tableRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'tables', id)
      : doc(db, 'tables', id);
    await updateDoc(tableRef, { status, updatedAt: serverTimestamp() });
  },

  async updateTableStatusByNo(tableNo: number | string, status: Table['status'], tenantId?: string, locationId?: string): Promise<void> {
    const numericTableNo = Number(tableNo);
    const stringTableNo = String(tableNo);
    const colRef = (tenantId && locationId)
      ? collection(db, 'tenants', tenantId, 'locations', locationId, 'tables')
      : collection(db, 'tables');

    const payload = {
      status,
      ...(status === 'available' ? {
        cartItems: [],
        activeWaiterName: null,
        activeWaiterId: null,
        currentOrderId: null,
        billRequested: false,
        billRequestedAt: null,
        billPrinted: false,
        billPrintedAt: null,
        billNo: null,
      } : {}),
      updatedAt: serverTimestamp()
    };

    try {
      const { useTableStore } = require('../../store/table.store');
      const cached = useTableStore.getState().tables.find((t: any) => Number(t.tableNo) === numericTableNo);
      if (cached && cached.id) {
        await updateDoc(doc(colRef, cached.id), payload);
        return;
      }
    } catch (_) {}

    let snapshot = await getDocs(query(colRef, where('tableNo', '==', numericTableNo)));
    if (snapshot.empty) {
      snapshot = await getDocs(query(colRef, where('tableNo', '==', stringTableNo)));
    }
    const updatePromises = snapshot.docs.map(d => updateDoc(d.ref, payload));
    await Promise.all(updatePromises);
  },

  async updateTableBillPrinted(tableNo: number | string, billPrinted: boolean, billNo?: number, tenantId?: string, locationId?: string): Promise<void> {
    const numericTableNo = Number(tableNo);
    const stringTableNo = String(tableNo);
    const colRef = (tenantId && locationId)
      ? collection(db, 'tenants', tenantId, 'locations', locationId, 'tables')
      : collection(db, 'tables');

    const payload = {
      billPrinted,
      billPrintedAt: billPrinted ? serverTimestamp() : null,
      ...(billNo !== undefined ? { billNo } : {}),
      updatedAt: serverTimestamp(),
    };

    try {
      const { useTableStore } = require('../../store/table.store');
      const cached = useTableStore.getState().tables.find((t: any) => Number(t.tableNo) === numericTableNo);
      if (cached && cached.id) {
        await updateDoc(doc(colRef, cached.id), payload);
        return;
      }
    } catch (_) {}

    let snapshot = await getDocs(query(colRef, where('tableNo', '==', numericTableNo)));
    if (snapshot.empty) {
      snapshot = await getDocs(query(colRef, where('tableNo', '==', stringTableNo)));
    }
    const updatePromises = snapshot.docs.map(d => updateDoc(d.ref, payload));
    await Promise.all(updatePromises);
  },

  async deleteTable(id: string, tenantId?: string, locationId?: string): Promise<void> {
    const tableRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'tables', id)
      : doc(db, 'tables', id);
    await deleteDoc(tableRef);
  },

  // 5. Menu Categories & Items
  async addMenuCategory(name: string, tenantId?: string, locationId?: string, sortOrder?: number): Promise<void> {
    const colRef = (tenantId && locationId)
      ? collection(db, 'tenants', tenantId, 'locations', locationId, 'menuCategories')
      : collection(db, 'menuCategories');
    const categoryRef = doc(colRef);
    const catData: any = {
      id: categoryRef.id,
      name,
      active: true,
      createdAt: serverTimestamp(),
    };
    if (typeof sortOrder === 'number' && !isNaN(sortOrder)) {
      catData.sortOrder = sortOrder;
    }
    await setDoc(categoryRef, catData);
  },

  async updateMenuCategory(id: string, name: string, tenantId?: string, locationId?: string, sortOrder?: number): Promise<void> {
    const catRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'menuCategories', id)
      : doc(db, 'menuCategories', id);
    const updates: any = { name, updatedAt: serverTimestamp() };
    if (typeof sortOrder === 'number' && !isNaN(sortOrder)) {
      updates.sortOrder = sortOrder;
    }
    await updateDoc(catRef, updates);
  },

  async deleteMenuCategory(id: string, tenantId?: string, locationId?: string): Promise<void> {
    // 1. Delete all items associated with this category
    try {
      const itemsCol = (tenantId && locationId)
        ? collection(db, 'tenants', tenantId, 'locations', locationId, 'menuItems')
        : collection(db, 'menuItems');
      const q = query(itemsCol, where('categoryId', '==', id));
      const snapshot = await getDocs(q);
      const deletePromises = snapshot.docs.map(d => deleteDoc(d.ref));
      await Promise.all(deletePromises);
    } catch (itemErr) {
      console.warn('Could not delete associated items (or none found):', itemErr);
    }

    // 2. Delete the category document across all possible paths (location, tenant, root)
    const deletionAttempts: Promise<any>[] = [];
    if (tenantId && locationId) {
      deletionAttempts.push(deleteDoc(doc(db, 'tenants', tenantId, 'locations', locationId, 'menuCategories', id)).catch(() => { }));
    }
    if (tenantId) {
      deletionAttempts.push(deleteDoc(doc(db, 'tenants', tenantId, 'menuCategories', id)).catch(() => { }));
    }
    deletionAttempts.push(deleteDoc(doc(db, 'menuCategories', id)).catch(() => { }));
    await Promise.all(deletionAttempts);
  },

  async addMenuItem(item: Omit<MenuItem, 'id'>, tenantId?: string, locationId?: string): Promise<void> {
    const itemsCol = (tenantId && locationId)
      ? collection(db, 'tenants', tenantId, 'locations', locationId, 'menuItems')
      : collection(db, 'menuItems');
    const itemRef = doc(itemsCol);
    const sanitized = cleanFirestoreData({ ...item, id: itemRef.id, active: true });
    await setDoc(itemRef, sanitized);
  },

  async updateMenuItem(id: string, updates: Partial<MenuItem>, tenantId?: string, locationId?: string): Promise<void> {
    const itemRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'menuItems', id)
      : doc(db, 'menuItems', id);
    const sanitized = cleanFirestoreData(updates);
    await updateDoc(itemRef, sanitized);
  },

  async deleteMenuItem(id: string, tenantId?: string, locationId?: string): Promise<void> {
    const itemRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'menuItems', id)
      : doc(db, 'menuItems', id);
    await deleteDoc(itemRef);
  },

  // Bulk upsert for Excel Menu Import
  async bulkUpsertMenuItems(
    items: {
      categoryName: string;
      itemName: string;
      price: number;
      hasVariants: boolean;
      variants?: {
        id?: string;
        name: string;
        price: number;
        active: boolean;
      }[];
      active: boolean;
      sku?: string;
    }[],
    tenantId?: string,
    locationId?: string
  ): Promise<void> {
    const catCol = (tenantId && locationId)
      ? collection(db, 'tenants', tenantId, 'locations', locationId, 'menuCategories')
      : collection(db, 'menuCategories');
    const itemsCol = (tenantId && locationId)
      ? collection(db, 'tenants', tenantId, 'locations', locationId, 'menuItems')
      : collection(db, 'menuItems');

    // 1. Fetch existing categories
    const catSnap = await getDocs(catCol);
    const catMap: Record<string, string> = {};
    catSnap.forEach(d => {
      catMap[d.data().name.toLowerCase().trim()] = d.id;
    });

    // 2. Fetch existing items
    const itemSnap = await getDocs(itemsCol);
    const itemMap: Record<string, any> = {};
    itemSnap.forEach(d => {
      itemMap[d.data().name.toLowerCase().trim()] = { id: d.id, ...d.data() };
    });

    // Chunking to support arbitrarily large menu files without exceeding 500 ops per batch
    const CHUNK_SIZE = 400;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const chunk = items.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const item of chunk) {
        const catKey = item.categoryName.toLowerCase().trim();
        let categoryId = catMap[catKey];

        if (!categoryId) {
          const newCatRef = doc(catCol);
          batch.set(newCatRef, { id: newCatRef.id, name: item.categoryName, active: true });
          categoryId = newCatRef.id;
          catMap[catKey] = categoryId;
        }

        const itemKey = item.itemName.toLowerCase().trim();
        const existingItem = itemMap[itemKey];

        const formattedVariants = (item.hasVariants && item.variants && item.variants.length > 0)
          ? item.variants.map((v, idx) => ({
            id: v.id || `var_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
            name: v.name,
            price: v.price,
            active: v.active !== false,
          }))
          : [];

        const effectivePrice = formattedVariants.length > 0 ? formattedVariants[0].price : item.price;

        if (existingItem) {
          const itemRef = doc(itemsCol, existingItem.id);
          const updatePayload: any = {
            categoryId,
            price: effectivePrice,
            sku: item.sku || existingItem.sku || '',
            active: item.active !== false,
            isAvailable: item.active !== false,
          };

          if (formattedVariants.length > 0) {
            updatePayload.variants = formattedVariants;
          }

          batch.update(itemRef, cleanFirestoreData(updatePayload));
        } else {
          const newItemRef = doc(itemsCol);
          const newDocData: any = {
            id: newItemRef.id,
            name: item.itemName,
            categoryId,
            price: effectivePrice,
            isAvailable: item.active !== false,
            active: item.active !== false,
            sku: item.sku || '',
            variants: formattedVariants.length > 0 ? formattedVariants : []
          };
          batch.set(newItemRef, cleanFirestoreData(newDocData));
          itemMap[itemKey] = newDocData;
        }
      }

      await batch.commit();
    }
  },

  // 6. Orders & Split Payments
  async createOrder(orderData: Omit<Order, 'id'>, tenantId?: string, locationId?: string): Promise<string> {
    const ordersCol = (tenantId && locationId)
      ? collection(db, 'tenants', tenantId, 'locations', locationId, 'orders')
      : collection(db, 'orders');

    const orderRef = doc(ordersCol);
    const sanitizedOrderPayload = cleanFirestoreData({
      ...orderData,
      id: orderRef.id,
      tenantId: tenantId || null,
      locationId: locationId || null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(orderRef, sanitizedOrderPayload);

    // Deduct inventory in the background so order creation & KOT/receipt printing never wait on sequential reads
    if (orderData.items && orderData.items.length > 0) {
      void this.deductInventory(orderData.items, tenantId, locationId).catch(err =>
        console.warn('Inventory deduction warning:', err)
      );
    }

    return orderRef.id;
  },

  async deductInventory(items: OrderItem[], tenantId?: string, locationId?: string): Promise<void> {
    // Aggregate total deduction per unique master item ID to avoid duplicate reads/writes
    const deductionByItemId: Record<string, number> = {};
    for (const item of items) {
      const targetItemId = item.baseItemId || item.itemId;
      if (!targetItemId) continue;
      const deductionPerUnit = typeof item.portionDeduction === 'number' ? item.portionDeduction : 1;
      const totalDeduction = (item.qty || 1) * deductionPerUnit;
      deductionByItemId[targetItemId] = (deductionByItemId[targetItemId] || 0) + totalDeduction;
    }

    const entries = Object.entries(deductionByItemId);
    if (entries.length === 0) return;

    await Promise.all(
      entries.map(async ([targetItemId, totalDeduction]) => {
        const itemRef = (tenantId && locationId)
          ? doc(db, 'tenants', tenantId, 'locations', locationId, 'menuItems', targetItemId)
          : doc(db, 'menuItems', targetItemId);
        try {
          const snap = await getDoc(itemRef);
          if (snap.exists()) {
            const data = snap.data();
            if (data.trackInventory && typeof data.stockQuantity === 'number') {
              const newStock = Math.max(0, data.stockQuantity - totalDeduction);
              await updateDoc(itemRef, {
                stockQuantity: Number(newStock.toFixed(3)),
                isAvailable: newStock > 0,
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch (err) {
          console.warn(`Could not deduct inventory for item ${targetItemId}:`, err);
        }
      })
    );
  },

  async quickRestockItem(itemId: string, newStock: number, tenantId?: string, locationId?: string): Promise<void> {
    const itemRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'menuItems', itemId)
      : doc(db, 'menuItems', itemId);

    await updateDoc(itemRef, {
      stockQuantity: Number(newStock.toFixed(3)),
      isAvailable: newStock > 0,
      updatedAt: serverTimestamp(),
    });
  },

  async updateOrderStatus(id: string, status: Order['status'], tenantId?: string, locationId?: string): Promise<void> {
    const orderRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'orders', id)
      : doc(db, 'orders', id);
    await updateDoc(orderRef, { status, updatedAt: serverTimestamp() });
  },

  async cancelOrderWithReason(
    id: string,
    params: { reason: string; cancelledBy: string; cancelledByRole?: string },
    tenantId?: string,
    locationId?: string
  ): Promise<void> {
    const orderRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'orders', id)
      : doc(db, 'orders', id);
    const nowIso = new Date().toISOString();
    await updateDoc(orderRef, cleanFirestoreData({
      status: 'CANCELLED',
      billRequested: false,
      cancelReason: params.reason.trim(),
      cancelledBy: params.cancelledBy || 'Admin',
      cancelledByRole: params.cancelledByRole || 'ADMIN',
      cancelledAt: serverTimestamp(),
      auditLog: arrayUnion({
        action: 'CANCELLED',
        message: `Order cancelled by ${params.cancelledBy || 'Admin'}`,
        reason: params.reason.trim(),
        actorName: params.cancelledBy || 'Admin',
        actorRole: params.cancelledByRole || 'ADMIN',
        timestamp: nowIso,
      }),
      updatedAt: serverTimestamp(),
    }));
  },

  async fetchOrdersByDateRange(
    tenantId: string,
    locationId: string | null | undefined,
    startDate: Date,
    endDate: Date,
    locationsList?: Array<{ id: string; name: string; status?: string }>
  ): Promise<Order[]> {
    if (!tenantId) return [];
    const fetchFromCol = async (colRef: any, locName?: string): Promise<Order[]> => {
      const q = query(
        colRef,
        where('createdAt', '>=', startDate),
        where('createdAt', '<=', endDate),
        orderBy('createdAt', 'desc')
      );
      const snap = await getDocs(q);
      const list: Order[] = [];
      snap.forEach((d) => {
        list.push({ ...(d.data() as any), id: d.id, ...(locName ? { locationName: locName } : {}) } as Order);
      });
      return list;
    };

    if (locationId === 'ALL' && locationsList && locationsList.length > 0) {
      const activeLocs = locationsList.filter(l => l.status !== 'DISABLED');
      const perLoc = await Promise.all(
        activeLocs.map(loc =>
          fetchFromCol(collection(db, 'tenants', tenantId, 'locations', loc.id, 'orders'), loc.name).catch(() => [])
        )
      );
      const getMs = (o: any): number => {
        const raw = o?.createdAt;
        if (!raw) return 0;
        if (typeof raw.toMillis === 'function') return raw.toMillis();
        if (typeof raw.toDate === 'function') return raw.toDate().getTime();
        if (raw.seconds !== undefined) return raw.seconds * 1000;
        if (typeof raw === 'number') return raw;
        const parsed = Date.parse(raw);
        return Number.isNaN(parsed) ? 0 : parsed;
      };
      return perLoc.flat().sort((a, b) => getMs(b) - getMs(a));
    }

    if (locationId && locationId !== 'ALL') {
      const locName = locationsList?.find(l => l.id === locationId)?.name;
      return fetchFromCol(collection(db, 'tenants', tenantId, 'locations', locationId, 'orders'), locName);
    }

    return fetchFromCol(collection(db, 'tenants', tenantId, 'orders'));
  },

  async updateOrder(id: string, updates: Record<string, any>, tenantId?: string, locationId?: string): Promise<void> {
    const orderRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'orders', id)
      : doc(db, 'orders', id);
    await updateDoc(orderRef, cleanFirestoreData({ ...updates, updatedAt: serverTimestamp() }));
  },

  /**
   * Settle an existing running order (e.g. QR self-order) in-place instead of creating a duplicate.
   * Updates status → COMPLETED, paymentStatus → PAID, writes finalized items, sequence numbers,
   * clears billRequested, and saves with the exact same structure as a normal counter order.
   */
  async updateOrderToSettled(
    id: string,
    data: {
      billNo: number;
      payments: { id: string; method: string; amount: number; timestamp: string }[];
      totalAmount: number;
      subtotal?: number;
      tax?: number;
      captainId?: string;
      captainName?: string;
      items?: any[];
      orderType?: string;
      tableNo?: number;
      discount?: number;
      auditEntry?: Record<string, any>;
    },
    tenantId?: string,
    locationId?: string
  ): Promise<void> {
    const orderRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'orders', id)
      : doc(db, 'orders', id);

    const primaryPaymentMethod = (data.payments && data.payments.length > 0) ? data.payments[0].method : 'CASH';

    await updateDoc(orderRef, cleanFirestoreData({
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      orderNumber: data.billNo,
      kotNo: data.billNo,
      orderType: data.orderType || 'DINE_IN',
      tableNo: data.tableNo || 0,
      paymentMethod: primaryPaymentMethod,
      payments: data.payments,
      totalAmount: data.totalAmount,
      subtotal: data.subtotal ?? data.totalAmount,
      tax: data.tax ?? 0,
      discount: data.discount ?? 0,
      captainId: data.captainId || 'staff',
      captainName: data.captainName || 'Staff',
      ...(data.items && data.items.length > 0 ? { items: data.items } : {}),
      ...(data.auditEntry ? { auditLog: arrayUnion(data.auditEntry) } : {}),
      billRequested: false, // Reset bill request flag upon settlement
      settledAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
  },

  /**
   * Append newly-sent KOT items to an existing running order document.
   * Merges items: if itemId already exists, increases qty; otherwise pushes new item.
   */
  async appendKOTItemsToRunningOrder(
    orderId: string,
    newItems: Array<{ itemId: string; itemName: string; qty: number; price: number; variantId?: string | null; variantName?: string | null; note?: string }>,
    tenantId?: string,
    locationId?: string
  ): Promise<void> {
    const orderRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'orders', orderId)
      : doc(db, 'orders', orderId);
    const snap = await getDoc(orderRef);
    if (!snap.exists()) return;
    const existing: any[] = snap.data().items || [];

    // Merge: accumulate qty for matching itemId+variantId OR matching itemName+variantId
    const merged = [...existing];
    for (const ni of newItems) {
      const niName = (ni.itemName || (ni as any).name || '').trim().toLowerCase();
      const niVariant = (ni.variantId || ni.variantName || 'base').trim().toLowerCase();
      const idx = merged.findIndex((e) => {
        const eVariant = (e.variantId || e.variantName || 'base').trim().toLowerCase();
        if (eVariant !== niVariant) return false;
        if (e.itemId && ni.itemId && e.itemId === ni.itemId) return true;
        const eName = (e.itemName || (e as any).name || '').trim().toLowerCase();
        if (eName && niName && eName === niName) return true;
        return false;
      });
      if (idx >= 0) {
        merged[idx] = { ...merged[idx], qty: (merged[idx].qty || 0) + ni.qty };
      } else {
        merged.push({ ...ni, variantId: ni.variantId || null, variantName: ni.variantName || null, note: ni.note || '' });
      }
    }

    const newTotal = merged.reduce((s, i) => s + (i.price * i.qty), 0);
    await updateDoc(orderRef, {
      items: merged,
      totalAmount: newTotal,
      subtotal: newTotal,
      updatedAt: serverTimestamp(),
    });
  },

  async recordOrderPayment(
    id: string,
    payment: { method: any; amount: number; reference?: string },
    paymentStatus: any,
    tenantId?: string,
    locationId?: string
  ): Promise<void> {
    const orderRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'orders', id)
      : doc(db, 'orders', id);

    const docSnap = await getDoc(orderRef);
    if (!docSnap.exists()) return;

    const existingPayments = docSnap.data().payments || [];
    const newPayment = {
      ...payment,
      id: `pay_${Date.now()}`,
      timestamp: new Date().toISOString()
    };

    await updateDoc(orderRef, {
      payments: [...existingPayments, newPayment],
      paymentStatus,
      status: paymentStatus === 'PAID' ? 'completed' : 'running',
      updatedAt: serverTimestamp()
    });
  },

  async deleteOrder(id: string, tenantId?: string, locationId?: string): Promise<void> {
    const orderRef = (tenantId && locationId)
      ? doc(db, 'tenants', tenantId, 'locations', locationId, 'orders', id)
      : doc(db, 'orders', id);
    await deleteDoc(orderRef);
  },

  // 7. Cart State Synchronization
  async updateCart(
    tableNo: number,
    items: any[],
    tenantId?: string,
    locationId?: string,
    resetBillPrinted: boolean = false
  ): Promise<void> {
    if (tableNo === 0) return;
    try {
      const { useAuthStore } = require('../../store/auth.store');
      const currentUser = useAuthStore.getState().user;

      const colRef = (tenantId && locationId)
        ? collection(db, 'tenants', tenantId, 'locations', locationId, 'tables')
        : collection(db, 'tables');

      const numericTableNo = Number(tableNo);
      const stringTableNo = String(tableNo);
      const isRunning = items.length > 0;

      let processedItems = items;
      try {
        const { consolidateCartItems } = require('../../store/cart.store');
        processedItems = consolidateCartItems(items);
      } catch (_) { }

      const cleanItems = cleanFirestoreData(processedItems);
      const payload = {
        cartItems: cleanItems,
        status: isRunning ? 'running' : 'available',
        activeWaiterName: isRunning ? (currentUser?.name || 'Staff') : null,
        activeWaiterId: isRunning ? (currentUser?.id || 'staff') : null,
        ...(resetBillPrinted || !isRunning
          ? { billPrinted: false, billPrintedAt: null, billNo: null }
          : {}),
        updatedAt: serverTimestamp()
      };

      try {
        const { useTableStore } = require('../../store/table.store');
        const cached = useTableStore.getState().tables.find((t: any) => Number(t.tableNo) === numericTableNo);
        if (cached && cached.id) {
          await updateDoc(doc(colRef, cached.id), payload);
          return;
        }
      } catch (_) {}

      let snapshot = await getDocs(query(colRef, where('tableNo', '==', numericTableNo)));
      if (snapshot.empty) {
        snapshot = await getDocs(query(colRef, where('tableNo', '==', stringTableNo)));
      }
      const updatePromises = snapshot.docs.map(d => updateDoc(d.ref, payload));
      await Promise.all(updatePromises);
    } catch (err) {
      console.warn(`Error updating cart for Table ${tableNo}:`, err);
    }
  },

  // 8. User Management
  async addUser(userData: any, tenantId?: string): Promise<void> {
    const cleanId = (userData.mobile || userData.id || '').trim();
    const effectiveTenantId = tenantId || userData.tenantId;
    if (!effectiveTenantId) {
      throw new Error('Cannot create staff user: active restaurant tenant ID is required.');
    }
    const payload = {
      ...userData,
      id: cleanId,
      mobile: cleanId,
      tenantId: effectiveTenantId,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // 1. Write to tenant subcollection
    await setDoc(doc(db, 'tenants', effectiveTenantId, 'users', cleanId), payload);

    // 2. Register in root users collection for immediate global mobile login lookup
    await setDoc(doc(db, 'users', cleanId), payload);
    if (cleanId.toLowerCase() !== cleanId) {
      await setDoc(doc(db, 'users', cleanId.toLowerCase()), payload);
    }
  },

  async updateUser(id: string, updates: Partial<any>, tenantId?: string, newId?: string): Promise<string> {
    const oldCleanId = id.trim();
    const targetCleanId = (newId || updates.mobile || oldCleanId).trim();
    const updatePayload = { ...updates, id: targetCleanId, mobile: targetCleanId, updatedAt: serverTimestamp() };

    let existingData: any = {};
    if (tenantId) {
      try {
        const oldSnap = await getDoc(doc(db, 'tenants', tenantId, 'users', oldCleanId));
        if (oldSnap.exists()) existingData = oldSnap.data();
      } catch (_) { }
    }
    if (!existingData.password || !existingData.tenantId) {
      try {
        const oldRootSnap = await getDoc(doc(db, 'users', oldCleanId.toLowerCase()));
        if (oldRootSnap.exists() && (!tenantId || oldRootSnap.data().tenantId === tenantId)) {
          existingData = { ...oldRootSnap.data(), ...existingData };
        } else if (oldCleanId !== oldCleanId.toLowerCase()) {
          const exactRootSnap = await getDoc(doc(db, 'users', oldCleanId));
          if (exactRootSnap.exists() && (!tenantId || exactRootSnap.data().tenantId === tenantId)) {
            existingData = { ...exactRootSnap.data(), ...existingData };
          }
        }
      } catch (_) { }
    }

    const mergedPayload = {
      ...existingData,
      ...updatePayload,
      ...(tenantId ? { tenantId } : {}),
    };

    // If username / login ID has changed, migrate document keys
    if (targetCleanId.toLowerCase() !== oldCleanId.toLowerCase()) {
      // 1. Create new documents
      if (tenantId) {
        await setDoc(doc(db, 'tenants', tenantId, 'users', targetCleanId), mergedPayload);
      }
      await setDoc(doc(db, 'users', targetCleanId), mergedPayload);
      if (targetCleanId.toLowerCase() !== targetCleanId) {
        await setDoc(doc(db, 'users', targetCleanId.toLowerCase()), mergedPayload);
      }

      // 2. Delete old documents
      if (tenantId) {
        try { await deleteDoc(doc(db, 'tenants', tenantId, 'users', oldCleanId)); } catch (_) { }
      }
      try {
        const oldSnap = await getDoc(doc(db, 'users', oldCleanId));
        if (oldSnap.exists() && (!tenantId || oldSnap.data().tenantId === tenantId)) {
          await deleteDoc(doc(db, 'users', oldCleanId));
        }
      } catch (_) { }
      if (oldCleanId.toLowerCase() !== oldCleanId) {
        try {
          const oldLowerSnap = await getDoc(doc(db, 'users', oldCleanId.toLowerCase()));
          if (oldLowerSnap.exists() && (!tenantId || oldLowerSnap.data().tenantId === tenantId)) {
            await deleteDoc(doc(db, 'users', oldCleanId.toLowerCase()));
          }
        } catch (_) { }
      }

      // 3. Only update tenant document if this user is the registered primary owner / admin of the tenant
      if (tenantId) {
        try {
          const tSnap = await getDoc(doc(db, 'tenants', tenantId));
          const tData = tSnap.exists() ? tSnap.data() : null;
          const tAdmin = (tData?.adminUsername || '').trim().toLowerCase();
          if (tData && (tAdmin === oldCleanId.toLowerCase() || tAdmin === targetCleanId.toLowerCase())) {
            await updateDoc(doc(db, 'tenants', tenantId), {
              adminUsername: targetCleanId,
              ...(updates.password ? { adminPassword: updates.password } : {}),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (_) { }
      }

      return targetCleanId;
    } else {
      // Normal update (or casing-only change) — always use mergedPayload so password & tenantId are never lost
      if (tenantId) {
        await setDoc(doc(db, 'tenants', tenantId, 'users', oldCleanId), mergedPayload, { merge: true });
      }
      try {
        await setDoc(doc(db, 'users', targetCleanId), mergedPayload, { merge: true });
      } catch (_) { }
      if (targetCleanId.toLowerCase() !== targetCleanId) {
        try {
          await setDoc(doc(db, 'users', targetCleanId.toLowerCase()), mergedPayload, { merge: true });
        } catch (_) { }
      }

      // If password changed and this user is the registered primary owner of the tenant, sync tenant doc
      if (tenantId && (updates.password || targetCleanId !== oldCleanId)) {
        try {
          const tSnap = await getDoc(doc(db, 'tenants', tenantId));
          const tData = tSnap.exists() ? tSnap.data() : null;
          const tAdmin = (tData?.adminUsername || '').trim().toLowerCase();
          if (tData && (tAdmin === oldCleanId.toLowerCase() || tAdmin === targetCleanId.toLowerCase())) {
            await updateDoc(doc(db, 'tenants', tenantId), {
              adminUsername: targetCleanId,
              ...(updates.password ? { adminPassword: updates.password } : {}),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (_) { }
      }

      return targetCleanId;
    }
  },

  async deleteUserAccount(id: string, tenantId?: string): Promise<void> {
    const cleanId = id.trim();
    if (tenantId) {
      await deleteDoc(doc(db, 'tenants', tenantId, 'users', cleanId));
    }
    try {
      await deleteDoc(doc(db, 'users', cleanId));
    } catch (_) { }
    if (cleanId.toLowerCase() !== cleanId) {
      try {
        await deleteDoc(doc(db, 'users', cleanId.toLowerCase()));
      } catch (_) { }
    }
  },

  subscribeToUsers(onUpdate: (users: any[]) => void, tenantId?: string): () => void {
    const colRef = tenantId
      ? collection(db, 'tenants', tenantId, 'users')
      : collection(db, 'users');

    const q = query(colRef, orderBy('name', 'asc'));
    return onSnapshot(
      q,
      (snapshot) => {
        const users: any[] = [];
        snapshot.forEach((doc) => {
          users.push({ ...doc.data(), id: doc.id });
        });
        onUpdate(users);
      },
      (error) => {
        console.warn("Error subscribing to users:", error);
      }
    );
  },

  // --- KITCHEN INVENTORY & STORE LOAD SERVICES ---
  getInventoryColRef(tenantId?: string, locationId?: string) {
    if (tenantId && locationId) {
      return collection(db, 'tenants', tenantId, 'locations', locationId, 'inventoryItems');
    }
    return collection(db, 'inventoryItems');
  },

  getInventoryLogsColRef(tenantId?: string, locationId?: string) {
    if (tenantId && locationId) {
      return collection(db, 'tenants', tenantId, 'locations', locationId, 'inventoryLogs');
    }
    return collection(db, 'inventoryLogs');
  },

  async createInventoryItem(
    itemData: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>,
    tenantId?: string,
    locationId?: string
  ): Promise<string> {
    const colRef = this.getInventoryColRef(tenantId, locationId);
    const docRef = await addDoc(colRef, cleanFirestoreData({
      ...itemData,
      totalReceived: Number(itemData.totalReceived || itemData.currentStock || 0),
      totalIssued: Number(itemData.totalIssued || 0),
      currentStock: Number(itemData.currentStock || 0),
      minThreshold: Number(itemData.minThreshold || 5),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    if (itemData.currentStock > 0) {
      const logsRef = this.getInventoryLogsColRef(tenantId, locationId);
      await addDoc(logsRef, cleanFirestoreData({
        itemId: docRef.id,
        itemName: itemData.name,
        type: 'STOCK_IN',
        quantity: itemData.currentStock,
        unit: itemData.unit,
        previousStock: 0,
        newStock: itemData.currentStock,
        notes: 'Initial opening stock loaded',
        recordedBy: 'Manager',
        createdAt: serverTimestamp(),
      }));
    }

    return docRef.id;
  },

  async receiveStockLoad(
    itemId: string,
    quantity: number,
    notes?: string,
    staffName?: string,
    tenantId?: string,
    locationId?: string
  ): Promise<void> {
    const colRef = this.getInventoryColRef(tenantId, locationId);
    const itemRef = doc(colRef, itemId);
    const snap = await getDoc(itemRef);
    if (!snap.exists()) throw new Error('Inventory item not found');

    const item = snap.data() as InventoryItem;
    const prevStock = Number(item.currentStock || 0);
    const addedQty = Number(quantity || 0);
    const newStock = prevStock + addedQty;
    const newTotalReceived = Number(item.totalReceived || prevStock) + addedQty;

    await updateDoc(itemRef, {
      currentStock: Number(newStock.toFixed(3)),
      totalReceived: Number(newTotalReceived.toFixed(3)),
      lastRestockedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const logsRef = this.getInventoryLogsColRef(tenantId, locationId);
    await addDoc(logsRef, cleanFirestoreData({
      itemId,
      itemName: item.name,
      type: 'STOCK_IN',
      quantity: addedQty,
      unit: item.unit,
      previousStock: prevStock,
      newStock: Number(newStock.toFixed(3)),
      notes: notes || 'Bulk load received',
      recordedBy: staffName || 'Kitchen Staff',
      createdAt: serverTimestamp(),
    }));
  },

  async issueStockToKitchen(
    itemId: string,
    quantity: number,
    notes?: string,
    staffName?: string,
    tenantId?: string,
    locationId?: string
  ): Promise<void> {
    const colRef = this.getInventoryColRef(tenantId, locationId);
    const itemRef = doc(colRef, itemId);
    const snap = await getDoc(itemRef);
    if (!snap.exists()) throw new Error('Inventory item not found');

    const item = snap.data() as InventoryItem;
    const prevStock = Number(item.currentStock || 0);
    const issuedQty = Number(quantity || 0);
    const newStock = Math.max(0, prevStock - issuedQty);
    const newTotalIssued = Number(item.totalIssued || 0) + issuedQty;

    await updateDoc(itemRef, {
      currentStock: Number(newStock.toFixed(3)),
      totalIssued: Number(newTotalIssued.toFixed(3)),
      lastIssuedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const logsRef = this.getInventoryLogsColRef(tenantId, locationId);
    await addDoc(logsRef, cleanFirestoreData({
      itemId,
      itemName: item.name,
      type: 'KITCHEN_ISSUE',
      quantity: issuedQty,
      unit: item.unit,
      previousStock: prevStock,
      newStock: Number(newStock.toFixed(3)),
      notes: notes || 'Taken to kitchen for active cooking',
      recordedBy: staffName || 'Chef',
      createdAt: serverTimestamp(),
    }));
  },

  async adjustInventoryStock(
    itemId: string,
    newStock: number,
    type: 'WASTAGE' | 'ADJUSTMENT',
    reason?: string,
    staffName?: string,
    tenantId?: string,
    locationId?: string
  ): Promise<void> {
    const colRef = this.getInventoryColRef(tenantId, locationId);
    const itemRef = doc(colRef, itemId);
    const snap = await getDoc(itemRef);
    if (!snap.exists()) throw new Error('Inventory item not found');

    const item = snap.data() as InventoryItem;
    const prevStock = Number(item.currentStock || 0);
    const targetStock = Math.max(0, Number(newStock || 0));
    const delta = Math.abs(targetStock - prevStock);

    await updateDoc(itemRef, {
      currentStock: Number(targetStock.toFixed(3)),
      updatedAt: serverTimestamp(),
    });

    const logsRef = this.getInventoryLogsColRef(tenantId, locationId);
    await addDoc(logsRef, cleanFirestoreData({
      itemId,
      itemName: item.name,
      type,
      quantity: delta,
      unit: item.unit,
      previousStock: prevStock,
      newStock: Number(targetStock.toFixed(3)),
      notes: reason || (type === 'WASTAGE' ? 'Kitchen Spoilage / Wastage' : 'Physical count adjustment'),
      recordedBy: staffName || 'Manager',
      createdAt: serverTimestamp(),
    }));
  },

  async deleteInventoryItem(itemId: string, tenantId?: string, locationId?: string): Promise<void> {
    const colRef = this.getInventoryColRef(tenantId, locationId);
    await deleteDoc(doc(colRef, itemId));
  },

  async seedStarterInventory(tenantId?: string, locationId?: string): Promise<void> {
    const starters = [
      { name: 'Basmati Rice', category: 'Grains & Rice', unit: 'kg', currentStock: 100, minThreshold: 20 },
      { name: 'Sunflower Cooking Oil', category: 'Oils & Ghee', unit: 'packets', currentStock: 200, minThreshold: 25 },
      { name: 'Kitchen Spices & Masalas', category: 'Spices & Seasoning', unit: 'kg', currentStock: 100, minThreshold: 15 },
      { name: 'Fresh Paneer', category: 'Dairy & Poultry', unit: 'kg', currentStock: 25, minThreshold: 5 },
      { name: 'Fresh Onions', category: 'Vegetables & Produce', unit: 'kg', currentStock: 50, minThreshold: 10 },
      { name: 'Wheat Flour (Atta)', category: 'Grains & Rice', unit: 'kg', currentStock: 80, minThreshold: 15 },
      { name: 'Amul Butter', category: 'Dairy & Poultry', unit: 'packets', currentStock: 50, minThreshold: 10 },
    ];

    for (const s of starters) {
      await this.createInventoryItem(s as any, tenantId, locationId);
    }
  },

  // ==========================================
  // CENTRAL KITCHEN (CK) B2B FOOD SUPPLY
  // ==========================================

  async getOrCreateCKProfile(tenantId: string, locationId: string, businessName: string): Promise<CKProfile> {
    const profileRef = doc(db, 'ckProfiles', tenantId);
    const snap = await getDoc(profileRef);
    if (snap.exists()) {
      return { id: snap.id, ...snap.data() } as CKProfile;
    }

    const prefix = (businessName || 'CK')
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'VSD';
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    const partnerCode = `${prefix}-CK-${randomSuffix}`;

    const newProfile: Omit<CKProfile, 'id'> = {
      tenantId,
      locationId: locationId || 'default',
      businessName: businessName || 'Central Kitchen',
      partnerCode,
      whitelistedPartners: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(profileRef, cleanFirestoreData(newProfile));
    return { id: tenantId, ...newProfile } as CKProfile;
  },

  async getCKProfile(tenantId: string): Promise<CKProfile | null> {
    const profileRef = doc(db, 'ckProfiles', tenantId);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as CKProfile;
  },

  async updateCKProfile(tenantId: string, updates: Partial<CKProfile>): Promise<void> {
    const profileRef = doc(db, 'ckProfiles', tenantId);
    await setDoc(profileRef, cleanFirestoreData({ ...updates, updatedAt: serverTimestamp() }), { merge: true });
  },

  async getCKProfileByPartnerCode(partnerCode: string): Promise<CKProfile | null> {
    const cleanCode = (partnerCode || '').trim().toUpperCase();
    if (!cleanCode) return null;
    const q = query(collection(db, 'ckProfiles'), where('partnerCode', '==', cleanCode));
    const snap = await getDocs(q);
    if (snap.empty) {
      // Direct tenantId fallback
      const directDoc = await getDoc(doc(db, 'ckProfiles', cleanCode.toLowerCase()));
      if (directDoc.exists()) {
        return { id: directDoc.id, ...directDoc.data() } as CKProfile;
      }
      return null;
    }
    const docData = snap.docs[0];
    return { id: docData.id, ...docData.data() } as CKProfile;
  },

  async connectCKPartnerWithCode(
    partnerCode: string,
    buyerTenantId: string,
    buyerLocationId: string,
    buyerBusinessName: string,
    contactNumber?: string
  ): Promise<{ success: boolean; profile: CKProfile; status: CKPartnerStatus }> {
    const cleanCode = (partnerCode || '').trim().toUpperCase();
    const profile = await this.getCKProfileByPartnerCode(cleanCode);
    if (!profile) {
      throw new Error(`Invalid Partner Code: "${cleanCode}". Please verify code with Central Kitchen head.`);
    }

    if (profile.tenantId === buyerTenantId) {
      return { success: true, profile, status: 'APPROVED' };
    }

    const profileRef = doc(db, 'ckProfiles', profile.tenantId);
    const partners = profile.whitelistedPartners || [];
    const existingIndex = partners.findIndex((p: CKPartner) => p.tenantId === buyerTenantId);

    const nowIso = new Date().toISOString();
    const newPartner: CKPartner = {
      tenantId: buyerTenantId || 'outlet',
      locationId: buyerLocationId || 'main',
      businessName: buyerBusinessName || 'Outlet',
      contactNumber: contactNumber || '',
      status: 'APPROVED',
      isInternalBranch: false,
      approvedAt: nowIso,
      createdAt: nowIso,
    };

    let updatedPartners: CKPartner[] = [];
    if (existingIndex >= 0) {
      updatedPartners = [...partners];
      updatedPartners[existingIndex] = {
        ...updatedPartners[existingIndex],
        status: 'APPROVED',
        approvedAt: nowIso,
      };
    } else {
      updatedPartners = [newPartner, ...partners];
    }

    const cleanedPartners = updatedPartners.map((p) => ({
      tenantId: p.tenantId || '',
      locationId: p.locationId || 'main',
      businessName: p.businessName || 'Outlet',
      contactNumber: p.contactNumber || '',
      status: p.status || 'APPROVED',
      isInternalBranch: !!p.isInternalBranch,
      approvedAt: p.approvedAt || nowIso,
      createdAt: p.createdAt || nowIso,
    }));

    await updateDoc(profileRef, {
      whitelistedPartners: cleanedPartners,
      updatedAt: serverTimestamp(),
    });

    return { success: true, profile, status: 'APPROVED' };
  },

  async updateCKPartnerStatus(ckTenantId: string, partnerTenantId: string, newStatus: CKPartnerStatus): Promise<void> {
    const profileRef = doc(db, 'ckProfiles', ckTenantId);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) throw new Error('Central Kitchen profile not found');

    const profile = snap.data() as CKProfile;
    const partners = profile.whitelistedPartners || [];
    const nowIso = new Date().toISOString();
    const updated = partners.map((p: CKPartner) => ({
      tenantId: p.tenantId || '',
      locationId: p.locationId || 'main',
      businessName: p.businessName || 'Outlet',
      contactNumber: p.contactNumber || '',
      status: p.tenantId === partnerTenantId ? newStatus : (p.status || 'APPROVED'),
      isInternalBranch: !!p.isInternalBranch,
      approvedAt: p.approvedAt || nowIso,
      createdAt: p.createdAt || nowIso,
    }));

    await updateDoc(profileRef, {
      whitelistedPartners: updated,
      updatedAt: serverTimestamp(),
    });
  },

  async getCKMenuItems(ckTenantId: string): Promise<CKMenuItem[]> {
    const q = query(collection(db, 'ckMenuItems'), where('ckTenantId', '==', ckTenantId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as CKMenuItem));
  },

  async createCKMenuItem(
    ckTenantId: string,
    data: Omit<CKMenuItem, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<string> {
    const colRef = collection(db, 'ckMenuItems');
    const docRef = await addDoc(colRef, cleanFirestoreData({
      ...data,
      ckTenantId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
    return docRef.id;
  },

  async updateCKMenuItem(itemId: string, updates: Partial<CKMenuItem>): Promise<void> {
    const itemRef = doc(db, 'ckMenuItems', itemId);
    await updateDoc(itemRef, cleanFirestoreData({
      ...updates,
      updatedAt: serverTimestamp(),
    }));
  },

  async deleteCKMenuItem(itemId: string): Promise<void> {
    const itemRef = doc(db, 'ckMenuItems', itemId);
    await deleteDoc(itemRef);
  },

  async placeCKOrder(
    orderData: Omit<CKOrder, 'id' | 'orderNumber' | 'status' | 'paymentStatus' | 'createdAt' | 'updatedAt'>
  ): Promise<{ orderId: string; orderNumber: string }> {
    const orderNumber = `CK-${Date.now().toString().slice(-6)}`;
    const colRef = collection(db, 'ckOrders');
    const docRef = await addDoc(colRef, cleanFirestoreData({
      ...orderData,
      orderNumber,
      status: 'PENDING',
      paymentStatus: 'UNPAID',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
    return { orderId: docRef.id, orderNumber };
  },

  async updateCKOrderStatus(
    orderId: string,
    status: CKOrderStatus,
    rejectionReason?: string,
    paymentStatus?: CKPaymentStatus,
    paymentMode?: 'UPI' | 'NEFT' | 'CASH' | 'LEDGER',
    invoiceNumber?: string
  ): Promise<void> {
    const orderRef = doc(db, 'ckOrders', orderId);
    const updates: any = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (rejectionReason) updates.rejectionReason = rejectionReason;
    if (paymentStatus) {
      updates.paymentStatus = paymentStatus;
      if (paymentStatus === 'PAID') {
        updates.paidAt = serverTimestamp();
      }
    }
    if (paymentMode) updates.paymentMode = paymentMode;
    if (invoiceNumber) updates.invoiceNumber = invoiceNumber;
    if (status === 'DISPATCHED') updates.dispatchedAt = serverTimestamp();
    if (status === 'DELIVERED') updates.deliveredAt = serverTimestamp();

    await updateDoc(orderRef, cleanFirestoreData(updates));
  },

  subscribeToCKOrdersForSeller(sellerTenantId: string, callback: (orders: CKOrder[]) => void): () => void {
    const q = query(
      collection(db, 'ckOrders'),
      where('sellerTenantId', '==', sellerTenantId)
    );
    return onSnapshot(
      q,
      (snap) => {
        const orders = snap.docs.map((d) => ({ id: d.id, ...d.data() } as CKOrder));
        orders.sort((a, b) => {
          const tA = (a.createdAt && a.createdAt.toDate) ? a.createdAt.toDate().getTime() : (a.createdAt && a.createdAt.seconds ? a.createdAt.seconds * 1000 : new Date(a.createdAt || 0).getTime());
          const tB = (b.createdAt && b.createdAt.toDate) ? b.createdAt.toDate().getTime() : (b.createdAt && b.createdAt.seconds ? b.createdAt.seconds * 1000 : new Date(b.createdAt || 0).getTime());
          return tB - tA;
        });
        callback(orders);
      },
      (err) => {
        console.error('Error in subscribeToCKOrdersForSeller snapshot:', err);
      }
    );
  },

  subscribeToCKOrdersForBuyer(buyerTenantId: string, callback: (orders: CKOrder[]) => void): () => void {
    const q = query(
      collection(db, 'ckOrders'),
      where('buyerTenantId', '==', buyerTenantId)
    );
    return onSnapshot(
      q,
      (snap) => {
        const orders = snap.docs.map((d) => ({ id: d.id, ...d.data() } as CKOrder));
        orders.sort((a, b) => {
          const tA = (a.createdAt && a.createdAt.toDate) ? a.createdAt.toDate().getTime() : (a.createdAt && a.createdAt.seconds ? a.createdAt.seconds * 1000 : new Date(a.createdAt || 0).getTime());
          const tB = (b.createdAt && b.createdAt.toDate) ? b.createdAt.toDate().getTime() : (b.createdAt && b.createdAt.seconds ? b.createdAt.seconds * 1000 : new Date(b.createdAt || 0).getTime());
          return tB - tA;
        });
        callback(orders);
      },
      (err) => {
        console.error('Error in subscribeToCKOrdersForBuyer snapshot:', err);
      }
    );
  },

  async seedStarterCKMenu(ckTenantId: string): Promise<void> {
    const starters = [
      { name: 'Special Butter Chicken Gravy Base', category: 'Gravies & Curries', unit: 'kg', pricePerUnit: 350, minOrderQty: 5, isAvailable: true, description: 'Rich tomato cashew makhani gravy base for outlet finishing.' },
      { name: 'Hyderabadi Dum Biryani Rice Base', category: 'Rice & Biryani', unit: 'deg', pricePerUnit: 2800, minOrderQty: 1, isAvailable: true, description: 'Pre-cooked seasoned dum biryani rice layer batch (approx. 10 kg / 25 portions).' },
      { name: 'Tandoori Chicken Marinated Batches', category: 'Marinated Meats', unit: 'kg', pricePerUnit: 280, minOrderQty: 5, isAvailable: true, description: 'First and second marinade completed, vacuum packed, ready for skewering.' },
      { name: 'Slow-Cooked Mutton Rogan Josh Gravy', category: 'Gravies & Curries', unit: 'kg', pricePerUnit: 480, minOrderQty: 5, isAvailable: true, description: 'Traditional Kashmiri style clarified gravy ready for meat addition.' },
      { name: 'Paneer Tikka Marinated Cubes', category: 'Marinated Meats', unit: 'kg', pricePerUnit: 320, minOrderQty: 3, isAvailable: true, description: 'Fresh Malai paneer cubes in mustard ajwain marinade.' },
      { name: 'Rumali Roti Frozen Ready-to-Puff', category: 'Bakery & Breads', unit: 'pcs', pricePerUnit: 8, minOrderQty: 50, isAvailable: true, description: 'Pre-rolled rumali sheets ready to flash cook on inverted tawa.' },
    ];

    for (const item of starters) {
      await this.createCKMenuItem(ckTenantId, item as any);
    }
  },

  // 12. Online Aggregators (Zomato & Swiggy) Zero-Cost Direct Ingestion & Matching
  async findTenantByAggregatorEmail(targetEmail: string): Promise<{ tenantId: string; locationId: string; businessName: string; email: string } | null> {
    const cleanEmail = (targetEmail || '').trim().toLowerCase();
    if (!cleanEmail) return null;

    // A. Query tenants collection where aggregatorEmail matches
    let q = query(collection(db, 'tenants'), where('aggregatorEmail', '==', cleanEmail), limit(1));
    let snap = await getDocs(q);

    // B. Fallback to adminEmail
    if (snap.empty) {
      q = query(collection(db, 'tenants'), where('adminEmail', '==', cleanEmail), limit(1));
      snap = await getDocs(q);
    }

    // C. Fallback to email
    if (snap.empty) {
      q = query(collection(db, 'tenants'), where('email', '==', cleanEmail), limit(1));
      snap = await getDocs(q);
    }

    if (snap.empty) {
      return null;
    }

    const tenantDoc = snap.docs[0];
    const tenantData = tenantDoc.data();
    const tenantId = tenantDoc.id;

    // Retrieve primary location
    let locationId = 'loc-primary';
    try {
      const locSnap = await getDocs(collection(db, 'tenants', tenantId, 'locations'));
      if (!locSnap.empty) {
        locationId = locSnap.docs[0].id;
      }
    } catch (_) { }

    return {
      tenantId,
      locationId,
      businessName: tenantData.displayName || tenantData.businessName || tenantId,
      email: cleanEmail,
    };
  },

  async ingestAggregatorOrder(payload: {
    restaurantEmail: string;
    aggregatorPlatform: 'ZOMATO' | 'SWIGGY';
    aggregatorOrderId: string;
    isCancellation?: boolean;
    cancellationReason?: string;
    customerName?: string;
    customerPhone?: string;
    deliveryRiderName?: string;
    deliveryRiderPhone?: string;
    items: Array<{ itemName: string; qty: number; price: number; note?: string }>;
    totalAmount?: number;
    specialNote?: string;
  }): Promise<{ success: boolean; orderId?: string; kotNo?: number; message?: string }> {
    const tenantInfo = await this.findTenantByAggregatorEmail(payload.restaurantEmail);
    if (!tenantInfo) {
      return {
        success: false,
        message: `No active restaurant tenant found registered with email "${payload.restaurantEmail}". Please verify the email in onboarding / business profile.`,
      };
    }

    const { tenantId, locationId, businessName } = tenantInfo;

    // Automated Cancellation Handling: If this payload is a cancellation notification, mark matching order CANCELLED
    if (payload.isCancellation) {
      const ordersRef = collection(db, 'tenants', tenantId, 'locations', locationId, 'orders');
      const cancelQ = query(ordersRef, where('aggregatorOrderId', '==', payload.aggregatorOrderId), limit(1));
      const cancelSnap = await getDocs(cancelQ);
      if (!cancelSnap.empty) {
        const orderDoc = cancelSnap.docs[0];
        await updateDoc(orderDoc.ref, {
          status: 'CANCELLED',
          specialNote: payload.cancellationReason || `Cancelled by ${payload.aggregatorPlatform}`,
          updatedAt: serverTimestamp(),
        });
        return {
          success: true,
          orderId: orderDoc.id,
          kotNo: (orderDoc.data() as any).kotNo || 0,
          message: `Successfully marked ${payload.aggregatorPlatform} Order #${payload.aggregatorOrderId} as CANCELLED for ${businessName} (Excluded from sales)`,
        };
      }
    }

    const kotNo = await this.getNextSequenceNumber(tenantId, locationId);
    const computedTotal = payload.totalAmount ?? payload.items.reduce((sum, it) => sum + (it.price * it.qty), 0);

    // Attempt to map items to existing menu items for automated inventory stock deduction
    let existingItemsMap = new Map<string, MenuItem>();
    try {
      const menuSnap = await getDocs(collection(db, 'tenants', tenantId, 'locations', locationId, 'menuItems'));
      menuSnap.forEach(d => {
        const item = d.data() as MenuItem;
        existingItemsMap.set(item.name.toLowerCase().trim(), { ...item, id: d.id });
      });
    } catch (_) { }

    const orderItems: OrderItem[] = payload.items.map(it => {
      const matched = existingItemsMap.get(it.itemName.toLowerCase().trim());
      return {
        itemId: matched?.id || `ext-${Math.random().toString(36).slice(2, 8)}`,
        baseItemId: matched?.id,
        itemName: it.itemName,
        qty: it.qty,
        price: it.price,
        note: it.note || (matched ? undefined : '(Online Special)'),
        portionDeduction: matched?.trackInventory ? 1 : undefined,
      };
    });

    const orderPayload: Omit<Order, 'id'> = {
      orderNumber: kotNo,
      kotNo,
      orderType: payload.aggregatorPlatform === 'ZOMATO' ? 'ONLINE_ZOMATO' : 'ONLINE_SWIGGY',
      tableId: null,
      tableNo: 0,
      captainId: 'system-aggregator',
      captainName: payload.aggregatorPlatform === 'ZOMATO' ? 'Zomato Online' : 'Swiggy Online',
      status: 'RUNNING',
      paymentStatus: 'PAID',
      paymentMethod: payload.aggregatorPlatform === 'ZOMATO' ? 'ZOMATO_PAY' : 'SWIGGY_PAY',
      payments: [
        {
          id: `pay-${Date.now()}`,
          method: payload.aggregatorPlatform === 'ZOMATO' ? 'ZOMATO_PAY' : 'SWIGGY_PAY',
          amount: computedTotal,
          timestamp: new Date().toISOString(),
          reference: `${payload.aggregatorPlatform} Paid #${payload.aggregatorOrderId}`,
        },
      ],
      items: orderItems,
      subtotal: computedTotal,
      totalAmount: computedTotal,
      specialNote: payload.specialNote || `Online Order from ${payload.aggregatorPlatform}`,
      aggregatorOrderId: payload.aggregatorOrderId,
      aggregatorPlatform: payload.aggregatorPlatform,
      customerName: payload.customerName || 'Online Diner',
      customerPhone: payload.customerPhone || '',
      deliveryRiderName: payload.deliveryRiderName || 'Valet / Rider Assigned',
      deliveryRiderPhone: payload.deliveryRiderPhone || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const orderId = await this.createOrder(orderPayload, tenantId, locationId);

    return {
      success: true,
      orderId,
      kotNo,
      message: `Successfully ingested ${payload.aggregatorPlatform} Order #${payload.aggregatorOrderId} for ${businessName}!`,
    };
  },

  async simulateTestAggregatorOrder(
    tenantId: string,
    platform: 'ZOMATO' | 'SWIGGY' = 'ZOMATO',
    locationId: string = 'loc-primary'
  ): Promise<{ success: boolean; orderId: string; kotNo: number }> {
    const kotNo = await this.getNextSequenceNumber(tenantId, locationId);
    const randSuffix = Math.floor(1000 + Math.random() * 9000);

    const isZomato = platform === 'ZOMATO';
    const sampleItems: OrderItem[] = isZomato
      ? [
        { itemId: 'sim-1', itemName: 'Special Chicken Dum Biryani', qty: 2, price: 320, note: 'Extra Raita & Salan' },
        { itemId: 'sim-2', itemName: 'Butter Garlic Naan', qty: 3, price: 55 },
        { itemId: 'sim-3', itemName: 'Gulab Jamun (2 pcs)', qty: 1, price: 90 },
      ]
      : [
        { itemId: 'sim-4', itemName: 'Paneer Butter Masala', qty: 1, price: 260, note: 'Medium Spicy' },
        { itemId: 'sim-5', itemName: 'Jeera Fried Rice', qty: 1, price: 180 },
        { itemId: 'sim-6', itemName: 'Masala Chaas (Spiced Buttermilk)', qty: 2, price: 40 },
      ];

    const totalAmount = sampleItems.reduce((acc, it) => acc + (it.price * it.qty), 0);
    const orderRef = doc(collection(db, 'tenants', tenantId, 'locations', locationId, 'orders'));

    const sampleOrder: Order = {
      id: orderRef.id,
      orderNumber: kotNo,
      kotNo,
      tenantId,
      locationId,
      orderType: isZomato ? 'ONLINE_ZOMATO' : 'ONLINE_SWIGGY',
      tableId: null,
      tableNo: 0,
      captainId: 'sim-aggregator',
      captainName: isZomato ? 'Zomato Online' : 'Swiggy Online',
      status: 'RUNNING',
      paymentStatus: 'PAID',
      paymentMethod: isZomato ? 'ZOMATO_PAY' : 'SWIGGY_PAY',
      payments: [
        {
          id: `pay-sim-${Date.now()}`,
          method: isZomato ? 'ZOMATO_PAY' : 'SWIGGY_PAY',
          amount: totalAmount,
          timestamp: new Date().toISOString(),
          reference: `${platform} Paid #${isZomato ? 'ZOM-' : 'SWIG-'}${randSuffix}`,
        },
      ],
      items: sampleItems,
      subtotal: totalAmount,
      totalAmount,
      specialNote: isZomato ? "Online Delivery - Please don't ring bell, baby is sleeping" : 'Pack cutlery & extra paper napkins',
      aggregatorOrderId: `${isZomato ? 'ZOM-' : 'SWIG-'}${randSuffix}`,
      aggregatorPlatform: platform,
      customerName: isZomato ? 'Rahul Sharma' : 'Deepika Rao',
      customerPhone: isZomato ? '+91 98765 43210' : '+91 98490 12345',
      deliveryRiderName: isZomato ? 'Suresh Kumar (Zomato Valet)' : 'Mahesh Gowda (Swiggy Rider)',
      deliveryRiderPhone: '+91 91234 56789',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(orderRef, sampleOrder);
    return { success: true, orderId: orderRef.id, kotNo };
  }

};
