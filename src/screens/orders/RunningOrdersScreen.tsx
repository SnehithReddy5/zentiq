import { getItemDisplayName, getBaseItemName } from '../../utils/itemDisplay';
import { toast } from '../../utils/toast';
import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, TextInput, ScrollView, Modal, Alert, ActivityIndicator, Platform } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Search,
  RefreshCw,
  MapPin,
  Receipt,
  CheckCircle2,
  XCircle,
  ShoppingBag,
  TrendingUp,
  TrendingDown,
  Award,
  Clock,
  Printer,
  X,
  User,
  CreditCard,
  Layers,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Utensils,
  ArrowLeft,
  FileSpreadsheet,
  Download,
  Banknote,
  Smartphone,
  Calendar,
  Filter,
  Tag,
  History,
  Ban
} from 'lucide-react-native';
import { Header } from '../../components/common/Header';
import { useThemeStore } from '../../store/theme.store';
import { useOrderStore } from '../../store/order.store';
import { useTenantStore } from '../../store/tenant.store';
import { useAuthStore } from '../../store/auth.store';
import { usePrinterStore } from '../../store/printer.store';
import { useTableStore } from '../../store/table.store';
import { printerService } from '../../services/printer/printer.service';
import { ESCPOSService } from '../../services/printer/escpos.service';
import { DBServices } from '../../services/firebase/db';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { OrderSummaryDownloadModal } from './OrderSummaryDownloadModal';
import { OrderDateRangeModal, SelectedDateRange } from './OrderDateRangeModal';
import { OrderAuditLogModal, buildOrderAuditEntries } from './OrderAuditLogModal';
import { Order } from '../../types/order.types';
import { isAdminRole } from '../../utils/rbac';
import { ReasonPromptModal } from '../../components/common/ReasonPromptModal';

