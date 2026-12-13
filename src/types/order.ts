import type AuditEntry from './audit_entry';
import type OrderCancellation from './order_cancellation';
import type OrderCustomerSnapshot from './order_customer_snapshot';
import type OrderItem from './order_item';
import type OrderStatus from './order_status';
import type OrderType from './order_type';
import type PaymentMethod from './payment_method';
import type PaymentStatus from './payment_status';

export default interface Order {
  _id: string;
  /** Server-issued public invoice reference. Absent until the order is saved. */
  verificationCode?: string;
  /** Resets to 1 every day (Pakistan time). An order taken offline shows a device number like "A-3" until it syncs. */
  dailyToken: number | string;
  /** The branch that took the order. */
  branchId: string;
  customerId?: string;
  /** Present only for orders initiated through a connected restaurant WhatsApp number. */
  whatsappPhone?: string;
  whatsappPhoneNumberId?: string;
  /** Customer snapshot; a named walk-in may have no saved id or phone. */
  customer?: OrderCustomerSnapshot;
  type: OrderType;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  taxRate: number;
  tax: number;
  deliveryFee: number;
  serviceChargeType?: 'percentage' | 'fixed';
  serviceChargeValue?: number;
  serviceCharge?: number;
  total: number;
  /** How the customer paid. Empty until they pay; tax is added then. */
  paymentMethod?: PaymentMethod;
  payments?: { method: PaymentMethod | 'khata'; amount: number }[];
  paymentStatus: PaymentStatus;
  tableId?: string;
  /** The table's name when the order was placed. */
  tableName?: string;
  area?: string;
  address?: string;
  rider?: string;
  /** Name of the person who placed the order. */
  takenBy?: string;
  /** The Pakistan-time day it counts on (YYYY-MM-DD). */
  dayKey?: string;
  /** Set when the order was cancelled: who, when and why. */
  cancellation?: OrderCancellation;
  createdAt: string;
  /** When the server last saved it; the app asks for what changed after it. */
  updatedAt?: string;
  /** Made on the device that took the order (see `utils/own_orders`). */
  clientId?: string;
  /** Taken without internet and still waiting on this device to be sent. */
  pendingSync?: boolean;
  /** Payment recorded locally, not yet confirmed by the server. */
  paymentPendingSync?: boolean;
  /** Activity and change history of the order. */
  entries?: AuditEntry[];
}
