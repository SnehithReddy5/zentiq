import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { Calendar, Check, Filter, X } from 'lucide-react-native';
import { DatePickerModal, formatDDMMYYYY, parseDDMMYYYYSafe } from '../../components/common/DatePickerModal';

export interface SelectedDateRange {
  start: Date;
  end: Date;
  startStr: string;
  endStr: string;
  label: string;
}

interface OrderDateRangeModalProps {
  visible: boolean;
  isDark: boolean;
  initialRange: SelectedDateRange | null;
  onClose: () => void;
  onApply: (range: SelectedDateRange) => void;
  onClear?: () => void;
}

const toShortLabel = (d: Date) =>
  `${d.getDate().toString().padStart(2, '0')} ${d.toLocaleString('en-US', { month: 'short' })}`;

export const buildDateRangePayload = (start: Date, end: Date): SelectedDateRange => {
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0);
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59, 999);
  const startStr = formatDDMMYYYY(s);
  const endStr = formatDDMMYYYY(e);
  const label = startStr === endStr ? toShortLabel(s) : `${toShortLabel(s)} – ${toShortLabel(e)}`;
  return { start: s, end: e, startStr, endStr, label };
};

export const OrderDateRangeModal: React.FC<OrderDateRangeModalProps> = ({
  visible,
  isDark,
  initialRange,
  onClose,
  onApply,
  onClear,
}) => {
  const [startStr, setStartStr] = useState<string>(() => {
    if (initialRange?.startStr) return initialRange.startStr;
    const now = new Date();
    return formatDDMMYYYY(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [endStr, setEndStr] = useState<string>(() => {
    if (initialRange?.endStr) return initialRange.endStr;
    return formatDDMMYYYY(new Date());
  });
  const [activePreset, setActivePreset] = useState<'TODAY' | 'LAST_7' | 'THIS_MONTH' | 'LAST_MONTH' | 'LAST_30' | null>(null);
  const [pickingField, setPickingField] = useState<'START' | 'END' | null>(null);

  useEffect(() => {
    if (visible) {
      if (initialRange) {
        setStartStr(initialRange.startStr);
        setEndStr(initialRange.endStr);
        setActivePreset(null);
      } else {
        const now = new Date();
        setStartStr(formatDDMMYYYY(new Date(now.getFullYear(), now.getMonth(), 1)));
        setEndStr(formatDDMMYYYY(now));
        setActivePreset('THIS_MONTH');
      }
      setPickingField(null);
    }
  }, [visible, initialRange]);

  const parsedRange = useMemo(() => {
    const s = parseDDMMYYYYSafe(startStr);
    const e = parseDDMMYYYYSafe(endStr);
    if (!s || !e) return null;
    const start = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0, 0);
    const end = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999);
    if (start > end) return null;
    return { start, end };
  }, [startStr, endStr]);

  const applyPreset = (preset: 'TODAY' | 'LAST_7' | 'THIS_MONTH' | 'LAST_MONTH' | 'LAST_30') => {
    const now = new Date();
    let s = new Date(now);
    let e = new Date(now);
    if (preset === 'TODAY') {
      s = new Date(now);
    } else if (preset === 'LAST_7') {
      s.setDate(now.getDate() - 6);
    } else if (preset === 'THIS_MONTH') {
      s = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (preset === 'LAST_MONTH') {
      s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      e = new Date(now.getFullYear(), now.getMonth(), 0);
    } else if (preset === 'LAST_30') {
      s.setDate(now.getDate() - 29);
    }
    setStartStr(formatDDMMYYYY(s));
    setEndStr(formatDDMMYYYY(e));
    setActivePreset(preset);
  };

  const handleDatePicked = (formatted: string) => {
    const picked = parseDDMMYYYYSafe(formatted);
    if (!picked) {
      setPickingField(null);
      return;
    }
    if (pickingField === 'START') {
      setStartStr(formatted);
      const currentEnd = parseDDMMYYYYSafe(endStr);
      if (currentEnd && picked > currentEnd) {
        setEndStr(formatted);
      }
    } else if (pickingField === 'END') {
      setEndStr(formatted);
      const currentStart = parseDDMMYYYYSafe(startStr);
      if (currentStart && picked < currentStart) {
        setStartStr(formatted);
      }
    }
    setActivePreset(null);
    setPickingField(null);
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 bg-black/80 items-center justify-center p-4">
        <View className={`w-full max-w-md rounded-3xl border overflow-hidden shadow-2xl ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          {/* Header */}
          <View className={`p-4 border-b flex-row items-center justify-between ${isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
            <View className="flex-row items-center flex-1 mr-2">
              <View className="w-9 h-9 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 items-center justify-center mr-3">
                <Filter size={18} color="#818CF8" />
              </View>
              <View className="flex-1">
                <Text className={`font-black text-base ${isDark ? 'text-white' : 'text-slate-900'}`}>Filter by Date Range</Text>
                <Text className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Select start & end dates to view orders & stats
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} className={`p-2 rounded-xl ${isDark ? 'bg-slate-800' : 'bg-slate-200/70'}`}>
              <X size={16} color={isDark ? '#94A3B8' : '#475569'} />
            </TouchableOpacity>
          </View>

          <View className="p-4 gap-4">
            {/* Quick Range Presets */}
            <View>
              <Text className={`text-[10px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Quick Ranges
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {([
                  { id: 'LAST_7', label: 'Last 7 Days' },
                  { id: 'THIS_MONTH', label: 'This Month' },
                  { id: 'LAST_MONTH', label: 'Last Month' },
                  { id: 'LAST_30', label: 'Last 30 Days' },
                ] as const).map(p => {
                  const active = activePreset === p.id;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      onPress={() => applyPreset(p.id)}
                      className={`px-3 py-1.5 rounded-xl border ${
                        active
                          ? 'bg-[#5D3FD3] border-purple-500'
                          : isDark
                            ? 'bg-slate-950 border-slate-800'
                            : 'bg-slate-100 border-slate-200'
                      }`}
                    >
                      <Text className={`text-xs font-bold ${active ? 'text-white' : isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* From & To Date Pickers */}
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Text className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  From Date
                </Text>
                <TouchableOpacity
                  onPress={() => setPickingField('START')}
                  className={`flex-row items-center justify-between px-3.5 py-3 rounded-2xl border ${
                    isDark ? 'bg-slate-950 border-slate-700 active:border-indigo-500' : 'bg-slate-50 border-slate-300 active:border-indigo-500'
                  }`}
                >
                  <Text className={`font-black text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>{startStr}</Text>
                  <Calendar size={16} color="#818CF8" />
                </TouchableOpacity>
              </View>

              <View className="flex-1">
                <Text className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  To Date
                </Text>
                <TouchableOpacity
                  onPress={() => setPickingField('END')}
                  className={`flex-row items-center justify-between px-3.5 py-3 rounded-2xl border ${
                    isDark ? 'bg-slate-950 border-slate-700 active:border-indigo-500' : 'bg-slate-50 border-slate-300 active:border-indigo-500'
                  }`}
                >
                  <Text className={`font-black text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>{endStr}</Text>
                  <Calendar size={16} color="#818CF8" />
                </TouchableOpacity>
              </View>
            </View>

            {!parsedRange && (
              <View className="bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2">
                <Text className="text-rose-400 text-xs font-semibold">
                  Please choose a valid date range where From Date is on or before To Date.
                </Text>
              </View>
            )}

            {/* Action Footer */}
            <View className="flex-row gap-2.5 pt-1">
              {initialRange && onClear ? (
                <TouchableOpacity
                  onPress={() => {
                    onClear();
                    onClose();
                  }}
                  className={`px-4 py-3.5 rounded-2xl border items-center justify-center ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'}`}
                >
                  <Text className={`font-bold text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Reset</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={onClose}
                  className={`px-4 py-3.5 rounded-2xl border items-center justify-center ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'}`}
                >
                  <Text className={`font-bold text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Cancel</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                disabled={!parsedRange}
                onPress={() => {
                  if (!parsedRange) return;
                  onApply(buildDateRangePayload(parsedRange.start, parsedRange.end));
                  onClose();
                }}
                className={`flex-1 py-3.5 rounded-2xl flex-row items-center justify-center ${
                  parsedRange ? 'bg-[#5D3FD3] active:bg-purple-700' : 'bg-slate-700 opacity-50'
                }`}
              >
                <Check size={16} color="#FFFFFF" />
                <Text className="text-white font-black text-sm ml-1.5">Apply Filter</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>

      {/* Calendar Picker Modal */}
      <DatePickerModal
        visible={pickingField !== null}
        title={pickingField === 'START' ? 'Select From Date' : 'Select To Date'}
        value={pickingField === 'START' ? startStr : endStr}
        maxDate={new Date()}
        isDark={isDark}
        onCancel={() => setPickingField(null)}
        onSelect={handleDatePicked}
      />
    </Modal>
  );
};
