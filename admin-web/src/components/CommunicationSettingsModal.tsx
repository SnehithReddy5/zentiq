import React, { useState, useEffect } from 'react';
import { db } from '../firebase';
import { doc, getDoc, setDoc, serverTimestamp, collection, getDocs } from 'firebase/firestore';
import { Mail, ShieldCheck, X, Check, Save, Sparkles, Key, Eye, EyeOff, MessageCircle, Send } from 'lucide-react';

interface CommunicationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (email: string) => void;
}

export const CommunicationSettingsModal: React.FC<CommunicationSettingsModalProps> = ({
  isOpen,
  onClose,
  onSaved
}) => {
  const [communicationEmail, setCommunicationEmail] = useState('');
  const [senderName, setSenderName] = useState('Zentiq POS Platform');
  const [sendMethod, setSendMethod] = useState<'GMAIL' | 'MAILTO' | 'RESEND'>('GMAIL');
  const [resendApiKey, setResendApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);

  // Meta WhatsApp Cloud API (12 AM Sales Reports)
  const [whatsappPhoneNumberId, setWhatsappPhoneNumberId] = useState('1421718501032910');
  const [whatsappAccessToken, setWhatsappAccessToken] = useState('');
  const [showWaToken, setShowWaToken] = useState(false);
  const [whatsappTemplateName, setWhatsappTemplateName] = useState('hello_world');
  const [whatsappTemplateLanguage, setWhatsappTemplateLanguage] = useState('en');
  const [testTenantId, setTestTenantId] = useState('vasudha-curries');
  const [testPhoneNumber, setTestPhoneNumber] = useState('');
  const [showWaTester, setShowWaTester] = useState(false);
  const [tenantOptions, setTenantOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [isSendingWaTest, setIsSendingWaTest] = useState(false);
  const [waTestFeedback, setWaTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setWaTestFeedback(null);
    const fetchSettings = async () => {
      try {
        const snap = await getDoc(doc(db, 'system', 'settings'));
        if (snap.exists()) {
          const data = snap.data();
          if (data.communicationEmail) setCommunicationEmail(data.communicationEmail);
          if (data.senderName) setSenderName(data.senderName);
          if (data.sendMethod) setSendMethod(data.sendMethod);
          if (data.resendApiKey) setResendApiKey(data.resendApiKey);
          if (data.whatsappPhoneNumberId) setWhatsappPhoneNumberId(data.whatsappPhoneNumberId);
          if (data.whatsappAccessToken) setWhatsappAccessToken(data.whatsappAccessToken);
          if (data.whatsappTemplateName !== undefined) setWhatsappTemplateName(data.whatsappTemplateName);
          if (data.whatsappTemplateLanguage) setWhatsappTemplateLanguage(data.whatsappTemplateLanguage);
        } else {
          setCommunicationEmail('support@zentiq.com');
        }

        const tenantsSnap = await getDocs(collection(db, 'tenants'));
        const list = tenantsSnap.docs.map(d => ({
          id: d.id,
          name: d.data()?.displayName || d.data()?.businessName || d.id,
        }));
        setTenantOptions(list);
        if (list.length > 0 && !list.some(t => t.id === testTenantId)) {
          setTestTenantId(list[0].id);
        }
      } catch (err) {
        console.error('Error fetching settings:', err);
      }
    };
    fetchSettings();
  }, [isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!communicationEmail.trim()) {
      alert('Please enter a communication email address');
      return;
    }

    setIsSaving(true);
    try {
      const activeSendMethod = sendMethod;
      await setDoc(doc(db, 'system', 'settings'), {
        communicationEmail: communicationEmail.trim(),
        senderName: senderName.trim(),
        sendMethod: activeSendMethod,
        resendApiKey: resendApiKey.trim(),
        whatsappPhoneNumberId: whatsappPhoneNumberId.trim(),
        whatsappAccessToken: whatsappAccessToken.trim(),
        whatsappTemplateName: whatsappTemplateName.trim(),
        whatsappTemplateLanguage: whatsappTemplateLanguage.trim() || 'en',
        updatedAt: serverTimestamp(),
      }, { merge: true });

      setSaveSuccess(true);
      if (onSaved) onSaved(communicationEmail.trim());
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 1200);
    } catch (err: any) {
      alert('Failed to save communication settings: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestWhatsAppToday = async () => {
    const cleanedTest = testPhoneNumber.replace(/\D/g, '');
    if (!testTenantId.trim() || cleanedTest.length < 10) {
      setWaTestFeedback({ ok: false, text: 'Enter your personal receiving WhatsApp number (e.g. 919876543210).' });
      return;
    }
    if (cleanedTest.endsWith('8985360062')) {
      setWaTestFeedback({ ok: false, text: '918985360062 is Zentiq\'s sender number. Enter YOUR personal WhatsApp number to receive the test.' });
      return;
    }
    if (!whatsappAccessToken.trim() || !whatsappPhoneNumberId.trim()) {
      setWaTestFeedback({ ok: false, text: 'Paste your Meta Permanent Access Token & Phone Number ID first.' });
      return;
    }

    setIsSendingWaTest(true);
    setWaTestFeedback(null);
    try {
      const endpoint = 'https://us-central1-zentiq-b5d40.cloudfunctions.net/sendWhatsAppTestReport';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: testTenantId.trim(),
          phoneNumber: testPhoneNumber.trim(),
          period: 'TODAY',
          mode: 'AUTO',
          phoneNumberId: whatsappPhoneNumberId.trim(),
          accessToken: whatsappAccessToken.trim(),
          templateName: whatsappTemplateName.trim(),
          templateLanguage: whatsappTemplateLanguage.trim() || 'en',
        }),
      });
      const data: any = await res.json().catch(() => ({}));
      const firstResult = data?.results?.[0];
      if (!res.ok || !data?.success) {
        setWaTestFeedback({
          ok: false,
          text: firstResult?.error || data?.error || `Failed (${res.status}). Make sure Functions are deployed & you sent "Hi" to +91 89853 60062 if testing without an approved template.`,
        });
      } else {
        setWaTestFeedback({
          ok: true,
          text: firstResult?.note
            ? `${firstResult.note} (${data.periodLabel}: ₹${Number(data.metrics?.totalRevenue || 0).toFixed(0)}, ${data.metrics?.totalOrders || 0} orders)`
            : `Sent via ${firstResult?.method || 'API'} (${data.periodLabel})! Total ₹${Number(data.metrics?.totalRevenue || 0).toFixed(0)} across ${data.metrics?.totalOrders || 0} orders.`,
        });
      }
    } catch (err: any) {
      setWaTestFeedback({ ok: false, text: err?.message || 'Network error calling Cloud Function.' });
    } finally {
      setIsSendingWaTest(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="bg-slate-900 border border-slate-800 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl p-6 shadow-2xl space-y-4">
        <div className="flex justify-between items-center border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
              <Mail className="text-indigo-400" size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Super Admin Communication Email</h2>
              <p className="text-xs text-slate-400 mt-0.5">Primary sender address for all client credentials & updates</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="text-xs text-slate-300 font-semibold block mb-1">
              Communication Email Address *
            </label>
            <input
              type="email"
              required
              placeholder="e.g. support@zentiq.com or admin@yourbrand.com"
              value={communicationEmail}
              onChange={(e) => setCommunicationEmail(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 text-xs text-white p-2.5 rounded-xl focus:outline-none focus:border-indigo-500 font-mono"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              All client onboarding kits, passwords, and APK update notices will originate from this address.
            </p>
          </div>

          <div>
            <label className="text-xs text-slate-300 font-semibold block mb-1">
              Sender Display Name
            </label>
            <input
              type="text"
              placeholder="e.g. Zentiq POS Support Team"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 text-xs text-white p-2.5 rounded-xl focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Send Method Selector */}
          <div className="space-y-1.5 pt-1">
            <label className="text-xs text-slate-300 font-semibold block">
              Default Sending Channel
            </label>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSendMethod('GMAIL')}
                className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                  sendMethod === 'GMAIL'
                    ? 'bg-indigo-600/20 border-indigo-500 text-white font-bold'
                    : 'bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-white'
                }`}
              >
                <div className="font-semibold">Gmail Web Compose</div>
                <div className="text-[10px] opacity-75 font-normal">Opens via this communication email in Gmail</div>
              </button>

              <button
                type="button"
                onClick={() => setSendMethod('MAILTO')}
                className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                  sendMethod === 'MAILTO'
                    ? 'bg-indigo-600/20 border-indigo-500 text-white font-bold'
                    : 'bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-white'
                }`}
              >
                <div className="font-semibold">Default Mail App</div>
                <div className="text-[10px] opacity-75 font-normal">Opens in Outlook/Apple Mail</div>
              </button>
            </div>
          </div>

          {/* Optional Direct Background API Key */}
          <div className="bg-slate-950/60 border border-slate-800 p-3 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                <Key size={12} className="text-amber-400" />
                Optional: Direct Background Sending (Resend API)
              </span>
              <button
                type="button"
                onClick={() => setSendMethod('RESEND')}
                className={`text-[9px] px-1.5 py-0.5 rounded font-bold transition-all cursor-pointer ${
                  sendMethod === 'RESEND'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {sendMethod === 'RESEND' ? 'Active' : 'Enable'}
              </button>
            </div>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                placeholder="re_123456789... (optional)"
                value={resendApiKey}
                onChange={(e) => setResendApiKey(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 text-[11px] text-white p-2 pr-8 rounded-xl focus:outline-none focus:border-indigo-500 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                {showApiKey ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              Leave blank to use 1-click Gmail Web. If provided, emails will dispatch 100% silently in background.
            </p>
          </div>

          {/* WhatsApp Business Cloud API (12 AM Sales Reports) */}
          <div className="bg-emerald-950/20 border border-emerald-500/30 p-3.5 rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1.5">
                <MessageCircle size={13} />
                WhatsApp Cloud API (12 AM Sales Reports)
              </span>
              <span className="text-[9px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                +91 89853 60062
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400 font-semibold block mb-1">Phone Number ID</label>
                <input
                  type="text"
                  value={whatsappPhoneNumberId}
                  onChange={(e) => setWhatsappPhoneNumberId(e.target.value)}
                  placeholder="1421718501032910"
                  className="w-full bg-slate-900 border border-slate-800 text-[11px] text-white p-2 rounded-xl focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-semibold block mb-1">Template Name</label>
                <input
                  type="text"
                  value={whatsappTemplateName}
                  onChange={(e) => setWhatsappTemplateName(e.target.value)}
                  placeholder="hello_world or zentiq_daily_sales_report"
                  className="w-full bg-slate-900 border border-slate-800 text-[11px] text-white p-2 rounded-xl focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>
            </div>
            <p className="text-[10px] text-slate-500">
              Use <span className="font-mono text-emerald-300">hello_world</span> while your template is in review, then switch to <span className="font-mono text-emerald-300">zentiq_daily_sales_report</span> once approved.
            </p>

            <div>
              <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                Meta Permanent Access Token
              </label>
              <div className="relative">
                <input
                  type={showWaToken ? 'text' : 'password'}
                  placeholder="EAA..."
                  value={whatsappAccessToken}
                  onChange={(e) => setWhatsappAccessToken(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 text-[11px] text-white p-2 pr-8 rounded-xl focus:outline-none focus:border-emerald-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowWaToken(!showWaToken)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showWaToken ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
              </div>
            </div>

            {/* Collapsible Admin Connection Tester (Optional) */}
            <div className="pt-2 border-t border-emerald-500/20 space-y-2">
              <button
                type="button"
                onClick={() => setShowWaTester(v => !v)}
                className="w-full flex items-center justify-between text-[10px] font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                <span>Optional: Admin Connection Test (clients set their own numbers in POS)</span>
                <span className="text-emerald-400">{showWaTester ? 'Hide ▲' : 'Test ▼'}</span>
              </button>

              {showWaTester && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={testTenantId}
                      onChange={(e) => setTestTenantId(e.target.value)}
                      className="bg-slate-900 border border-slate-800 text-[11px] text-white p-2 rounded-xl focus:outline-none focus:border-emerald-500"
                      title="Pick any store to preview its sales numbers in the test"
                    >
                      {tenantOptions.map(t => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={testPhoneNumber}
                      onChange={(e) => setTestPhoneNumber(e.target.value)}
                      placeholder="YOUR personal phone (91...)"
                      className="bg-slate-900 border border-slate-800 text-[11px] text-white p-2 rounded-xl focus:outline-none focus:border-emerald-500 font-mono"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isSendingWaTest}
                    onClick={handleTestWhatsAppToday}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold py-2 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send size={13} />
                    {isSendingWaTest ? 'Sending Test...' : 'Send Test to My WhatsApp'}
                  </button>

                  {waTestFeedback && (
                    <div className={`text-[11px] p-2 rounded-xl border ${waTestFeedback.ok ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/15 border-rose-500/30 text-rose-300'}`}>
                      {waTestFeedback.text}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold py-2.5 rounded-xl transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold py-2.5 rounded-xl shadow-lg shadow-indigo-600/30 transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {saveSuccess ? (
                <>
                  <Check size={14} className="text-emerald-400" /> Saved!
                </>
              ) : isSaving ? (
                'Saving...'
              ) : (
                <>
                  <Save size={14} /> Save Settings
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
