"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendWhatsAppTestReport = exports.scheduledWhatsAppReports = exports.sendEmail = exports.aggregatorWebhook = void 0;
const functions = __importStar(require("firebase-functions"));
const admin = __importStar(require("firebase-admin"));
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
if (!admin.apps.length) {
    admin.initializeApp();
}
const db = admin.firestore();
const app = (0, express_1.default)();
app.use((0, cors_1.default)({ origin: true }));
app.options('*', (0, cors_1.default)({ origin: true }));
app.use(express_1.default.json({ limit: '10mb' }));
app.use(express_1.default.urlencoded({ extended: true, limit: '10mb' }));
function parseEmailContent(recipientEmail, subject, bodyText) {
    const isZomato = /zomato/i.test(subject) || /zomato/i.test(bodyText) || /ZOM-/i.test(subject) || /ZOM-/i.test(bodyText);
    const isSwiggy = /swiggy/i.test(subject) || /swiggy/i.test(bodyText) || /SWIG-/i.test(subject) || /SWIG-/i.test(bodyText);
    if (!isZomato && !isSwiggy) {
        return null;
    }
    const platform = isZomato ? 'ZOMATO' : 'SWIGGY';
    const isCancellation = /cancell?ed|cancell?ation/i.test(subject) ||
        /(?:order|delivery|item).*(?:has\s*been\s*cancell?ed|is\s*cancell?ed)/i.test(bodyText) ||
        /cancellation\s*notice/i.test(bodyText);
    // 1. Order ID
    let orderId = '';
    const idMatch = bodyText.match(/(?:Order\s*#?|Order\s*ID:?\s*|ID:?\s*)([A-Z0-9-]{4,15})/i) ||
        subject.match(/(?:Order\s*#?|Order\s*ID:?\s*)([A-Z0-9-]{4,15})/i);
    if (idMatch && idMatch[1]) {
        orderId = idMatch[1].trim();
    }
    else {
        orderId = (platform === 'ZOMATO' ? 'ZOM-' : 'SWIG-') + Math.floor(1000 + Math.random() * 9000);
    }
    // 2. Customer
    let customerName = 'Online Diner';
    let customerPhone = '';
    const custMatch = bodyText.match(/(?:Customer|Diner|Guest):?\s*([^\n\r,]+)/i);
    if (custMatch && custMatch[1]) {
        customerName = custMatch[1].trim();
    }
    const phoneMatch = bodyText.match(/(?:\+91|91|0)?[6-9]\d{9}/);
    if (phoneMatch) {
        customerPhone = phoneMatch[0];
    }
    // 3. Delivery Rider
    let riderName = platform === 'ZOMATO' ? 'Zomato Delivery Valet' : 'Swiggy Delivery Partner';
    let riderPhone = '';
    const riderMatch = bodyText.match(/(?:Rider|Valet|Delivery Partner):?\s*([^\n\r,]+)/i);
    if (riderMatch && riderMatch[1]) {
        riderName = riderMatch[1].trim();
    }
    // 4. Total Amount
    let totalAmount;
    const amountMatch = bodyText.match(/(?:Total|Bill Amount|Grand Total):?\s*(?:₹|Rs\.?|INR)?\s*(\d+(?:\.\d{1,2})?)/i);
    if (amountMatch && amountMatch[1]) {
        totalAmount = parseFloat(amountMatch[1]);
    }
    // 5. Items Extraction
    const items = [];
    const lines = bodyText.split(/\r?\n/);
    for (const line of lines) {
        const itemMatch = line.match(/(\d+)\s*x\s*([^₹\d(]+)(?:[₹(]\s*(\d+))?/i);
        if (itemMatch) {
            const qty = parseInt(itemMatch[1], 10) || 1;
            const itemName = itemMatch[2].trim();
            const price = itemMatch[3] ? parseFloat(itemMatch[3]) : 150;
            if (itemName.length > 2 && !itemName.toLowerCase().includes('order')) {
                items.push({ itemName, qty, price });
            }
        }
    }
    if (items.length === 0) {
        items.push({
            itemName: `${platform} Online Meal`,
            qty: 1,
            price: totalAmount || 250,
            note: 'Auto-imported from notification email'
        });
    }
    return {
        restaurantEmail: recipientEmail.trim().toLowerCase(),
        aggregatorPlatform: platform,
        aggregatorOrderId: orderId,
        isCancellation,
        cancellationReason: isCancellation ? `Cancelled by ${platform} (${subject.slice(0, 40)})` : undefined,
        customerName,
        customerPhone,
        deliveryRiderName: riderName,
        deliveryRiderPhone: riderPhone,
        items,
        totalAmount,
        specialNote: `Auto-ingested from ${platform} email`,
    };
}
/**
 * Webhook endpoint for inbound email parsers (CloudMailin, SendGrid, Mailgun)
 */
app.post('/email-order', async (req, res) => {
    try {
        const payload = req.body || {};
        // Support multiple inbound email parser formats (CloudMailin, SendGrid, Mailgun)
        const recipient = payload.to || (payload.envelope && payload.envelope.to) || payload.recipient || '';
        const subject = payload.subject || (payload.headers && payload.headers.Subject) || '';
        const bodyText = payload.plain || payload.text || payload.html || payload['body-plain'] || '';
        if (!bodyText && !subject) {
            return res.status(400).json({ error: 'Missing email subject or body text' });
        }
        const parsedOrder = parseEmailContent(recipient, subject, bodyText);
        if (!parsedOrder) {
            return res.status(200).json({ status: 'ignored', message: 'Email does not match Zomato or Swiggy patterns' });
        }
        // 1. Locate tenant by restaurant email
        let matchedTenantId = null;
        let matchedLocationId = 'loc-primary';
        let businessName = 'Restaurant';
        const cleanEmail = parsedOrder.restaurantEmail.trim().toLowerCase();
        const tenantsSnap = await db.collection('tenants').get();
        for (const tDoc of tenantsSnap.docs) {
            const tData = tDoc.data();
            const tEmail = (tData.email || tData.adminEmail || '').trim().toLowerCase();
            if (tEmail === cleanEmail) {
                matchedTenantId = tDoc.id;
                businessName = tData.displayName || tData.businessName || tDoc.id;
                break;
            }
        }
        // Fallback: match first active tenant if single-tenant or default
        if (!matchedTenantId && !tenantsSnap.empty) {
            matchedTenantId = tenantsSnap.docs[0].id;
            businessName = tenantsSnap.docs[0].data().displayName || tenantsSnap.docs[0].id;
        }
        if (!matchedTenantId) {
            return res.status(404).json({ error: `No active restaurant tenant found for email ${cleanEmail}` });
        }
        // Find location
        try {
            const locSnap = await db.collection('tenants').doc(matchedTenantId).collection('locations').limit(1).get();
            if (!locSnap.empty) {
                matchedLocationId = locSnap.docs[0].id;
            }
        }
        catch (_) { }
        // Handle cancellation
        if (parsedOrder.isCancellation) {
            const ordersRef = db.collection('tenants').doc(matchedTenantId).collection('locations').doc(matchedLocationId).collection('orders');
            const cancelQ = await ordersRef.where('aggregatorOrderId', '==', parsedOrder.aggregatorOrderId).limit(1).get();
            if (!cancelQ.empty) {
                const orderDoc = cancelQ.docs[0];
                await orderDoc.ref.update({
                    status: 'CANCELLED',
                    specialNote: parsedOrder.cancellationReason || `Cancelled by ${parsedOrder.aggregatorPlatform}`,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                return res.status(200).json({ success: true, message: `Marked order #${parsedOrder.aggregatorOrderId} CANCELLED` });
            }
        }
        // Sequence number (KOT)
        const seqRef = db.collection('tenants').doc(matchedTenantId).collection('locations').doc(matchedLocationId).collection('counters').doc('orders');
        const seqSnap = await seqRef.get();
        const kotNo = (seqSnap.exists ? (seqSnap.data()?.lastNumber || 0) : 0) + 1;
        await seqRef.set({ lastNumber: kotNo }, { merge: true });
        const computedTotal = parsedOrder.totalAmount ?? parsedOrder.items.reduce((sum, it) => sum + (it.price * it.qty), 0);
        // Create Order Document in Firestore
        const orderRef = db.collection('tenants').doc(matchedTenantId).collection('locations').doc(matchedLocationId).collection('orders').doc();
        const orderDocData = {
            id: orderRef.id,
            orderNumber: kotNo,
            kotNo,
            orderType: parsedOrder.aggregatorPlatform === 'ZOMATO' ? 'ONLINE_ZOMATO' : 'ONLINE_SWIGGY',
            tableId: null,
            tableNo: 0,
            captainId: 'email-webhook',
            captainName: parsedOrder.aggregatorPlatform === 'ZOMATO' ? 'Zomato Online' : 'Swiggy Online',
            status: 'RUNNING',
            paymentStatus: 'PAID',
            paymentMethod: parsedOrder.aggregatorPlatform === 'ZOMATO' ? 'ZOMATO_PAY' : 'SWIGGY_PAY',
            payments: [
                {
                    id: `pay-${Date.now()}`,
                    method: parsedOrder.aggregatorPlatform === 'ZOMATO' ? 'ZOMATO_PAY' : 'SWIGGY_PAY',
                    amount: computedTotal,
                    timestamp: new Date().toISOString(),
                    reference: `${parsedOrder.aggregatorPlatform} Paid #${parsedOrder.aggregatorOrderId}`,
                },
            ],
            items: parsedOrder.items.map(it => ({
                itemId: `online-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                itemName: it.itemName,
                qty: it.qty,
                price: it.price,
                note: it.note || ''
            })),
            subtotal: computedTotal,
            totalAmount: computedTotal,
            specialNote: parsedOrder.specialNote || `Online Order from ${parsedOrder.aggregatorPlatform}`,
            aggregatorOrderId: parsedOrder.aggregatorOrderId,
            aggregatorPlatform: parsedOrder.aggregatorPlatform,
            customerName: parsedOrder.customerName || 'Online Diner',
            customerPhone: parsedOrder.customerPhone || '',
            deliveryRiderName: parsedOrder.deliveryRiderName || 'Valet Assigned',
            deliveryRiderPhone: parsedOrder.deliveryRiderPhone || '',
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        await orderRef.set(orderDocData);
        return res.status(200).json({
            success: true,
            orderId: orderRef.id,
            kotNo,
            businessName,
            message: `Successfully ingested ${parsedOrder.aggregatorPlatform} Order #${parsedOrder.aggregatorOrderId} into ${businessName} POS!`
        });
    }
    catch (error) {
        console.error('Aggregator webhook error:', error);
        return res.status(500).json({ error: error.message || 'Internal server error' });
    }
});
/**
 * Server-side email dispatcher proxy for Resend (eliminates browser CORS restrictions)
 */
const handleSendEmail = async (req, res) => {
    try {
        const { from, to, bcc, replyTo, subject, text, html, apiKey } = req.body || {};
        if (!apiKey) {
            return res.status(400).json({ error: 'Missing Resend API Key' });
        }
        const recipients = Array.isArray(to) ? to : (to ? [to] : []);
        const bccRecipients = Array.isArray(bcc) ? bcc : (bcc ? [bcc] : []);
        if (recipients.length === 0 && bccRecipients.length === 0) {
            return res.status(400).json({ error: 'Missing recipient' });
        }
        const payload = {
            from: from || 'Zentiq POS <onboarding@resend.dev>',
            to: recipients.length > 0 ? recipients : [from || 'onboarding@resend.dev'],
            subject: subject || 'Notification',
            text: text || '',
        };
        if (bccRecipients.length > 0)
            payload.bcc = bccRecipients;
        if (replyTo)
            payload.reply_to = replyTo;
        if (html)
            payload.html = html;
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${String(apiKey).trim()}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
        });
        const data = await response.json();
        if (!response.ok) {
            return res.status(response.status).json({ error: data?.message || data?.error || 'Resend API rejected request', details: data });
        }
        return res.status(200).json({ success: true, data });
    }
    catch (err) {
        console.error('Server-side send-email error:', err);
        return res.status(500).json({ error: err.message || 'Internal server error' });
    }
};
app.all(['/send-email', '/api/send-email', '/aggregatorWebhook/send-email'], handleSendEmail);
exports.aggregatorWebhook = functions.https.onRequest(app);
exports.sendEmail = functions.https.onRequest((req, res) => {
    (0, cors_1.default)({ origin: true })(req, res, () => {
        if (req.method === 'OPTIONS') {
            res.status(204).send('');
            return;
        }
        handleSendEmail(req, res);
    });
});
// ============================================================================
// AUTOMATED 12:00 AM WHATSAPP SALES REPORTS (META CLOUD API + DAILY CRON)
// ============================================================================
const DEFAULT_WA_PHONE_NUMBER_ID = '1421718501032910';
function cleanPhoneNumber(phone) {
    if (!phone)
        return '';
    let cleaned = phone.replace(/[^0-9+]/g, '');
    if (cleaned.startsWith('+'))
        cleaned = cleaned.substring(1);
    // Strip Indian trunk prefix 0 from 11-digit numbers (09876543210 -> 919876543210)
    if (/^0[6-9]\d{9}$/.test(cleaned)) {
        cleaned = '91' + cleaned.substring(1);
    }
    else if (/^910[6-9]\d{9}$/.test(cleaned)) {
        cleaned = '91' + cleaned.substring(3);
    }
    else if (cleaned.length === 10) {
        cleaned = '91' + cleaned;
    }
    return cleaned;
}
function parseRecipientPhones(raw) {
    if (!raw)
        return [];
    const parsed = String(raw)
        .split(/[,;\n/]+/)
        .map(p => cleanPhoneNumber(p.trim()))
        .filter(p => p.length >= 10);
    return Array.from(new Set(parsed));
}
function sanitizeTemplateParam(val) {
    return String(val || '-')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{4,}/g, '   ')
        .trim()
        .slice(0, 900) || '-';
}
function getISTParts(utcDate = new Date()) {
    const istMs = utcDate.getTime() + (5.5 * 60 * 60 * 1000);
    const d = new Date(istMs);
    return {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth(),
        day: d.getUTCDate(),
        hours: d.getUTCHours(),
        minutes: d.getUTCMinutes(),
    };
}
function istBoundaryToUtcMs(year, month, day, endOfDay) {
    const utcMidnight = Date.UTC(year, month, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
    return utcMidnight - (5.5 * 60 * 60 * 1000);
}
function buildWhatsAppReportText(options) {
    const { tenantName, branchLabel, periodLabel, frequency, generatedAtLabel, summary } = options;
    const badge = frequency === 'MONTHLY' ? '🗓️ MONTHLY AUDIT' : '☀️ DAILY SALES';
    let msg = `📊 *ZENTIQ POS - SALES REPORT*\n`;
    msg += `🏷️ *Type:* ${badge}\n`;
    msg += `🏪 *Store:* ${tenantName} (${branchLabel})\n`;
    msg += `📅 *Period:* ${periodLabel}\n`;
    msg += `⏰ *Generated:* ${generatedAtLabel}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n\n`;
    msg += `💰 *Total Sales:* ₹${summary.totalRevenue.toFixed(2)}\n`;
    msg += `🧾 *Completed Orders:* ${summary.totalOrders}\n`;
    msg += `📈 *Avg Order Value:* ₹${summary.avgOrderValue.toFixed(2)}\n\n`;
    msg += `💳 *Tender Breakdown:*\n`;
    if (summary.cashTotal > 0)
        msg += `• 💵 *Cash:* ₹${summary.cashTotal.toFixed(2)} (${summary.cashCount} parts)\n`;
    if (summary.upiTotal > 0)
        msg += `• 📱 *UPI:* ₹${summary.upiTotal.toFixed(2)} (${summary.upiCount} parts)\n`;
    if (summary.cardTotal > 0)
        msg += `• 💳 *Card:* ₹${summary.cardTotal.toFixed(2)} (${summary.cardCount} parts)\n`;
    if (summary.otherTotal > 0)
        msg += `• 🔄 *Other:* ₹${summary.otherTotal.toFixed(2)} (${summary.otherCount} parts)\n`;
    if (summary.cashTotal === 0 && summary.upiTotal === 0 && summary.cardTotal === 0 && summary.otherTotal === 0) {
        msg += `• None recorded\n`;
    }
    msg += `\n`;
    msg += `🍽️ *Order Distribution:*\n`;
    msg += `• 🪑 Dine-In: ${summary.dineInCount} orders\n`;
    msg += `• 🛍️ Takeaway / Pickup: ${summary.takeawayCount} orders\n`;
    if (summary.onlineCount > 0) {
        msg += `• 🛵 Online (Zomato / Swiggy): ${summary.onlineCount} orders\n`;
    }
    msg += `\n`;
    if (summary.topItems.length > 0) {
        msg += `⭐ *Top Selling Items:*\n`;
        summary.topItems.forEach((it, idx) => {
            msg += `${idx + 1}. *${it.name}* - ${it.qty} sold (₹${it.revenue.toFixed(0)})\n`;
        });
        msg += `\n`;
    }
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `✨ _Generated automatically via Zentiq POS_`;
    return msg;
}
function buildFullTemplateParameters(options) {
    const { tenantName, branchLabel, periodLabel, frequency, generatedAtLabel, summary } = options;
    const badge = frequency === 'MONTHLY' ? '🗓️ MONTHLY AUDIT' : '☀️ DAILY SALES';
    const cardOtherTotal = summary.cardTotal + summary.otherTotal;
    const cardOtherCount = summary.cardCount + summary.otherCount;
    const formatTopItem = (idx) => {
        const it = summary.topItems[idx];
        return it ? `${it.name} - ${it.qty} sold (₹${it.revenue.toFixed(0)})` : '-';
    };
    // Exact 17 placeholders matching `sales_reports` template
    return [
        sanitizeTemplateParam(badge),
        sanitizeTemplateParam(`${tenantName} (${branchLabel})`),
        sanitizeTemplateParam(periodLabel),
        sanitizeTemplateParam(generatedAtLabel),
        sanitizeTemplateParam(summary.totalRevenue.toFixed(2)),
        sanitizeTemplateParam(String(summary.totalOrders)),
        sanitizeTemplateParam(summary.avgOrderValue.toFixed(2)),
        sanitizeTemplateParam(`${summary.cashTotal.toFixed(2)} (${summary.cashCount} parts)`),
        sanitizeTemplateParam(`${summary.upiTotal.toFixed(2)} (${summary.upiCount} parts)`),
        sanitizeTemplateParam(`${cardOtherTotal.toFixed(2)} (${cardOtherCount} parts)`),
        sanitizeTemplateParam(String(summary.dineInCount)),
        sanitizeTemplateParam(summary.onlineCount > 0
            ? `${summary.takeawayCount} (Online: ${summary.onlineCount})`
            : String(summary.takeawayCount)),
        sanitizeTemplateParam(formatTopItem(0)),
        sanitizeTemplateParam(formatTopItem(1)),
        sanitizeTemplateParam(formatTopItem(2)),
        sanitizeTemplateParam(formatTopItem(3)),
        sanitizeTemplateParam(formatTopItem(4)),
    ];
}
function buildCompactTemplateParameters(options) {
    const { tenantName, branchLabel, periodLabel, summary } = options;
    const tenderParts = [];
    if (summary.cashTotal > 0)
        tenderParts.push(`Cash ₹${summary.cashTotal.toFixed(2)} (${summary.cashCount})`);
    if (summary.upiTotal > 0)
        tenderParts.push(`UPI ₹${summary.upiTotal.toFixed(2)} (${summary.upiCount})`);
    if (summary.cardTotal > 0)
        tenderParts.push(`Card ₹${summary.cardTotal.toFixed(2)} (${summary.cardCount})`);
    if (summary.otherTotal > 0)
        tenderParts.push(`Other ₹${summary.otherTotal.toFixed(2)} (${summary.otherCount})`);
    const tenderSummary = tenderParts.length > 0 ? tenderParts.join(' | ') : 'None recorded';
    const distParts = [`Dine-In: ${summary.dineInCount}`, `Takeaway: ${summary.takeawayCount}`];
    if (summary.onlineCount > 0)
        distParts.push(`Online: ${summary.onlineCount}`);
    const ordersWithDist = `${summary.totalOrders} (${distParts.join(', ')})`;
    const topItemsSummary = summary.topItems.length > 0
        ? summary.topItems.map((it, idx) => `${idx + 1}. ${it.name} (${it.qty} - ₹${it.revenue.toFixed(0)})`).join(', ')
        : 'No item sales recorded';
    // Fallback 7 placeholders matching `zentiq_daily_sales_report`
    return [
        sanitizeTemplateParam(`${tenantName} (${branchLabel})`),
        sanitizeTemplateParam(periodLabel),
        sanitizeTemplateParam(summary.totalRevenue.toFixed(2)),
        sanitizeTemplateParam(ordersWithDist),
        sanitizeTemplateParam(summary.avgOrderValue.toFixed(2)),
        sanitizeTemplateParam(tenderSummary),
        sanitizeTemplateParam(topItemsSummary),
    ];
}
async function getWhatsAppCloudConfig(overrides) {
    const sysSnap = await db.collection('system').doc('settings').get();
    const sysData = sysSnap.exists ? sysSnap.data() : {};
    return {
        phoneNumberId: String(overrides?.phoneNumberId ||
            process.env.WHATSAPP_PHONE_NUMBER_ID ||
            sysData?.whatsappPhoneNumberId ||
            DEFAULT_WA_PHONE_NUMBER_ID).trim(),
        accessToken: String(overrides?.accessToken ||
            process.env.WHATSAPP_ACCESS_TOKEN ||
            sysData?.whatsappAccessToken ||
            '').trim(),
        templateName: String(overrides?.templateName !== undefined
            ? overrides.templateName
            : (process.env.WHATSAPP_TEMPLATE_NAME || sysData?.whatsappTemplateName || '')).trim(),
        templateLanguage: String(overrides?.templateLanguage ||
            process.env.WHATSAPP_TEMPLATE_LANGUAGE ||
            sysData?.whatsappTemplateLanguage ||
            'en').trim(),
    };
}
async function sendMetaCloudMessage(params) {
    const { config, toPhone, reportText, templateParams, compactTemplateParams, mode = 'AUTO' } = params;
    if (!config.accessToken || !config.phoneNumberId) {
        return {
            ok: false,
            method: 'TEXT',
            error: 'Missing Meta WhatsApp Access Token or Phone Number ID in system/settings.',
        };
    }
    const endpoint = `https://graph.facebook.com/v21.0/${config.phoneNumberId}/messages`;
    const postPayload = async (body) => {
        const resp = await fetch(endpoint, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${config.accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
        });
        const data = await resp.json().catch(() => ({}));
        return { ok: resp.ok, status: resp.status, data };
    };
    // Prefer approved template if configured (required by Meta outside 24h window)
    const shouldTryTemplate = (mode === 'TEMPLATE' || (mode === 'AUTO' && Boolean(config.templateName)));
    if (shouldTryTemplate && config.templateName) {
        const isHelloWorld = config.templateName.trim().toLowerCase() === 'hello_world';
        const primaryLang = isHelloWorld && (!config.templateLanguage || config.templateLanguage === 'en')
            ? 'en_US'
            : (config.templateLanguage || 'en');
        const buildTemplateBody = (langCode, paramValues) => ({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: toPhone,
            type: 'template',
            template: {
                name: config.templateName,
                language: { code: langCode },
                ...(isHelloWorld
                    ? {}
                    : {
                        components: [
                            {
                                type: 'body',
                                parameters: paramValues.map(text => ({ type: 'text', text })),
                            },
                        ],
                    }),
            },
        });
        let activeLang = primaryLang;
        let tplRes = await postPayload(buildTemplateBody(activeLang, templateParams));
        // Auto-retry between 'en' and 'en_US' if Meta reports translation mismatch (132001)
        if (!tplRes.ok && tplRes.data?.error?.code === 132001) {
            activeLang = primaryLang === 'en_US' ? 'en' : 'en_US';
            tplRes = await postPayload(buildTemplateBody(activeLang, templateParams));
        }
        // Auto-retry with compact 7-param payload if template expects 7 parameters (#132000)
        if (!tplRes.ok && !isHelloWorld && tplRes.data?.error?.code === 132000 && compactTemplateParams && compactTemplateParams.length > 0) {
            tplRes = await postPayload(buildTemplateBody(activeLang, compactTemplateParams));
        }
        if (tplRes.ok) {
            // For hello_world testing, also try sending the formatted sales report text (succeeds if 24h window is open)
            if (isHelloWorld && mode !== 'TEMPLATE') {
                const followUpTxt = await postPayload({
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: toPhone,
                    type: 'text',
                    text: {
                        preview_url: false,
                        body: reportText,
                    },
                });
                if (followUpTxt.ok) {
                    return {
                        ok: true,
                        method: 'TEMPLATE',
                        messageId: followUpTxt.data?.messages?.[0]?.id || tplRes.data?.messages?.[0]?.id,
                        note: 'Delivered hello_world + full formatted sales report!',
                    };
                }
                return {
                    ok: true,
                    method: 'TEMPLATE',
                    messageId: tplRes.data?.messages?.[0]?.id,
                    note: 'hello_world delivered! Reply "Hi" to +91 89853 60062 once if you also want the full sales report text delivered today before custom template approval.',
                };
            }
            return {
                ok: true,
                method: 'TEMPLATE',
                messageId: tplRes.data?.messages?.[0]?.id,
            };
        }
        const errCode = tplRes.data?.error?.code;
        // If mode is explicitly TEMPLATE or error isn't missing-template, surface it; in AUTO fallback to text if inside 24h window
        if (mode === 'TEMPLATE' || (errCode !== 132001 && errCode !== 132000 && errCode !== 132012)) {
            return {
                ok: false,
                method: 'TEMPLATE',
                code: errCode,
                error: tplRes.data?.error?.message || `Meta Template API error (${tplRes.status})`,
            };
        }
    }
    // Send exact full formatted text message (works immediately whenever customer replied "Hi" within 24h)
    const txtRes = await postPayload({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toPhone,
        type: 'text',
        text: {
            preview_url: false,
            body: reportText,
        },
    });
    if (txtRes.ok) {
        return {
            ok: true,
            method: 'TEXT',
            messageId: txtRes.data?.messages?.[0]?.id,
        };
    }
    return {
        ok: false,
        method: 'TEXT',
        code: txtRes.data?.error?.code,
        error: txtRes.data?.error?.message || `Meta Text API error (${txtRes.status})`,
    };
}
async function computeTenantSalesReport(options) {
    const { tenantId, tenantData, brandData, period } = options;
    const ist = getISTParts(new Date());
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let startMs = 0;
    let endMs = 0;
    let periodLabel = '';
    let frequency = 'DAILY';
    if (period === 'MONTHLY') {
        frequency = 'MONTHLY';
        const prevMonthDate = new Date(Date.UTC(ist.year, ist.month - 1, 1));
        const py = prevMonthDate.getUTCFullYear();
        const pm = prevMonthDate.getUTCMonth();
        const lastDay = new Date(Date.UTC(ist.year, ist.month, 0)).getUTCDate();
        startMs = istBoundaryToUtcMs(py, pm, 1, false);
        endMs = istBoundaryToUtcMs(py, pm, lastDay, true);
        periodLabel = `Month of ${monthNames[pm]} ${py}`;
    }
    else if (period === 'TODAY') {
        startMs = istBoundaryToUtcMs(ist.year, ist.month, ist.day, false);
        endMs = istBoundaryToUtcMs(ist.year, ist.month, ist.day, true);
        const dd = String(ist.day).padStart(2, '0');
        const mm = String(ist.month + 1).padStart(2, '0');
        periodLabel = `Today (${dd}/${mm}/${ist.year})`;
    }
    else {
        const yDate = new Date(Date.UTC(ist.year, ist.month, ist.day - 1));
        const yy = yDate.getUTCFullYear();
        const ym = yDate.getUTCMonth();
        const yd = yDate.getUTCDate();
        startMs = istBoundaryToUtcMs(yy, ym, yd, false);
        endMs = istBoundaryToUtcMs(yy, ym, yd, true);
        const dd = String(yd).padStart(2, '0');
        const mm = String(ym + 1).padStart(2, '0');
        periodLabel = `Yesterday (${dd}/${mm}/${yy})`;
    }
    const generatedAtLabel = `${String(ist.day).padStart(2, '0')}/${String(ist.month + 1).padStart(2, '0')}/${ist.year} ${String(ist.hours).padStart(2, '0')}:${String(ist.minutes).padStart(2, '0')}`;
    const businessName = brandData?.displayName || brandData?.businessName || tenantData.displayName || tenantData.businessName || tenantId;
    const locsSnap = await db.collection('tenants').doc(tenantId).collection('locations').get();
    const branchLabel = locsSnap.size === 1
        ? (locsSnap.docs[0].data()?.name || 'Main Branch')
        : locsSnap.size > 1
            ? `${locsSnap.size} Branches`
            : 'Main Branch';
    const allOrders = [];
    for (const locDoc of locsSnap.docs) {
        const ordersSnap = await db
            .collection('tenants')
            .doc(tenantId)
            .collection('locations')
            .doc(locDoc.id)
            .collection('orders')
            .where('createdAt', '>=', new Date(startMs))
            .where('createdAt', '<=', new Date(endMs))
            .get();
        ordersSnap.forEach(oDoc => {
            const o = oDoc.data();
            if (String(o.status || '').toUpperCase() === 'CANCELLED')
                return;
            allOrders.push(o);
        });
    }
    const totalOrders = allOrders.length;
    const totalRevenue = allOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
    let cashTotal = 0, cashCount = 0;
    let upiTotal = 0, upiCount = 0;
    let cardTotal = 0, cardCount = 0;
    let otherTotal = 0, otherCount = 0;
    allOrders.forEach(o => {
        if (o.payments && Array.isArray(o.payments) && o.payments.length > 0) {
            o.payments.forEach((p) => {
                const m = String(p.method || '').toUpperCase();
                const amt = Number(p.amount) || 0;
                if (m.includes('CASH')) {
                    cashTotal += amt;
                    cashCount++;
                }
                else if (m.includes('UPI')) {
                    upiTotal += amt;
                    upiCount++;
                }
                else if (m.includes('CARD')) {
                    cardTotal += amt;
                    cardCount++;
                }
                else {
                    otherTotal += amt;
                    otherCount++;
                }
            });
        }
        else {
            const m = String(o.paymentMethod || 'CASH').toUpperCase();
            const amt = Number(o.totalAmount) || 0;
            if (m.includes('CASH')) {
                cashTotal += amt;
                cashCount++;
            }
            else if (m.includes('UPI')) {
                upiTotal += amt;
                upiCount++;
            }
            else if (m.includes('CARD')) {
                cardTotal += amt;
                cardCount++;
            }
            else {
                otherTotal += amt;
                otherCount++;
            }
        }
    });
    const dineInCount = allOrders.filter(o => o.tableNo && o.orderType !== 'PICKUP' && o.orderType !== 'TAKEAWAY' && o.orderType !== 'COUNTER' && !String(o.orderType || '').includes('ONLINE')).length;
    const takeawayCount = allOrders.filter(o => o.orderType === 'TAKEAWAY' || o.orderType === 'PICKUP' || o.orderType === 'COUNTER' || (!o.tableNo && !String(o.orderType || '').includes('ONLINE'))).length;
    const onlineCount = allOrders.filter(o => o.orderType === 'ONLINE_ZOMATO' || o.orderType === 'ONLINE_SWIGGY').length;
    const itemMap = new Map();
    allOrders.forEach(o => {
        if (o.items && Array.isArray(o.items)) {
            o.items.forEach((it) => {
                const rawName = String(it.itemName || it.name || 'Item').trim();
                const name = it.variantName ? `${rawName} (${it.variantName})` : rawName;
                const qty = Number(it.qty) || 1;
                const price = Number(it.price) || 0;
                const curr = itemMap.get(name) || { qty: 0, revenue: 0 };
                itemMap.set(name, { qty: curr.qty + qty, revenue: curr.revenue + (price * qty) });
            });
        }
    });
    const topItems = Array.from(itemMap.entries())
        .sort((a, b) => b[1].qty - a[1].qty)
        .slice(0, 5)
        .map(([name, d]) => ({ name, qty: d.qty, revenue: d.revenue }));
    const summary = {
        totalRevenue,
        totalOrders,
        avgOrderValue,
        cashTotal,
        cashCount,
        upiTotal,
        upiCount,
        cardTotal,
        cardCount,
        otherTotal,
        otherCount,
        dineInCount,
        takeawayCount,
        onlineCount,
        topItems,
    };
    const reportPayload = {
        tenantName: businessName,
        branchLabel,
        periodLabel,
        frequency,
        generatedAtLabel,
        summary,
    };
    return {
        businessName,
        periodLabel,
        frequency,
        summary,
        reportText: buildWhatsAppReportText(reportPayload),
        templateParams: buildFullTemplateParameters(reportPayload),
        compactTemplateParams: buildCompactTemplateParameters(reportPayload),
    };
}
exports.scheduledWhatsAppReports = functions.pubsub
    .schedule('0 0 * * *')
    .timeZone('Asia/Kolkata')
    .onRun(async () => {
    console.log('⏰ Starting 12:00 AM Automated WhatsApp Sales Report run (Asia/Kolkata)...');
    const ist = getISTParts(new Date());
    const isFirstDayOfMonth = ist.day === 1;
    try {
        const waConfig = await getWhatsAppCloudConfig();
        const tenantsSnap = await db.collection('tenants').where('status', '==', 'ACTIVE').get();
        console.log(`Found ${tenantsSnap.size} active tenants.`);
        for (const tenantDoc of tenantsSnap.docs) {
            const tenantId = tenantDoc.id;
            const tenantData = tenantDoc.data();
            const brandSnap = await db.collection('tenants').doc(tenantId).collection('branding').doc('config').get();
            const brandData = brandSnap.exists ? brandSnap.data() : {};
            const featSnap = await db.collection('tenants').doc(tenantId).collection('features').doc('config').get();
            const featData = featSnap.exists ? featSnap.data() : {};
            // Honor explicit branding toggle saved by client POS or Admin before falling back to features/config
            const isEnabled = brandData?.whatsappReportsEnabled !== undefined
                ? brandData.whatsappReportsEnabled === true
                : featData?.whatsappReportsEnabled === true;
            if (!isEnabled)
                continue;
            const frequency = (brandData?.whatsappReportFrequency || featData?.whatsappReportFrequency || 'DAILY') === 'MONTHLY'
                ? 'MONTHLY'
                : 'DAILY';
            if (frequency === 'MONTHLY' && !isFirstDayOfMonth)
                continue;
            const computed = await computeTenantSalesReport({
                tenantId,
                tenantData,
                brandData,
                period: frequency === 'MONTHLY' ? 'MONTHLY' : 'YESTERDAY',
            });
            const rawPhones = brandData?.whatsappReportsPhone || featData?.whatsappReportsPhone || tenantData.adminUsername || tenantData.phone || '';
            const recipientList = parseRecipientPhones(rawPhones);
            const deliveryResults = [];
            for (let i = 0; i < recipientList.length; i++) {
                const phone = recipientList[i];
                const res = await sendMetaCloudMessage({
                    config: waConfig,
                    toPhone: phone,
                    reportText: computed.reportText,
                    templateParams: computed.templateParams,
                    compactTemplateParams: computed.compactTemplateParams,
                    mode: waConfig.templateName ? 'TEMPLATE' : 'AUTO',
                });
                deliveryResults.push({
                    phone,
                    ok: res.ok,
                    method: res.method,
                    ...(res.messageId ? { messageId: res.messageId } : {}),
                    ...(res.error ? { error: res.error } : {}),
                });
                if (i < recipientList.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, 350));
                }
            }
            const anySent = deliveryResults.some(r => r.ok);
            const dispatchId = `dispatch-${frequency.toLowerCase()}-${Date.now()}`;
            const dispatchRecord = {
                id: dispatchId,
                tenantId,
                frequency,
                periodLabel: computed.periodLabel,
                reportText: computed.reportText,
                recipientPhones: recipientList,
                senderPhone: cleanPhoneNumber(brandData?.whatsappSenderPhone || tenantData.whatsappSenderPhone || '918985360062'),
                deliveryResults,
                metrics: {
                    totalRevenue: computed.summary.totalRevenue,
                    totalOrders: computed.summary.totalOrders,
                    avgOrderValue: computed.summary.avgOrderValue,
                },
                scheduledAt: '12:00 AM',
                status: recipientList.length === 0 ? 'NO_RECIPIENT' : anySent ? 'SENT' : 'FAILED',
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            };
            await db.collection('tenants').doc(tenantId).collection('whatsapp_dispatches').doc(dispatchId).set(dispatchRecord);
            await db.collection('tenants').doc(tenantId).collection('notifications').doc(dispatchId).set({
                title: `🌙 12:00 AM WhatsApp ${frequency === 'MONTHLY' ? 'Monthly' : 'Daily'} Report ${anySent ? 'Sent' : 'Logged'}`,
                message: `Sales summary for ${computed.periodLabel}: ₹${computed.summary.totalRevenue.toFixed(0)} (${computed.summary.totalOrders} orders) -> ${deliveryResults.filter(r => r.ok).length}/${recipientList.length} sent.`,
                type: 'WHATSAPP_REPORT',
                data: dispatchRecord,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            console.log(`✅ 12:00 AM WhatsApp report for "${computed.businessName}": ${deliveryResults.filter(r => r.ok).length}/${recipientList.length} sent.`);
        }
        console.log('🏁 12:00 AM Automated WhatsApp Sales Report run completed.');
        return null;
    }
    catch (err) {
        console.error('Error during scheduled WhatsApp report dispatch:', err);
        return null;
    }
});
/**
 * On-demand HTTPS endpoint to test sending Today's / Yesterday's Sales Report via Meta WhatsApp Cloud API.
 */
const handleSendWhatsAppTestReport = async (req, res) => {
    try {
        const { tenantId, phoneNumber, period = 'TODAY', mode = 'AUTO', phoneNumberId, accessToken, templateName, templateLanguage, } = req.body || {};
        if (!tenantId) {
            return res.status(400).json({ error: 'Missing tenantId' });
        }
        const tenantSnap = await db.collection('tenants').doc(String(tenantId).trim()).get();
        if (!tenantSnap.exists) {
            return res.status(404).json({ error: `Tenant "${tenantId}" not found` });
        }
        const tenantData = tenantSnap.data() || {};
        const brandSnap = await db.collection('tenants').doc(tenantSnap.id).collection('branding').doc('config').get();
        const brandData = brandSnap.exists ? brandSnap.data() : {};
        const featSnap = await db.collection('tenants').doc(tenantSnap.id).collection('features').doc('config').get();
        const featData = featSnap.exists ? featSnap.data() : {};
        const rawPhones = String(phoneNumber ||
            brandData?.whatsappReportsPhone ||
            featData?.whatsappReportsPhone ||
            tenantData.phone ||
            '');
        const recipients = parseRecipientPhones(rawPhones);
        if (recipients.length === 0) {
            return res.status(400).json({ error: 'No valid WhatsApp recipient phone number provided or configured on tenant.' });
        }
        const waConfig = await getWhatsAppCloudConfig({
            ...(phoneNumberId ? { phoneNumberId: String(phoneNumberId) } : {}),
            ...(accessToken ? { accessToken: String(accessToken) } : {}),
            ...(templateName !== undefined ? { templateName: String(templateName) } : {}),
            ...(templateLanguage ? { templateLanguage: String(templateLanguage) } : {}),
        });
        const computed = await computeTenantSalesReport({
            tenantId: tenantSnap.id,
            tenantData,
            brandData,
            period: period === 'YESTERDAY' ? 'YESTERDAY' : period === 'MONTHLY' ? 'MONTHLY' : 'TODAY',
        });
        const results = [];
        for (let i = 0; i < recipients.length; i++) {
            const toPhone = recipients[i];
            const sendRes = await sendMetaCloudMessage({
                config: waConfig,
                toPhone,
                reportText: computed.reportText,
                templateParams: computed.templateParams,
                compactTemplateParams: computed.compactTemplateParams,
                mode: mode === 'TEXT' || mode === 'TEMPLATE' ? mode : 'AUTO',
            });
            results.push({ phone: toPhone, ...sendRes });
            if (i < recipients.length - 1) {
                await new Promise(resolve => setTimeout(resolve, 350));
            }
        }
        const anySent = results.some(r => r.ok);
        return res.status(anySent ? 200 : 400).json({
            success: anySent,
            tenantId: tenantSnap.id,
            businessName: computed.businessName,
            periodLabel: computed.periodLabel,
            metrics: {
                totalRevenue: computed.summary.totalRevenue,
                totalOrders: computed.summary.totalOrders,
            },
            results,
            reportText: computed.reportText,
        });
    }
    catch (err) {
        console.error('sendWhatsAppTestReport error:', err);
        return res.status(500).json({ error: err.message || 'Internal server error' });
    }
};
app.all(['/whatsapp/test-report', '/api/whatsapp/test-report'], handleSendWhatsAppTestReport);
exports.sendWhatsAppTestReport = functions.https.onRequest((req, res) => {
    (0, cors_1.default)({ origin: true })(req, res, () => {
        if (req.method === 'OPTIONS') {
            res.status(204).send('');
            return;
        }
        handleSendWhatsAppTestReport(req, res);
    });
});
//# sourceMappingURL=index.js.map