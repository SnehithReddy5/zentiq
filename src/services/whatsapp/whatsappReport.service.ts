import { Linking, Platform } from 'react-native';
import { Order } from '../../types/order.types';
import { OrderSummaryExcelService } from '../excel/orderSummaryExcel.service';
import { getBaseItemName } from '../../utils/itemDisplay';
import { toast } from '../../utils/toast';

export interface WhatsAppReportOptions {
  orders: Order[];
  tenantName?: string;
  locationName?: string;
  periodLabel: string;
  phoneNumber?: string;
  frequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY';
}

export class WhatsAppReportService {
  /**
   * Sanitizes phone number: strips spaces, dashes, parentheses.
   * If 10-digit Indian number, prepends country code 91.
   */
  static cleanPhoneNumber(phone?: string): string {
    if (!phone) return '';
    let cleaned = phone.replace(/[^0-9+]/g, '');
    if (cleaned.startsWith('+')) {
      cleaned = cleaned.substring(1);
    }
    // If standard 10-digit mobile number, default to India code +91
    if (cleaned.length === 10) {
      cleaned = '91' + cleaned;
    }
    return cleaned;
  }

  /**
   * Extracts clean phone numbers from comma/semicolon/newline separated string
   */
  static extractPhoneNumbers(phoneInput?: string): string[] {
    if (!phoneInput) return [];
    return phoneInput
      .split(/[,;\n]/)
      .map(p => this.cleanPhoneNumber(p.trim()))
      .filter(p => p.length >= 10);
  }

