import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import {
  Ban,
  Calendar,
  Clock,
  Download,
  FileSpreadsheet,
  Filter,
  MessageSquare,
  Sparkles,
  Tag,
  X,
} from 'lucide-react-native';
import { DatePickerModal, formatDDMMYYYY, parseDDMMYYYYSafe } from '../../components/common/DatePickerModal';
import { DBServices } from '../../services/firebase/db';
import { OrderSummaryExcelService } from '../../services/excel/orderSummaryExcel.service';
import { WhatsAppReportService } from '../../services/whatsapp/whatsappReport.service';
import { useTenantStore } from '../../store/tenant.store';
import { useThemeStore } from '../../store/theme.store';
import { Order } from '../../types/order.types';
import { toast } from '../../utils/toast';

interface OrderSummaryDownloadModalProps {
  isVisible: boolean;
  onClose: () => void;
  orders: Order[];
  tenantName?: string;
  locationName?: string;
  locationId?: string | null;
  locations?: Array<{ id: string; name: string; status?: string }>;
}

const isCancelledOrder = (o: Order) => String(o.status || '').toUpperCase() === 'CANCELLED';

const computePeriodSummary = (list: Order[]) => {
  const cancelledCount = list.filter(isCancelledOrder).length;
  const validOrders = list.filter((o) => !isCancelledOrder(o));

  let cash = 0;
  let upi = 0;
  let card = 0;
  let other = 0;
  let totalDiscount = 0;
  let netCollected = 0;
  const itemsMap: Record<string, number> = {};

  validOrders.forEach((o) => {
    netCollected += Number(o.totalAmount) || 0;
    totalDiscount += Number(o.discount) || 0;

    if (o.payments && Array.isArray(o.payments) && o.payments.length > 0) {
      o.payments.forEach((p: any) => {
        const m = String(p.method || 'CASH').toUpperCase();
        const amt = Number(p.amount) || 0;
        if (m.includes('CASH')) cash += amt;
        else if (m.includes('UPI')) upi += amt;
        else if (m.includes('CARD')) card += amt;
        else other += amt;
      });
    } else {
      const m = String(o.paymentMethod || 'CASH').toUpperCase();
      const amt = Number(o.totalAmount) || 0;
      if (m.includes('CASH')) cash += amt;
      else if (m.includes('UPI')) upi += amt;
      else if (m.includes('CARD')) card += amt;
      else other += amt;
    }

    if (o.items && Array.isArray(o.items)) {
      o.items.forEach((it: any) => {
        const name = String(it.itemName || it.name || 'Item').trim();
        itemsMap[name] = (itemsMap[name] || 0) + (Number(it.qty) || 1);
      });
    }
  });

  // Gross Revenue does NOT subtract discounts
  const grossRevenue = netCollected + totalDiscount;
  const topItems = Object.entries(itemsMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  return {
    validOrders,
    cancelledCount,
    grossRevenue,
    totalDiscount,
    netCollected,
    cash,
    upi,
    card,
    other,
    topItems,
  };
};

const formatINR = (amount: number, decimals = 2) =>
  `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;

const OrderSummaryDownloadModalInner: React.FC<OrderSummaryDownloadModalProps> = ({
  isVisible,
  onClose,
  orders,
  tenantName = 'Restaurant',
  locationName = 'Main Branch',
  locationId,
  locations = [],
}) => {
  const { tenant, features, branding, activeLocationId } = useTenantStore();
  const { themeMode } = useThemeStore();
  const isDark = themeMode === 'dark';
  const isPaymentsEnabled = features?.paymentsEnabled !== false;

  const [selectedMode, setSelectedMode] = useState<'TODAY' | 'LAST_MONTH' | 'CUSTOM'>('TODAY');
  const [isExporting, setIsExporting] = useState(false);
  const [isFetchingRange, setIsFetchingRange] = useState(false);
  const [fetchedRangeOrders, setFetchedRangeOrders] = useState<Order[] | null>(null);
  const [activeDatePicker, setActiveDatePicker] = useState<'START' | 'END' | null>(null);

  const effectiveLocationId = locationId !== undefined ? locationId : activeLocationId;

  const now = useMemo(() => new Date(), [isVisible]);

  // Today Date Range
  const todayStart = useMemo(() => new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0), [now]);
  const todayEnd = useMemo(() => new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999), [now]);
  const todayDateStr = useMemo(() => formatDDMMYYYY(now), [now]);

  // Last Month Date Range
  const lastMonthStart = useMemo(() => new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0), [now]);
  const lastMonthEnd = useMemo(() => new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999), [now]);
  const lastMonthStartStr = useMemo(() => formatDDMMYYYY(lastMonthStart), [lastMonthStart]);
  const lastMonthEndStr = useMemo(() => formatDDMMYYYY(lastMonthEnd), [lastMonthEnd]);
  const lastMonthLabel = useMemo(
    () => lastMonthStart.toLocaleString('default', { month: 'long', year: 'numeric' }),
    [lastMonthStart]
  );

  // Custom Date Range State (DD-MM-YYYY for crisp display + calendar picker)
  const [customStartDate, setCustomStartDate] = useState<string>(() => {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return formatDDMMYYYY(start);
  });
  const [customEndDate, setCustomEndDate] = useState<string>(() => formatDDMMYYYY(now));
  const [activePreset, setActivePreset] = useState<'TODAY' | 'WEEK' | 'THIS_MONTH' | 'PAST_30_DAYS' | null>('THIS_MONTH');

  const parsedCustomRange = useMemo(() => {
    const sDate = parseDDMMYYYYSafe(customStartDate);
    const eDate = parseDDMMYYYYSafe(customEndDate);
    if (!sDate || !eDate) return null;
    const start = new Date(sDate.getFullYear(), sDate.getMonth(), sDate.getDate(), 0, 0, 0, 0);
    const end = new Date(eDate.getFullYear(), eDate.getMonth(), eDate.getDate(), 23, 59, 59, 999);
    if (start > end) return null;
    return { start, end };
  }, [customStartDate, customEndDate]);

  // Fetch accurate full-history orders directly from Firestore whenever period changes (avoids 150-order live cap)
  useEffect(() => {
    if (!isVisible || !tenant?.id) return;

    let rangeStart: Date | null = null;
    let rangeEnd: Date | null = null;
    if (selectedMode === 'TODAY') {
      rangeStart = todayStart;
      rangeEnd = todayEnd;
    } else if (selectedMode === 'LAST_MONTH') {
      rangeStart = lastMonthStart;
      rangeEnd = lastMonthEnd;
    } else if (selectedMode === 'CUSTOM' && parsedCustomRange) {
      rangeStart = parsedCustomRange.start;
      rangeEnd = parsedCustomRange.end;
    }

    if (!rangeStart || !rangeEnd) {
      setFetchedRangeOrders([]);
      return;
    }

    let cancelled = false;
    setIsFetchingRange(true);
    setFetchedRangeOrders(null);

    DBServices.fetchOrdersByDateRange(
      tenant.id,
      effectiveLocationId,
      rangeStart,
      rangeEnd,
      locations
    )
      .then((res) => {
        if (!cancelled) {
          setFetchedRangeOrders(res);
        }
      })
      .catch((err) => {
        console.warn('Range fetch failed, falling back to cached orders:', err);
        if (!cancelled) {
          setFetchedRangeOrders(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsFetchingRange(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isVisible, tenant?.id, effectiveLocationId, selectedMode, todayStart, todayEnd, lastMonthStart, lastMonthEnd, parsedCustomRange]);

  // Local fallback filter over live orders store (if offline or while loading)
  const filterLocalOrders = (start: Date, end: Date) =>
    orders.filter((o) => {
      const oDate = OrderSummaryExcelService.parseOrderDate(o.createdAt);
      return oDate >= start && oDate <= end;
    });

  const activeRawOrders = useMemo(() => {
    if (selectedMode === 'TODAY') {
      if (fetchedRangeOrders !== null) return fetchedRangeOrders;
      return filterLocalOrders(todayStart, todayEnd);
    }
    if (selectedMode === 'LAST_MONTH') {
      if (fetchedRangeOrders !== null) return fetchedRangeOrders;
      return filterLocalOrders(lastMonthStart, lastMonthEnd);
    }
    if (!parsedCustomRange) return [];
    if (fetchedRangeOrders !== null) return fetchedRangeOrders;
    return filterLocalOrders(parsedCustomRange.start, parsedCustomRange.end);
  }, [selectedMode, fetchedRangeOrders, orders, todayStart, todayEnd, lastMonthStart, lastMonthEnd, parsedCustomRange]);

  const activeSummary = useMemo(() => computePeriodSummary(activeRawOrders), [activeRawOrders]);

  // Inclusive Quick Presets (Last 7 Days = today - 6 .. today, Past 30 Days = today - 29 .. today)
  const applyPreset = (preset: 'TODAY' | 'WEEK' | 'THIS_MONTH' | 'PAST_30_DAYS') => {
    const today = new Date();
    const endStr = formatDDMMYYYY(today);
    setActivePreset(preset);
    if (preset === 'TODAY') {
      setCustomStartDate(endStr);
      setCustomEndDate(endStr);
    } else if (preset === 'WEEK') {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
      setCustomStartDate(formatDDMMYYYY(start));
      setCustomEndDate(endStr);
    } else if (preset === 'THIS_MONTH') {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      setCustomStartDate(formatDDMMYYYY(start));
      setCustomEndDate(endStr);
    } else if (preset === 'PAST_30_DAYS') {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
      setCustomStartDate(formatDDMMYYYY(start));
      setCustomEndDate(endStr);
    }
  };

  const getActivePeriodMeta = () => {
    if (selectedMode === 'TODAY') {
      return {
        start: todayStart,
        end: todayEnd,
        periodLabel: `Today_${todayDateStr}`,
        waPeriodLabel: `Today (${todayDateStr})`,
        waFreq: 'DAILY' as const,
      };
    }
    if (selectedMode === 'LAST_MONTH') {
      return {
        start: lastMonthStart,
        end: lastMonthEnd,
        periodLabel: `Last_Month_${lastMonthLabel.replace(/\s+/g, '_')}`,
        waPeriodLabel: `Last Month (${lastMonthLabel})`,
        waFreq: 'MONTHLY' as const,
      };
    }
    return {
      start: parsedCustomRange?.start,
      end: parsedCustomRange?.end,
      periodLabel: `${customStartDate}_to_${customEndDate}`,
      waPeriodLabel: `${customStartDate} to ${customEndDate}`,
      waFreq: 'DAILY' as const,
    };
  };

  const handleExportActiveRange = async () => {
    const meta = getActivePeriodMeta();
    if (!meta.start || !meta.end) {
      toast.warning('Please pick a valid Start Date and End Date.', 'Invalid Date Range');
      return;
    }

    setIsExporting(true);
    try {
      const result = await OrderSummaryExcelService.exportOrderSummary({
        orders: activeRawOrders,
        tenantName,
        locationName,
        startDate: meta.start,
        endDate: meta.end,
        periodLabel: meta.periodLabel,
      });
      toast.success(`Downloaded ${result.count} completed orders (${meta.waPeriodLabel})!`, 'Excel Export Ready');
      onClose();
    } catch (err: any) {
      toast.error(err.message, 'Export Error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareWhatsAppActiveRange = async () => {
    const meta = getActivePeriodMeta();
    const targetPhone = branding?.whatsappReportsPhone || branding?.phone || '';
    await WhatsAppReportService.shareReport({
      orders: activeSummary.validOrders,
      tenantName,
      locationName,
      periodLabel: meta.waPeriodLabel,
      phoneNumber: targetPhone,
      frequency: meta.waFreq,
    });
  };

  if (!isVisible) return null;

  const renderFinancialAndPaymentSummary = () => (
    <>
      {/* Main Financial Clarity Card */}
      <View className={`p-3.5 rounded-xl border mb-3 ${isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200'}`}>
        <View className="flex-row justify-between items-start mb-2.5">
          <View>
            <Text className={`text-[10px] uppercase font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Completed Orders
            </Text>
            <View className="flex-row items-center gap-2 mt-0.5">
              <Text className={`font-black text-lg ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {isFetchingRange ? '...' : `${activeSummary.validOrders.length} orders`}
              </Text>
              {activeSummary.cancelledCount > 0 && (
                <View className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 flex-row items-center">
                  <Ban size={10} color="#FB7185" />
                  <Text className="text-[10px] font-bold text-rose-400 ml-1">
                    {activeSummary.cancelledCount} cancelled excl.
                  </Text>
                </View>
              )}
            </View>
          </View>

          <View className="items-end">
            <Text className={`text-[10px] uppercase font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Gross Revenue (INR ₹)
            </Text>
            <Text className="text-emerald-500 font-black text-lg mt-0.5">
              {isFetchingRange ? 'Loading...' : formatINR(activeSummary.grossRevenue)}
            </Text>
          </View>
        </View>

        <View className={`flex-row justify-between pt-2.5 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <View className="flex-row items-center">
            <Tag size={12} color="#A855F7" />
            <Text className={`text-[11px] font-semibold ml-1 ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>
              Discounts: {formatINR(activeSummary.totalDiscount)}
            </Text>
          </View>
          <Text className={`text-[11px] font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
            Net Collected: {formatINR(activeSummary.netCollected)}
          </Text>
        </View>
      </View>

      {/* Payment Breakdown */}
      {isPaymentsEnabled && (
        <View className={`p-3 rounded-xl border mb-3 ${isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <Text className={`text-[10px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Payment Collections Breakdown (Net Paid)
          </Text>
          <View className="flex-row gap-2 flex-wrap">
            <View className={`border px-2.5 py-1.5 rounded-lg flex-1 min-w-[95px] ${isDark ? 'bg-emerald-950/40 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'}`}>
              <Text className="text-[10px] text-emerald-500 font-bold">💵 Cash</Text>
              <Text className={`font-black text-sm mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {formatINR(activeSummary.cash, 2)}
              </Text>
            </View>
            <View className={`border px-2.5 py-1.5 rounded-lg flex-1 min-w-[95px] ${isDark ? 'bg-purple-950/40 border-purple-500/30' : 'bg-purple-50 border-purple-200'}`}>
              <Text className="text-[10px] text-purple-500 font-bold">📱 UPI / QR</Text>
              <Text className={`font-black text-sm mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {formatINR(activeSummary.upi, 2)}
              </Text>
            </View>
            {activeSummary.card > 0 && (
              <View className={`border px-2.5 py-1.5 rounded-lg flex-1 min-w-[95px] ${isDark ? 'bg-sky-950/40 border-sky-500/30' : 'bg-sky-50 border-sky-200'}`}>
                <Text className="text-[10px] text-sky-500 font-bold">💳 Card</Text>
                <Text className={`font-black text-sm mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {formatINR(activeSummary.card, 2)}
                </Text>
              </View>
            )}
            {activeSummary.other > 0 && (
              <View className={`border px-2.5 py-1.5 rounded-lg flex-1 min-w-[95px] ${isDark ? 'bg-amber-950/40 border-amber-500/30' : 'bg-amber-50 border-amber-200'}`}>
                <Text className="text-[10px] text-amber-500 font-bold">🔄 Other</Text>
                <Text className={`font-black text-sm mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {formatINR(activeSummary.other, 2)}
                </Text>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Top Items Preview */}
      {activeSummary.topItems.length > 0 && (
        <View className={`p-3 rounded-xl border mb-4 ${isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
          <Text className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            🔥 Top Items Sold in Selected Period
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {activeSummary.topItems.map(([name, qty], idx) => (
              <View key={name} className={`border px-2 py-1 rounded-lg flex-row items-center ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <Text className="text-indigo-500 text-[10px] font-bold mr-1">#{idx + 1}</Text>
                <Text className={`text-xs font-semibold mr-1.5 ${isDark ? 'text-slate-200' : 'text-slate-800'}`} numberOfLines={1}>{name}</Text>
                <Text className="text-emerald-500 text-xs font-black">x{qty}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </>
  );

  return (
    <Modal transparent animationType="fade" visible={isVisible} onRequestClose={onClose}>
      <View className="flex-1 bg-black/70 items-center justify-center p-4">
        <View className={`border rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          {/* Header */}
          <View className={`p-4 sm:p-5 border-b flex-row items-center justify-between ${isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'}`}>
            <View className="flex-row items-center flex-1 mr-3">
              <View className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 items-center justify-center mr-3 shrink-0">
                <FileSpreadsheet size={20} color="#10B981" />
              </View>
              <View className="flex-1">
                <Text className={`font-black text-base ${isDark ? 'text-white' : 'text-slate-900'}`} numberOfLines={1}>
                  {tenantName} Order Summary
                </Text>
                <Text className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`} numberOfLines={1}>
                  {locationName} • Live & full historical reports
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} className={`p-2 rounded-xl ${isDark ? 'bg-slate-800 active:bg-slate-700' : 'bg-slate-200 active:bg-slate-300'}`}>
              <X size={18} color={isDark ? '#94A3B8' : '#475569'} />
            </TouchableOpacity>
          </View>

          <ScrollView className="p-4 sm:p-5 max-h-[540px]" showsVerticalScrollIndicator={false}>
            {/* Mode Tabs */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
              <View className={`flex-row p-1 rounded-2xl border gap-1 ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
                <TouchableOpacity
                  onPress={() => setSelectedMode('TODAY')}
                  className={`px-3.5 py-2 rounded-xl items-center flex-row justify-center ${selectedMode === 'TODAY' ? 'bg-[#5D3FD3]' : 'bg-transparent'}`}
                >
                  <Clock size={14} color={selectedMode === 'TODAY' ? '#FFFFFF' : (isDark ? '#94A3B8' : '#64748B')} />
                  <Text className={`text-xs font-bold ml-1.5 ${selectedMode === 'TODAY' ? 'text-white' : (isDark ? 'text-slate-400' : 'text-slate-600')}`}>
                    Today's Orders
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setSelectedMode('LAST_MONTH')}
                  className={`px-3.5 py-2 rounded-xl items-center flex-row justify-center ${selectedMode === 'LAST_MONTH' ? 'bg-[#5D3FD3]' : 'bg-transparent'}`}
                >
                  <Calendar size={14} color={selectedMode === 'LAST_MONTH' ? '#FFFFFF' : (isDark ? '#94A3B8' : '#64748B')} />
                  <Text className={`text-xs font-bold ml-1.5 ${selectedMode === 'LAST_MONTH' ? 'text-white' : (isDark ? 'text-slate-400' : 'text-slate-600')}`}>
                    Last Month
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setSelectedMode('CUSTOM')}
                  className={`px-3.5 py-2 rounded-xl items-center flex-row justify-center ${selectedMode === 'CUSTOM' ? 'bg-[#5D3FD3]' : 'bg-transparent'}`}
                >
                  <Filter size={14} color={selectedMode === 'CUSTOM' ? '#FFFFFF' : (isDark ? '#94A3B8' : '#64748B')} />
                  <Text className={`text-xs font-bold ml-1.5 ${selectedMode === 'CUSTOM' ? 'text-white' : (isDark ? 'text-slate-400' : 'text-slate-600')}`}>
                    Custom Range
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>

            {/* Period Content */}
            <View className={`border p-4 rounded-2xl mb-4 ${isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              {selectedMode === 'TODAY' && (
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-row items-center">
                    <Clock size={16} color="#10B981" />
                    <Text className={`font-bold text-sm ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>Today ({todayDateStr})</Text>
                  </View>
                  <View className="bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-full flex-row items-center">
                    <View className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1" />
                    <Text className={`font-bold text-[11px] ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>Today Live</Text>
                  </View>
                </View>
              )}

              {selectedMode === 'LAST_MONTH' && (
                <>
                  <View className="flex-row items-center justify-between mb-2">
                    <View className="flex-row items-center">
                      <Calendar size={16} color="#8B5CF6" />
                      <Text className={`font-bold text-sm ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>{lastMonthLabel}</Text>
                    </View>
                    <View className="bg-purple-500/15 border border-purple-500/30 px-2.5 py-0.5 rounded-full">
                      <Text className={`font-bold text-[11px] ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>Full Month</Text>
                    </View>
                  </View>
                  <Text className={`text-xs mb-3 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Period: <Text className={`font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>{lastMonthStartStr}</Text> to{' '}
                    <Text className={`font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>{lastMonthEndStr}</Text>
                  </Text>
                </>
              )}

              {selectedMode === 'CUSTOM' && (
                <>
                  <Text className={`text-[11px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Quick Presets
                  </Text>
                  <View className="flex-row flex-wrap gap-1.5 mb-4">
                    {([
                      { key: 'TODAY', label: 'Today' },
                      { key: 'WEEK', label: 'Last 7 Days' },
                      { key: 'THIS_MONTH', label: 'This Month' },
                      { key: 'PAST_30_DAYS', label: 'Past 30 Days' },
                    ] as const).map((p) => {
                      const isSelected = activePreset === p.key;
                      return (
                        <TouchableOpacity
                          key={p.key}
                          onPress={() => applyPreset(p.key)}
                          className={`border px-3 py-1.5 rounded-xl ${
                            isSelected
                              ? 'bg-purple-600/20 border-purple-500'
                              : isDark
                              ? 'bg-slate-900 border-slate-800 active:bg-slate-800'
                              : 'bg-white border-slate-300 active:bg-slate-100'
                          }`}
                        >
                          <Text className={`text-xs font-bold ${isSelected ? 'text-purple-400' : isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            {p.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Interactive Calendar Date Pickers */}
                  <View className="flex-row gap-3 mb-4">
                    <View className="flex-1">
                      <Text className={`text-[11px] font-bold uppercase mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        Start Date
                      </Text>
                      <TouchableOpacity
                        onPress={() => setActiveDatePicker('START')}
                        className={`border rounded-2xl px-3 py-2.5 flex-row items-center justify-between ${isDark ? 'bg-slate-900 border-slate-700 active:bg-slate-800' : 'bg-white border-slate-300 active:bg-slate-50'}`}
                      >
                        <Text className={`text-xs font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{customStartDate}</Text>
                        <Calendar size={14} color="#A855F7" />
                      </TouchableOpacity>
                    </View>

                    <View className="flex-1">
                      <Text className={`text-[11px] font-bold uppercase mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        End Date
                      </Text>
                      <TouchableOpacity
                        onPress={() => setActiveDatePicker('END')}
                        className={`border rounded-2xl px-3 py-2.5 flex-row items-center justify-between ${isDark ? 'bg-slate-900 border-slate-700 active:bg-slate-800' : 'bg-white border-slate-300 active:bg-slate-50'}`}
                      >
                        <Text className={`text-xs font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{customEndDate}</Text>
                        <Calendar size={14} color="#A855F7" />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {!parsedCustomRange && (
                    <Text className="text-rose-400 text-[11px] font-bold mb-3">
                      Start Date must be on or before End Date.
                    </Text>
                  )}
                </>
              )}

              {renderFinancialAndPaymentSummary()}

              <TouchableOpacity
                onPress={handleExportActiveRange}
                disabled={isExporting || isFetchingRange || (selectedMode === 'CUSTOM' && !parsedCustomRange)}
                className={`w-full py-3.5 rounded-2xl flex-row items-center justify-center shadow-lg ${
                  isExporting || isFetchingRange || (selectedMode === 'CUSTOM' && !parsedCustomRange)
                    ? 'bg-emerald-600/50'
                    : 'bg-emerald-600 active:bg-emerald-700 shadow-emerald-600/30'
                }`}
              >
                {isExporting || isFetchingRange ? (
                  <ActivityIndicator size="small" color="white" />
                ) : (
                  <View className="flex-row items-center px-2">
                    <Download size={16} color="white" />
                    <Text className="text-white font-bold text-xs sm:text-sm ml-2 shrink" numberOfLines={1} ellipsizeMode="tail">
                      {selectedMode === 'TODAY'
                        ? "Download Today's Report (.xlsx)"
                        : selectedMode === 'LAST_MONTH'
                        ? 'Download Last Month Report (.xlsx)'
                        : 'Download Custom Range Report (.xlsx)'}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleShareWhatsAppActiveRange}
                disabled={isFetchingRange || (selectedMode === 'CUSTOM' && !parsedCustomRange)}
                className="w-full mt-2.5 py-3 px-3 bg-[#25D366] rounded-2xl flex-row items-center justify-center active:bg-[#1EBE5D] shadow-md shadow-emerald-900/30"
              >
                <MessageSquare size={16} color="white" />
                <Text className="text-white font-bold text-xs sm:text-sm ml-2 shrink" numberOfLines={1} ellipsizeMode="tail">
                  Share Period Summary via WhatsApp (Free)
                </Text>
              </TouchableOpacity>
            </View>

            {/* Feature Highlights Banner */}
            <View className={`border p-3.5 rounded-2xl ${isDark ? 'bg-slate-950/40 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
              <View className="flex-row items-center mb-1.5">
                <Sparkles size={14} color="#10B981" />
                <Text className="text-emerald-500 font-bold text-xs ml-1.5">What's in the Excel Report?</Text>
              </View>
              <Text className={`text-[11px] mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                • Sheet 1: Full-history orders fetched from cloud with Gross Sales, Discounts, Taxes & Net Paid (₹)
              </Text>
              <Text className={`text-[11px] mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                • Sheet 2: <Text className="text-indigo-500 font-bold">Item Sales Frequency & Quantity</Text> with rankings
              </Text>
              <Text className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                • Cancelled orders are excluded automatically from sales totals & highlighted in summary KPIs
              </Text>
            </View>
          </ScrollView>

          {/* Footer */}
          <View className={`p-4 border-t flex-row justify-end ${isDark ? 'border-slate-800 bg-slate-950/80' : 'border-slate-200 bg-slate-50'}`}>
            <TouchableOpacity onPress={onClose} className={`px-5 py-2.5 rounded-xl ${isDark ? 'bg-slate-800 active:bg-slate-700' : 'bg-slate-200 active:bg-slate-300'}`}>
              <Text className={`font-bold text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Cross-Platform Calendar Date Picker */}
      <DatePickerModal
        visible={activeDatePicker !== null}
        title={activeDatePicker === 'START' ? 'Select Start Date' : 'Select End Date'}
        value={activeDatePicker === 'START' ? customStartDate : customEndDate}
        maxDate={new Date()}
        isDark={isDark}
        onCancel={() => setActiveDatePicker(null)}
        onSelect={(pickedDate) => {
          setActivePreset(null);
          if (activeDatePicker === 'START') {
            setCustomStartDate(pickedDate);
          } else {
            setCustomEndDate(pickedDate);
          }
          setActiveDatePicker(null);
        }}
      />
    </Modal>
  );
};

export const OrderSummaryDownloadModal: React.FC<OrderSummaryDownloadModalProps> = (props) => {
  if (!props.isVisible) return null;
  return <OrderSummaryDownloadModalInner {...props} />;
};
