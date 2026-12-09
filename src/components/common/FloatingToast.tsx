import React from 'react';
import { View, Text, TouchableOpacity, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToastStore } from '../../store/toast.store';
import { AlertTriangle, CheckCircle, AlertCircle, Info, X } from 'lucide-react-native';

export const FloatingToast = () => {
  const insets = useSafeAreaInsets();
  const { currentToast, hideToast } = useToastStore();

  if (!currentToast) return null;

  const { type, title, message, actionLabel, onAction, id } = currentToast;

  const getTheme = () => {
    switch (type) {
      case 'error':
        return {
          bg: 'bg-slate-900/95 border-rose-500/50 shadow-rose-950/50',
          titleColor: 'text-rose-400',
          textColor: 'text-slate-200',
          icon: <AlertTriangle size={17} color="#F43F5E" />,
        };
      case 'success':
        return {
          bg: 'bg-slate-900/95 border-emerald-500/50 shadow-emerald-950/50',
          titleColor: 'text-emerald-400',
          textColor: 'text-slate-200',
          icon: <CheckCircle size={17} color="#10B981" />,
        };
      case 'warning':
        return {
          bg: 'bg-slate-900/95 border-amber-500/50 shadow-amber-950/50',
          titleColor: 'text-amber-400',
          textColor: 'text-slate-200',
          icon: <AlertCircle size={17} color="#F59E0B" />,
        };
      case 'info':
      default:
        return {
          bg: 'bg-slate-900/95 border-indigo-500/50 shadow-indigo-950/50',
          titleColor: 'text-indigo-400',
          textColor: 'text-slate-200',
          icon: <Info size={17} color="#818CF8" />,
        };
    }
  };

  const theme = getTheme();

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: (Platform.OS === 'web' ? 'fixed' : 'absolute') as any,
        top: Math.max(insets.top + 10, 14),
        left: 12,
        right: 12,
        alignItems: 'center',
        zIndex: 999999,
        elevation: 30,
        pointerEvents: 'box-none' as any,
      }}
    >
      <View
        pointerEvents="auto"
        className={`${theme.bg} border px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-2xl shadow-2xl flex-row items-center`}
        style={{
          maxWidth: 460,
          width: '100%',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.45,
          shadowRadius: 16,
          pointerEvents: 'auto' as any,
        }}
      >
        <View className="mr-2.5 shrink-0">{theme.icon}</View>

        <View className="flex-1 mr-2 min-w-0">
          {Boolean(title) && (
            <Text className={`${theme.titleColor} font-black text-xs sm:text-sm`} numberOfLines={1}>
              {title}
            </Text>
          )}
          <Text className={`${theme.textColor} text-xs font-medium leading-snug`} numberOfLines={3}>
            {message}
          </Text>

          {Boolean(actionLabel && onAction) && (
            <TouchableOpacity
              onPress={() => {
                onAction?.();
                hideToast(id);
              }}
              className="mt-2 self-start px-3 py-1 bg-white/15 border border-white/25 rounded-lg active:bg-white/25"
            >
              <Text className="text-white font-bold text-xs">{actionLabel}</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          onPress={() => hideToast(id)}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel="Close notification"
          className="p-1.5 rounded-full bg-white/10 active:bg-white/25 shrink-0"
        >
          <X size={14} color="#CBD5E1" />
        </TouchableOpacity>
      </View>
    </View>
  );
};
