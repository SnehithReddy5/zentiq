import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react-native';

interface DatePickerModalProps {
  visible: boolean;
  title: string;
  value: string; // DD-MM-YYYY
  maxDate?: Date;
  minDate?: Date;
  isDark: boolean;
  onCancel: () => void;
  onSelect: (formattedDate: string) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const formatDDMMYYYY = (d: Date): string => {
  const dd = d.getDate().toString().padStart(2, '0');
  const mm = (d.getMonth() + 1).toString().padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
};

export const parseDDMMYYYYSafe = (str: string): Date | null => {
  const clean = (str || '').trim();
  const match = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]) - 1;
  const year = Number(match[3]);
  const d = new Date(year, month, day);
  if (isNaN(d.getTime()) || d.getDate() !== day || d.getMonth() !== month || d.getFullYear() !== year) {
    return null;
  }
  return d;
};

const stripTime = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export const DatePickerModal: React.FC<DatePickerModalProps> = ({
  visible,
  title,
  value,
  maxDate,
  minDate,
  isDark,
  onCancel,
  onSelect,
}) => {
  const initialDate = useMemo(() => parseDDMMYYYYSafe(value) || new Date(), [value, visible]);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  useEffect(() => {
    if (visible) {
      const parsed = parseDDMMYYYYSafe(value) || new Date();
      setViewYear(parsed.getFullYear());
      setViewMonth(parsed.getMonth());
    }
  }, [visible, value]);

  if (!visible) return null;

  const selectedMs = stripTime(initialDate);
  const todayMs = stripTime(new Date());
  const maxMs = maxDate ? stripTime(maxDate) : null;
  const minMs = minDate ? stripTime(minDate) : null;

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDayOfMonth; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(viewYear - 1);
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(viewYear + 1);
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const applyQuickOffset = (daysAgo: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    const ms = stripTime(d);
    if (minMs !== null && ms < minMs) return;
    if (maxMs !== null && ms > maxMs) return;
    onSelect(formatDDMMYYYY(d));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View className="flex-1 bg-black/80 items-center justify-center p-4">
        <View className={`w-full max-w-sm rounded-3xl border p-4 shadow-2xl ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          {/* Header */}
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center">
              <View className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-500/30 items-center justify-center mr-2.5">
                <Calendar size={16} color="#A855F7" />
              </View>
              <Text className={`font-black text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>{title}</Text>
            </View>
            <TouchableOpacity onPress={onCancel} className={`p-1.5 rounded-xl ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
              <X size={16} color={isDark ? '#94A3B8' : '#64748B'} />
            </TouchableOpacity>
          </View>

          {/* Month / Year Switcher */}
          <View className={`flex-row items-center justify-between px-2 py-2 rounded-2xl mb-3 ${isDark ? 'bg-slate-950 border border-slate-800' : 'bg-slate-50 border border-slate-200'}`}>
            <TouchableOpacity onPress={goPrevMonth} className={`p-2 rounded-xl ${isDark ? 'bg-slate-800 active:bg-slate-700' : 'bg-white border border-slate-200'}`}>
              <ChevronLeft size={16} color={isDark ? '#E2E8F0' : '#334155'} />
            </TouchableOpacity>
            <Text className={`font-black text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {MONTH_NAMES[viewMonth]} {viewYear}
            </Text>
            <TouchableOpacity onPress={goNextMonth} className={`p-2 rounded-xl ${isDark ? 'bg-slate-800 active:bg-slate-700' : 'bg-white border border-slate-200'}`}>
              <ChevronRight size={16} color={isDark ? '#E2E8F0' : '#334155'} />
            </TouchableOpacity>
          </View>

          {/* Weekday Headers */}
          <View className="flex-row mb-1.5">
            {WEEKDAYS.map((w) => (
              <View key={w} className="flex-1 items-center py-1">
                <Text className={`text-[10px] font-bold uppercase ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{w}</Text>
              </View>
            ))}
          </View>

          {/* Calendar Grid */}
          <View className="flex-row flex-wrap">
            {cells.map((dayNum, idx) => {
              if (dayNum === null) {
                return <View key={`empty-${idx}`} style={{ width: '14.285%' }} className="h-10" />;
              }
              const cellDate = new Date(viewYear, viewMonth, dayNum);
              const cellMs = stripTime(cellDate);
              const isSelected = cellMs === selectedMs;
              const isToday = cellMs === todayMs;
              const isDisabled =
                (maxMs !== null && cellMs > maxMs) ||
                (minMs !== null && cellMs < minMs);

              return (
                <View key={`day-${dayNum}`} style={{ width: '14.285%' }} className="p-0.5 h-10">
                  <TouchableOpacity
                    disabled={isDisabled}
                    onPress={() => onSelect(formatDDMMYYYY(cellDate))}
                    className={`flex-1 rounded-xl items-center justify-center ${
                      isSelected
                        ? 'bg-purple-600'
                        : isToday
                        ? isDark
                          ? 'bg-emerald-500/15 border border-emerald-500/40'
                          : 'bg-emerald-50 border border-emerald-300'
                        : isDark
                        ? 'active:bg-slate-800'
                        : 'active:bg-slate-100'
                    } ${isDisabled ? 'opacity-25' : ''}`}
                  >
                    <Text
                      className={`text-xs font-bold ${
                        isSelected
                          ? 'text-white font-black'
                          : isToday
                          ? 'text-emerald-400'
                          : isDark
                          ? 'text-slate-200'
                          : 'text-slate-800'
                      }`}
                    >
                      {dayNum}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>

          {/* Quick Jump Row */}
          <View className={`flex-row gap-1.5 mt-3 pt-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
            {[
              { label: 'Today', daysAgo: 0 },
              { label: 'Yesterday', daysAgo: 1 },
              { label: '7d Ago', daysAgo: 6 },
              { label: '30d Ago', daysAgo: 29 },
            ].map((q) => (
              <TouchableOpacity
                key={q.label}
                onPress={() => applyQuickOffset(q.daysAgo)}
                className={`flex-1 py-2 rounded-xl items-center border ${isDark ? 'bg-slate-950 border-slate-800 active:bg-slate-800' : 'bg-slate-50 border-slate-200 active:bg-slate-100'}`}
              >
                <Text className={`text-[10px] font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{q.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
};
