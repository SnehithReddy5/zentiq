export type OrderType = 'DINE_IN' | 'PICKUP' | 'TAKEAWAY' | 'ONLINE_ZOMATO' | 'ONLINE_SWIGGY' | 'COUNTER' | 'dine-in' | 'pickup';

export type OrderStatus = 'RUNNING' | 'COMPLETED' | 'CANCELLED' | 'running' | 'completed' | 'cancelled';

export type PaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';

export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'OTHER' | 'ZOMATO_PAY' | 'SWIGGY_PAY';

export interface OrderPayment {
  id: string;
  method: PaymentMethod;
  amount: number;
  timestamp: any;
  reference?: string;
}

export interface SelectedCustomizationOption {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  price: number;
}

export interface OrderItem {
  id?: string;
  orderId?: string;
  itemId: string;
  variantId?: string;
  itemName: string;
  variantName?: string;
  selectedOptions?: SelectedCustomizationOption[];
  customizationKey?: string;
  qty: number;
  sentQty?: number;
  price: number;
  note?: string;
  baseItemId?: string; // Links variant cart item back to master inventory item
  portionDeduction?: number; // Stock deduction per 1 unit sold (e.g. 0.5 kg)
}

export interface RemovedOrderItemLog {
  itemId: string;
  itemName: string;
  variantName?: string;
  removedQty: number;
  price: number;
  reason: string;
  removedBy: string;
  removedByRole?: string;
  removedAt: string;
  stage?: 'PRE_PRINT' | 'POST_PRINT';
}

export interface OrderAuditEntry {
  action: 'CREATED' | 'KOT_SENT' | 'BILL_PRINTED' | 'ITEM_ADDED' | 'ITEM_QTY_INCREASED' | 'ITEM_REMOVED' | 'ITEM_QTY_REDUCED' | 'DISCOUNT_APPLIED' | 'SETTLED' | 'CANCELLED';
  message: string;
  reason?: string;
  actorName: string;
  actorRole?: string;
  timestamp: string;
  meta?: Record<string, any>;
}

export interface Order {
  id: string;
  orderNumber?: number;
  kotNo: number;
  tenantId?: string;
  locationId?: string;
  locationName?: string;
  orderType: OrderType;
  tableId?: string | null;
  tableNo: number; // 0 for pickup/takeaway or table-free dine-in
  captainId: string;
  captainName: string;
  status: OrderStatus;
  paymentStatus?: PaymentStatus;
  paymentMethod?: PaymentMethod;
  payments?: OrderPayment[];
  items: OrderItem[];
  removedItems?: RemovedOrderItemLog[];
  auditLog?: OrderAuditEntry[];
  cancelReason?: string;
  cancelledBy?: string;
  cancelledByRole?: string;
  cancelledAt?: any;
  subtotal?: number;
  tax?: number;
  discount?: number;
  totalAmount: number;
  isDirect?: boolean;
  specialNote?: string;
  createdBy?: string;
  aggregatorOrderId?: string;
  aggregatorPlatform?: 'ZOMATO' | 'SWIGGY';
  customerName?: string;
  customerPhone?: string;
  deliveryRiderName?: string;
  deliveryRiderPhone?: string;
  billPrinted?: boolean;
  billPrintedAt?: any;
  billNo?: number;
  billRequested?: boolean;
  orderSource?: string;
  createdAt: any;
  updatedAt?: any;
}