  /**
   * Builds an attractive, formatted WhatsApp message summary
   */
  static generateReportMessage(options: WhatsAppReportOptions): string {
    const {
      orders,
      tenantName = 'Our Restaurant',
      locationName = 'Main Branch',
      periodLabel,
      frequency = 'DAILY'
    } = options;

    const isCancelled = (o: any) => String(o.status || '').toUpperCase() === 'CANCELLED';
    const validOrders = orders.filter(o => !isCancelled(o));

    const totalOrders = validOrders.length;
    const totalDiscount = validOrders.reduce((sum, o) => sum + (Number(o.discount) || 0), 0);
    const netCollected = validOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const totalRevenue = netCollected + totalDiscount;
    const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

    // Payment Breakdown
    let cashTotal = 0;
    let cashCount = 0;
    let upiTotal = 0;
    let upiCount = 0;
    let cardTotal = 0;
    let cardCount = 0;
    let otherTotal = 0;
    let otherCount = 0;

    validOrders.forEach(o => {
      if (o.payments && Array.isArray(o.payments) && o.payments.length > 0) {
        o.payments.forEach(p => {
          const method = String(p.method || '').toUpperCase();
          const amt = Number(p.amount) || 0;
          if (method.includes('CASH')) {
            cashTotal += amt;
            cashCount++;
          } else if (method.includes('UPI')) {
            upiTotal += amt;
            upiCount++;
          } else if (method.includes('CARD')) {
            cardTotal += amt;
            cardCount++;
          } else {
            otherTotal += amt;
            otherCount++;
          }
        });
      } else {
        const method = String(o.paymentMethod || 'CASH').toUpperCase();
        const amt = Number(o.totalAmount) || 0;
        if (method.includes('CASH')) {
          cashTotal += amt;
          cashCount++;
        } else if (method.includes('UPI')) {
          upiTotal += amt;
          upiCount++;
        } else if (method.includes('CARD')) {
          cardTotal += amt;
          cardCount++;
        } else {
          otherTotal += amt;
          otherCount++;
        }
      }
    });

    // Order Types
    const dineInCount = validOrders.filter(
      o => o.tableNo && o.orderType !== 'PICKUP' && o.orderType !== 'TAKEAWAY' && !o.orderType?.includes('ONLINE')
    ).length;
    const takeawayCount = validOrders.filter(o => o.orderType === 'TAKEAWAY' || o.orderType === 'PICKUP').length;
    const onlineCount = validOrders.filter(
      o => o.orderType === 'ONLINE_ZOMATO' || o.orderType === 'ONLINE_SWIGGY'
    ).length;

    // Top Selling Items (Aggregate by item name)
    const itemMap = new Map<string, { qty: number; revenue: number }>();
    validOrders.forEach(o => {
      if (o.items && Array.isArray(o.items)) {
        o.items.forEach(it => {
          const name = getBaseItemName(it.itemName || (it as any).name || 'Item');
          const qty = Number(it.qty) || 1;
          const price = Number(it.price) || 0;
          const curr = itemMap.get(name) || { qty: 0, revenue: 0 };
          itemMap.set(name, { qty: curr.qty + qty, revenue: curr.revenue + (price * qty) });
        });
      }
    });

    const topItems = Array.from(itemMap.entries())
      .sort((a, b) => b[1].qty - a[1].qty)
      .slice(0, 5);

    const now = new Date();
    const formattedTimestamp = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    const freqBadge = frequency === 'MONTHLY' ? '🗓️ MONTHLY AUDIT' : frequency === 'WEEKLY' ? '📅 WEEKLY REVIEW' : '☀️ DAILY SALES';

    let msg = `📊 *ZENTIQ POS - SALES REPORT*\n`;
    msg += `🏷️ *Type:* ${freqBadge}\n`;
    msg += `🏪 *Store:* ${tenantName} (${locationName})\n`;
    msg += `📅 *Period:* ${periodLabel}\n`;
    msg += `⏰ *Generated:* ${formattedTimestamp}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

    msg += `💰 *Gross Sales:* ₹${totalRevenue.toFixed(2)}\n`;
    if (totalDiscount > 0) {
      msg += `🏷️ *Overall Discount:* -₹${totalDiscount.toFixed(2)}\n`;
      msg += `💵 *Net Collected:* ₹${netCollected.toFixed(2)}\n`;
    }
    msg += `🧾 *Completed Orders:* ${totalOrders}\n`;
    msg += `📈 *Avg Order Value:* ₹${avgOrderValue.toFixed(2)}\n\n`;

    msg += `💳 *Tender Breakdown:*\n`;
    if (cashTotal > 0) msg += `• 💵 *Cash:* ₹${cashTotal.toFixed(2)} (${cashCount} parts)\n`;
    if (upiTotal > 0) msg += `• 📱 *UPI:* ₹${upiTotal.toFixed(2)} (${upiCount} parts)\n`;
    if (cardTotal > 0) msg += `• 💳 *Card:* ₹${cardTotal.toFixed(2)} (${cardCount} parts)\n`;
    if (otherTotal > 0) msg += `• 🔄 *Other:* ₹${otherTotal.toFixed(2)} (${otherCount} parts)\n`;
    if (cashTotal === 0 && upiTotal === 0 && cardTotal === 0 && otherTotal === 0) {
      msg += `• None recorded\n`;
    }
    msg += `\n`;

    msg += `🍽️ *Order Distribution:*\n`;
    msg += `• 🪑 Dine-In: ${dineInCount} orders\n`;
    msg += `• 🛍️ Takeaway / Pickup: ${takeawayCount} orders\n`;
    if (onlineCount > 0) {
      msg += `• 🛵 Online (Zomato / Swiggy): ${onlineCount} orders\n`;
    }
    msg += `\n`;

    if (topItems.length > 0) {
      msg += `⭐ *Top Selling Items:*\n`;
      topItems.forEach(([name, data], idx) => {
        msg += `${idx + 1}. *${name}* - ${data.qty} sold (₹${data.revenue.toFixed(0)})\n`;
      });
      msg += `\n`;
    }

    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `✨ _Generated automatically via Zentiq POS_`;

    return msg;
  }

  /**
   * Shares report directly via WhatsApp DeepLink / Web URL.
   * On Windows Electron: Uses shell.openExternal to launch cleanly in default browser / WhatsApp Desktop.
   * On Mobile: Uses native WhatsApp deep link with web wa.me fallback.
   */
  static async shareReport(options: WhatsAppReportOptions): Promise<boolean> {
    try {
      const message = this.generateReportMessage(options);
      const encodedMessage = encodeURIComponent(message);
      const recipientPhones = this.extractPhoneNumbers(options.phoneNumber);
      const targetPhone = recipientPhones[0] || '';

      // WhatsApp URL targets
      const nativeUrl = targetPhone
        ? `whatsapp://send?phone=${targetPhone}&text=${encodedMessage}`
        : `whatsapp://send?text=${encodedMessage}`;

      const webUrl = targetPhone
        ? `https://wa.me/${targetPhone}?text=${encodedMessage}`
        : `https://wa.me/?text=${encodedMessage}`;

      // 1. Electron on Windows Desktop: Open natively in default browser or WhatsApp Desktop via shell.openExternal
      const electronBridge = typeof window !== 'undefined' ? (window as any).electronPrinter : null;
      if (electronBridge && typeof electronBridge.openExternal === 'function') {
        const res = await electronBridge.openExternal(webUrl);
        if (res && res.success === false) {
          throw new Error(res.error || 'Failed to launch external browser');
        }
        return true;
      }

      // 2. Standard Web Browser
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined') {
          window.open(webUrl, '_blank');
          return true;
        }
      }

      // 3. Native Android / iOS
      const canOpen = await Linking.canOpenURL(nativeUrl).catch(() => false);
      if (canOpen) {
        await Linking.openURL(nativeUrl);
        return true;
      } else {
        await Linking.openURL(webUrl);
        return true;
      }
    } catch (err: any) {
      console.warn('WhatsApp share error:', err);
      toast.error(`Could not open WhatsApp: ${err.message}`, 'WhatsApp Error');
      return false;
    }
  }
}

