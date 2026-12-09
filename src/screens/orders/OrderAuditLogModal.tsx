import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, ScrollView, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { ArrowDownUp, Ban, CheckCircle2, History, PlusCircle, Printer, Receipt, Search, Utensils, X } from 'lucide-react-native';
import { Order, OrderAuditEntry, RemovedOrderItemLog } from '../../types/order.types';

export interface UnifiedAuditLogItem {
  id: string;
  action: string;
  category: 'REMOVALS' | 'ADDITIONS' | 'LIFECYCLE';
  message: string;
  reason?: string;
  actorName: string;
  actorRole?: string;
  timestampMs: number;
  timestampRaw: any;
  amountImpact?: number;
}

const toMillisSafe = (raw: any): number => {
  if (!raw) return 0;
  if (typeof raw.toMillis === 'function') return raw.toMillis();
  if (typeof raw.toDate === 'function') return raw.toDate().getTime();
  if (raw.seconds !== undefined) return raw.seconds * 1000;
  if (typeof raw === 'number') return raw;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'string') {
    const t = Date.parse(raw);
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
};

const formatDetailedTime = (raw: any): string => {
  const ms = toMillisSafe(raw);
  if (!ms) return 'Just now';
  const d = new Date(ms);
  const dd = d.getDate().toString().padStart(2, '0');
  const mm = (d.getMonth() + 1).toString().padStart(2, '0');
  const hh = d.getHours().toString().padStart(2, '0');
  const mi = d.getMinutes().toString().padStart(2, '0');
  const ss = d.getSeconds().toString().padStart(2, '0');
  return `${dd}/${mm} ${hh}:${mi}:${ss}`;
};

const classifyAction = (action: string): UnifiedAuditLogItem['category'] => {
  const a = String(action || '').toUpperCase();
  if (a === 'ITEM_REMOVED' || a === 'ITEM_QTY_REDUCED') return 'REMOVALS';
  if (a === 'ITEM_ADDED' || a === 'ITEM_QTY_INCREASED') return 'ADDITIONS';
  return 'LIFECYCLE';
};

export const buildOrderAuditEntries = (order: Partial<Order> & Record<string, any>): UnifiedAuditLogItem[] => {
  if (!order) return [];

  const auditSource: OrderAuditEntry[] =
    Array.isArray(order.auditLog) && order.auditLog.length > 0
      ? order.auditLog
      : [
          {
            action: 'CREATED',
            message: `Order punched by ${order.captainName || 'Staff'}`,
            actorName: order.captainName || 'Staff',
            timestamp: order.createdAt || '',
          },
          ...(order.billPrinted
            ? [
                {
                  action: 'BILL_PRINTED' as const,
                  message: `Bill #${order.billNo || order.orderNumber || ''} printed`,
                  actorName: order.captainName || 'Staff',
                  timestamp: order.billPrintedAt || order.updatedAt || order.createdAt || '',
                },
              ]
            : []),
          ...(String(order.status || '').toUpperCase() === 'COMPLETED'
            ? [
                {
                  action: 'SETTLED' as const,
                  message: 'Order settled / completed',
                  actorName: order.captainName || 'Staff',
                  timestamp: order.settledAt || order.updatedAt || order.createdAt || '',
                },
              ]
            : []),
          ...(String(order.status || '').toUpperCase() === 'CANCELLED'
            ? [
                {
                  action: 'CANCELLED' as const,
                  message: 'Order cancelled',
                  reason: order.cancelReason,
                  actorName: order.cancelledBy || 'Admin',
                  actorRole: order.cancelledByRole,
                  timestamp: order.cancelledAt || order.updatedAt || order.createdAt || '',
                },
              ]
            : []),
        ];

  const items: UnifiedAuditLogItem[] = auditSource.map((entry, idx) => ({
    id: `audit-${idx}-${toMillisSafe(entry.timestamp)}`,
    action: entry.action || 'EVENT',
    category: classifyAction(entry.action),
    message: entry.message || '',
    reason: entry.reason,
    actorName: entry.actorName || 'Staff',
    actorRole: entry.actorRole,
    timestampMs: toMillisSafe(entry.timestamp),
    timestampRaw: entry.timestamp,
  }));

  // Backfill any removedItems records not already captured inside auditLog
  const removedList: RemovedOrderItemLog[] = Array.isArray(order.removedItems) ? order.removedItems : [];
  removedList.forEach((rem, idx) => {
    const remMs = toMillisSafe(rem.removedAt);
    const alreadyInAudit = items.some(
      (it) =>
        it.category === 'REMOVALS' &&
        Math.abs(it.timestampMs - remMs) < 3000 &&
        it.message.toLowerCase().includes((rem.itemName || '').toLowerCase())
    );
    if (!alreadyInAudit) {
      items.push({
        id: `rem-${idx}-${remMs}`,
        action: 'ITEM_REMOVED',
        category: 'REMOVALS',
        message: `Removed ${rem.removedQty || 1}x ${rem.itemName}${rem.variantName ? ` (${rem.variantName})` : ''}`,
        reason: rem.reason,
        actorName: rem.removedBy || 'Manager',
        actorRole: rem.removedByRole,
        timestampMs: remMs,
        timestampRaw: rem.removedAt,
        amountImpact: -(Number(rem.price || 0) * Number(rem.removedQty || 1)),
      });
    }
  });

  return items;
};