// Safe date helpers
const formatOrderDate = (createdAt: any) => {
  if (!createdAt) return 'Just now';
  const date = typeof createdAt.toDate === 'function'
    ? createdAt.toDate()
    : new Date(createdAt.seconds ? createdAt.seconds * 1000 : createdAt);

  if (isNaN(date.getTime())) return 'Just now';

  return `${date.getDate().toString().padStart(2, '0')}/${(date.getMonth() + 1).toString().padStart(2, '0')} ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
};

const parseOrderDate = (rawDate: any): Date => {
  if (!rawDate) return new Date();
  if (typeof rawDate.toDate === 'function') {
    try { return rawDate.toDate(); } catch (e) { /* fallback */ }
  }
  if (rawDate.seconds !== undefined) {
    return new Date(rawDate.seconds * 1000);
  }
  if (typeof rawDate === 'string' || typeof rawDate === 'number') {
    const d = new Date(rawDate);
    if (!isNaN(d.getTime())) return d;
  }
  if (rawDate instanceof Date) return rawDate;
  return new Date();
};

const isToday = (date: Date): boolean => {
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
};


interface OrderCardProps {
  item: any;
  isDark: boolean;
  ordersGridColumns: number;
  isHighest: boolean;
  isLowest: boolean;
  onPress: (order: any) => void;
}

const OrderCard = React.memo(({
  item,
  isDark,
  ordersGridColumns,
  isHighest,
  isLowest,
  onPress
}: OrderCardProps) => {
  const isRunning = item.status === 'running' || item.status === 'RUNNING';
  const itemsList = item.items || [];
  const displayedItems = itemsList.slice(0, 2);
  const remainingCount = itemsList.length - displayedItems.length;
  const orderBillNo = item.orderNumber ? `#${item.orderNumber}` : (item.kotNo ? `#${item.kotNo}` : `#${item.id.slice(0, 6)}`);

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => onPress(item)}
      className={`p-4 rounded-3xl m-1.5 justify-between shadow-sm border ${isRunning && item.billRequested
        ? 'bg-amber-500/20 border-2 border-amber-400 shadow-lg shadow-amber-500/20'
        : isHighest
          ? isDark ? 'bg-slate-900 border-2 border-emerald-500' : 'bg-emerald-50 border-2 border-emerald-500'
          : isLowest
            ? isDark ? 'bg-slate-900 border-2 border-rose-500' : 'bg-rose-50 border-2 border-rose-400'
            : isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      style={{ flex: 1 / ordersGridColumns }}
    >
      <View>
        {/* Top & Least Badges */}
        {isRunning && item.billRequested && (
          <View className="flex-row items-center mb-2 self-start bg-amber-500/25 border border-amber-500/60 px-2.5 py-1 rounded-full">
            <Receipt size={11} color="#FBBF24" />
            <Text className="text-amber-300 font-black text-[10px] ml-1 tracking-wide">
              BILL REQUESTED (TABLE {item.tableNo})
            </Text>
          </View>
        )}
        {item.orderSource === 'QR_SELF_ORDER' && !item.billRequested && (
          <View className="flex-row items-center mb-2 self-start bg-teal-500/20 border border-teal-500/40 px-2 py-0.5 rounded-full">
            <Text className="text-teal-300 font-bold text-[9px]">QR SELF-ORDER</Text>
          </View>
        )}
        {isHighest && (
          <View className="flex-row items-center mb-2 self-start bg-emerald-500/20 border border-emerald-500/50 px-2 py-0.5 rounded-full">
            <TrendingUp size={11} color="#34D399" />
            <Text className="text-emerald-300 font-black text-[10px] ml-1 tracking-wide">TOP ORDER (PEAK 🟢)</Text>
          </View>
        )}
        {isLowest && (
          <View className="flex-row items-center mb-2 self-start bg-rose-500/20 border border-rose-500/50 px-2 py-0.5 rounded-full">
            <TrendingDown size={11} color="#F43F5E" />
            <Text className="text-rose-300 font-black text-[10px] ml-1 tracking-wide">LEAST ORDER (MIN 🔴)</Text>
          </View>
        )}

        {/* Header Row: Table/Type pill, KOT, Status, and Total */}
        <View className="flex-row items-start justify-between mb-2">
          <View className="flex-1 mr-2 flex-row items-center flex-wrap gap-1.5">
            <Text className={`font-black text-base ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {item.orderType === 'ONLINE_ZOMATO'
                ? '🔴 Zomato'
                : item.orderType === 'ONLINE_SWIGGY'
                  ? '🟠 Swiggy'
                  : item.orderType === 'COUNTER'
                    ? '⚡ Counter'
                    : item.tableNo
                      ? `Table ${item.tableNo}`
                      : item.orderType === 'PICKUP'
                        ? 'Pick Up'
                        : 'Takeaway'}
            </Text>
            {item.aggregatorOrderId && (
              <View className="bg-amber-500/20 px-2 py-0.5 rounded border border-amber-500/30">
                <Text className="text-amber-300 text-[10px] font-bold">
                  #{item.aggregatorOrderId}
                </Text>
              </View>
            )}
            <View className="bg-indigo-500/20 px-2 py-0.5 rounded border border-indigo-500/30">
              <Text className="text-indigo-300 text-[10px] font-bold">
                {orderBillNo}
              </Text>
            </View>
            {String(item.status || '').toUpperCase() === 'CANCELLED' ? (
              <View className="px-2 py-0.5 rounded border bg-rose-500/20 border-rose-500/40">
                <Text className="text-[10px] font-bold text-rose-300">CANCELLED</Text>
              </View>
            ) : (
              <View className={`px-2 py-0.5 rounded border ${isRunning ? 'bg-amber-500/20 border-amber-500/30' : 'bg-emerald-500/20 border-emerald-500/30'
                }`}>
                <Text className={`text-[10px] font-bold ${isRunning ? 'text-amber-300' : 'text-emerald-300'
                  }`}>
                  {isRunning ? 'RUNNING' : 'SETTLED'}
                </Text>
              </View>
            )}
            {Number(item.discount || 0) > 0 && (
              <View className="px-2 py-0.5 rounded border bg-purple-500/20 border-purple-500/40 flex-row items-center">
                <Tag size={10} color="#C084FC" />
                <Text className="text-[10px] font-bold text-purple-300 ml-1">
                  DISC: -₹{Number(item.discount).toFixed(0)}
                </Text>
              </View>
            )}
          </View>

          {String(item.status || '').toUpperCase() === 'CANCELLED' ? (
            <Text className="font-bold text-sm text-slate-500 line-through shrink-0" numberOfLines={1}>
              ₹{Number(item.totalAmount || 0).toFixed(0)}
            </Text>
          ) : (
            <Text className={`font-black text-lg shrink-0 ${isHighest ? 'text-emerald-300' : isLowest ? 'text-rose-300' : 'text-emerald-400'
              }`} numberOfLines={1}>
              ₹{Number(item.totalAmount || 0).toFixed(0)}
            </Text>
          )}
        </View>

        {/* Items Summary Preview */}
        <View className="mb-2">
          {displayedItems.map((it: any, idx: number) => (
            <Text key={idx} className={`text-xs py-0.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`} numberOfLines={1}>
              <Text className="text-purple-500 font-bold">{it.qty || 1}x</Text> {getItemDisplayName(it.itemName || it.name, it.variantName)}
            </Text>
          ))}
          {remainingCount > 0 && (
            <Text className="text-[11px] text-indigo-500 font-bold mt-0.5">+ {remainingCount} more items</Text>
          )}
        </View>
      </View>

      {/* Footer Row: Timestamp, Cashier, and Tap to Open */}
      <View className={`flex-row items-center justify-between mt-2 pt-2 border-t ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
        <Text className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          {formatOrderDate(item.createdAt)} • By {item.captainName || 'Staff'}
        </Text>
        <View className="flex-row items-center gap-1">
          <Text className="text-[10px] text-indigo-500 font-bold">
            Details ➜
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});


interface OrdersSummaryDashboardProps {
  timeScope: 'TODAY' | 'ALL' | 'CUSTOM';
  setTimeScope: (scope: 'TODAY' | 'ALL' | 'CUSTOM') => void;
  customRangeLabel?: string | null;
  isSummaryExpanded: boolean;
  setIsSummaryExpanded: (val: boolean) => void;
  summaryTab: 'OVERVIEW' | 'PAYMENTS' | 'ITEMS';
  setSummaryTab: (tab: 'OVERVIEW' | 'PAYMENTS' | 'ITEMS') => void;
  stats: any;
  isPaymentsEnabled: boolean;
  isDark: boolean;
  onOpenItemFrequencyModal: () => void;
}

const OrdersSummaryDashboard = React.memo(({
  timeScope,
  setTimeScope,
  customRangeLabel,
  isSummaryExpanded,
  setIsSummaryExpanded,
  summaryTab,
  setSummaryTab,
  stats,
  isPaymentsEnabled,
  isDark,
  onOpenItemFrequencyModal
}: OrdersSummaryDashboardProps) => {
  const isTodayScope = timeScope === 'TODAY';
  const isCustomScope = timeScope === 'CUSTOM';
  const activeRevenue = isTodayScope ? stats.todayRevenue : isCustomScope ? stats.customRevenue : stats.totalRevenue;
  const activeDiscount = isTodayScope ? (stats.todayDiscount || 0) : isCustomScope ? (stats.customDiscount || 0) : (stats.totalDiscount || 0);
  const activeNetRevenue = Math.max(0, activeRevenue - activeDiscount);
  const activeCount = isTodayScope ? stats.todayOrdersCount : isCustomScope ? stats.customOrdersCount : stats.totalOrdersCount;
  const activeDineIn = isTodayScope ? stats.todayDineInCount : isCustomScope ? stats.customDineInCount : stats.dineInCount;
  const activePickup = isTodayScope ? stats.todayPickupCount : isCustomScope ? stats.customPickupCount : stats.pickupCount;
  const activeTakeaway = isTodayScope ? stats.todayTakeawayCount : isCustomScope ? stats.customTakeawayCount : stats.takeawayCount;
  const activeCounter = isTodayScope ? (stats.todayCounterCount || 0) : isCustomScope ? (stats.customCounterCount || 0) : (stats.counterCount || 0);
  const activeOnline = isTodayScope ? (stats.todayOnlineCount || 0) : isCustomScope ? (stats.customOnlineCount || 0) : (stats.onlineCount || 0);
  const activeAvg = isTodayScope ? stats.todayAvgOrder : isCustomScope ? stats.customAvgOrder : stats.averageOrderValue;
  const activeCancelled = isTodayScope ? (stats.todayCancelledCount || 0) : isCustomScope ? (stats.customCancelledCount || 0) : (stats.cancelledCount || 0);
  const activePayments = isTodayScope ? stats.paymentsToday : isCustomScope ? stats.paymentsCustom : stats.paymentsAll;
  const activeItems = isTodayScope ? stats.itemFrequencyToday : isCustomScope ? stats.itemFrequencyCustom : stats.itemFrequencyAll;
  const activeHighestAmt = isTodayScope ? stats.todayHighestAmount : isCustomScope ? stats.customHighestAmount : stats.highestOrderAmount;
  const activeHighestKOT = isTodayScope ? stats.todayHighestKOT : isCustomScope ? stats.customHighestKOT : stats.highestOrderKOT;
  const activeLowestAmt = isTodayScope ? stats.todayLowestAmount : isCustomScope ? stats.customLowestAmount : stats.lowestOrderAmount;
  const scopeDotClass = isTodayScope ? 'bg-emerald-500' : isCustomScope ? 'bg-amber-500' : 'bg-indigo-500';
  const rangeDisplay = customRangeLabel || 'Date Range';

  const formatBreakdownLong = () => {
    const parts: string[] = [];
    if (activeDineIn > 0) parts.push(`${activeDineIn} Dine`);
    if (activeCounter > 0) parts.push(`${activeCounter} Quick`);
    if (activePickup > 0) parts.push(`${activePickup} Pick`);
    if (activeTakeaway > 0) parts.push(`${activeTakeaway} Take`);
    if (activeOnline > 0) parts.push(`${activeOnline} Online`);
    return parts.length > 0 ? `(${parts.join(' · ')})` : '';
  };

  const formatBreakdownShort = () => {
    const parts: string[] = [];
    if (activeDineIn > 0) parts.push(`${activeDineIn}D`);
    if (activeCounter > 0) parts.push(`${activeCounter}C`);
    if (activePickup > 0) parts.push(`${activePickup}P`);
    if (activeTakeaway > 0) parts.push(`${activeTakeaway}T`);
    if (activeOnline > 0) parts.push(`${activeOnline}O`);
    return parts.length > 0 ? `(${parts.join(' · ')})` : '';
  };

  return (
    <View className="mb-3">
      {/* Comprehensive Order Summary Dashboard */}
      <View className={`border rounded-3xl p-3.5 sm:p-4 mb-2.5 ${isDark ? 'bg-slate-900 border-slate-800/80' : 'bg-white border-slate-200 shadow-sm'}`}>
        {/* Collapsed View (Ultra-Compact on Mobile) */}
        {!isSummaryExpanded ? (
          <View className="flex-row items-center justify-between py-0.5">
            <View className="flex-row items-center flex-1 mr-2 flex-wrap gap-x-2 gap-y-1">
              <View className={`flex-row items-center px-2.5 py-1 rounded-xl border ${isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <View className={`w-2 h-2 rounded-full mr-1.5 ${scopeDotClass}`} />
                <Text className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {isTodayScope ? "Today's Revenue" : isCustomScope ? `${rangeDisplay} Revenue` : "All-Time Revenue"}: ₹{activeRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </Text>
                <Text className={`text-[11px] ml-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  ({activeCount} orders{activeCancelled > 0 ? `, ${activeCancelled} cancelled` : ''})
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => setIsSummaryExpanded(true)}
              className={`flex-row items-center px-3 py-1.5 rounded-xl shrink-0 ${isDark ? 'bg-slate-800 active:bg-slate-700' : 'bg-slate-100 active:bg-slate-200'}`}
            >
              <ChevronDown size={13} color={isDark ? '#94A3B8' : '#475569'} />
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            {/* Expanded Header: Live Scope, Revenue & Collapse (Single Master Scope Controlled Above) */}
            <View className={`flex-row items-center justify-between pb-3 border-b ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
              <View className="flex-1 mr-2">
                <View className="flex-row items-center mb-0.5">
                  <View className={`w-2 h-2 rounded-full mr-1.5 ${isTodayScope ? 'bg-emerald-500 animate-pulse' : scopeDotClass}`} />
                  <Text className={`text-[10px] font-black uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isTodayScope ? "Today's Orders Summary" : isCustomScope ? `Date Range Summary (${rangeDisplay})` : "All-Time Orders Summary"}
                  </Text>
                </View>
                <Text className="text-2xl font-black text-emerald-500" numberOfLines={1}>
                  ₹{activeRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
                <Text className={`text-[10px] mt-0.5 font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {activeCount} orders <Text className={isDark ? 'text-slate-500' : 'text-slate-400'}>{formatBreakdownLong()}</Text>
                  {activeCancelled > 0 ? ` • ${activeCancelled} cancelled excluded` : ''}
                  {activeDiscount > 0 ? ` • Net: ₹${activeNetRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })} (Disc: ₹${activeDiscount.toLocaleString('en-IN', { maximumFractionDigits: 0 })})` : ''}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => setIsSummaryExpanded(false)}
                className={`p-2 rounded-xl shrink-0 ${isDark ? 'bg-slate-800 active:bg-slate-700' : 'bg-slate-100 active:bg-slate-200'}`}
                accessibilityLabel="Collapse Summary"
              >
                <ChevronUp size={16} color={isDark ? '#94A3B8' : '#475569'} />
              </TouchableOpacity>
            </View>

            {/* Sub-Tabs: Overview, Payment Ways, Item Frequency (Scrollable for compact mobile) */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', gap: 6, paddingTop: 10, paddingBottom: 4 }}>
              <TouchableOpacity
                onPress={() => setSummaryTab('OVERVIEW')}
                className={`px-3 py-1.5 rounded-xl border flex-row items-center ${summaryTab === 'OVERVIEW' ? (isDark ? 'bg-indigo-600/30 border-indigo-500' : 'bg-indigo-50 border-indigo-400') : (isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200')
                  }`}
              >
                <Text className={`text-xs font-bold ${summaryTab === 'OVERVIEW' ? (isDark ? 'text-indigo-300' : 'text-indigo-700') : (isDark ? 'text-slate-400' : 'text-slate-600')}`}>
                  📊 Overview
                </Text>
              </TouchableOpacity>

              {isPaymentsEnabled && (
                <TouchableOpacity
                  onPress={() => setSummaryTab('PAYMENTS')}
                  className={`px-3 py-1.5 rounded-xl border flex-row items-center ${summaryTab === 'PAYMENTS' ? (isDark ? 'bg-purple-600/30 border-purple-500' : 'bg-purple-50 border-purple-400') : (isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200')
                    }`}
                >
                  <Text className={`text-xs font-bold ${summaryTab === 'PAYMENTS' ? (isDark ? 'text-purple-300' : 'text-purple-700') : (isDark ? 'text-slate-400' : 'text-slate-600')}`}>
                    💳 Payment Ways
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={() => setSummaryTab('ITEMS')}
                className={`px-3 py-1.5 rounded-xl border flex-row items-center ${summaryTab === 'ITEMS' ? (isDark ? 'bg-emerald-600/30 border-emerald-500' : 'bg-emerald-50 border-emerald-400') : (isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200')
                  }`}
              >
                <Text className={`text-xs font-bold ${summaryTab === 'ITEMS' ? (isDark ? 'text-emerald-300' : 'text-emerald-700') : (isDark ? 'text-slate-400' : 'text-slate-600')}`}>
                  🍲 Item Frequency ({activeItems.length})
                </Text>
              </TouchableOpacity>
            </ScrollView>

            {/* Tab 1: OVERVIEW METRIC TILES */}
            {summaryTab === 'OVERVIEW' && (
              <View className="flex-row flex-wrap gap-2 pt-2.5">
                <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-slate-950/80 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
                  <View className="flex-row items-center justify-between">
                    <Text className={`text-[10px] font-bold uppercase ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {isTodayScope ? "Today's Orders" : isCustomScope ? "Range Orders" : "Total Orders"}
                    </Text>
                    {isTodayScope ? <Clock size={13} color="#10B981" /> : isCustomScope ? <Calendar size={13} color="#F59E0B" /> : <Receipt size={13} color="#6366F1" />}
                  </View>
                  <Text className={`${isTodayScope ? 'text-emerald-500' : isCustomScope ? 'text-amber-500' : (isDark ? 'text-white' : 'text-slate-900')} font-black text-base mt-1`} numberOfLines={1}>
                    {activeCount} <Text className={`text-xs font-normal ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{formatBreakdownShort()}</Text>
                  </Text>
                  <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    ₹{activeRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })} {isTodayScope ? 'today' : isCustomScope ? 'in range' : 'all-time'}
                  </Text>
                </View>

                <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-slate-950/80 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
                  <View className="flex-row items-center justify-between">
                    <Text className={`text-[10px] font-bold uppercase ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {isTodayScope ? "Today's Revenue" : isCustomScope ? "Range Revenue" : "Total Revenue"}
                    </Text>
                    <TrendingUp size={13} color="#10B981" />
                  </View>
                  <Text className={`font-black text-base mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`} numberOfLines={1}>
                    ₹{activeRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </Text>
                  <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Gross (incl. discounts) • Net ₹{activeNetRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </Text>
                </View>

                <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-purple-950/25 border-purple-500/30' : 'bg-purple-50 border-purple-200'}`}>
                  <View className="flex-row items-center justify-between">
                    <Text className={`text-[10px] font-bold uppercase ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>
                      Overall Discount
                    </Text>
                    <Tag size={13} color="#A855F7" />
                  </View>
                  <Text className="text-purple-500 font-black text-base mt-1" numberOfLines={1}>
                    ₹{activeDiscount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </Text>
                  <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isTodayScope ? "Discounts given today" : isCustomScope ? "Discounts in range" : "Total discounts given"}
                  </Text>
                </View>

                <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-slate-950/80 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
                  <View className="flex-row items-center justify-between">
                    <Text className={`text-[10px] font-bold uppercase ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Avg Ticket</Text>
                    <Utensils size={13} color="#A855F7" />
                  </View>
                  <Text className="text-purple-500 font-black text-base mt-1" numberOfLines={1}>
                    ₹{activeAvg.toFixed(0)}
                  </Text>
                  <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isTodayScope ? "Today's avg bill" : isCustomScope ? "Range avg bill" : "Historical avg"}
                  </Text>
                </View>

                <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-emerald-950/30 border-emerald-500/40' : 'bg-emerald-50 border-emerald-300'}`}>
                  <View className="flex-row items-center justify-between">
                    <Text className="text-emerald-500 text-[10px] font-black uppercase tracking-wide">
                      {isTodayScope ? "Today's Peak (🟢)" : isCustomScope ? "Range Peak (🟢)" : "All-Time Peak (🟢)"}
                    </Text>
                    <TrendingUp size={13} color="#10B981" />
                  </View>
                  <View className="flex-row items-baseline gap-1 mt-1">
                    <Text className={`font-black text-base ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`} numberOfLines={1}>
                      ₹{activeHighestAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </Text>
                    {(activeHighestKOT !== 'None') && (
                      <Text className="text-emerald-500 text-[10px] font-bold" numberOfLines={1}>
                        {activeHighestKOT}
                      </Text>
                    )}
                  </View>
                  <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Min: ₹{activeLowestAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </Text>
                </View>
              </View>
            )}

            {/* Tab 2: PAYMENT WAYS BREAKDOWN */}
            {summaryTab === 'PAYMENTS' && isPaymentsEnabled && (
              <View className="pt-2">
                {activePayments.totalCollected > 0 && (
                  <View className={`h-1.5 rounded-full flex-row overflow-hidden mb-2.5 ${isDark ? 'bg-slate-950' : 'bg-slate-200'}`}>
                    {activePayments.cash.percent > 0 && (
                      <View style={{ width: `${activePayments.cash.percent}%` }} className="bg-emerald-500 h-full" />
                    )}
                    {activePayments.upi.percent > 0 && (
                      <View style={{ width: `${activePayments.upi.percent}%` }} className="bg-purple-500 h-full" />
                    )}
                    {activePayments.card.percent > 0 && (
                      <View style={{ width: `${activePayments.card.percent}%` }} className="bg-sky-500 h-full" />
                    )}
                    {activePayments.other.percent > 0 && (
                      <View style={{ width: `${activePayments.other.percent}%` }} className="bg-amber-500 h-full" />
                    )}
                  </View>
                )}

                <View className="flex-row flex-wrap gap-2">
                  <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-emerald-950/25 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'}`}>
                    <View className="flex-row items-center justify-between">
                      <View className="flex-row items-center">
                        <Banknote size={14} color="#10B981" />
                        <Text className="text-emerald-500 text-[11px] font-black uppercase ml-1.5">Cash</Text>
                      </View>
                      <Text className="text-emerald-500 font-bold text-[10px]">
                        {activePayments.cash.percent.toFixed(0)}%
                      </Text>
                    </View>
                    <Text className={`font-black text-base mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`} numberOfLines={1}>
                      ₹{activePayments.cash.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </Text>
                    <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {activePayments.cash.count} orders settled
                    </Text>
                  </View>

                  <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-purple-950/25 border-purple-500/30' : 'bg-purple-50 border-purple-200'}`}>
                    <View className="flex-row items-center justify-between">
                      <View className="flex-row items-center">
                        <Smartphone size={14} color="#8B5CF6" />
                        <Text className="text-purple-500 text-[11px] font-black uppercase ml-1.5">UPI / QR</Text>
                      </View>
                      <Text className="text-purple-500 font-bold text-[10px]">
                        {activePayments.upi.percent.toFixed(0)}%
                      </Text>
                    </View>
                    <Text className={`font-black text-base mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`} numberOfLines={1}>
                      ₹{activePayments.upi.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </Text>
                    <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {activePayments.upi.count} orders settled
                    </Text>
                  </View>

                  {(isPaymentsEnabled || activePayments.card.amount > 0) && (
                    <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-sky-950/25 border-sky-500/30' : 'bg-sky-50 border-sky-200'}`}>
                      <View className="flex-row items-center justify-between">
                        <View className="flex-row items-center">
                          <CreditCard size={14} color="#0EA5E9" />
                          <Text className="text-sky-500 text-[11px] font-black uppercase ml-1.5">Card</Text>
                        </View>
                        <Text className="text-sky-500 font-bold text-[10px]">
                          {activePayments.card.percent.toFixed(0)}%
                        </Text>
                      </View>
                      <Text className={`font-black text-base mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`} numberOfLines={1}>
                        ₹{activePayments.card.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </Text>
                      <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {activePayments.card.count} orders settled
                      </Text>
                    </View>
                  )}

                  {activePayments.other.amount > 0 && (
                    <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-amber-950/25 border-amber-500/30' : 'bg-amber-50 border-amber-200'}`}>
                      <View className="flex-row items-center justify-between">
                        <View className="flex-row items-center">
                          <Receipt size={14} color="#F59E0B" />
                          <Text className="text-amber-500 text-[11px] font-black uppercase ml-1.5">Other</Text>
                        </View>
                        <Text className="text-amber-500 font-bold text-[10px]">
                          {activePayments.other.percent.toFixed(0)}%
                        </Text>
                      </View>
                      <Text className={`font-black text-base mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`} numberOfLines={1}>
                        ₹{activePayments.other.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </Text>
                      <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {activePayments.other.count} orders
                      </Text>
                    </View>
                  )}

                  {activePayments.unpaid.amount > 0 && (
                    <View className={`border p-2.5 rounded-2xl flex-1 min-w-[130px] ${isDark ? 'bg-rose-950/20 border-rose-500/30' : 'bg-rose-50 border-rose-200'}`}>
                      <Text className="text-rose-500 text-[10px] font-bold uppercase">Unpaid / Running</Text>
                      <Text className="text-rose-500 font-black text-base mt-1" numberOfLines={1}>
                        ₹{activePayments.unpaid.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </Text>
                      <Text className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {activePayments.unpaid.count} running tables
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            )}

            {/* Tab 3: ITEM FREQUENCY */}
            {summaryTab === 'ITEMS' && (
              <View className="pt-2 gap-1.5">
                {activeItems.length === 0 ? (
                  <View className="py-4 items-center">
                    <Text className="text-slate-500 text-xs">No items sold recorded for this period</Text>
                  </View>
                ) : (
                  <View className="gap-1.5">
                    {activeItems.slice(0, 4).map((it: any, idx: number) => {
                      const maxQty = activeItems[0]?.qty || 1;
                      const widthPct = Math.max(8, Math.min(100, (it.qty / maxQty) * 100));
                      return (
                        <View key={`${it.itemName}-${it.variantName || ''}-${idx}`} className={`border p-2.5 rounded-2xl relative overflow-hidden ${isDark ? 'bg-slate-950/70 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
                          <View
                            style={{ width: `${widthPct}%` }}
                            className="absolute left-0 top-0 bottom-0 bg-indigo-500/10 rounded-2xl"
                          />
                          <View className="flex-row items-center justify-between relative z-10">
                            <View className="flex-row items-center flex-1 mr-2">
                              <View className={`w-5 h-5 rounded-full items-center justify-center mr-2 shrink-0 ${idx === 0 ? 'bg-amber-500/20 border border-amber-500/40' :
                                idx === 1 ? 'bg-slate-400/20 border border-slate-400/40' :
                                  idx === 2 ? 'bg-amber-700/20 border border-amber-700/40' :
                                    (isDark ? 'bg-slate-800' : 'bg-slate-200')
                                }`}>
                                <Text className={`text-[10px] font-black ${idx === 0 ? 'text-amber-500' :
                                  idx === 1 ? (isDark ? 'text-slate-300' : 'text-slate-700') :
                                    idx === 2 ? 'text-amber-600' :
                                      (isDark ? 'text-slate-400' : 'text-slate-600')
                                  }`}>
                                  #{idx + 1}
                                </Text>
                              </View>
                              <View className="flex-1">
                                <Text className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`} numberOfLines={1}>
                                  {it.itemName}
                                </Text>
                                {it.variantName ? (
                                  <Text className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`} numberOfLines={1}>{it.variantName}</Text>
                                ) : null}
                              </View>
                            </View>

                            <View className="items-end shrink-0">
                              <View className="bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-lg">
                                <Text className="text-emerald-500 font-black text-xs">x{it.qty} sold</Text>
                              </View>
                              <Text className={`text-[10px] font-bold mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                ₹{it.revenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                              </Text>
                            </View>
                          </View>
                        </View>
                      );
                    })}

                    <TouchableOpacity
                      onPress={onOpenItemFrequencyModal}
                      className={`mt-1 py-2 border rounded-xl items-center flex-row justify-center ${isDark ? 'bg-indigo-600/20 border-indigo-500/30 active:bg-indigo-600/30' : 'bg-indigo-50 border-indigo-200 active:bg-indigo-100'}`}
                    >
                      <Sparkles size={13} color="#6366F1" />
                      <Text className={`font-bold text-xs ml-1.5 ${isDark ? 'text-indigo-300' : 'text-indigo-700'}`}>
                        View All Item Rankings ({activeItems.length} dishes)
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          </View>
        )}
      </View>

      <Text className="text-[11px] text-slate-500 italic ml-1">
        Tip: Tap any order to view full bill details and reprint receipts.
      </Text>
    </View>
  );
});

export const RunningOrdersScreen = () => {
  const insets = useSafeAreaInsets();
  const { orders, subscribeToOrders, isLoading, loadAllOrders, currentLimit, fetchTotalOrdersCount } = useOrderStore();
  const { tenant, locations, activeLocationId, branding, features } = useTenantStore();
  const { settings } = usePrinterStore();
  const { user } = useAuthStore();
  const { ordersGridColumns, isLargePOS } = useResponsiveLayout();
  const { themeMode } = useThemeStore();
  const isDark = themeMode === 'dark';
  const isClientAdmin = isAdminRole(user?.role);
  const isPaymentsEnabled = features?.paymentsEnabled !== false;

  // Location filter: defaults to active branch or 'ALL'

  // Defer heavy analytics until JS thread is idle (requestIdleCallback) for 60 FPS slide transition
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    const idleApi = (globalThis as any).requestIdleCallback;
    const cancelApi = (globalThis as any).cancelIdleCallback;
    if (typeof idleApi === 'function') {
      const id = idleApi(() => setIsReady(true), { timeout: 200 });
      return () => {
        if (typeof cancelApi === 'function') cancelApi(id);
      };
    }
    const timer = setTimeout(() => setIsReady(true), 150);
    return () => clearTimeout(timer);
  }, []);

  const staffBranch = activeLocationId || (user?.locationIds && user.locationIds[0] !== '*' ? user.locationIds[0] : null);
  const [selectedLocationId, setSelectedLocationId] = useState<string>(
    isClientAdmin ? (activeLocationId || (locations[0]?.id || 'ALL')) : (staffBranch || 'ALL')
  );
  const [search, setSearch] = useState('');
  const [selectedOrderTypeFilter, setSelectedOrderTypeFilter] = useState<'ALL' | 'DINE_IN' | 'COUNTER' | 'PICKUP' | 'TAKEAWAY' | 'ONLINE_AGGREGATOR'>('ALL');

  // Single Master Scope for both Summary Dashboard & Order List: 'TODAY' vs 'ALL' vs 'CUSTOM'
  const [timeScope, setTimeScope] = useState<'TODAY' | 'ALL' | 'CUSTOM'>('TODAY');
  const [customDateRange, setCustomDateRange] = useState<SelectedDateRange | null>(null);
  const [isDateRangeModalOpen, setIsDateRangeModalOpen] = useState(false);
  const [rangeRawOrders, setRangeRawOrders] = useState<Order[]>([]);
  const [isLoadingRange, setIsLoadingRange] = useState(false);
  const LAZY_PAGE_SIZE = 150;
  const [visibleCount, setVisibleCount] = useState<number>(LAZY_PAGE_SIZE);
  const [summaryTab, setSummaryTab] = useState<'OVERVIEW' | 'PAYMENTS' | 'ITEMS'>('OVERVIEW');
  const [isSummaryExpanded, setIsSummaryExpanded] = useState<boolean>(true);
  const [isItemFrequencyModalOpen, setItemFrequencyModalOpen] = useState(false);
  const [itemSearchQuery, setItemSearchQuery] = useState('');

  // Modal & Reprint states
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [isAuditLogModalOpen, setAuditLogModalOpen] = useState(false);
  const [isDownloadModalOpen, setDownloadModalOpen] = useState(false);
  const [isReprinting, setIsReprinting] = useState(false);
  const [isReprintingKitchen, setIsReprintingKitchen] = useState(false);
  const [orderToCancel, setOrderToCancel] = useState<any | null>(null);
  const [isCancellingOrder, setIsCancellingOrder] = useState(false);

  // Reset selected branch cleanly when switching tenants
  useEffect(() => {
    setSelectedOrder(null);
    const nextDefault = isClientAdmin
      ? (activeLocationId || locations[0]?.id || 'ALL')
      : (staffBranch || locations[0]?.id || 'ALL');
    setSelectedLocationId(nextDefault);
  }, [tenant?.id]);

  // Keep selectedLocationId valid if locations finish hydrating or active branch changes
  useEffect(() => {
    if (!locations || locations.length === 0) return;
    if (selectedLocationId === 'ALL' && isClientAdmin) return;
    if (!locations.some(l => l.id === selectedLocationId)) {
      setSelectedLocationId(
        isClientAdmin ? (activeLocationId || locations[0]?.id || 'ALL') : (staffBranch || locations[0]?.id || 'ALL')
      );
    }
  }, [activeLocationId, locations, selectedLocationId, isClientAdmin, staffBranch]);

  // Subscribe dynamically: Today stays fast on recent window (+ auto-expands for >150 today); All Orders loads complete history
  useEffect(() => {
    if (!tenant?.id) return;
    const unsub = subscribeToOrders(selectedLocationId, timeScope === 'ALL' ? null : undefined);
    if (timeScope === 'TODAY') {
      void fetchTotalOrdersCount(selectedLocationId, true);
    }
    return () => unsub();
  }, [tenant?.id, selectedLocationId, locations.length]);

  // When user switches to "All Orders", load full history so all statistics & counts are 100% exact
  useEffect(() => {
    if (!tenant?.id) return;
    if (timeScope === 'ALL' && currentLimit !== null) {
      loadAllOrders(selectedLocationId);
    }
  }, [timeScope, selectedLocationId, tenant?.id, currentLimit, loadAllOrders]);

  // Fast timestamp helper without allocating Date objects per check
  const getOrderTimestamp = useCallback((o: any): number => {
    const raw = o?.createdAt;
    if (!raw) return 0;
    if (typeof raw.toMillis === 'function') return raw.toMillis();
    if (typeof raw.toDate === 'function') return raw.toDate().getTime();
    if (raw.seconds !== undefined) return raw.seconds * 1000;
    if (typeof raw === 'number') return raw;
    if (raw instanceof Date) return raw.getTime();
    if (typeof raw === 'string') {
      const parsed = Date.parse(raw);
      return isNaN(parsed) ? 0 : parsed;
    }
    return 0;
  }, []);

  // Fetch 100% of orders within selected custom date range (supports 1,000+ orders accurately across months)
  useEffect(() => {
    if (timeScope !== 'CUSTOM' || !customDateRange || !tenant?.id) return;
    let cancelled = false;
    setIsLoadingRange(true);

    DBServices.fetchOrdersByDateRange(
      tenant.id,
      selectedLocationId,
      customDateRange.start,
      customDateRange.end,
      locations
    )
      .then((fetched) => {
        if (!cancelled) {
          setRangeRawOrders(fetched);
        }
      })
      .catch((err) => {
        console.warn('Date range fetch failed, falling back to loaded orders:', err);
        if (!cancelled) {
          const startMs = customDateRange.start.getTime();
          const endMs = customDateRange.end.getTime();
          setRangeRawOrders(orders.filter(o => {
            const t = getOrderTimestamp(o);
            return t >= startMs && t <= endMs;
          }));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingRange(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [timeScope, customDateRange, selectedLocationId, tenant?.id, locations.length, getOrderTimestamp]);

  // Shared status, order type, and search predicate for ALL scopes ('TODAY', 'ALL', 'CUSTOM')
  const matchesOrderFilters = useCallback((o: any): boolean => {
    // 1. Status Filter: In Orders History, ALWAYS show settled/completed AND CANCELLED orders
    // (cancelled orders are displayed in the list, excluded from financial/count calculations).
    // Exclude active RUNNING / unsettled orders.
    const status = String(o.status || '').toUpperCase();
    if (status !== 'CANCELLED') {
      if (status === 'RUNNING' || o.billRequested === true) {
        return false;
      }
      const isSettledOrCompleted =
        status === 'COMPLETED' ||
        status === 'SETTLED' ||
        String(o.paymentStatus || '').toUpperCase() === 'PAID';
      if (!isSettledOrCompleted) {
        return false;
      }
    }

    // Order type filter
    const oType = String(o.orderType || '').toUpperCase().trim();
    const isOnline = oType.includes('ONLINE') || oType.includes('ZOMATO') || oType.includes('SWIGGY');
    const isCounter = oType === 'COUNTER' || oType === 'QUICK_SALE' || oType === 'QUICK' || oType === 'DIRECT' || (o as any).isDirect === true || (!oType && Number(o.tableNo) === 0);
    const isPickup = oType === 'PICKUP' || oType === 'PICK_UP';
    const isTakeaway = oType === 'TAKEAWAY' || oType === 'TAKE_AWAY';
    const isDineIn = (oType === 'DINE_IN' || Number(o.tableNo) > 0) && !isPickup && !isTakeaway && !isOnline && !isCounter;

    if (selectedOrderTypeFilter === 'DINE_IN' && !isDineIn) return false;
    if (selectedOrderTypeFilter === 'COUNTER' && !isCounter) return false;
    if (selectedOrderTypeFilter === 'PICKUP' && !isPickup) return false;
    if (selectedOrderTypeFilter === 'TAKEAWAY' && !isTakeaway) return false;
    if (selectedOrderTypeFilter === 'ONLINE_AGGREGATOR' && !isOnline) return false;

    const q = search.trim().toLowerCase();
    if (!q) return true;
    const cleanQ = q.replace(/^#/, '').trim();

    const billNo = String(o.orderNumber || '');
    const kotNo = String(o.kotNo || '');
    const id = String(o.id || '').toLowerCase();
    if (
      billNo.includes(cleanQ) ||
      `#${billNo}`.includes(q) ||
      kotNo.includes(cleanQ) ||
      `kot-${kotNo}`.includes(q) ||
      `kot ${kotNo}`.includes(q) ||
      `#${kotNo}`.includes(q) ||
      id.includes(q)
    ) {
      return true;
    }

    const tableNumStr = String(o.tableNo || '');
    if (
      (o.tableNo && tableNumStr === cleanQ) ||
      `table ${tableNumStr}`.toLowerCase().includes(q) ||
      `tbl ${tableNumStr}`.toLowerCase().includes(q) ||
      `t${tableNumStr}`.toLowerCase().includes(q)
    ) {
      return true;
    }

    if (o.captainName && o.captainName.toLowerCase().includes(q)) return true;

    if (o.items && Array.isArray(o.items)) {
      const hasItem = o.items.some((it: any) => {
        const name = String(it.itemName || (it as any).name || '').toLowerCase();
        const variant = String(it.variantName || '').toLowerCase();
        return name.includes(q) || variant.includes(q);
      });
      if (hasItem) return true;
    }

    if (o.paymentMethod && String(o.paymentMethod).toLowerCase().includes(q)) return true;
    if (o.payments && Array.isArray(o.payments)) {
      const hasPayment = o.payments.some((p: any) => String(p.method || '').toLowerCase().includes(q));
      if (hasPayment) return true;
    }

    if (o.locationName && o.locationName.toLowerCase().includes(q)) return true;

    return false;
  }, [search, selectedOrderTypeFilter]);

  // Base filtered orders list (for All Orders / Today live orders)
  const baseFilteredOrders = useMemo(() => {
    return orders.filter(matchesOrderFilters);
  }, [orders, matchesOrderFilters]);

  // Pre-calculate start and end of Today in ms once (updates automatically across midnight)
  const todayDateKey = new Date().toDateString();
  const { startOfTodayMs, endOfTodayMs } = useMemo(() => {
    const d = new Date();
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return { startOfTodayMs: start, endOfTodayMs: start + 86400000 };
  }, [todayDateKey]);

  // Pre-filter today's orders using numeric timestamp comparisons
  const todayOrders = useMemo(() => {
    return baseFilteredOrders.filter(o => {
      const t = getOrderTimestamp(o);
      return t >= startOfTodayMs && t < endOfTodayMs;
    });
  }, [baseFilteredOrders, startOfTodayMs, endOfTodayMs, getOrderTimestamp]);

  // Custom date range orders: combines Firestore range fetch + live updates inside [startMs, endMs]
  const customRangeFilteredOrders = useMemo(() => {
    if (timeScope !== 'CUSTOM' || !customDateRange) return [];
    const startMs = customDateRange.start.getTime();
    const endMs = customDateRange.end.getTime();
    const mergedById = new Map<string, Order>();

    for (const o of rangeRawOrders) {
      const t = getOrderTimestamp(o);
      if (t >= startMs && t <= endMs && o?.id) {
        mergedById.set(o.id, o);
      }
    }
    for (const o of orders) {
      const t = getOrderTimestamp(o);
      if (t >= startMs && t <= endMs && o?.id) {
        mergedById.set(o.id, o);
      }
    }

    return Array.from(mergedById.values())
      .filter(matchesOrderFilters)
      .sort((a, b) => getOrderTimestamp(b) - getOrderTimestamp(a));
  }, [timeScope, customDateRange, rangeRawOrders, orders, matchesOrderFilters, getOrderTimestamp]);

  // Orders list filtered for active scope: rendered lazily 150 at a time for smooth scrolling
  const filteredOrders = useMemo(() => {
    if (timeScope === 'TODAY') return todayOrders;
    if (timeScope === 'CUSTOM') return customRangeFilteredOrders;
    return baseFilteredOrders;
  }, [timeScope, todayOrders, customRangeFilteredOrders, baseFilteredOrders]);

  // Reset lazy-loading page window when scope, date range, branch, type filter, or search changes
  useEffect(() => {
    setVisibleCount(LAZY_PAGE_SIZE);
  }, [timeScope, customDateRange, selectedLocationId, selectedOrderTypeFilter, search]);

  const displayedOrders = useMemo(() => {
    return filteredOrders.slice(0, visibleCount);
  }, [filteredOrders, visibleCount]);

  const handleLoadMoreVisible = useCallback(() => {
    setVisibleCount(prev => (prev < filteredOrders.length ? prev + LAZY_PAGE_SIZE : prev));
  }, [filteredOrders.length]);

  // Rich KPIs & Analytics Calculations (calculated upfront over 100% of orders in active scope)
  const stats = useMemo(() => {
    const isCancelled = (o: any) => String(o.status || '').toUpperCase() === 'CANCELLED';

    const getOrderCategory = (o: any): 'DINE_IN' | 'PICKUP' | 'TAKEAWAY' | 'COUNTER' | 'ONLINE' => {
      const type = String(o?.orderType || '').toUpperCase().trim();
      if (type.includes('ZOMATO') || type.includes('SWIGGY') || type.includes('ONLINE')) return 'ONLINE';
      if (type === 'COUNTER' || type === 'QUICK_SALE' || type === 'QUICK' || type === 'DIRECT' || o?.isDirect === true) return 'COUNTER';
      if (type === 'PICKUP' || type === 'PICK_UP') return 'PICKUP';
      if (type === 'TAKEAWAY' || type === 'TAKE_AWAY') return 'TAKEAWAY';
      if (Number(o?.tableNo) === 0) return 'COUNTER';
      return 'DINE_IN';
    };

    const emptyPayments = {
      cash: { amount: 0, count: 0, percent: 0 },
      upi: { amount: 0, count: 0, percent: 0 },
      card: { amount: 0, count: 0, percent: 0 },
      other: { amount: 0, count: 0, percent: 0 },
      unpaid: { amount: 0, count: 0 },
      totalCollected: 0
    };

    const calcPaymentBreakdown = (list: Order[]) => {
      let cashTotal = 0;
      let cashCount = 0;
      let upiTotal = 0;
      let upiCount = 0;
      let cardTotal = 0;
      let cardCount = 0;
      let otherTotal = 0;
      let otherCount = 0;
      let unpaidTotal = 0;
      let unpaidCount = 0;

      list.forEach(o => {
        const amt = Number(o.totalAmount) || 0;
        if (o.paymentStatus === 'UNPAID' && (!o.payments || o.payments.length === 0)) {
          unpaidTotal += amt;
          unpaidCount += 1;
          return;
        }

        if (o.payments && Array.isArray(o.payments) && o.payments.length > 0) {
          o.payments.forEach(p => {
            const m = String(p.method || 'CASH').toUpperCase();
            const pAmt = Number(p.amount) || 0;
            if (m.includes('CASH')) {
              cashTotal += pAmt;
              cashCount += 1;
            } else if (m.includes('UPI')) {
              upiTotal += pAmt;
              upiCount += 1;
            } else if (m.includes('CARD')) {
              cardTotal += pAmt;
              cardCount += 1;
            } else {
              otherTotal += pAmt;
              otherCount += 1;
            }
          });
        } else {
          const m = String(o.paymentMethod || 'CASH').toUpperCase();
          if (m.includes('CASH')) {
            cashTotal += amt;
            cashCount += 1;
          } else if (m.includes('UPI')) {
            upiTotal += amt;
            upiCount += 1;
          } else if (m.includes('CARD')) {
            cardTotal += amt;
            cardCount += 1;
          } else {
            otherTotal += amt;
            otherCount += 1;
          }
        }
      });

      const totalCollected = cashTotal + upiTotal + cardTotal + otherTotal;

      return {
        cash: { amount: cashTotal, count: cashCount, percent: totalCollected > 0 ? (cashTotal / totalCollected) * 100 : 0 },
        upi: { amount: upiTotal, count: upiCount, percent: totalCollected > 0 ? (upiTotal / totalCollected) * 100 : 0 },
        card: { amount: cardTotal, count: cardCount, percent: totalCollected > 0 ? (cardTotal / totalCollected) * 100 : 0 },
        other: { amount: otherTotal, count: otherCount, percent: totalCollected > 0 ? (otherTotal / totalCollected) * 100 : 0 },
        unpaid: { amount: unpaidTotal, count: unpaidCount },
        totalCollected
      };
    };

    const calcItemFrequency = (list: Order[]) => {
      const map: Record<string, {
        itemName: string;
        variantName?: string;
        qty: number;
        orderCount: number;
        revenue: number;
      }> = {};

      list.forEach(o => {
        if (!o.items || !Array.isArray(o.items)) return;
        o.items.forEach(it => {
          const baseName = getBaseItemName(it.itemName || (it as any).name || 'Item', it.variantName);
          const variant = it.variantName ? String(it.variantName).trim() : '';
          const key = getItemDisplayName(baseName, variant);
          const q = Number(it.qty) || 1;
          const p = Number(it.price) || 0;

          if (!map[key]) {
            map[key] = {
              itemName: baseName,
              variantName: variant || undefined,
              qty: 0,
              orderCount: 0,
              revenue: 0,
            };
          }
          map[key].qty += q;
          map[key].orderCount += 1;
          map[key].revenue += q * p;
        });
      });

      return Object.values(map).sort((a, b) => b.qty - a.qty);
    };

    const computeScopeMetrics = (scopeOrders: Order[]) => {
      const valid = scopeOrders.filter(o => !isCancelled(o));
      const cancelled = scopeOrders.length - valid.length;
      const count = valid.length;
      const discount = valid.reduce((sum, o) => sum + (Number(o.discount) || 0), 0);
      const revenue = valid.reduce((sum, o) => sum + (Number(o.totalAmount) || 0) + (Number(o.discount) || 0), 0);
      const avg = count > 0 ? revenue / count : 0;

      let dineIn = 0;
      let pickup = 0;
      let takeaway = 0;
      let counter = 0;
      let online = 0;
      let highestAmount = -Infinity;
      let highestId = '';
      let highestKOT = 'None';
      let lowestAmount = Infinity;
      let lowestId = '';
      let lowestKOT = 'None';

      if (isReady && valid.length > 0) {
        valid.forEach(o => {
          const cat = getOrderCategory(o);
          if (cat === 'DINE_IN') dineIn++;
          else if (cat === 'PICKUP') pickup++;
          else if (cat === 'TAKEAWAY') takeaway++;
          else if (cat === 'COUNTER') counter++;
          else if (cat === 'ONLINE') online++;

          const amt = Number(o.totalAmount) || 0;
          const kotLabel = o.orderNumber ? `#${o.orderNumber}` : (o.kotNo ? `KOT #${o.kotNo}` : `#${o.id.slice(0, 5)}`);
          if (amt > highestAmount) {
            highestAmount = amt;
            highestId = o.id;
            highestKOT = kotLabel;
          }
          if (amt < lowestAmount) {
            lowestAmount = amt;
            lowestId = o.id;
            lowestKOT = kotLabel;
          }
        });
      } else if (!isReady && valid.length > 0) {
        valid.forEach(o => {
          const cat = getOrderCategory(o);
          if (cat === 'DINE_IN') dineIn++;
          else if (cat === 'PICKUP') pickup++;
          else if (cat === 'TAKEAWAY') takeaway++;
          else if (cat === 'COUNTER') counter++;
          else if (cat === 'ONLINE') online++;
        });
      }

      return {
        count,
        revenue,
        discount,
        avg,
        cancelled,
        dineIn,
        pickup,
        takeaway,
        counter,
        online,
        highestAmount: highestAmount === -Infinity ? 0 : highestAmount,
        highestId,
        highestKOT,
        lowestAmount: lowestAmount === Infinity ? 0 : lowestAmount,
        lowestId,
        lowestKOT,
        payments: isReady ? calcPaymentBreakdown(valid) : emptyPayments,
        itemFrequency: isReady ? calcItemFrequency(valid) : [],
      };
    };

    const allM = computeScopeMetrics(baseFilteredOrders);
    const todayM = computeScopeMetrics(todayOrders);
    const customM = computeScopeMetrics(customRangeFilteredOrders);

    return {
      totalOrdersCount: allM.count,
      totalRevenue: allM.revenue,
      totalDiscount: allM.discount,
      averageOrderValue: allM.avg,
      cancelledCount: allM.cancelled,
      dineInCount: allM.dineIn,
      pickupCount: allM.pickup,
      takeawayCount: allM.takeaway,
      counterCount: allM.counter,
      onlineCount: allM.online,
      highestOrderAmount: allM.highestAmount,
      highestOrderId: allM.highestId,
      highestOrderKOT: allM.highestKOT,
      lowestOrderAmount: allM.lowestAmount,
      lowestOrderId: allM.lowestId,
      lowestOrderKOT: allM.lowestKOT,
      paymentsAll: allM.payments,
      itemFrequencyAll: allM.itemFrequency,

      todayOrders,
      todayOrdersCount: todayM.count,
      todayRevenue: todayM.revenue,
      todayDiscount: todayM.discount,
      todayAvgOrder: todayM.avg,
      todayCancelledCount: todayM.cancelled,
      todayDineInCount: todayM.dineIn,
      todayPickupCount: todayM.pickup,
      todayTakeawayCount: todayM.takeaway,
      todayCounterCount: todayM.counter,
      todayOnlineCount: todayM.online,
      todayHighestAmount: todayM.highestAmount,
      todayHighestId: todayM.highestId,
      todayHighestKOT: todayM.highestKOT,
      todayLowestAmount: todayM.lowestAmount,
      todayLowestId: todayM.lowestId,
      todayLowestKOT: todayM.lowestKOT,
      paymentsToday: todayM.payments,
      itemFrequencyToday: todayM.itemFrequency,

      customOrdersCount: customM.count,
      customRevenue: customM.revenue,
      customDiscount: customM.discount,
      customAvgOrder: customM.avg,
      customCancelledCount: customM.cancelled,
      customDineInCount: customM.dineIn,
      customPickupCount: customM.pickup,
      customTakeawayCount: customM.takeaway,
      customCounterCount: customM.counter,
      customOnlineCount: customM.online,
      customHighestAmount: customM.highestAmount,
      customHighestId: customM.highestId,
      customHighestKOT: customM.highestKOT,
      customLowestAmount: customM.lowestAmount,
      customLowestId: customM.lowestId,
      customLowestKOT: customM.lowestKOT,
      paymentsCustom: customM.payments,
      itemFrequencyCustom: customM.itemFrequency,
    };
  }, [baseFilteredOrders, todayOrders, customRangeFilteredOrders, isReady]);

  // Reprint Bill handler
  const handleReprintBill = async (order: any) => {
    const isUsb = settings.printerType === 'USB';
    const mainTarget = isUsb ? (settings.printerName || 'POS-80') : settings.ipAddress?.trim();
    const targetPort = settings.port || 9100;
    if (!mainTarget) {
      toast.warning(
        isUsb ? 'Please select your USB Printer in Settings -> Thermal Printers first.' : 'Please enter your Billing Printer IP in Settings -> Thermal Printers first.',
        'Billing Printer Required'
      );
      return;
    }

    setIsReprinting(true);
    try {
      const buffer = ESCPOSService.buildBill(
        order.orderNumber || order.kotNo || order.id.slice(0, 6),
        order.tableNo || 0,
        order.captainName || 'Staff',
        order.items || [],
        branding || null,
        order.orderType || (order.tableNo ? 'DINE_IN' : 'PICKUP'),
        order.payments && order.payments.length > 0
          ? order.payments
          : [{ method: order.paymentMethod || 'CASH', amount: order.totalAmount || 0 }],
        order.discount || 0
      );
      await printerService.printReceiptOrKOT(buffer, mainTarget, targetPort, isUsb ? 'USB' : 'LAN');
      toast.success(`Receipt for Bill #${order.orderNumber || order.kotNo || order.id.slice(0, 6)} reprinted!`, 'Bill Printed');
    } catch (e: any) {
      toast.error(`Could not connect to billing printer at ${mainTarget}: ${e.message}`, 'Printer Error');
    } finally {
      setIsReprinting(false);
    }
  };

  // Reprint Kitchen KOT handler
  const handleReprintKitchenKOT = async (order: any) => {
    const isKitchenUsb = settings.kitchenPrinterType === 'USB';
    const kitchenTarget = isKitchenUsb
      ? (settings.kitchenPrinterName || settings.printerName || 'POS-80')
      : (settings.kitchenIpAddress?.trim() || (settings.printerType === 'LAN' ? settings.ipAddress?.trim() : ''));
    const kitchenPort = settings.kitchenPort || settings.port || 9100;
    const kitchenType = isKitchenUsb ? 'USB' : 'LAN';

    if (!kitchenTarget) {
      toast.warning('Please configure Kitchen Printer in Settings first.', 'Kitchen Printer Required');
      return;
    }

    setIsReprintingKitchen(true);
    try {
      const buffer = ESCPOSService.buildKOT(
        order.kotNo || `RE-${order.id.slice(0, 5)}`,
        order.tableNo || 0,
        order.captainName || 'Staff',
        order.items || [],
        order.specialNote || (order.orderType?.includes('ONLINE') ? 'ONLINE AGGREGATOR ORDER' : 'DUPLICATE / REPRINT KOT'),
        order.orderType || (order.tableNo ? 'DINE_IN' : 'PICKUP')
      );
      await printerService.printReceiptOrKOT(buffer, kitchenTarget, kitchenPort, kitchenType);
      toast.success('Kitchen KOT reprinted successfully!', 'KOT Printed');
    } catch (e: any) {
      toast.error(`Failed to print KOT: ${e.message}`, 'Kitchen Printer Error');
    } finally {
      setIsReprintingKitchen(false);
    }
  };

  // Settle Order, Print Bill Receipt & Clear Table
  const handleSettleAndClearOrder = async (order: any) => {
    setIsReprinting(true);
    try {
      // 1. Print Receipt Bill to Billing printer
      await handleReprintBill(order);

      const wasRunning = String(order.status || '').toUpperCase() === 'RUNNING';
      const hasOtherRunning = order.tableNo
        ? useOrderStore.getState().orders.some(
            (o: any) =>
              o.id !== order.id &&
              Number(o.tableNo) === Number(order.tableNo) &&
              (o.status === 'RUNNING' || o.status === 'running')
          )
        : false;

      // 2. Mark order as COMPLETED
      await DBServices.updateOrderStatus(order.id, 'COMPLETED', tenant?.id, order.locationId || activeLocationId);
      useOrderStore.setState((state) => ({
        orders: state.orders.map((o: any) => (o.id === order.id ? { ...o, status: 'COMPLETED' } : o)),
      }));

      // 3. Clear table and cart only when settling an active running table with no other active running order
      if (order.tableNo && wasRunning && !hasOtherRunning) {
        await DBServices.updateTableStatusByNo(order.tableNo, 'available', tenant?.id, order.locationId || activeLocationId);
        try {
          const { useCartStore } = require('../../store/cart.store');
          useCartStore.getState().clearCart(order.tableNo, { cancelRunning: false });
        } catch (_) { }
      }

      setSelectedOrder(null);
      toast.success(
        order.tableNo
          ? `Bill printed! Table ${order.tableNo} settled and cleared.`
          : `Bill #${order.orderNumber || order.kotNo} printed & settled!`,
        'Order Settled'
      );
    } catch (err: any) {
      toast.error(`Error settling order: ${err.message}`);
    } finally {
      setIsReprinting(false);
    }
  };

  // Mark Food Ready / Handed to Delivery Partner
  const handleMarkFoodReady = async (order: any) => {
    try {
      const wasRunning = String(order.status || '').toUpperCase() === 'RUNNING';
      const hasOtherRunning = order.tableNo
        ? useOrderStore.getState().orders.some(
            (o: any) =>
              o.id !== order.id &&
              Number(o.tableNo) === Number(order.tableNo) &&
              (o.status === 'RUNNING' || o.status === 'running')
          )
        : false;
      await DBServices.updateOrderStatus(order.id, 'COMPLETED', tenant?.id, order.locationId || activeLocationId);
      useOrderStore.setState((state) => ({
        orders: state.orders.map((o: any) => (o.id === order.id ? { ...o, status: 'COMPLETED' } : o)),
      }));
      if (order.tableNo && wasRunning && !hasOtherRunning) {
        await DBServices.updateTableStatusByNo(order.tableNo, 'available', tenant?.id, order.locationId || activeLocationId);
        try {
          const { useCartStore } = require('../../store/cart.store');
          useCartStore.getState().clearCart(order.tableNo, { cancelRunning: false });
        } catch (_) { }
      }
      setSelectedOrder((prev: any) => prev ? { ...prev, status: 'COMPLETED' } : null);
      toast.success(
        order.orderType?.includes('ONLINE')
          ? `Order #${order.aggregatorOrderId || order.kotNo} marked Food Ready & Dispatched!`
          : `Order #${order.kotNo} marked Completed & Table cleared!`
      );
    } catch (e: any) {
      toast.error(`Could not update order status: ${e.message}`);
    }
  };

  // Cancel Order handler (Admin only - Opens ReasonPromptModal cleanly)
  const handleCancelOrder = (order: any) => {
    if (!isClientAdmin) {
      toast.error('Only Admin can cancel orders.', 'Permission Denied');
      return;
    }
    setOrderToCancel(order);
  };

  const executeCancelOrder = async (reason: string) => {
    if (!orderToCancel) return;
    setIsCancellingOrder(true);
    try {
      const cancelledBy = user?.name || 'Admin';
      const cancelledByRole = user?.role || 'ADMIN';
      const locId = orderToCancel.locationId || activeLocationId || undefined;
      await DBServices.cancelOrderWithReason(
        orderToCancel.id,
        { reason, cancelledBy, cancelledByRole },
        tenant?.id,
        locId
      );

      const newCancelEntry = {
        action: 'CANCELLED' as const,
        message: `Order cancelled by ${cancelledBy}`,
        reason: reason.trim(),
        actorName: cancelledBy,
        actorRole: cancelledByRole,
        timestamp: new Date().toISOString(),
      };

      // Keep order in Orders History with CANCELLED status & audit trail
      useOrderStore.setState((state) => ({
        orders: state.orders.map((o: any) =>
          o.id === orderToCancel.id
            ? {
              ...o,
              status: 'CANCELLED',
              cancelReason: reason.trim(),
              cancelledBy,
              cancelledByRole,
              auditLog: [...(Array.isArray(o.auditLog) ? o.auditLog : []), newCancelEntry],
            }
            : o
        ),
      }));
      setRangeRawOrders((prev) =>
        prev.map((o: any) =>
          o.id === orderToCancel.id
            ? {
              ...o,
              status: 'CANCELLED',
              cancelReason: reason.trim(),
              cancelledBy,
              cancelledByRole,
              auditLog: [...(Array.isArray(o.auditLog) ? o.auditLog : []), newCancelEntry],
            }
            : o
        )
      );

      // Free linked table & clear its draft cart ONLY when cancelling a live RUNNING order with no newer active order on that table
      const wasRunningCancelled = String(orderToCancel.status || '').toUpperCase() === 'RUNNING';
      const hasOtherRunningOnTable = orderToCancel.tableNo
        ? useOrderStore.getState().orders.some(
            (o: any) =>
              o.id !== orderToCancel.id &&
              Number(o.tableNo) === Number(orderToCancel.tableNo) &&
              (o.status === 'RUNNING' || o.status === 'running')
          )
        : false;
      if (orderToCancel.tableNo && wasRunningCancelled && !hasOtherRunningOnTable) {
        const tNo = Number(orderToCancel.tableNo);
        await DBServices.updateTableStatusByNo(tNo, 'available', tenant?.id, locId);
        DBServices.updateCart(tNo, [], tenant?.id, locId).catch(() => { });
        try {
          const { useCartStore } = require('../../store/cart.store');
          useCartStore.setState((state: any) => {
            const nextCarts = { ...state.carts };
            delete nextCarts[tNo];
            return { carts: nextCarts };
          });
          useTableStore.setState((state) => ({
            tables: state.tables.map((t) =>
              Number(t.tableNo) === tNo
                ? { ...t, status: 'available', billPrinted: false, billNo: null, cartItems: [] }
                : t
            ),
          }));
        } catch (_) { }
      }

      setSelectedOrder((prev: any) =>
        prev
          ? {
            ...prev,
            status: 'CANCELLED',
            cancelReason: reason.trim(),
            cancelledBy,
            cancelledByRole,
            auditLog: [...(Array.isArray(prev.auditLog) ? prev.auditLog : []), newCancelEntry],
          }
          : null
      );
      toast.info(`Order #${orderToCancel.aggregatorOrderId || orderToCancel.kotNo} cancelled (excluded from revenue).`);
      setOrderToCancel(null);
    } catch (e: any) {
      toast.error(`Could not cancel order: ${e.message}`);
    } finally {
      setIsCancellingOrder(false);
    }
  };

  const formatOrderDate = (createdAt: any) => {
    if (!createdAt) return 'Just now';
    const date = typeof createdAt.toDate === 'function'
      ? createdAt.toDate()
      : new Date(createdAt.seconds ? createdAt.seconds * 1000 : createdAt);

    if (isNaN(date.getTime())) return 'Just now';

    return `${date.getDate().toString().padStart(2, '0')}/${(date.getMonth() + 1).toString().padStart(2, '0')} ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
  };


  const listHeader = useMemo(() => (
    <OrdersSummaryDashboard
      timeScope={timeScope}
      setTimeScope={setTimeScope}
      customRangeLabel={customDateRange?.label}
      isSummaryExpanded={isSummaryExpanded}
      setIsSummaryExpanded={setIsSummaryExpanded}
      summaryTab={summaryTab}
      setSummaryTab={setSummaryTab}
      stats={stats}
      isPaymentsEnabled={isPaymentsEnabled}
      isDark={isDark}
      onOpenItemFrequencyModal={() => setItemFrequencyModalOpen(true)}
    />
  ), [timeScope, customDateRange?.label, isSummaryExpanded, summaryTab, stats, isPaymentsEnabled, isDark]);

  const renderOrderItem = useCallback(({ item }: any) => {
    const activeHighestId = timeScope === 'TODAY' ? stats.todayHighestId : timeScope === 'CUSTOM' ? stats.customHighestId : stats.highestOrderId;
    const activeLowestId = timeScope === 'TODAY' ? stats.todayLowestId : timeScope === 'CUSTOM' ? stats.customLowestId : stats.lowestOrderId;
    const isHighest = filteredOrders.length > 1 && item.id === activeHighestId;
    const isLowest = filteredOrders.length > 1 && item.id === activeLowestId && activeHighestId !== activeLowestId;

    return (
      <OrderCard
        item={item}
        isDark={isDark}
        ordersGridColumns={ordersGridColumns}
        isHighest={isHighest}
        isLowest={isLowest}
        onPress={setSelectedOrder}
      />
    );
  }, [timeScope, isDark, stats.todayHighestId, stats.customHighestId, stats.highestOrderId, stats.todayLowestId, stats.customLowestId, stats.lowestOrderId, filteredOrders.length, ordersGridColumns]);

  return (
    <SafeAreaView className={`flex-1 ${isDark ? 'bg-[#090D1A]' : 'bg-slate-50'}`}>
      <Header
        title="Orders History"
        subtitle={
          timeScope === 'TODAY'
            ? `${stats.todayOrdersCount} Today's Orders${stats.todayCancelledCount > 0 ? ` (${stats.todayCancelledCount} cancelled)` : ''}`
            : timeScope === 'CUSTOM'
              ? `${stats.customOrdersCount} Orders (${customDateRange?.label || 'Custom Range'})${stats.customCancelledCount > 0 ? ` (${stats.customCancelledCount} cancelled)` : ''}`
              : `${stats.totalOrdersCount} Total Orders${stats.cancelledCount > 0 ? ` (${stats.cancelledCount} cancelled)` : ''}`
        }
        rightElement={
          <TouchableOpacity
            onPress={() => setDownloadModalOpen(true)}
            className="bg-emerald-600 px-3 py-1.5 rounded-xl flex-row items-center active:bg-emerald-700 shadow-md shadow-emerald-600/30"
          >
            <FileSpreadsheet size={15} color="white" />
            <Text className="text-white font-bold text-xs ml-1.5" numberOfLines={1}>Download Summary</Text>
          </TouchableOpacity>
        }
      />

      {/* Top Filter & Search Bar */}
      <View className={`border-b px-4 py-3 gap-2.5 ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
        {/* Branch Selector Pill if Multi-Branch */}
        {locations.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', gap: 6, paddingBottom: 2 }}>
            <TouchableOpacity
              onPress={() => setSelectedLocationId('ALL')}
              className={`px-3 py-1 rounded-full border ${selectedLocationId === 'ALL'
                ? 'bg-[#5D3FD3] border-purple-500'
                : isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'
                }`}
            >
              <Text className={`text-xs font-bold ${selectedLocationId === 'ALL' ? 'text-white' : isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                All Branches
              </Text>
            </TouchableOpacity>

            {locations.map(loc => (
              <TouchableOpacity
                key={loc.id}
                onPress={() => setSelectedLocationId(loc.id)}
                className={`px-3 py-1 rounded-full border ${selectedLocationId === loc.id
                  ? 'bg-[#5D3FD3] border-purple-500'
                  : isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'
                  }`}
              >
                <Text className={`text-xs font-bold ${selectedLocationId === loc.id ? 'text-white' : isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {loc.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {/* Full-Width Search Input */}
        <View className={`flex-row items-center border rounded-2xl px-3.5 py-2.5 ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}>
          <Search size={16} color={isDark ? '#94A3B8' : '#64748B'} />
          <TextInput
            placeholder="Search by Bill #, KOT #, Table, Item, or Cashier..."
            placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
            value={search}
            onChangeText={setSearch}
            className={`flex-1 text-xs ml-2 py-0 ${isDark ? 'text-white' : 'text-slate-900'}`}
            returnKeyType="search"
            autoCorrect={false}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <X size={15} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        {/* Unified Filters: Time Scope & Order Types (Horizontal Scroll) */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {/* Synchronized Date Scope Toggle (Today vs All Orders) */}
          <View className="flex-row bg-slate-950 p-0.5 rounded-full border border-slate-800">
            <TouchableOpacity
              onPress={() => setTimeScope('TODAY')}
              className={`px-3 py-1.5 rounded-full flex-row items-center ${timeScope === 'TODAY' ? 'bg-emerald-600 border border-emerald-500' : 'bg-transparent'
                }`}
            >
              <Clock size={12} color={timeScope === 'TODAY' ? '#FFFFFF' : '#34D399'} />
              <Text className={`text-xs font-black ml-1.5 ${timeScope === 'TODAY' ? 'text-white' : 'text-slate-300'
                }`}>
                Today
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setTimeScope('ALL')}
              className={`px-3 py-1.5 rounded-full flex-row items-center ${timeScope === 'ALL' ? 'bg-[#5D3FD3] border border-purple-500' : 'bg-transparent'
                }`}
            >
              <Receipt size={12} color={timeScope === 'ALL' ? '#FFFFFF' : '#A78BFA'} />
              <Text className={`text-xs font-black ml-1.5 ${timeScope === 'ALL' ? 'text-white' : 'text-slate-400'
                }`}>
                All Orders
              </Text>
            </TouchableOpacity>
          </View>

          {/* Date Range Filter Icon Button */}
          <View className={`flex-row items-center rounded-full border ${
            timeScope === 'CUSTOM' && customDateRange
              ? 'bg-amber-600/25 border-amber-500/70'
              : 'bg-slate-950 border-slate-800'
          }`}>
            <TouchableOpacity
              onPress={() => setIsDateRangeModalOpen(true)}
              className="px-3 py-1.5 flex-row items-center"
              accessibilityLabel="Filter Orders by Date Range"
            >
              <Filter size={12} color={timeScope === 'CUSTOM' ? '#FBBF24' : '#94A3B8'} />
              <Text className={`text-xs font-black ml-1.5 ${
                timeScope === 'CUSTOM' ? 'text-amber-300' : 'text-slate-300'
              }`}>
                {timeScope === 'CUSTOM' && customDateRange ? customDateRange.label : 'Date Range'}
              </Text>
            </TouchableOpacity>
            {timeScope === 'CUSTOM' && customDateRange && (
              <TouchableOpacity
                onPress={() => {
                  setCustomDateRange(null);
                  setTimeScope('TODAY');
                }}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                className="pr-2.5 pl-0.5 py-1.5"
                accessibilityLabel="Clear Date Range Filter"
              >
                <X size={12} color="#FBBF24" />
              </TouchableOpacity>
            )}
          </View>

          {/* Vertical Separator */}
          <View className="h-5 w-[1px] bg-slate-800 mx-0.5" />

          {/* Order Type Filter: All Types, Dine In, Quick Sale, Pick Up, Takeaway */}
          {(['ALL', 'DINE_IN', 'COUNTER', 'PICKUP', 'TAKEAWAY', 'ONLINE_AGGREGATOR'] as const).map(f => (
            <TouchableOpacity
              key={f}
              onPress={() => setSelectedOrderTypeFilter(f)}
              className={`px-3.5 py-1.5 rounded-full border ${selectedOrderTypeFilter === f
                ? 'bg-slate-800 border-slate-600'
                : 'bg-slate-950 border-slate-800'
                }`}
            >
              <Text className={`text-xs font-bold ${selectedOrderTypeFilter === f ? 'text-white' : 'text-slate-400'
                }`}>
                {f === 'ALL' ? 'All Types' : f === 'DINE_IN' ? 'Dine In' : f === 'COUNTER' ? '⚡ Quick Sale' : f === 'PICKUP' ? 'Pick Up' : f === 'TAKEAWAY' ? 'Takeaway' : '🛵 Zomato & Swiggy'}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Orders List with Analytics Header */}
      {((timeScope === 'CUSTOM' && isLoadingRange) || (timeScope !== 'CUSTOM' && isLoading) || (timeScope === 'ALL' && currentLimit !== null)) ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#5D3FD3" />
          <Text className="text-slate-400 text-xs font-medium mt-3">
            {timeScope === 'CUSTOM'
              ? `Loading orders (${customDateRange?.label || 'Date Range'})...`
              : timeScope === 'ALL'
                ? 'Loading all orders & exact totals...'
                : "Loading today's orders..."}
          </Text>
        </View>
      ) : (
        <FlatList
          className="flex-1"
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={true}
          key={ordersGridColumns}
          data={displayedOrders}
          numColumns={ordersGridColumns}
          keyExtractor={(item, index) => `${item.id || 'order'}-${index}`}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          updateCellsBatchingPeriod={40}
          onEndReached={handleLoadMoreVisible}
          onEndReachedThreshold={0.4}
          contentContainerStyle={{
            padding: 12,
            paddingBottom: Math.max(insets.bottom + 36, 52),
            maxWidth: 1600,
            alignSelf: 'center',
            width: '100%'
          }}
          ListHeaderComponent={listHeader}
          ListFooterComponent={
            displayedOrders.length < filteredOrders.length ? (
              <View className="py-4 items-center">
                <TouchableOpacity
                  onPress={handleLoadMoreVisible}
                  className="bg-indigo-600/25 border border-indigo-500/40 px-5 py-3 rounded-2xl flex-row items-center active:bg-indigo-600/45"
                >
                  <RefreshCw size={14} color="#A78BFA" />
                  <Text className="text-purple-200 font-bold text-xs ml-2">
                    Showing {displayedOrders.length} of {filteredOrders.length} orders • Load next {Math.min(LAZY_PAGE_SIZE, filteredOrders.length - displayedOrders.length)}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : undefined
          }
          renderItem={renderOrderItem}
          ListEmptyComponent={
            <View className="items-center justify-center py-20">
              <Receipt size={48} color="#475569" />
              <Text className="text-slate-400 font-bold text-sm mt-3">No orders found</Text>
              <Text className="text-slate-500 text-xs mt-1">Try searching a different bill number or table</Text>
            </View>
          }
        />
      )}

      {/* FULL KOTAPP-STYLE ORDER DETAILS MODAL WITH REPRINT */}
      {selectedOrder && (
        <Modal
          visible={!!selectedOrder}
          transparent={false}
          animationType="fade"
          hardwareAccelerated
          statusBarTranslucent
          onRequestClose={() => {
            setAuditLogModalOpen(false);
            setSelectedOrder(null);
          }}
        >
          <SafeAreaView className="flex-1 bg-[#0B1120]">
            {/* Modal Header matching KOTApp */}
            <View className="flex-row items-center justify-between px-4 py-4 bg-slate-900 border-b border-slate-800 shadow-sm">
              <View className="flex-row items-center">
                <TouchableOpacity
                  onPress={() => {
                    setAuditLogModalOpen(false);
                    setSelectedOrder(null);
                  }}
                  hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
                  className="p-2 bg-slate-800 rounded-full"
                >
                  <ArrowLeft size={20} color="white" />
                </TouchableOpacity>
                <Text className="text-lg font-black ml-3 text-white">Order Details</Text>
              </View>

              <View className="flex-row items-center gap-2">
                <TouchableOpacity
                  onPress={() => setAuditLogModalOpen(true)}
                  className="px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/40 flex-row items-center active:opacity-80"
                >
                  <History size={12} color="#818CF8" />
                  <Text className="text-indigo-300 text-xs font-bold ml-1">
                    Log ({buildOrderAuditEntries(selectedOrder).length})
                  </Text>
                </TouchableOpacity>

                <View className={`px-3 py-1 rounded-full ${selectedOrder.orderType === 'ONLINE_ZOMATO'
                  ? 'bg-rose-500/20 border border-rose-500/40'
                  : selectedOrder.orderType === 'ONLINE_SWIGGY'
                    ? 'bg-orange-500/20 border border-orange-500/40'
                    : selectedOrder.orderType === 'PICKUP'
                      ? 'bg-purple-500/20 border border-purple-500/40'
                      : 'bg-blue-500/20 border border-blue-500/40'
                  }`}>
                  <Text className={`text-xs font-bold ${selectedOrder.orderType === 'ONLINE_ZOMATO'
                    ? 'text-rose-300'
                    : selectedOrder.orderType === 'ONLINE_SWIGGY'
                      ? 'text-orange-300'
                      : selectedOrder.orderType === 'PICKUP'
                        ? 'text-purple-300'
                        : 'text-blue-300'
                    }`}>
                    {selectedOrder.orderType === 'ONLINE_ZOMATO'
                      ? '🔴 Zomato Online'
                      : selectedOrder.orderType === 'ONLINE_SWIGGY'
                        ? '🟠 Swiggy Online'
                        : selectedOrder.orderType === 'PICKUP'
                          ? 'Pick Up'
                          : (selectedOrder.tableNo ? `Table ${selectedOrder.tableNo}` : 'Takeaway')}
                  </Text>
                </View>
              </View>
            </View>

            <ScrollView className="flex-1 px-4 py-4" contentContainerStyle={{ paddingBottom: 24 }}>
              {selectedOrder.billRequested && (
                <View className="bg-amber-950/60 border border-amber-500/50 p-4 rounded-3xl mb-4 flex-row items-center justify-between">
                  <View className="flex-1 mr-3">
                    <View className="flex-row items-center mb-1">
                      <Receipt size={16} color="#FBBF24" />
                      <Text className="text-amber-300 font-black text-sm ml-1.5">Customer Requested Bill!</Text>
                    </View>
                    <Text className="text-slate-300 text-xs">
                      Diner at Table {selectedOrder.tableNo} is ready to settle bill at table.
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleSettleAndClearOrder(selectedOrder)}
                    className="bg-emerald-500 px-3.5 py-2.5 rounded-xl active:bg-emerald-600 shadow-md shadow-emerald-500/30 flex-row items-center"
                  >
                    <Printer size={14} color="#022c22" />
                    <Text className="text-emerald-950 font-black text-xs ml-1.5">🖨️ Print Bill & Settle Table</Text>
                  </TouchableOpacity>
                </View>
              )}
              {(selectedOrder.orderType === 'ONLINE_ZOMATO' || selectedOrder.orderType === 'ONLINE_SWIGGY') && (
                <View className="bg-amber-500/10 border border-amber-500/30 p-3.5 rounded-2xl mb-4">
                  <View className="flex-row items-center justify-between mb-2">
                    <Text className="text-amber-300 font-bold text-xs uppercase tracking-wider">
                      🛵 {selectedOrder.orderType === 'ONLINE_ZOMATO' ? 'Zomato Online Delivery' : 'Swiggy Online Delivery'}
                    </Text>
                    <Text className="text-white font-mono font-bold text-xs">
                      #{selectedOrder.aggregatorOrderId || selectedOrder.kotNo}
                    </Text>
                  </View>
                  <View className="space-y-1.5">
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400 text-xs">Delivery Rider:</Text>
                      <Text className="text-slate-200 text-xs font-semibold">
                        {selectedOrder.deliveryRiderName || 'Valet Assigned'} {selectedOrder.deliveryRiderPhone ? `(${selectedOrder.deliveryRiderPhone})` : ''}
                      </Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400 text-xs">Customer:</Text>
                      <Text className="text-slate-200 text-xs font-semibold">
                        {selectedOrder.customerName || 'Online Diner'} {selectedOrder.customerPhone ? `(${selectedOrder.customerPhone})` : ''}
                      </Text>
                    </View>
                  </View>
                </View>
              )}
              {/* Top & Least Order Callout Banners in Modal */}
              {selectedOrder.id === stats.highestOrderId && filteredOrders.length > 1 && (
                <View className="bg-emerald-500/15 border-2 border-emerald-500/40 p-3.5 rounded-2xl mb-4 flex-row items-center">
                  <TrendingUp size={20} color="#34D399" />
                  <View className="ml-3 flex-1">
                    <Text className="text-emerald-300 font-black text-xs uppercase tracking-wide">🟢 TOP ORDER (PEAK SALE)</Text>
                    <Text className="text-emerald-400/80 text-[11px] mt-0.5">
                      Highest-value bill in this view (₹${Number(selectedOrder.totalAmount || 0).toFixed(2)})
                    </Text>
                  </View>
                </View>
              )}
              {selectedOrder.id === stats.lowestOrderId && filteredOrders.length > 1 && stats.highestOrderId !== stats.lowestOrderId && (
                <View className="bg-rose-500/15 border-2 border-rose-500/40 p-3.5 rounded-2xl mb-4 flex-row items-center">
                  <TrendingDown size={20} color="#F43F5E" />
                  <View className="ml-3 flex-1">
                    <Text className="text-rose-300 font-black text-xs uppercase tracking-wide">🔴 LEAST ORDER (MIN SALE)</Text>
                    <Text className="text-rose-400/80 text-[11px] mt-0.5">
                      Lowest-value bill in this view (₹${Number(selectedOrder.totalAmount || 0).toFixed(2)})
                    </Text>
                  </View>
                </View>
              )}

              {/* Order Info Card */}
              <View className="bg-slate-900 p-5 rounded-3xl border border-slate-800 shadow-sm mb-4">
                <View className="flex-row justify-between items-center mb-3">
                  <Text className="text-xl font-black text-white">
                    {selectedOrder.orderNumber ? `Bill #${selectedOrder.orderNumber}` : (selectedOrder.kotNo ? `KOT #${selectedOrder.kotNo}` : `Order #${selectedOrder.id.slice(0, 6)}`)}
                  </Text>
                  <Text className="text-xs text-slate-400 font-medium">{formatOrderDate(selectedOrder.createdAt)}</Text>
                </View>
                <View className="flex-row items-center border-t border-slate-800 pt-3 mt-1 justify-between flex-wrap gap-2">
                  <View className="flex-row items-center flex-1 min-w-[140px] mr-2">
                    <Text className="text-xs text-slate-400 font-medium shrink-0">Staff:</Text>
                    <Text className="text-xs font-bold text-white ml-1.5 flex-1" numberOfLines={1}>
                      {selectedOrder.captainName || 'Staff'}
                    </Text>
                  </View>
                  <View className="flex-row items-center shrink-0">
                    <Text className="text-xs text-slate-400 font-medium">Status:</Text>
                    <View className={`ml-1.5 px-2.5 py-0.5 rounded-full border ${String(selectedOrder.status || '').toUpperCase() === 'CANCELLED'
                      ? 'bg-rose-500/20 border-rose-500/40'
                      : String(selectedOrder.status || '').toUpperCase() === 'RUNNING'
                        ? 'bg-amber-500/20 border-amber-500/40'
                        : 'bg-emerald-500/20 border-emerald-500/30'
                      }`}>
                      <Text className={`text-xs font-black uppercase ${String(selectedOrder.status || '').toUpperCase() === 'CANCELLED'
                        ? 'text-rose-400'
                        : String(selectedOrder.status || '').toUpperCase() === 'RUNNING'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                        }`}>
                        {selectedOrder.status || 'COMPLETED'}
                      </Text>
                    </View>
                  </View>
                </View>
                {selectedOrder.locationName && (
                  <View className="flex-row items-center pt-2">
                    <Text className="text-xs text-slate-400">Branch:</Text>
                    <Text className="text-xs font-bold text-indigo-300 ml-1.5">{selectedOrder.locationName}</Text>
                  </View>
                )}
              </View>

              {/* Cancelled Banner */}
              {String(selectedOrder.status || '').toUpperCase() === 'CANCELLED' && (
                <View className="bg-rose-950/60 border border-rose-500/40 p-4 rounded-3xl mb-4">
                  <View className="flex-row items-center mb-1.5">
                    <Ban size={15} color="#FB7185" />
                    <Text className="text-rose-300 font-black text-xs uppercase tracking-wider ml-1.5">
                      Order Cancelled • Excluded from Revenue & Bill Totals
                    </Text>
                  </View>
                  <Text className="text-rose-100 text-xs font-semibold">
                    Reason: {selectedOrder.cancelReason || 'No reason recorded'}
                  </Text>
                  {selectedOrder.cancelledBy ? (
                    <Text className="text-rose-300/80 text-[11px] mt-1">
                      By {selectedOrder.cancelledBy} ({selectedOrder.cancelledByRole || 'ADMIN'})
                    </Text>
                  ) : null}
                </View>
              )}

              {/* Items Card */}
              <View className="bg-slate-900 p-5 rounded-3xl border border-slate-800 shadow-sm mb-4">
                <Text className="text-[10px] text-slate-400 font-black uppercase tracking-wider mb-3">Items List</Text>
                {(selectedOrder.items || []).map((item: any, idx: number) => (
                  <View key={idx} className="flex-row justify-between items-start py-3 border-b border-slate-800 last:border-b-0">
                    <View className="flex-1 mr-4">
                      <Text className="text-white text-sm font-bold">
                        <Text className="text-purple-400 font-black">{item.qty || 1}x</Text> {item.itemName || item.name}
                      </Text>
                      {item.variantName && (
                        <Text className="text-xs text-indigo-300 mt-0.5">Variant: {item.variantName}</Text>
                      )}
                      {item.note && (
                        <Text className="text-amber-400/80 text-[11px] mt-0.5 italic">Note: {item.note}</Text>
                      )}
                    </View>
                    <View className="items-end">
                      <Text className="text-white font-bold text-sm">₹{Number((item.price || 0) * (item.qty || 1)).toFixed(2)}</Text>
                      <Text className="text-[10px] text-slate-400 mt-0.5">₹{Number(item.price || 0).toFixed(2)} each</Text>
                    </View>
                  </View>
                ))}
              </View>

              {/* Special Notes Card */}
              {selectedOrder.specialNote ? (
                <View className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-3xl mb-4">
                  <Text className="text-[10px] text-amber-300 font-black uppercase tracking-wider mb-1">Special Instruction</Text>
                  <Text className="text-xs text-amber-200 font-medium">{selectedOrder.specialNote}</Text>
                </View>
              ) : null}

              {/* Bill Financials Card */}
              {(() => {
                const isCancelledOrder = String(selectedOrder.status || '').toUpperCase() === 'CANCELLED';
                const netAmt = Number(selectedOrder.totalAmount || 0);
                const discAmt = Number(selectedOrder.discount || 0);
                const taxAmt = typeof selectedOrder.tax === 'number'
                  ? selectedOrder.tax
                  : Math.max(0, netAmt - (netAmt / 1.05));
                const subAmt = typeof selectedOrder.subtotal === 'number'
                  ? selectedOrder.subtotal
                  : Math.max(0, netAmt + discAmt - taxAmt);
                return (
                  <View className="bg-slate-900 p-5 rounded-3xl border border-slate-800 shadow-sm mb-4">
                    <Text className="text-[10px] text-slate-400 font-black uppercase tracking-wider mb-3">Receipt Invoice</Text>

                    <View className="flex-row justify-between items-center mb-2">
                      <Text className="text-slate-400 text-xs">Total Quantity</Text>
                      <Text className="text-white text-xs font-bold">
                        {(selectedOrder.items || []).reduce((s: number, i: any) => s + (i.qty || 1), 0)} items
                      </Text>
                    </View>
                    <View className="flex-row justify-between items-center mb-2">
                      <Text className="text-slate-400 text-xs">Subtotal (Before Discount)</Text>
                      <Text className="text-slate-300 text-xs font-semibold">₹{subAmt.toFixed(2)}</Text>
                    </View>
                    <View className="flex-row justify-between items-center mb-3 pb-3 border-b border-slate-800">
                      <Text className="text-slate-400 text-xs">Taxes (CGST + SGST)</Text>
                      <Text className="text-purple-300 text-xs font-semibold">₹{taxAmt.toFixed(2)}</Text>
                    </View>

                    {discAmt > 0 && (
                      <View className="flex-row justify-between items-center mb-3 bg-purple-500/15 p-2.5 rounded-xl border border-purple-500/30">
                        <View className="flex-row items-center">
                          <Tag size={13} color="#C084FC" />
                          <Text className="text-purple-300 text-xs font-bold ml-1.5">Discount Applied</Text>
                        </View>
                        <Text className="text-purple-300 text-xs font-black">-₹{discAmt.toFixed(2)}</Text>
                      </View>
                    )}

                    <View className="flex-row justify-between items-center">
                      <Text className="text-white text-base font-bold">
                        {isCancelledOrder
                          ? 'Bill Amount (Cancelled)'
                          : (selectedOrder.orderType === 'COUNTER' || selectedOrder.orderType === 'counter')
                            ? 'Total Amount'
                            : 'Total Paid'}
                      </Text>
                      <View className="items-end">
                        {isCancelledOrder ? (
                          <>
                            <Text className="text-slate-500 text-sm font-bold line-through">₹{netAmt.toFixed(2)}</Text>
                            <Text className="text-rose-400 text-lg font-black">₹0.00</Text>
                          </>
                        ) : (
                          <Text className="text-emerald-400 text-2xl font-black">₹{netAmt.toFixed(2)}</Text>
                        )}
                      </View>
                    </View>

                    {/* Payment breakdown - Hidden for Quick Sale or Cancelled orders */}
                    {!isCancelledOrder && (selectedOrder.orderType !== 'COUNTER' && selectedOrder.orderType !== 'counter') && selectedOrder.payments && selectedOrder.payments.length > 0 && (
                      <View className="mt-3 pt-3 border-t border-slate-800">
                        <Text className="text-slate-400 text-[10px] font-bold uppercase mb-2">Settlement Breakdown:</Text>
                        {selectedOrder.payments.map((p: any, idx: number) => (
                          <View key={idx} className="flex-row justify-between py-1">
                            <Text className="text-slate-300 text-xs">{p.method}</Text>
                            <Text className="text-emerald-400 text-xs font-bold">₹{Number(p.amount).toFixed(2)}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })()}

              {/* Compact Order Activity & Removals Summary (Opens virtualized Log Modal for 100+ entries) */}
              {(() => {
                const entries = buildOrderAuditEntries(selectedOrder);
                const removedCount = entries.filter(e => e.category === 'REMOVALS').length;
                const addedCount = entries.filter(e => e.category === 'ADDITIONS').length;
                const latest = entries[entries.length - 1];
                return (
                  <TouchableOpacity
                    onPress={() => setAuditLogModalOpen(true)}
                    activeOpacity={0.85}
                    className="bg-slate-900 p-4 rounded-3xl border border-indigo-500/30 shadow-sm mb-2"
                  >
                    <View className="flex-row items-center justify-between mb-2">
                      <View className="flex-row items-center">
                        <History size={15} color="#818CF8" />
                        <Text className="text-indigo-300 text-xs font-black uppercase tracking-wider ml-1.5">
                          Order Activity & Removals Log ({entries.length})
                        </Text>
                      </View>
                      <Text className="text-indigo-400 text-xs font-bold">Open Full Log →</Text>
                    </View>

                    <View className="flex-row flex-wrap gap-1.5 mb-2">
                      <View className="px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700">
                        <Text className="text-slate-300 text-[10px] font-bold">{entries.length} Total Events</Text>
                      </View>
                      {addedCount > 0 && (
                        <View className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30">
                          <Text className="text-emerald-300 text-[10px] font-bold">+{addedCount} Added</Text>
                        </View>
                      )}
                      {removedCount > 0 && (
                        <View className="px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/30">
                          <Text className="text-rose-300 text-[10px] font-bold">-{removedCount} Removed / Reduced</Text>
                        </View>
                      )}
                    </View>

                    {latest && (
                      <Text className="text-slate-400 text-[11px]" numberOfLines={2}>
                        Latest: <Text className="text-slate-200 font-semibold">{latest.action}</Text> — {latest.message}
                        {latest.reason ? ` (${latest.reason})` : ''}
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })()}
            </ScrollView>

            {/* Sticky Pinned Action Footer — Always 1-tap accessible even with 100+ logs */}
            <View
              className="px-4 pt-3 bg-slate-900 border-t border-slate-800"
              style={{ paddingBottom: Math.max(insets.bottom + 10, 14) }}
            >
              <View className="flex-row gap-2.5 mb-2">
                <TouchableOpacity
                  onPress={() => (selectedOrder.status === 'RUNNING' || selectedOrder.status === 'running') ? handleSettleAndClearOrder(selectedOrder) : handleReprintBill(selectedOrder)}
                  disabled={isReprinting}
                  className="flex-1 bg-emerald-600 py-3.5 rounded-2xl flex-row items-center justify-center active:opacity-80 shadow-lg shadow-emerald-600/30"
                >
                  {isReprinting ? (
                    <ActivityIndicator size="small" color="white" />
                  ) : (
                    <View className="flex-row items-center justify-center px-1">
                      <Printer size={17} color="white" />
                      <Text className="text-white font-black text-xs sm:text-sm ml-1.5" numberOfLines={1}>
                        {(selectedOrder.status === 'RUNNING' || selectedOrder.status === 'running') ? 'Settle & Free Table' : 'Reprint Bill'}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleReprintKitchenKOT(selectedOrder)}
                  disabled={isReprintingKitchen}
                  className="flex-1 bg-amber-600/20 border border-amber-500/40 py-3.5 rounded-2xl flex-row items-center justify-center active:opacity-80"
                >
                  {isReprintingKitchen ? (
                    <ActivityIndicator size="small" color="#F59E0B" />
                  ) : (
                    <View className="flex-row items-center justify-center px-1">
                      <Utensils size={17} color="#FBBF24" />
                      <Text className="text-amber-300 font-black text-xs sm:text-sm ml-1.5" numberOfLines={1}>
                        {selectedOrder.orderType?.includes('ONLINE') ? 'Print KOT' : 'Reprint KOT'}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>

              <View className="flex-row items-center gap-2">
                {(selectedOrder.status === 'RUNNING' || selectedOrder.status === 'running') && (
                  <TouchableOpacity
                    onPress={() => handleMarkFoodReady(selectedOrder)}
                    className="flex-1 bg-emerald-500/15 border border-emerald-500/30 py-2.5 rounded-xl flex-row items-center justify-center"
                  >
                    <CheckCircle2 size={14} color="#34D399" />
                    <Text className="text-emerald-300 font-bold text-xs ml-1" numberOfLines={1}>
                      {selectedOrder.orderType?.includes('ONLINE') ? 'Food Ready' : 'Complete'}
                    </Text>
                  </TouchableOpacity>
                )}

                {isClientAdmin && String(selectedOrder.status || '').toUpperCase() !== 'CANCELLED' && (
                  <TouchableOpacity
                    onPress={() => handleCancelOrder(selectedOrder)}
                    className="flex-1 bg-rose-500/15 border border-rose-500/30 py-2.5 rounded-xl flex-row items-center justify-center"
                  >
                    <XCircle size={14} color="#FB7185" />
                    <Text className="text-rose-300 font-bold text-xs ml-1" numberOfLines={1}>Cancel Order</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={() => {
                    setAuditLogModalOpen(false);
                    setSelectedOrder(null);
                  }}
                  className="px-4 bg-slate-800 py-2.5 rounded-xl items-center justify-center"
                >
                  <Text className="text-slate-300 font-bold text-xs">Close</Text>
                </TouchableOpacity>
              </View>
            </View>
          </SafeAreaView>
        </Modal>
      )}

      {/* Virtualized Full Order Activity & Removals Log Modal */}
      <OrderAuditLogModal
        visible={isAuditLogModalOpen && !!selectedOrder}
        order={selectedOrder}
        onClose={() => setAuditLogModalOpen(false)}
      />

      {/* Date Range Filter Modal */}
      <OrderDateRangeModal
        visible={isDateRangeModalOpen}
        isDark={isDark}
        initialRange={customDateRange}
        onClose={() => setIsDateRangeModalOpen(false)}
        onApply={(range) => {
          setCustomDateRange(range);
          setTimeScope('CUSTOM');
        }}
        onClear={() => {
          setCustomDateRange(null);
          setTimeScope('TODAY');
        }}
      />

      {/* Vasudha Order Summary Excel Download Modal */}
      {isDownloadModalOpen && (
        <OrderSummaryDownloadModal
          isVisible={isDownloadModalOpen}
          onClose={() => setDownloadModalOpen(false)}
          orders={orders}
          tenantName={tenant?.businessName || tenant?.displayName || 'Vasudha Restaurant'}
          locationName={locations.find(l => l.id === selectedLocationId)?.name || 'All Branches'}
          locationId={selectedLocationId}
          locations={locations}
        />
      )}

      {/* Item Sales Frequency & Quantity Breakdown Modal */}
      {isItemFrequencyModalOpen && (
        <Modal
          visible={isItemFrequencyModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setItemFrequencyModalOpen(false)}
        >
          <View className="flex-1 bg-black/80 items-center justify-center p-3 sm:p-4">
            <View className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg max-h-[85vh] overflow-hidden shadow-2xl">
              {/* Modal Header */}
              <View className="p-4 sm:p-5 border-b border-slate-800 flex-row items-center justify-between bg-slate-950/70">
                <View className="flex-row items-center flex-1 mr-2">
                  <View className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 items-center justify-center mr-3 shrink-0">
                    <Utensils size={20} color="#818CF8" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white font-black text-base" numberOfLines={1}>Item Sales Frequency</Text>
                    <Text className="text-slate-400 text-xs" numberOfLines={1}>
                      {timeScope === 'TODAY'
                        ? "Today's Sold Quantities & Rankings"
                        : timeScope === 'CUSTOM'
                          ? `${customDateRange?.label || 'Range'} Sold Quantities & Rankings`
                          : "All-Time Sold Quantities & Rankings"}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => setItemFrequencyModalOpen(false)}
                  className="p-2 rounded-xl bg-slate-800 active:bg-slate-700"
                >
                  <X size={18} color="#94A3B8" />
                </TouchableOpacity>
              </View>

              {/* Scope Switcher & Search Bar */}
              <View className="p-3.5 sm:p-4 border-b border-slate-800/80 gap-2.5 bg-slate-950/40">
                <View className="flex-row items-center justify-between flex-wrap gap-2">
                  <View className="flex-row bg-slate-950 p-0.5 rounded-xl border border-slate-800">
                    <TouchableOpacity
                      onPress={() => setTimeScope('TODAY')}
                      className={`px-3 py-1 rounded-lg flex-row items-center ${timeScope === 'TODAY' ? 'bg-emerald-600' : 'bg-transparent'
                        }`}
                    >
                      <Clock size={11} color={timeScope === 'TODAY' ? '#FFFFFF' : '#94A3B8'} />
                      <Text className={`text-xs font-black ml-1.5 ${timeScope === 'TODAY' ? 'text-white' : 'text-slate-400'
                        }`}>
                        Today ({stats.itemFrequencyToday.length})
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => setTimeScope('ALL')}
                      className={`px-3 py-1 rounded-lg flex-row items-center ${timeScope === 'ALL' ? 'bg-[#5D3FD3]' : 'bg-transparent'
                        }`}
                    >
                      <Receipt size={11} color={timeScope === 'ALL' ? '#FFFFFF' : '#94A3B8'} />
                      <Text className={`text-xs font-black ml-1.5 ${timeScope === 'ALL' ? 'text-white' : 'text-slate-400'
                        }`}>
                        All-Time ({stats.itemFrequencyAll.length})
                      </Text>
                    </TouchableOpacity>

                    {customDateRange && (
                      <TouchableOpacity
                        onPress={() => setTimeScope('CUSTOM')}
                        className={`px-3 py-1 rounded-lg flex-row items-center ${timeScope === 'CUSTOM' ? 'bg-amber-600' : 'bg-transparent'
                          }`}
                      >
                        <Calendar size={11} color={timeScope === 'CUSTOM' ? '#FFFFFF' : '#94A3B8'} />
                        <Text className={`text-xs font-black ml-1.5 ${timeScope === 'CUSTOM' ? 'text-white' : 'text-slate-400'
                          }`}>
                          Range ({stats.itemFrequencyCustom.length})
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  <Text className="text-slate-400 text-xs font-bold">
                    {(timeScope === 'TODAY' ? stats.itemFrequencyToday : timeScope === 'CUSTOM' ? stats.itemFrequencyCustom : stats.itemFrequencyAll).reduce((sum, it) => sum + it.qty, 0)} portions sold
                  </Text>
                </View>

                {/* Search Bar */}
                <View className="flex-row items-center bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
                  <Search size={14} color="#94A3B8" />
                  <TextInput
                    placeholder="Search sold dishes or sizes..."
                    placeholderTextColor="#64748B"
                    value={itemSearchQuery}
                    onChangeText={setItemSearchQuery}
                    className="flex-1 text-white text-xs ml-2 py-0"
                    autoCorrect={false}
                  />
                  {itemSearchQuery.length > 0 && (
                    <TouchableOpacity onPress={() => setItemSearchQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <X size={14} color="#94A3B8" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Items List */}
              <ScrollView className="p-3.5 sm:p-4 max-h-[420px]" showsVerticalScrollIndicator={false}>
                {(() => {
                  const currentScopeItems = timeScope === 'TODAY'
                    ? stats.itemFrequencyToday
                    : timeScope === 'CUSTOM'
                      ? stats.itemFrequencyCustom
                      : stats.itemFrequencyAll;
                  const filtered = currentScopeItems.filter(it => {
                    const q = itemSearchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return it.itemName.toLowerCase().includes(q) || (it.variantName && it.variantName.toLowerCase().includes(q));
                  });

                  if (filtered.length === 0) {
                    return (
                      <View className="py-12 items-center">
                        <Utensils size={36} color="#475569" />
                        <Text className="text-slate-400 font-bold text-xs mt-2">No matching dishes sold</Text>
                        <Text className="text-slate-500 text-[11px] mt-0.5">Try a different search term or change scope</Text>
                      </View>
                    );
                  }

                  const maxQ = currentScopeItems[0]?.qty || 1;

                  return (
                    <View className="gap-2 pb-6">
                      {filtered.map((it, idx) => {
                        const rank = currentScopeItems.findIndex(x => x.itemName === it.itemName && x.variantName === it.variantName) + 1;
                        const wPct = Math.max(5, Math.min(100, (it.qty / maxQ) * 100));

                        return (
                          <View
                            key={`${it.itemName}-${it.variantName || ''}-${idx}`}
                            className="bg-slate-950/70 border border-slate-800/80 p-3 rounded-2xl relative overflow-hidden"
                          >
                            <View
                              style={{ width: `${wPct}%` }}
                              className="absolute left-0 top-0 bottom-0 bg-indigo-500/10 rounded-2xl"
                            />
                            <View className="flex-row items-center justify-between relative z-10">
                              <View className="flex-row items-center flex-1 mr-3">
                                <View className={`w-6 h-6 rounded-full items-center justify-center mr-2.5 shrink-0 ${rank === 1 ? 'bg-amber-500/25 border border-amber-500/50' :
                                  rank === 2 ? 'bg-slate-400/25 border border-slate-400/50' :
                                    rank === 3 ? 'bg-amber-700/25 border border-amber-700/50' :
                                      'bg-slate-800'
                                  }`}>
                                  <Text className={`text-xs font-black ${rank === 1 ? 'text-amber-400' :
                                    rank === 2 ? 'text-slate-300' :
                                      rank === 3 ? 'text-amber-500' :
                                        'text-slate-400'
                                    }`}>
                                    #{rank}
                                  </Text>
                                </View>

                                <View className="flex-1">
                                  <Text className="text-white text-xs font-bold" numberOfLines={1}>{getBaseItemName(it.itemName, it.variantName)}</Text>
                                  <Text className="text-slate-400 text-[10px] mt-0.5">
                                    {it.variantName ? `${it.variantName} · ` : ''}In {it.orderCount} orders
                                  </Text>
                                </View>
                              </View>

                              <View className="items-end shrink-0">
                                <View className="bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-lg">
                                  <Text className="text-emerald-300 font-black text-xs">x{it.qty} sold</Text>
                                </View>
                                <Text className="text-slate-300 text-[11px] font-bold mt-0.5">
                                  ₹{it.revenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </Text>
                              </View>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  );
                })()}
              </ScrollView>

              {/* Modal Footer */}
              <View className="p-3.5 border-t border-slate-800 bg-slate-950/80 flex-row justify-end">
                <TouchableOpacity
                  onPress={() => setItemFrequencyModalOpen(false)}
                  className="px-5 py-2 rounded-xl bg-slate-800 active:bg-slate-700"
                >
                  <Text className="text-slate-300 font-bold text-xs">Close</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Mandatory Reason Cancel Order Modal (Admin only) */}
      <ReasonPromptModal
        visible={!!orderToCancel}
        title={orderToCancel?.orderType?.includes('ONLINE') ? 'Cancel Online Order' : 'Cancel Order'}
        subtitle={
          orderToCancel
            ? orderToCancel.orderType?.includes('ONLINE')
              ? `${orderToCancel.aggregatorPlatform || 'Online'} #${orderToCancel.aggregatorOrderId || orderToCancel.kotNo} — Remains in Orders History as CANCELLED and excluded from revenue totals.`
              : `Order #${orderToCancel.orderNumber || orderToCancel.kotNo} will stay in Orders History as CANCELLED and be excluded from bill/revenue totals.`
            : undefined
        }
        confirmLabel="Confirm Cancellation"
        presets={['Customer cancelled', 'Wrong order punched', 'Duplicate bill', 'Kitchen unavailable', 'Payment issue']}
        isDark={true}
        isSubmitting={isCancellingOrder}
        onCancel={() => { if (!isCancellingOrder) setOrderToCancel(null); }}
        onConfirm={(reason) => executeCancelOrder(reason)}
      />
    </SafeAreaView>
  );
};
