import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { AlertTriangle, X } from 'lucide-react-native';

interface ReasonPromptModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  placeholder?: string;
  presets?: string[];
  isDark: boolean;
  isSubmitting?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export const ReasonPromptModal: React.FC<ReasonPromptModalProps> = ({
  visible,
  title,
  subtitle,
  confirmLabel = 'Confirm',
  placeholder = 'Enter mandatory reason...',
  presets = [],
  isDark,
  isSubmitting = false,
  onCancel,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (visible) {
      setReason('');
    }
  }, [visible]);

  if (!visible) return null;

  const cleanReason = reason.trim();
  const canSubmit = cleanReason.length > 0 && !isSubmitting;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!isSubmitting) onCancel(); }}>
      <View className="flex-1 bg-black/80 items-center justify-center p-4">
        <View className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <View className="flex-row items-start justify-between mb-3">
            <View className="flex-row items-center flex-1 mr-2">
              <View className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/30 items-center justify-center mr-3 shrink-0">
                <AlertTriangle size={18} color="#F43F5E" />
              </View>
              <View className="flex-1">
                <Text className={`font-black text-base ${isDark ? 'text-white' : 'text-slate-900'}`}>{title}</Text>
                {subtitle ? (
                  <Text className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{subtitle}</Text>
                ) : null}
              </View>
            </View>
            <TouchableOpacity
              onPress={() => { if (!isSubmitting) onCancel(); }}
              className={`p-1.5 rounded-xl ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}
            >
              <X size={16} color={isDark ? '#94A3B8' : '#64748B'} />
            </TouchableOpacity>
          </View>

          {presets.length > 0 && (
            <View className="flex-row flex-wrap gap-1.5 mb-3">
              {presets.map((p) => {
                const selected = cleanReason === p;
                return (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setReason(p)}
                    className={`px-2.5 py-1 rounded-xl border ${
                      selected
                        ? 'bg-rose-500/20 border-rose-500'
                        : isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <Text className={`text-[11px] font-bold ${selected ? 'text-rose-400' : isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {p}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          <Text className={`text-[11px] font-bold uppercase mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
            Reason (Mandatory) *
          </Text>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder={placeholder}
            placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            className={`border rounded-2xl p-3 text-xs font-medium min-h-[76px] mb-4 ${
              isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
            }`}
          />

          <View className="flex-row gap-2.5">
            <TouchableOpacity
              onPress={onCancel}
              disabled={isSubmitting}
              className={`flex-1 py-3 rounded-2xl items-center justify-center ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}
            >
              <Text className={`font-bold text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Back</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => { if (canSubmit) onConfirm(cleanReason); }}
              disabled={!canSubmit}
              className={`flex-1 py-3 rounded-2xl items-center justify-center ${
                canSubmit ? 'bg-rose-600 active:bg-rose-700' : 'bg-rose-600/40'
              }`}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="white" />
              ) : (
                <Text className="text-white font-black text-xs">{confirmLabel}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};
