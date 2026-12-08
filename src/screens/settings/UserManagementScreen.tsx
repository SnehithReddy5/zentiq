import { toast } from '../../utils/toast';
import { confirmDialog } from '../../utils/confirm';
import React, { useState, useEffect } from 'react';
import { View, Text, FlatList, TouchableOpacity, Modal, ScrollView, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus, Trash2, Pencil, Users, MapPin, X, Check, Building, Eye, EyeOff } from 'lucide-react-native';
import { Header } from '../../components/common/Header';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { useTenantStore } from '../../store/tenant.store';
import { useAuthStore } from '../../store/auth.store';
import { useThemeStore } from '../../store/theme.store';
import { DBServices } from '../../services/firebase/db';
import { UserRole } from '../../types/auth.types';
import { isAdminRole } from '../../utils/rbac';

export const UserManagementScreen = () => {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const { themeMode } = useThemeStore();
  const isDark = themeMode === 'dark';
  const { tenant, locations, activeLocationId } = useTenantStore();
  const { user } = useAuthStore();
  const [users, setUsers] = useState<any[]>([]);
  const [isModalOpen, setModalOpen] = useState(false);

  const isAdminUser = isAdminRole(user?.role);
  const userAssigned = user?.assignedLocationId;
  const isBranchScoped = !!userAssigned && !user?.locationIds?.includes('*');

  // Filter users to branch if admin/manager is branch-scoped
  const visibleUsers = isBranchScoped
    ? users.filter(u => u.assignedLocationId === userAssigned || (u.locationIds && u.locationIds.includes(userAssigned)))
    : users;

  const defaultBranchId = isBranchScoped ? userAssigned : (activeLocationId || locations[0]?.id || '*');

  // Edit vs Add State
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('WAITER');
  const [selectedLocId, setSelectedLocId] = useState<string>(defaultBranchId);

  useEffect(() => {
    const unsub = DBServices.subscribeToUsers((u) => setUsers(u), tenant?.id);
    return () => unsub();
  }, [tenant?.id]);

  const openAddModal = () => {
    setEditingUserId(null);
    setName('');
    setMobile('');
    setPassword('');
    setShowStaffPassword(false);
    setRole('WAITER');
    setSelectedLocId(defaultBranchId);
    setModalOpen(true);
  };

  const openEditModal = (item: any) => {
    if (!isAdminUser && isAdminRole(item.role)) {
      toast.error('Only Restaurant Admin can modify Admin accounts.', 'Permission Denied');
      return;
    }
    setEditingUserId(item.id);
    setName(item.name || '');
    setMobile(item.mobile || item.id || '');
    setPassword(''); // leave blank to keep existing
    setShowStaffPassword(false);
    setRole(item.role || 'WAITER');
    const assignedLoc = item.assignedLocationId || (item.locationIds && item.locationIds[0] ? item.locationIds[0] : (locations[0]?.id || '*'));
    setSelectedLocId(isBranchScoped ? userAssigned : assignedLoc);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const effectiveTenantId = tenant?.id || user?.tenantId;
    if (!effectiveTenantId) {
      toast.error('Active restaurant tenant not found. Please log in again.', 'Missing Tenant');
      return;
    }

    if (!isAdminUser && isAdminRole(role)) {
      toast.error('Managers can create Waiter, Kitchen, Biller, or Store Manager staff only.', 'Permission Denied');
      return;
    }

    if (!name.trim() || !mobile.trim()) {
      toast.warning('Name and mobile/ID are required.', 'Required');
      return;
    }

    if (!editingUserId && !password.trim()) {
      toast.warning('Please enter a password for this new staff member.', 'Password Required');
      return;
    }

    try {
      if (editingUserId) {
        // Edit existing staff
        const updates: any = {
          name: name.trim(),
          mobile: mobile.trim(),
          role,
          locationIds: selectedLocId ? [selectedLocId] : ['*'],
          assignedLocationId: selectedLocId !== '*' ? selectedLocId : null,
        };
        if (password.trim()) {
          updates.password = password.trim();
        }
        const updatedId = await DBServices.updateUser(editingUserId, updates, effectiveTenantId, mobile.trim());
        toast.success(
          updatedId.toLowerCase() !== editingUserId.toLowerCase()
            ? `Username changed to "${updatedId}" and updated successfully!`
            : 'Staff member details updated successfully!'
        );
      } else {
        // Create new staff
        await DBServices.addUser({
          name: name.trim(),
          mobile: mobile.trim(),
          password: password.trim(),
          role,
          tenantId: effectiveTenantId,
          locationIds: selectedLocId ? [selectedLocId] : ['*'],
          assignedLocationId: selectedLocId !== '*' ? selectedLocId : null,
        }, effectiveTenantId);
        toast.success('Staff member created successfully!');
      }

      setModalOpen(false);
    } catch (e: any) {
      toast.error(e.message, 'User Management Error');
    }
  };

  const getRoleBadgeColor = (r: string) => {
    switch (r) {
      case 'CLIENT_ADMIN':
      case 'ADMIN':
      case 'TENANT_SUPER_ADMIN':
        return 'bg-purple-500/20 text-purple-300 border-purple-500/30';
      case 'MANAGER':
        return 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30';
      case 'BILLER':
      case 'CASHIER':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
      case 'KITCHEN':
      case 'KITCHEN_STAFF':
        return 'bg-orange-500/20 text-orange-300 border-orange-500/30';
      default:
        return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
    }
  };

  const getAssignedBranchName = (item: any) => {
    const locId = item.assignedLocationId || (item.locationIds && item.locationIds[0]);
    if (!locId || locId === '*') return 'All Branches (Floating)';
    const found = locations.find(l => l.id === locId);
    return found ? found.name : 'Branch Assigned';
  };

  return (
    <SafeAreaView className={`flex-1 ${isDark ? 'bg-[#090D1A]' : 'bg-[#F8FAFC]'}`}>
      <Header
        title="Staff & User Roles"
        subtitle={
          isBranchScoped
            ? `${visibleUsers.length} staff in ${locations.find(l => l.id === userAssigned)?.name || 'this branch'}`
            : `${users.length} staff accounts • Branch access restricted`
        }
        rightElement={
          <TouchableOpacity
            className="bg-[#5D3FD3] px-2.5 sm:px-3 py-1.5 rounded-xl flex-row items-center shrink-0 shadow-sm"
            onPress={openAddModal}
          >
            <Plus size={15} color="white" />
            <Text className="text-white font-bold text-xs ml-1" numberOfLines={1} ellipsizeMode="tail">
              Add Staff
            </Text>
          </TouchableOpacity>
        }
      />

      <FlatList
        className="flex-1"
        style={{ flex: 1 }}
        removeClippedSubviews={false}
        showsVerticalScrollIndicator={true}
        data={visibleUsers}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom + 36, 52), maxWidth: 1000, alignSelf: "center", width: "100%" }}
        renderItem={({ item }) => (
          <View className={`p-4 rounded-2xl mb-3 flex-row items-center justify-between border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}>
            <View className="flex-1 min-w-0 pr-3">
              <View className="flex-row items-center flex-wrap gap-2 mb-1">
                <Text className={`font-bold text-base ${isDark ? 'text-white' : 'text-slate-900'}`} numberOfLines={1}>
                  {item.name}
                </Text>
                <View className={`px-2 py-0.5 rounded border ${getRoleBadgeColor(item.role)}`}>
                  <Text className="text-[10px] font-bold uppercase">{item.role}</Text>
                </View>
              </View>

              <Text className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`} numberOfLines={1}>
                ID/Phone: {item.mobile || item.id}
              </Text>

              <View className="flex-row items-center mt-1.5">
                <MapPin size={11} color="#8B5CF6" />
                <Text className="text-purple-600 dark:text-purple-300 text-xs font-medium ml-1" numberOfLines={1}>
                  {getAssignedBranchName(item)}
                </Text>
              </View>
            </View>

            {(isAdminUser || !isAdminRole(item.role)) && (
              <View className="flex-row items-center flex-shrink-0">
                {/* Edit Button */}
                <TouchableOpacity
                  onPress={() => openEditModal(item)}
                  activeOpacity={0.7}
                  className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 mr-2 items-center justify-center"
                >
                  <Pencil size={15} color="#818CF8" />
                </TouchableOpacity>

                {/* Delete Button */}
                <TouchableOpacity
                  onPress={() => {
                    confirmDialog({
                      title: 'Delete Staff',
                      message: `Delete "${item.name}"?`,
                      confirmText: 'Delete',
                      destructive: true,
                      onConfirm: () => DBServices.deleteUserAccount(item.id, tenant?.id),
                    });
                  }}
                  activeOpacity={0.7}
                  className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 items-center justify-center"
                >
                  <Trash2 size={15} color="#F43F5E" />
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
        ListEmptyComponent={
          <View className="py-16 items-center">
            <Users size={36} color="#94A3B8" />
            <Text className={`text-xs mt-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>No staff members created yet.</Text>
          </View>
        }
      />

      {/* Add / Edit Staff Modal */}
      {isModalOpen && (
        <Modal visible={true} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
          <View
            className="flex-1 justify-end sm:justify-center items-center bg-black/80"
            style={{ padding: isMobile ? 0 : 16 }}
          >
            <View
              className={`w-full max-w-md shadow-2xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                }`}
              style={{
                height: isMobile ? '92%' : undefined,
                maxHeight: isMobile ? '92%' : '90%',
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
                borderBottomLeftRadius: isMobile ? 0 : 28,
                borderBottomRightRadius: isMobile ? 0 : 28,
                padding: isMobile ? 16 : 20,
                paddingBottom: isMobile ? Math.max(insets.bottom + 8, 20) : 20,
              }}
            >
              <View className={`flex-row justify-between items-center mb-4 border-b pb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'
                }`}>
                <View>
                  <Text className={`font-black text-lg ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {editingUserId ? 'Edit Staff Member' : 'Add New Staff Member'}
                  </Text>
                  <Text className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {editingUserId ? 'Update staff info and assigned branch' : 'Setup login credentials and branch permissions'}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setModalOpen(false)}>
                  <X size={20} color={isDark ? '#94A3B8' : '#64748B'} />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                <Input
                  label="Staff Full Name *"
                  placeholder="e.g. Ramesh Kumar"
                  value={name}
                  onChangeText={setName}
                />

                <Input
                  label="Login ID / Mobile Number *"
                  placeholder="e.g. 9876543210 or waiter1"
                  value={mobile}
                  onChangeText={setMobile}
                />

                <Input
                  label={editingUserId ? "Password (Leave blank to keep current)" : "Password *"}
                  placeholder={editingUserId ? "Enter new password or leave blank" : "Enter login password"}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showStaffPassword}
                  rightIcon={
                    <TouchableOpacity onPress={() => setShowStaffPassword(!showStaffPassword)}>
                      {showStaffPassword ? <Eye size={18} color="#64748B" /> : <EyeOff size={18} color="#64748B" />}
                    </TouchableOpacity>
                  }
                />

                {/* Role Picker */}
                <View className="mb-4">
                  <Text className={`font-bold text-xs mb-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Select Staff Role *</Text>
                  <View className="space-y-2">
                    {[
                      { r: 'WAITER', title: 'Waiter / Captain', desc: 'Order entry & KOT printing only' },
                      { r: 'KITCHEN', title: 'Kitchen Staff', desc: 'Can only view menu & mark items In-Stock / Out-of-Stock' },
                      { r: 'BILLER', title: 'Biller / Cashier', desc: 'Orders, KOT, checkout & bill settlement' },
                      { r: 'MANAGER', title: 'Store Manager', desc: 'Orders, billing, tables, staff, printer config & inventory' },
                      ...(isAdminUser ? [{ r: 'CLIENT_ADMIN', title: 'Restaurant Admin / Owner', desc: 'Full restaurant control, staff management & branch access' }] : []),
                    ].map(opt => (
                      <TouchableOpacity
                        key={opt.r}
                        onPress={() => {
                          setRole(opt.r as UserRole);
                          if (opt.r === 'CLIENT_ADMIN') {
                            setSelectedLocId('*');
                          } else if (selectedLocId === '*' && locations.length > 0) {
                            setSelectedLocId(locations[0].id);
                          }
                        }}
                        className={`p-3 rounded-xl border flex-row items-center justify-between ${role === opt.r
                            ? 'bg-indigo-600/20 border-indigo-500'
                            : isDark
                              ? 'bg-slate-800/60 border-slate-700'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                      >
                        <View>
                          <Text className={`font-bold text-xs ${role === opt.r
                              ? 'text-indigo-600 dark:text-indigo-300'
                              : isDark
                                ? 'text-white'
                                : 'text-slate-900'
                            }`}>
                            {opt.title}
                          </Text>
                          <Text className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{opt.desc}</Text>
                        </View>
                        {role === opt.r && (
                          <View className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Branch Assignment Section (Staff is locked to this branch) */}
                <View className="mb-5">
                  <Text className={`font-bold text-xs mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Assign Operating Branch *
                  </Text>
                  <Text className={`text-[11px] mb-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {role === 'CLIENT_ADMIN'
                      ? 'Client Admins can access all branches or choose a primary branch.'
                      : 'Staff member is strictly locked to this branch and cannot switch.'}
                  </Text>

                  <View className="space-y-2">
                    {role === 'CLIENT_ADMIN' && (
                      <TouchableOpacity
                        onPress={() => setSelectedLocId('*')}
                        className={`p-3 rounded-xl border flex-row items-center justify-between ${selectedLocId === '*'
                            ? 'bg-purple-600/20 border-purple-500'
                            : isDark
                              ? 'bg-slate-800/60 border-slate-700'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                      >
                        <View className="flex-row items-center">
                          <Building size={16} color={selectedLocId === '*' ? '#8B5CF6' : isDark ? '#94A3B8' : '#64748B'} />
                          <View className="ml-2">
                            <Text className={`font-bold text-xs ${selectedLocId === '*'
                                ? 'text-purple-600 dark:text-purple-300'
                                : isDark
                                  ? 'text-white'
                                  : 'text-slate-900'
                              }`}>
                              All Branches (Unrestricted Access)
                            </Text>
                            <Text className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                              Can switch between any active restaurant location
                            </Text>
                          </View>
                        </View>
                        {selectedLocId === '*' && <Check size={16} color="#8B5CF6" />}
                      </TouchableOpacity>
                    )}

                    {locations.length === 0 ? (
                      <Text className="text-slate-500 text-xs py-2">No branches configured yet.</Text>
                    ) : (
                      locations.map(loc => {
                        const isSelected = selectedLocId === loc.id;
                        return (
                          <TouchableOpacity
                            key={loc.id}
                            onPress={() => setSelectedLocId(loc.id)}
                            className={`p-3 rounded-xl border flex-row items-center justify-between ${isSelected
                                ? 'bg-indigo-600/20 border-indigo-500'
                                : isDark
                                  ? 'bg-slate-800/60 border-slate-700'
                                  : 'bg-slate-50 border-slate-200'
                              }`}
                          >
                            <View className="flex-row items-center flex-1 mr-2">
                              <MapPin size={16} color={isSelected ? '#6366F1' : isDark ? '#94A3B8' : '#64748B'} />
                              <View className="ml-2 flex-1">
                                <Text className={`font-bold text-xs ${isSelected
                                    ? 'text-indigo-600 dark:text-indigo-300'
                                    : isDark
                                      ? 'text-white'
                                      : 'text-slate-900'
                                  }`} numberOfLines={1}>
                                  {loc.name}
                                </Text>
                                <Text className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`} numberOfLines={1}>
                                  {loc.address || 'Operating Branch'}
                                </Text>
                              </View>
                            </View>
                            {isSelected && <Check size={16} color="#6366F1" />}
                          </TouchableOpacity>
                        );
                      })
                    )}
                  </View>
                </View>

                <View className="flex-row gap-2 mt-2 mb-4">
                  <Button
                    title="Cancel"
                    variant="secondary"
                    onPress={() => setModalOpen(false)}
                    className="flex-1"
                  />
                  <Button
                    title={editingUserId ? "Update Staff" : "Create Staff"}
                    onPress={handleSave}
                    className="flex-1"
                  />
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
};