interface OrderAuditLogModalProps {
  visible: boolean;
  order: any | null;
  onClose: () => void;
}

export const OrderAuditLogModal: React.FC<OrderAuditLogModalProps> = ({ visible, order, onClose }) => {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;

  const [filterTab, setFilterTab] = useState<'ALL' | 'REMOVALS' | 'ADDITIONS' | 'LIFECYCLE'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [newestFirst, setNewestFirst] = useState(true);

  useEffect(() => {
    if (visible) {
      setFilterTab('ALL');
      setSearchQuery('');
    }
  }, [visible, order?.id]);

  const allEntries = useMemo(() => (order ? buildOrderAuditEntries(order) : []), [order]);

  const counts = useMemo(() => {
    let removals = 0;
    let additions = 0;
    let lifecycle = 0;
    allEntries.forEach((e) => {
      if (e.category === 'REMOVALS') removals++;
      else if (e.category === 'ADDITIONS') additions++;
      else lifecycle++;
    });
    return { all: allEntries.length, removals, additions, lifecycle };
  }, [allEntries]);

  const removedValueTotal = useMemo(() => {
    const list: RemovedOrderItemLog[] = Array.isArray(order?.removedItems) ? order.removedItems : [];
    return list.reduce((s, r) => s + Number(r.price || 0) * Number(r.removedQty || 1), 0);
  }, [order?.removedItems]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allEntries.filter((e) => {
      if (filterTab !== 'ALL' && e.category !== filterTab) return false;
      if (!q) return true;
      return (
        e.message.toLowerCase().includes(q) ||
        (e.reason || '').toLowerCase().includes(q) ||
        e.actorName.toLowerCase().includes(q) ||
        e.action.toLowerCase().includes(q)
      );
    });
    return newestFirst ? [...list].reverse() : list;
  }, [allEntries, filterTab, searchQuery, newestFirst]);

  if (!visible || !order) return null;

  const getBadgeStyle = (action: string) => {
    const a = String(action || '').toUpperCase();
    if (a === 'ITEM_REMOVED' || a === 'ITEM_QTY_REDUCED' || a === 'CANCELLED') {
      return {
        pill: 'bg-rose-500/20 border-rose-500/40',
        text: 'text-rose-300',
        icon: <Ban size={12} color="#FB7185" />,
      };
    }
    if (a === 'ITEM_ADDED' || a === 'ITEM_QTY_INCREASED') {
      return {
        pill: 'bg-emerald-500/20 border-emerald-500/40',
        text: 'text-emerald-300',
        icon: <PlusCircle size={12} color="#34D399" />,
      };
    }
    if (a === 'KOT_SENT') {
      return {
        pill: 'bg-amber-500/20 border-amber-500/40',
        text: 'text-amber-300',
        icon: <Utensils size={12} color="#FBBF24" />,
      };
    }
    if (a === 'BILL_PRINTED') {
      return {
        pill: 'bg-purple-500/20 border-purple-500/40',
        text: 'text-purple-300',
        icon: <Printer size={12} color="#C084FC" />,
      };
    }
    if (a === 'SETTLED') {
      return {
        pill: 'bg-emerald-500/20 border-emerald-500/40',
        text: 'text-emerald-300',
        icon: <CheckCircle2 size={12} color="#34D399" />,
      };
    }
    return {
      pill: 'bg-indigo-500/20 border-indigo-500/40',
      text: 'text-indigo-300',
      icon: <Receipt size={12} color="#818CF8" />,
    };
  };

  const orderTitle = order.orderNumber
    ? `Bill #${order.orderNumber}`
    : order.kotNo
    ? `KOT #${order.kotNo}`
    : `Order #${String(order.id || '').slice(0, 6)}`;

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onClose}>
      <View className="flex-1 bg-black/80 justify-end sm:justify-center items-center" style={{ padding: isMobile ? 0 : 16 }}>
        <View
          className="w-full max-w-2xl bg-slate-900 border border-slate-800 shadow-2xl flex-col"
          style={{
            height: isMobile ? '88%' : '82%',
            maxHeight: 760,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            borderBottomLeftRadius: isMobile ? 0 : 28,
            borderBottomRightRadius: isMobile ? 0 : 28,
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <View className="px-4 py-3.5 sm:px-5 sm:py-4 bg-slate-950/90 border-b border-slate-800 flex-row items-center justify-between">
            <View className="flex-row items-center flex-1 mr-2">
              <View className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-500/40 items-center justify-center mr-3 shrink-0">
                <History size={18} color="#818CF8" />
              </View>
              <View className="flex-1">
                <Text className="text-white font-black text-sm sm:text-base" numberOfLines={1}>
                  Order Activity Log • {orderTitle}
                </Text>
                <Text className="text-slate-400 text-[11px]" numberOfLines={1}>
                  {order.tableNo ? `Table ${order.tableNo}` : order.orderType || 'Takeaway'} • {counts.all} recorded event{counts.all === 1 ? '' : 's'}
                  {removedValueTotal > 0 ? ` • Removed ₹${removedValueTotal.toFixed(0)}` : ''}
                </Text>
              </View>
            </View>

            <View className="flex-row items-center gap-2 shrink-0">
              <TouchableOpacity
                onPress={() => setNewestFirst((v) => !v)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 flex-row items-center"
              >
                <ArrowDownUp size={12} color="#CBD5E1" />
                <Text className="text-slate-200 text-[11px] font-bold ml-1">
                  {newestFirst ? 'Newest' : 'Oldest'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} className="p-2 rounded-xl bg-slate-800 border border-slate-700">
                <X size={16} color="#CBD5E1" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Filter Tabs + Search */}
          <View className="px-4 pt-3 pb-2.5 border-b border-slate-800 bg-slate-900">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
              {([
                { key: 'ALL', label: `All (${counts.all})` },
                { key: 'REMOVALS', label: `Removals (${counts.removals})` },
                { key: 'ADDITIONS', label: `Additions (${counts.additions})` },
                { key: 'LIFECYCLE', label: `KOT & Bill (${counts.lifecycle})` },
              ] as const).map((tab) => {
                const active = filterTab === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    onPress={() => setFilterTab(tab.key)}
                    className={`px-3 py-1.5 rounded-xl border ${
                      active
                        ? tab.key === 'REMOVALS'
                          ? 'bg-rose-500/20 border-rose-500'
                          : tab.key === 'ADDITIONS'
                          ? 'bg-emerald-500/20 border-emerald-500'
                          : 'bg-indigo-500/25 border-indigo-500'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${
                        active
                          ? tab.key === 'REMOVALS'
                            ? 'text-rose-300'
                            : tab.key === 'ADDITIONS'
                            ? 'text-emerald-300'
                            : 'text-indigo-200'
                          : 'text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View className="flex-row items-center bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
              <Search size={14} color="#64748B" />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search item, staff name, reason, KOT #..."
                placeholderTextColor="#64748B"
                className="flex-1 text-white text-xs ml-2 py-0"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <X size={14} color="#94A3B8" />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Virtualized 60fps FlatList for 100+ log entries */}
          <FlatList
            data={filteredEntries}
            keyExtractor={(item, idx) => `${item.id}-${idx}`}
            initialNumToRender={16}
            maxToRenderPerBatch={16}
            windowSize={5}
            contentContainerStyle={{ padding: 14, paddingBottom: 24 }}
            renderItem={({ item }) => {
              const style = getBadgeStyle(item.action);
              return (
                <View className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 mb-2">
                  <View className="flex-row items-center justify-between mb-1.5">
                    <View className={`flex-row items-center px-2 py-0.5 rounded-lg border ${style.pill}`}>
                      {style.icon}
                      <Text className={`text-[10px] font-black uppercase ml-1 ${style.text}`}>
                        {item.action}
                      </Text>
                    </View>
                    <Text className="text-slate-500 text-[10px] font-semibold">
                      {formatDetailedTime(item.timestampRaw)}
                    </Text>
                  </View>

                  <View className="flex-row items-start justify-between">
                    <Text className="text-slate-100 text-xs font-bold flex-1 mr-2">{item.message}</Text>
                    {typeof item.amountImpact === 'number' && item.amountImpact !== 0 && (
                      <Text className="text-rose-400 text-xs font-black">
                        ₹{item.amountImpact.toFixed(2)}
                      </Text>
                    )}
                  </View>

                  {item.reason ? (
                    <View className="mt-1.5 bg-rose-500/10 border border-rose-500/25 px-2.5 py-1.5 rounded-xl">
                      <Text className="text-rose-300 text-[11px] font-semibold">
                        Reason: {item.reason}
                      </Text>
                    </View>
                  ) : null}

                  <Text className="text-slate-400 text-[10px] mt-1.5">
                    By {item.actorName}{item.actorRole ? ` (${item.actorRole})` : ''}
                  </Text>
                </View>
              );
            }}
            ListEmptyComponent={
              <View className="py-16 items-center">
                <History size={32} color="#475569" />
                <Text className="text-slate-400 font-bold text-xs mt-3">No matching log events</Text>
              </View>
            }
          />

          {/* Sticky Footer */}
          <View className="p-3.5 border-t border-slate-800 bg-slate-950/90 flex-row justify-end">
            <TouchableOpacity onPress={onClose} className="px-5 py-2.5 bg-slate-800 rounded-xl active:bg-slate-700">
              <Text className="text-slate-200 font-bold text-xs">Close Log</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};
