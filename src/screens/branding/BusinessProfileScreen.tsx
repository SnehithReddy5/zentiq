import { toast } from '../../utils/toast';
import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, Switch, TouchableOpacity, TextInput, ActivityIndicator } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Save,
  Utensils,
  ShoppingBag,
  LayoutGrid,
  Building,
  CreditCard,
  Banknote,
  Smartphone,
  Split,
  Plus,
  Trash2,
  AlertCircle,
  Calculator,
  CheckCircle2,
  Lock,
  KeyRound,
  ShieldCheck,
  MessageSquare,
  Send,
  Sparkles,
  MapPin
} from 'lucide-react-native';
import { Header } from '../../components/common/Header';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { useTenantStore } from '../../store/tenant.store';
import { useAuthStore } from '../../store/auth.store';
import { useOrderStore } from '../../store/order.store';
import { useThemeStore } from '../../store/theme.store';
import { DBServices } from '../../services/firebase/db';
import { WhatsAppReportService } from '../../services/whatsapp/whatsappReport.service';
import { OrderSummaryExcelService } from '../../services/excel/orderSummaryExcel.service';
import { TenantFeatures } from '../../types/tenant.types';

export const BusinessProfileScreen = () => {
  const insets = useSafeAreaInsets();
  const { tenant, branding, tenantFeatures, features, locations, activeLocationId, setActiveLocationId, setTenant, setBranding, setFeatures } = useTenantStore();
  const { user, setUser } = useAuthStore();
  const { themeMode } = useThemeStore();
  const isDark = themeMode === 'dark';
  const isClientAdmin = user?.role === 'ADMIN' || user?.role === 'TENANT_SUPER_ADMIN' || user?.role === 'CLIENT_ADMIN';

  const userAssigned = user?.assignedLocationId;
  const hasMultiBranchAccess = (user?.role === 'ADMIN' || user?.role === 'CLIENT_ADMIN' || user?.role === 'TENANT_SUPER_ADMIN' || user?.role === 'PLATFORM_ADMIN') && (!userAssigned || (user?.locationIds && user.locationIds.includes('*')));

  // Selected branch for configuration (defaults to user's assigned branch or active branch)
  const [selectedLocId, setSelectedLocId] = useState<string>(
    userAssigned || activeLocationId || locations[0]?.id || 'ALL'
  );

  useEffect(() => {
    if (activeLocationId && !userAssigned && selectedLocId === 'ALL' && locations.some(l => l.id === activeLocationId)) {
      setSelectedLocId(activeLocationId);
    }
  }, [activeLocationId]);

  // Admin login credentials
  const initialAdminUsername = tenant?.adminUsername || (isClientAdmin ? user?.id : '') || '';
  const [adminUsername, setAdminUsername] = useState(initialAdminUsername);
  const [adminPassword, setAdminPassword] = useState('');

  useEffect(() => {
    if (tenant?.adminUsername) {
      setAdminUsername(tenant.adminUsername);
    }
  }, [tenant?.adminUsername]);

  // Branding states
  const [businessName, setBusinessName] = useState(branding?.businessName || '');
  const [displayName, setDisplayName] = useState(branding?.displayName || '');
  const [phone, setPhone] = useState(branding?.phone || '');
  const [email, setEmail] = useState(branding?.email || '');
  const [address, setAddress] = useState(branding?.address || '');
  const [gstin, setGstin] = useState(branding?.gstin || '');
  const [fssaiNumber, setFssaiNumber] = useState(branding?.fssaiNumber || '');
  const [receiptHeader, setReceiptHeader] = useState(branding?.receiptHeader || '');
  const [receiptFooter, setReceiptFooter] = useState(branding?.receiptFooter || '');

  // GST Tax Configuration
  const [gstEnabled, setGstEnabled] = useState(
    branding?.gstEnabled !== undefined ? branding.gstEnabled : (features.gstEnabled !== undefined ? features.gstEnabled : true)
  );
  const [gstType, setGstType] = useState<'INCLUSIVE' | 'EXCLUSIVE'>(
    branding?.gstType || features.gstType || 'INCLUSIVE'
  );
  const [cgstRate, setCgstRate] = useState(
    (branding?.cgstRate !== undefined ? branding.cgstRate : (features.cgstRate !== undefined ? features.cgstRate : 2.5)).toString()
  );
  const [sgstRate, setSgstRate] = useState(
    (branding?.sgstRate !== undefined ? branding.sgstRate : (features.sgstRate !== undefined ? features.sgstRate : 2.5)).toString()
  );

  // Operational Entitlements
  const [dineInTablesEnabled, setDineInTablesEnabled] = useState(
    features.tablesEnabled !== undefined ? features.tablesEnabled : true
  );
  const [pickupEnabled, setPickupEnabled] = useState(
    features.pickupEnabled !== undefined ? features.pickupEnabled : true
  );
  const [autoMenuImagesEnabled, setAutoMenuImagesEnabled] = useState(
    features.autoMenuImagesEnabled !== undefined ? features.autoMenuImagesEnabled : false
  );

  // Payment Methods Configuration
  const [paymentsEnabled, setPaymentsEnabled] = useState(
    features.paymentsEnabled !== undefined ? features.paymentsEnabled : true
  );
  const [cashEnabled, setCashEnabled] = useState(
    features.cashEnabled !== undefined ? features.cashEnabled : true
  );
  const [upiEnabled, setUpiEnabled] = useState(
    features.upiEnabled !== undefined ? features.upiEnabled : true
  );
  const [cardEnabled, setCardEnabled] = useState(
    features.cardEnabled !== undefined ? features.cardEnabled : true
  );
  const [customMethods, setCustomMethods] = useState<string[]>(
    features.customPaymentMethods || []
  );
  const [newCustomMethodName, setNewCustomMethodName] = useState('');

  // Split payments switch
  const [splitPaymentsEnabled, setSplitPaymentsEnabled] = useState(
    features.splitPaymentsEnabled !== undefined ? features.splitPaymentsEnabled : true
  );

  // WhatsApp Automated Reports Settings
  const [whatsappReportsEnabled, setWhatsappReportsEnabled] = useState(
    branding?.whatsappReportsEnabled !== undefined
      ? branding.whatsappReportsEnabled
      : (features.whatsappReportsEnabled !== undefined ? features.whatsappReportsEnabled : false)
  );
  const [whatsappReportsPhone, setWhatsappReportsPhone] = useState(
    branding?.whatsappReportsPhone || features.whatsappReportsPhone || branding?.phone || ''
  );
  const [whatsappReportFrequency, setWhatsappReportFrequency] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>(
    branding?.whatsappReportFrequency || features.whatsappReportFrequency || 'DAILY'
  );
  const [isSendingWhatsAppTest, setIsSendingWhatsAppTest] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [isSimulatingAggregator, setIsSimulatingAggregator] = useState(false);

  // Active payment methods count
  const activeMethodsCount = (paymentsEnabled ? (
    (cashEnabled ? 1 : 0) +
    (upiEnabled ? 1 : 0) +
    (cardEnabled ? 1 : 0) +
    customMethods.length
  ) : 0);

  const canEnableSplit = paymentsEnabled && activeMethodsCount >= 2;

  // Branch-specific settings loader
  const populateForBranch = (locId: string) => {
    let effective: TenantFeatures;
    if (locId && locId !== 'ALL') {
      const loc = locations.find(l => l.id === locId);
      effective = loc?.features ? { ...(tenantFeatures || features), ...loc.features } : (locId === activeLocationId ? features : (tenantFeatures || features));
    } else {
      effective = tenantFeatures || features;
    }

    setDineInTablesEnabled(effective.tablesEnabled !== undefined ? effective.tablesEnabled : true);
    setPickupEnabled(effective.pickupEnabled !== undefined ? effective.pickupEnabled : true);
    setAutoMenuImagesEnabled(effective.autoMenuImagesEnabled !== undefined ? effective.autoMenuImagesEnabled : false);
    setPaymentsEnabled(effective.paymentsEnabled !== undefined ? effective.paymentsEnabled : true);
    setCashEnabled(effective.cashEnabled !== undefined ? effective.cashEnabled : true);
    setUpiEnabled(effective.upiEnabled !== undefined ? effective.upiEnabled : true);
    setCardEnabled(effective.cardEnabled !== undefined ? effective.cardEnabled : true);
    setCustomMethods(effective.customPaymentMethods || []);
    setSplitPaymentsEnabled(effective.splitPaymentsEnabled !== undefined ? effective.splitPaymentsEnabled : true);
  };

  useEffect(() => {
    populateForBranch(selectedLocId);
  }, [selectedLocId]);

  // Preset GST rate applicator
  const applyGstPreset = (totalPercent: number) => {
    const half = (totalPercent / 2).toFixed(totalPercent % 2 === 0 ? 0 : 1);
    setCgstRate(half);
    setSgstRate(half);
  };

  const handleAddCustomMethod = () => {
    const clean = newCustomMethodName.trim();
    if (!clean) return;
    if (customMethods.map(m => m.toLowerCase()).includes(clean.toLowerCase())) {
      toast.warning('This payment method already exists.', 'Duplicate');
      return;
    }
    setCustomMethods([...customMethods, clean]);
    setNewCustomMethodName('');
  };

  const handleRemoveCustomMethod = (methodName: string) => {
    setCustomMethods(customMethods.filter(m => m !== methodName));
  };

  const handleSendWhatsAppReportTest = async () => {
    setIsSendingWhatsAppTest(true);
    try {
      const orders = useOrderStore.getState().orders;
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

      const todayOrders = orders.filter(o => {
        const d = OrderSummaryExcelService.parseOrderDate(o.createdAt);
        return d >= todayStart && d <= todayEnd;
      });

      const todayStr = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()}`;

      const res = await WhatsAppReportService.shareReport({
        orders: todayOrders,
        tenantName: displayName || businessName || 'Our Restaurant',
        locationName: 'Main Branch',
        periodLabel: `Today (${todayStr})`,
        phoneNumber: whatsappReportsPhone.trim() || phone.trim(),
        frequency: whatsappReportFrequency,
      });

      if (res) {
        toast.success('WhatsApp opened with formatted sales summary!', 'Report Dispatched');
      }
    } catch (err: any) {
      toast.error(err.message, 'WhatsApp Error');
    } finally {
      setIsSendingWhatsAppTest(false);
    }
  };

  const handleSave = async () => {
    if (!tenant?.id) return;
    setIsSaving(true);
    try {
      // 1. Update branding profile
      const cleanGstin = gstin.trim().toUpperCase();
      const cleanFssai = fssaiNumber.trim();
      const brandingPayload = {
        businessName,
        displayName: displayName || businessName,
        phone,
        email: email.trim().toLowerCase(),
        aggregatorEmail: email.trim().toLowerCase(),
        address,
        gstin: cleanGstin,
        fssaiNumber: cleanFssai,
        receiptHeader: receiptHeader || businessName,
        receiptFooter: receiptFooter || 'Thank You & Visit Again!!',
        gstEnabled,
        gstType,
        cgstRate: parseFloat(cgstRate) || 0,
        sgstRate: parseFloat(sgstRate) || 0,
        whatsappReportsEnabled,
        whatsappReportsPhone: whatsappReportsPhone.trim(),
        whatsappReportFrequency,
      };
      await DBServices.updateTenantBranding(tenant.id, brandingPayload);
      setBranding(brandingPayload);

      // Automatically sync GSTIN & FSSAI License to Central Kitchen Profile
      try {
        await DBServices.updateCKProfile(tenant.id, {
          businessName: displayName || businessName,
          gstin: cleanGstin,
          fssaiNumber: cleanFssai,
        });
      } catch (_) { }

      // 2. Update operational features & payment methods
      const featuresPayload = {
        tablesEnabled: dineInTablesEnabled,
        dineInEnabled: dineInTablesEnabled,
        pickupEnabled: pickupEnabled,
        paymentsEnabled: paymentsEnabled,
        cashEnabled: cashEnabled,
        upiEnabled: upiEnabled,
        cardEnabled: cardEnabled,
        customPaymentMethods: customMethods,
        splitPaymentsEnabled: canEnableSplit ? splitPaymentsEnabled : false,
        autoMenuImagesEnabled,
        gstEnabled,
        gstType,
        cgstRate: parseFloat(cgstRate) || 0,
        sgstRate: parseFloat(sgstRate) || 0,
        whatsappReportsEnabled,
        whatsappReportsPhone: whatsappReportsPhone.trim(),
        whatsappReportFrequency,
      };

      const isSpecificBranch = selectedLocId && selectedLocId !== 'ALL';
      if (isSpecificBranch) {
        // Save to branch-specific location config
        await DBServices.updateLocationFeatures(tenant.id, selectedLocId, featuresPayload);
        // Sync tenant-wide WhatsApp report settings so features/config never stays stale when a branch is active
        await DBServices.updateTenantFeatures(tenant.id, {
          whatsappReportsEnabled,
          whatsappReportsPhone: whatsappReportsPhone.trim(),
          whatsappReportFrequency,
        });
        // If this is currently active location, update store's effective features
        if (selectedLocId === activeLocationId) {
          setFeatures(featuresPayload);
        } else {
          // Update the location in store's locations array
          const updatedLocs = locations.map(l =>
            l.id === selectedLocId
              ? { ...l, features: { ...(l.features || {}), ...featuresPayload } }
              : l
          );
          useTenantStore.getState().setLocations(updatedLocs);
        }
      } else {
        // Save tenant global defaults
        await DBServices.updateTenantFeatures(tenant.id, featuresPayload);
        setFeatures(featuresPayload);
      }

      // 3. Update Client Admin credentials if changed
      let credMessage = '';
      if (isClientAdmin && adminUsername.trim()) {
        const targetUsername = adminUsername.trim();
        const oldUsername = tenant?.adminUsername || user?.id || '';
        if ((oldUsername && targetUsername.toLowerCase() !== oldUsername.toLowerCase()) || adminPassword.trim()) {
          const updatedId = await DBServices.updateUser(
            oldUsername || targetUsername,
            {
              name: `${displayName || businessName} Admin`,
              role: user?.role || 'ADMIN',
              mobile: targetUsername,
              ...(adminPassword.trim() ? { password: adminPassword.trim() } : {}),
            },
            tenant.id,
            targetUsername
          );
          if (user) {
            setUser({ ...user, id: updatedId });
          }
          if (tenant) {
            setTenant({
              ...tenant,
              adminUsername: updatedId,
              ...(adminPassword.trim() ? { adminPassword: adminPassword.trim() } : {}),
            } as any);
          }
          credMessage = targetUsername.toLowerCase() !== oldUsername.toLowerCase()
            ? ` Admin username changed to "${updatedId}".`
            : ' Admin password updated.';
          setAdminPassword('');
        }
      }

      const branchName = locations.find(l => l.id === selectedLocId)?.name;
      const targetScopeDesc = isSpecificBranch
        ? `Settings saved for ${branchName}! Tables, pickup, and tenders are isolated to this branch.`
        : 'Company default settings updated successfully!';
      toast.success(`${targetScopeDesc}${credMessage}`, 'Settings Saved');
    } catch (e: any) {
      toast.error(e.message, 'Save Error');
    } finally {
      setIsSaving(false);
    }
  };

  const currentTotalGst = (parseFloat(cgstRate) || 0) + (parseFloat(sgstRate) || 0);

  return (
    <SafeAreaView className={`flex-1 ${isDark ? 'bg-[#090D1A]' : 'bg-[#F8FAFC]'}`}>
      <Header
        title="Store & Payment Settings"
        subtitle="Configure ordering modes, payment methods & receipt branding"
        rightElement={
          <TouchableOpacity
            onPress={handleSave}
            disabled={isSaving}
            className="bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 px-2.5 sm:px-3.5 py-1.5 rounded-xl flex-row items-center shadow-md shadow-emerald-900/40 shrink-0"
          >
            {isSaving ? (
              <ActivityIndicator size="small" color="white" />
            ) : (
              <View className="flex-row items-center">
                <Save size={14} color="white" />
                <Text className="text-white font-bold text-xs ml-1.5" numberOfLines={1} ellipsizeMode="tail">
                  Save Settings
                </Text>
              </View>
            )}
          </TouchableOpacity>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          padding: 16,
          paddingBottom: Math.max(insets.bottom + 80, 110),
          maxWidth: 760,
          alignSelf: 'center',
          width: '100%'
        }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Branch Context & Isolation Switcher */}
        {locations.length > 0 && (
          <View
            className={`border rounded-3xl p-5 mb-5 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <View className="flex-row items-center justify-between mb-2">
              <View className="flex-row items-center">
                <MapPin size={18} color="#5D3FD3" />
                <Text className={`font-black text-base ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Store Settings Scope
                </Text>
              </View>
              <View className="bg-[#5D3FD3]/10 px-3 py-1 rounded-full border border-[#5D3FD3]/30">
                <Text className="text-[#5D3FD3] font-bold text-xs">
                  {selectedLocId === 'ALL'
                    ? 'All Branches (Company Defaults)'
                    : locations.find((l) => l.id === selectedLocId)?.name || 'Branch'}
                </Text>
              </View>
            </View>

            <Text className={`text-xs mb-3.5 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {selectedLocId === 'ALL'
                ? 'Configuring company-wide fallback defaults. Selecting a specific branch below isolates Dine-In tables, pickup, and payment tenders.'
                : `Configuring operational settings strictly for "${locations.find((l) => l.id === selectedLocId)?.name}". Toggling tables, pickup, or payment methods here will NOT affect other branches.`}
            </Text>

            {/* Branch Pills: multi-branch super admin can switch between branches; branch-assigned staff sees locked badge */}
            {hasMultiBranchAccess && locations.length > 0 ? (
              <View className="flex-row flex-wrap gap-2">
                <TouchableOpacity
                  onPress={() => setSelectedLocId('ALL')}
                  className={`px-3.5 py-2 rounded-xl border flex-row items-center ${
                    selectedLocId === 'ALL'
                      ? 'bg-[#5D3FD3] border-[#5D3FD3]'
                      : isDark
                      ? 'bg-slate-950 border-slate-800'
                      : 'bg-slate-100 border-slate-200'
                  }`}
                >
                  <Building size={13} color={selectedLocId === 'ALL' ? 'white' : '#94A3B8'} />
                  <Text
                    className={`text-xs font-bold ml-1.5 ${
                      selectedLocId === 'ALL' ? 'text-white' : isDark ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    Company Defaults
                  </Text>
                </TouchableOpacity>

                {locations.map((loc) => {
                  const isSelected = loc.id === selectedLocId;
                  return (
                    <TouchableOpacity
                      key={loc.id}
                      onPress={() => setSelectedLocId(loc.id)}
                      className={`px-3.5 py-2 rounded-xl border flex-row items-center ${
                        isSelected
                          ? 'bg-[#5D3FD3] border-[#5D3FD3]'
                          : isDark
                          ? 'bg-slate-950 border-slate-800'
                          : 'bg-slate-100 border-slate-200'
                      }`}
                    >
                      <MapPin size={13} color={isSelected ? 'white' : '#94A3B8'} />
                      <Text
                        className={`text-xs font-bold ml-1.5 ${
                          isSelected ? 'text-white' : isDark ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        {loc.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <View className="flex-row items-center bg-purple-500/10 px-3.5 py-2 rounded-xl border border-purple-500/20">
                <ShieldCheck size={14} color="#A855F7" />
                <Text className="text-purple-300 text-xs font-bold ml-2">
                  Scoped to Branch: {locations.find((l) => l.id === selectedLocId)?.name || 'Assigned Branch'}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* 1. PAYMENT METHODS CARD */}
        <View
          className={`border rounded-3xl p-5 mb-5 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <View className="flex-row items-center mb-1">
            <CreditCard size={18} color="#10B981" />
            <Text className={`font-black text-base ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Payment Methods
            </Text>
          </View>
          <Text className={`text-xs mb-4 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            Choose which payment tenders are collected at checkout.
          </Text>

          {/* Master Toggle: Enable Payment Processing */}
          <View className="flex-row items-center justify-between p-3.5 bg-slate-950/90 border border-slate-800 rounded-2xl mb-4">
            <View className="flex-1 mr-3">
              <Text className="text-white font-bold text-sm">Accept Payments at Checkout</Text>
              <Text className="text-slate-400 text-xs mt-0.5">
                {paymentsEnabled
                  ? 'Cashiers collect Cash, UPI, or Card upon settlement.'
                  : 'Pure KOT Mode: Checkout only shows "Print KOT & Dispatch".'}
              </Text>
            </View>
            <Switch
              value={paymentsEnabled}
              onValueChange={setPaymentsEnabled}
              trackColor={{ false: '#334155', true: '#10B981' }}
              thumbColor={paymentsEnabled ? '#FFFFFF' : '#94A3B8'}
            />
          </View>

          {/* Conditional Payment Methods List */}
          {paymentsEnabled && (
            <View className="space-y-2.5 mb-2">
              <Text className="text-slate-400 font-bold text-[11px] uppercase tracking-wider mb-1">
                Accepted Tenders:
              </Text>

              {/* Cash Toggle */}
              <View className="flex-row items-center justify-between p-3 bg-slate-950/60 border border-slate-850 rounded-xl">
                <View className="flex-row items-center flex-1 mr-2">
                  <Banknote size={16} color="#A78BFA" />
                  <View className="ml-2.5">
                    <Text className="text-white font-bold text-xs">Cash</Text>
                    <Text className="text-slate-400 text-[10px]">Currency with change calculator</Text>
                  </View>
                </View>
                <Switch
                  value={cashEnabled}
                  onValueChange={setCashEnabled}
                  trackColor={{ false: '#334155', true: '#5D3FD3' }}
                  thumbColor={cashEnabled ? '#FFFFFF' : '#94A3B8'}
                />
              </View>

              {/* UPI Toggle */}
              <View className="flex-row items-center justify-between p-3 bg-slate-950/60 border border-slate-850 rounded-xl">
                <View className="flex-row items-center flex-1 mr-2">
                  <Smartphone size={16} color="#34D399" />
                  <View className="ml-2.5">
                    <Text className="text-white font-bold text-xs">UPI / QR Code</Text>
                    <Text className="text-slate-400 text-[10px]">GPay, PhonePe, Paytm, BHIM</Text>
                  </View>
                </View>
                <Switch
                  value={upiEnabled}
                  onValueChange={setUpiEnabled}
                  trackColor={{ false: '#334155', true: '#5D3FD3' }}
                  thumbColor={upiEnabled ? '#FFFFFF' : '#94A3B8'}
                />
              </View>

              {/* Card Toggle */}
              <View className="flex-row items-center justify-between p-3 bg-slate-950/60 border border-slate-850 rounded-xl">
                <View className="flex-row items-center flex-1 mr-2">
                  <CreditCard size={16} color="#60A5FA" />
                  <View className="ml-2.5">
                    <Text className="text-white font-bold text-xs">Credit / Debit Card</Text>
                    <Text className="text-slate-400 text-[10px]">Counter swipe or tap machine</Text>
                  </View>
                </View>
                <Switch
                  value={cardEnabled}
                  onValueChange={setCardEnabled}
                  trackColor={{ false: '#334155', true: '#5D3FD3' }}
                  thumbColor={cardEnabled ? '#FFFFFF' : '#94A3B8'}
                />
              </View>

              {/* Custom Payment Methods */}
              <View className="p-3.5 bg-slate-950/60 border border-slate-850 rounded-xl mt-2">
                <Text className="text-white font-bold text-xs mb-1.5">Custom Payment Tenders</Text>

                {customMethods.length > 0 ? (
                  <View className="flex-row flex-wrap gap-1.5 mb-2.5">
                    {customMethods.map((m, idx) => (
                      <View key={idx} className="bg-slate-800 border border-slate-700 px-2.5 py-1 rounded-lg flex-row items-center">
                        <Text className="text-slate-200 text-xs font-semibold mr-1.5">{m}</Text>
                        <TouchableOpacity onPress={() => handleRemoveCustomMethod(m)}>
                          <Trash2 size={12} color="#F43F5E" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text className="text-slate-500 text-[11px] mb-2 italic">
                    Add tenders like Swiggy Dineout, Zomato Pay, Cheque, or Sodexo.
                  </Text>
                )}

                <View className="flex-row gap-2 items-center">
                  <TextInput
                    placeholder="e.g. Swiggy Dineout, Sodexo"
                    placeholderTextColor="#64748B"
                    value={newCustomMethodName}
                    onChangeText={setNewCustomMethodName}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs"
                  />
                  <TouchableOpacity
                    onPress={handleAddCustomMethod}
                    className="bg-[#5D3FD3] px-3.5 py-2.5 rounded-xl flex-row items-center active:opacity-80"
                  >
                    <Plus size={14} color="white" />
                    <Text className="text-white font-bold text-xs ml-1">Add</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Gated Split Payments Toggle */}
              <View className={`p-3.5 rounded-2xl border mt-2 ${canEnableSplit
                ? 'bg-purple-950/20 border-purple-500/30'
                : 'bg-slate-950/40 border-slate-800 opacity-60'
                }`}>
                <View className="flex-row items-center justify-between">
                  <View className="flex-1 mr-3">
                    <View className="flex-row items-center">
                      <Split size={16} color={canEnableSplit ? '#A78BFA' : '#64748B'} />
                      <Text className="text-white font-bold text-sm ml-2">Enable Split Payments</Text>
                    </View>
                    <Text className="text-slate-400 text-xs mt-0.5">
                      Allow splitting an order across multiple modes (e.g. part Cash, part UPI).
                    </Text>
                  </View>
                  <Switch
                    value={canEnableSplit ? splitPaymentsEnabled : false}
                    disabled={!canEnableSplit}
                    onValueChange={setSplitPaymentsEnabled}
                    trackColor={{ false: '#334155', true: '#5D3FD3' }}
                    thumbColor={canEnableSplit && splitPaymentsEnabled ? '#FFFFFF' : '#94A3B8'}
                  />
                </View>

                {!canEnableSplit && (
                  <View className="flex-row items-center mt-2.5 pt-2 border-t border-slate-800">
                    <AlertCircle size={12} color="#F59E0B" />
                    <Text className="text-amber-400 text-[11px] font-semibold ml-1.5">
                      Requires at least 2 active payment methods.
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}
        </View>

        {/* 2. GST & TAX CONFIGURATION CARD */}
        <View
          className={`border rounded-3xl p-5 mb-5 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <View className="flex-row items-center mb-1">
            <Calculator size={18} color="#38BDF8" />
            <Text className={`font-black text-base ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
              GST & Tax Rates
            </Text>
          </View>
          <Text className={`text-xs mb-4 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            Configure how GST is applied and printed on customer receipts.
          </Text>

          {/* Master GST Switch */}
          <View
            className={`flex-row items-center justify-between p-3.5 rounded-2xl mb-4 border ${
              isDark ? 'bg-slate-950/90 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <View className="flex-1 mr-3">
              <Text className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Enable GST on Bills
              </Text>
              <Text className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {gstEnabled ? 'GST taxes are itemized and printed on thermal receipts.' : 'Bills show flat subtotal with no tax lines.'}
              </Text>
            </View>
            <Switch
              value={gstEnabled}
              onValueChange={setGstEnabled}
              trackColor={{ false: '#334155', true: '#0284C7' }}
              thumbColor={gstEnabled ? '#FFFFFF' : '#94A3B8'}
            />
          </View>

          {gstEnabled && (
            <View>
              {/* Inclusive vs Exclusive Segmented Selector (Clean Single-Line Text) */}
              <Text className="text-slate-400 font-bold text-[11px] uppercase tracking-wider mb-2">
                GST Pricing Model:
              </Text>
              <View className="flex-row bg-slate-950 p-1 rounded-2xl mb-2.5 border border-slate-800">
                <TouchableOpacity
                  onPress={() => setGstType('INCLUSIVE')}
                  className={`flex-1 py-2 rounded-xl items-center ${gstType === 'INCLUSIVE' ? 'bg-sky-600 shadow-sm' : 'bg-transparent'
                    }`}
                >
                  <Text className={`text-xs font-black ${gstType === 'INCLUSIVE' ? 'text-white' : 'text-slate-400'}`}>
                    Inclusive (In Menu Price)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setGstType('EXCLUSIVE')}
                  className={`flex-1 py-2 rounded-xl items-center ${gstType === 'EXCLUSIVE' ? 'bg-sky-600 shadow-sm' : 'bg-transparent'
                    }`}
                >
                  <Text className={`text-xs font-black ${gstType === 'EXCLUSIVE' ? 'text-white' : 'text-slate-400'}`}>
                    Exclusive (+ Added on Top)
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Mode Description Note */}
              <View className="bg-slate-950/70 p-3 rounded-xl border border-slate-850 mb-4">
                <Text className="text-slate-300 text-xs leading-relaxed">
                  {gstType === 'INCLUSIVE'
                    ? '💡 Inclusive: Item prices include GST. ₹1000 order remains ₹1000, and bill itemizes Base Subtotal (₹952.38) + Tax (₹47.62).'
                    : '💡 Exclusive: GST is charged on top at checkout. ₹1000 order has 5% GST added, making Grand Total ₹1050.'}
                </Text>
              </View>

              {/* Quick Standard Presets */}
              <Text className="text-slate-400 font-bold text-[11px] uppercase tracking-wider mb-2">
                Quick GST Presets:
              </Text>
              <View className="flex-row gap-2 mb-4">
                {[
                  { label: '0% (Exempt)', total: 0 },
                  { label: '5% (Food)', total: 5 },
                  { label: '12% (AC/Bar)', total: 12 },
                  { label: '18%', total: 18 }
                ].map(preset => {
                  const isMatch = Math.abs(currentTotalGst - preset.total) < 0.05;
                  return (
                    <TouchableOpacity
                      key={preset.label}
                      onPress={() => applyGstPreset(preset.total)}
                      className={`flex-1 py-2 rounded-xl border items-center justify-center ${isMatch
                        ? 'bg-sky-500/20 border-sky-400'
                        : 'bg-slate-950/80 border-slate-800'
                        }`}
                    >
                      <Text className={`text-[11px] font-black ${isMatch ? 'text-sky-300' : 'text-slate-400'}`}>
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* CGST and SGST Rate Inputs */}
              <View className="flex-row gap-3 mb-3">
                <View className="flex-1 bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800">
                  <Text className="text-slate-300 font-bold text-xs mb-1">CGST Rate (%)</Text>
                  <TextInput
                    placeholder="2.5"
                    placeholderTextColor="#64748B"
                    keyboardType="numeric"
                    value={cgstRate}
                    onChangeText={setCgstRate}
                    className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold text-sm"
                  />
                </View>

                <View className="flex-1 bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800">
                  <Text className="text-slate-300 font-bold text-xs mb-1">SGST Rate (%)</Text>
                  <TextInput
                    placeholder="2.5"
                    placeholderTextColor="#64748B"
                    keyboardType="numeric"
                    value={sgstRate}
                    onChangeText={setSgstRate}
                    className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold text-sm"
                  />
                </View>
              </View>

              {/* Clean Total GST Indicator */}
              <View className="bg-sky-950/30 border border-sky-500/30 p-3 rounded-2xl flex-row items-center justify-between">
                <View className="flex-row items-center">
                  <CheckCircle2 size={14} color="#38BDF8" />
                  <Text className="text-slate-300 text-xs font-semibold ml-2">Total Applied GST Rate:</Text>
                </View>
                <Text className="text-sky-300 font-black text-sm">
                  {currentTotalGst.toFixed(2)}% ({gstType})
                </Text>
              </View>
            </View>
          )}

          {/* FSSAI & GSTIN Identification (Mandatory for Central Kitchen & B2B Invoicing) */}
          <View className="mt-4 pt-4 border-t border-slate-800">
            <Text className="text-slate-400 font-bold text-[11px] uppercase tracking-wider mb-2.5">
              Legal Licenses (B2B Trade & Tax Invoicing):
            </Text>

            <View className="gap-3">
              <View className="bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800">
                <View className="flex-row items-center justify-between mb-1">
                  <Text className="text-slate-300 font-bold text-xs">GSTIN Number</Text>
                  <Text className="text-[10px] text-sky-400 font-semibold">15 Characters</Text>
                </View>
                <TextInput
                  placeholder="e.g. 36AAACB1234F1Z5"
                  placeholderTextColor="#64748B"
                  autoCapitalize="characters"
                  value={gstin}
                  onChangeText={setGstin}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold text-sm"
                />
                <Text className="text-slate-500 text-[10px] mt-1">
                  Used for GST compliance, B2B wholesale Central Kitchen sales, and customer bills.
                </Text>
              </View>

              <View className="bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800">
                <View className="flex-row items-center justify-between mb-1">
                  <Text className="text-slate-300 font-bold text-xs">FSSAI License Number</Text>
                  <Text className="text-[10px] text-amber-400 font-semibold">14 Digits</Text>
                </View>
                <TextInput
                  placeholder="e.g. 13624999000123"
                  placeholderTextColor="#64748B"
                  keyboardType="numeric"
                  maxLength={14}
                  value={fssaiNumber}
                  onChangeText={setFssaiNumber}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold text-sm"
                />
                <Text className="text-slate-500 text-[10px] mt-1">
                  Mandatory food safety license for commercial cooking and selling B2B prepared food batches.
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* 3. ORDERING MODES CARD */}
        <View
          className={`border rounded-3xl p-5 mb-5 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <View className="flex-row items-center mb-1">
            <Utensils size={18} color="#818CF8" />
            <Text className={`font-black text-base ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Operating Order Modes
            </Text>
          </View>
          <Text className={`text-xs mb-4 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            Enable or disable floor tables and counter takeaway modes.
          </Text>

          {/* Toggle 1: Enable Dine-In Tables */}
          <View
            className={`flex-row items-center justify-between p-3.5 rounded-2xl mb-3 border ${
              isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <View className="flex-1 mr-3">
              <View className="flex-row items-center">
                <LayoutGrid size={16} color="#10B981" />
                <Text className={`font-bold text-sm ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Enable Dine-In Tables
                </Text>
              </View>
              <Text className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Floor plan, table seating layouts, and dine-in KOT orders.
              </Text>
            </View>
            <Switch
              value={dineInTablesEnabled}
              onValueChange={setDineInTablesEnabled}
              trackColor={{ false: '#334155', true: '#5D3FD3' }}
              thumbColor={dineInTablesEnabled ? '#FFFFFF' : '#94A3B8'}
            />
          </View>

          {/* Toggle 2: Enable Pick-Up / Takeaway */}
          <View
            className={`flex-row items-center justify-between p-3.5 rounded-2xl mb-3 border ${
              isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <View className="flex-1 mr-3">
              <View className="flex-row items-center">
                <ShoppingBag size={16} color="#818CF8" />
                <Text className={`font-bold text-sm ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Enable Pick-Up / Takeaway
                </Text>
              </View>
              <Text className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Takeaway parcels and fast counter orders without table assignment.
              </Text>
            </View>
            <Switch
              value={pickupEnabled}
              onValueChange={setPickupEnabled}
              trackColor={{ false: '#334155', true: '#5D3FD3' }}
              thumbColor={pickupEnabled ? '#FFFFFF' : '#94A3B8'}
            />
          </View>

          {/* Toggle 3: Auto Food Images for Menu Cards (Quick Sale & Visual POS) */}
          <View
            className={`flex-row items-center justify-between p-3.5 rounded-2xl border ${
              isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <View className="flex-1 mr-3">
              <View className="flex-row items-center">
                <Sparkles size={16} color="#EC4899" />
                <Text className={`font-bold text-sm ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Auto Food Images for Menu Cards
                </Text>
              </View>
              <Text className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Automatically displays mouth-watering food photos on menu items. Recommended for Quick Sale and touch billing.
              </Text>
            </View>
            <Switch
              value={autoMenuImagesEnabled}
              onValueChange={setAutoMenuImagesEnabled}
              trackColor={{ false: '#334155', true: '#EC4899' }}
              thumbColor={autoMenuImagesEnabled ? '#FFFFFF' : '#94A3B8'}
            />
          </View>
        </View>

        {/* 4. BUSINESS & RECEIPT DETAILS CARD */}
        <View
          className={`border rounded-3xl p-5 mb-6 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <View className="flex-row items-center mb-1">
            <Building size={18} color="#C084FC" />
            <Text className={`font-black text-base ml-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Receipt & Business Details
            </Text>
          </View>
          <Text className={`text-xs mb-4 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            Printed on customer bills and shown on POS headers.
          </Text>

          <Input label="Business Legal Name" value={businessName} onChangeText={setBusinessName} />
          <Input label="App Display Name" value={displayName} onChangeText={setDisplayName} />
          <Input label="Contact Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Input
            label="Official Aggregator & Operations Email *"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            placeholder="orders@myrestaurant.com"
          />
          <View className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 mb-4 -mt-2">
            <View className="flex-row items-center mb-1">
              <Text className="text-amber-400 font-bold text-xs">🛵 Used for Zomato & Swiggy Integration</Text>
            </View>
            <Text className="text-amber-200/90 text-[11px] leading-relaxed">
              Ensure this email matches your restaurant's registered email in Zomato Merchant and Swiggy Partner accounts (or receipt forwarding). Zentiq uses this email in code to auto-ingest online orders and print kitchen KOTs at ₹0 fee.
            </Text>
          </View>
          <Input label="Address" value={address} onChangeText={setAddress} />
          <Input label="GSTIN Number" value={gstin} onChangeText={setGstin} autoCapitalize="characters" />
          <Input label="Receipt Header (Printed on Bills)" value={receiptHeader} onChangeText={setReceiptHeader} />
          <Input label="Receipt Footer Note" value={receiptFooter} onChangeText={setReceiptFooter} />
        </View>

        {/* 4B. ONLINE AGGREGATORS (ZOMATO & SWIGGY) INTEGRATION CARD */}
        <View className="bg-slate-900 border border-amber-500/30 rounded-3xl p-5 mb-6 shadow-sm">
          <View className="flex-row items-start sm:items-center justify-between flex-wrap gap-2 mb-1">
            <View className="flex-row items-center flex-1 mr-2 min-w-[160px]">
              <Text className="text-lg mr-1.5">🛵</Text>
              <Text className="text-white font-black text-sm sm:text-base">Zomato & Swiggy Sync</Text>
            </View>
            <View className={`px-2.5 py-0.5 rounded-full border shrink-0 self-start sm:self-auto ${email ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-amber-500/10 border-amber-500/30'}`}>
              <Text className={`text-[10px] font-bold uppercase ${email ? 'text-emerald-400' : 'text-amber-400'}`}>
                {email ? '● Live Ready' : '○ Email Needed'}
              </Text>
            </View>
          </View>

          <Text className="text-slate-400 text-xs mb-3 leading-relaxed">
            Zero-cost online order ingestion. When Zomato or Swiggy orders arrive, they are mapped to your POS via your registered email ({email || 'not set'}), creating instant KOTs without 3rd-party aggregators.
          </Text>

          <View className="flex-row gap-3 pt-1">
            <TouchableOpacity
              disabled={isSimulatingAggregator || !tenant?.id}
              onPress={async () => {
                if (!tenant?.id) return;
                setIsSimulatingAggregator(true);
                try {
                  const res = await DBServices.simulateTestAggregatorOrder(tenant.id, 'ZOMATO');
                  toast.success(`Zomato Order #ZOM-${res.kotNo} Ingested! Check Running Orders.`);
                } catch (err: any) {
                  toast.error(err?.message || 'Could not place test order', 'Simulation Error');
                } finally {
                  setIsSimulatingAggregator(false);
                }
              }}
              className="flex-1 bg-rose-600/20 active:bg-rose-600/30 border border-rose-500/30 rounded-xl py-2.5 items-center justify-center"
            >
              <Text className="text-rose-300 font-bold text-xs">
                {isSimulatingAggregator ? 'Sending...' : '🔴 Test Zomato Order'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={isSimulatingAggregator || !tenant?.id}
              onPress={async () => {
                if (!tenant?.id) return;
                setIsSimulatingAggregator(true);
                try {
                  const res = await DBServices.simulateTestAggregatorOrder(tenant.id, 'SWIGGY');
                  toast.success(`Swiggy Order #SWIG-${res.kotNo} Ingested! Check Running Orders.`);
                } catch (err: any) {
                  toast.error(err?.message || 'Could not place test order', 'Simulation Error');
                } finally {
                  setIsSimulatingAggregator(false);
                }
              }}
              className="flex-1 bg-orange-600/20 active:bg-orange-600/30 border border-orange-500/30 rounded-xl py-2.5 items-center justify-center"
            >
              <Text className="text-orange-300 font-bold text-xs">
                {isSimulatingAggregator ? 'Sending...' : '🟠 Test Swiggy Order'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 4C. WHATSAPP AUTOMATED SALES REPORTS (100% FREE VIA WA.ME) */}
        <View className="bg-slate-900 border border-emerald-500/30 rounded-3xl p-5 mb-6 shadow-sm">
          <View className="flex-row items-start sm:items-center justify-between flex-wrap gap-2 mb-1">
            <View className="flex-row items-center flex-1 mr-2 min-w-[160px]">
              <MessageSquare size={18} color="#25D366" />
              <Text className="text-white font-black text-sm sm:text-base ml-2">WhatsApp Sales Reports</Text>
            </View>
            <View className="px-2.5 py-0.5 rounded-full border bg-emerald-500/10 border-emerald-500/30 shrink-0 self-start sm:self-auto">
              <Text className="text-[10px] font-bold uppercase text-emerald-400">
                ₹0 Free API • Direct Dispatch
              </Text>
            </View>
          </View>

          <Text className="text-slate-400 text-xs mb-4 leading-relaxed">
            Send end-of-day sales summaries, collection breakdowns (Cash, UPI, Card), and top-selling items directly to the restaurant owner or manager's WhatsApp at zero recurring cost.
          </Text>

          {/* Toggle: Enable WhatsApp Reports */}
          <View className="flex-row items-center justify-between p-3.5 bg-slate-950/80 border border-slate-800 rounded-2xl mb-4">
            <View className="flex-1 mr-3">
              <Text className="text-white font-bold text-sm">Enable WhatsApp Reports</Text>
              <Text className="text-slate-400 text-xs mt-0.5">
                Enables WhatsApp report triggers and daily/monthly summaries.
              </Text>
            </View>
            <Switch
              value={whatsappReportsEnabled}
              onValueChange={setWhatsappReportsEnabled}
              trackColor={{ false: '#334155', true: '#25D366' }}
              thumbColor={whatsappReportsEnabled ? '#FFFFFF' : '#94A3B8'}
            />
          </View>

          {whatsappReportsEnabled && (
            <View className="gap-3">
              {/* Frequency Selector */}
              <View className="bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800">
                <View className="flex-row items-center justify-between mb-2">
                  <Text className="text-slate-300 font-bold text-xs">Report Frequency</Text>
                  <Text className="text-[10px] text-indigo-400 font-semibold">Auto 12:00 AM Schedule</Text>
                </View>
                <View className="flex-row gap-2">
                  {[
                    { key: 'DAILY', label: '☀️ Daily (12:00 AM Midnight)' },
                    { key: 'MONTHLY', label: '🗓️ Monthly (12:00 AM on 1st)' }
                  ].map(f => {
                    const isSelected = whatsappReportFrequency === f.key;
                    return (
                      <TouchableOpacity
                        key={f.key}
                        onPress={() => setWhatsappReportFrequency(f.key as any)}
                        className={`flex-1 py-2.5 px-3 rounded-xl border items-center justify-center ${isSelected ? 'bg-emerald-500/20 border-emerald-400' : 'bg-slate-900 border-slate-700'
                          }`}
                      >
                        <Text className={`text-xs font-bold ${isSelected ? 'text-emerald-300 font-black' : 'text-slate-400'}`}>
                          {f.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Recipient Phone Numbers */}
              <View className="bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800">
                <View className="flex-row items-center justify-between mb-1">
                  <Text className="text-slate-300 font-bold text-xs">Recipient WhatsApp Numbers</Text>
                  <Text className="text-[10px] text-emerald-400 font-semibold">1 or Multiple Numbers</Text>
                </View>
                <TextInput
                  placeholder="e.g. 9876543210, 9123456789"
                  placeholderTextColor="#64748B"
                  value={whatsappReportsPhone}
                  onChangeText={setWhatsappReportsPhone}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold text-sm"
                />
                <Text className="text-slate-500 text-[10px] mt-1">
                  Enter mobile numbers separated by comma. Automated 12:00 AM reports will be dispatched to each number.
                </Text>
              </View>

              {/* Test Trigger Button */}
              <TouchableOpacity
                disabled={isSendingWhatsAppTest}
                onPress={handleSendWhatsAppReportTest}
                className="w-full mt-1 py-3 bg-[#25D366] rounded-2xl flex-row items-center justify-center active:bg-[#1EBE5D] shadow-md shadow-emerald-900/30"
              >
                {isSendingWhatsAppTest ? (
                  <ActivityIndicator size="small" color="white" />
                ) : (
                  <View className="flex-row items-center">
                    <Send size={16} color="white" />
                    <Text className="text-white font-bold text-xs sm:text-sm ml-2">
                      📲 Send Today's Sales Summary to WhatsApp Now
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* 5. CLIENT ADMIN CREDENTIALS CARD */}
        {isClientAdmin && (
          <View className="bg-slate-900 border border-indigo-500/30 rounded-3xl p-5 mb-6 shadow-sm">
            <View className="flex-row items-start sm:items-center justify-between flex-wrap gap-2 mb-1">
              <View className="flex-row items-center flex-1 mr-2 min-w-[160px]">
                <ShieldCheck size={18} color="#818CF8" />
                <Text className="text-white font-black text-sm sm:text-base ml-2">Admin Credentials</Text>
              </View>
              <View className="bg-indigo-500/10 border border-indigo-500/20 px-2.5 py-0.5 rounded-full shrink-0 self-start sm:self-auto">
                <Text className="text-indigo-400 text-[10px] font-bold uppercase tracking-wider">Client Admin</Text>
              </View>
            </View>
            <Text className="text-slate-400 text-xs mb-4 leading-relaxed">
              Customize your login Username / Mobile and Password. If changed, use your new username next time you sign into the POS.
            </Text>

            <Input
              label="Admin Login Username / Mobile"
              value={adminUsername}
              onChangeText={setAdminUsername}
              placeholder="e.g. restaurant_admin or 9876543210"
              autoCapitalize="none"
            />
            <Input
              label="New Password (leave blank to keep current)"
              value={adminPassword}
              onChangeText={setAdminPassword}
              placeholder="••••••••"
              secureTextEntry
            />
          </View>
        )}

        <Button
          title="Save Store & Payment Settings"
          onPress={handleSave}
          isLoading={isSaving}
          size="lg"
          className="mb-8"
        />
      </ScrollView>
    </SafeAreaView>
  );
};
