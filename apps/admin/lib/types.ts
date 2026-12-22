export interface AuthUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  name: string;
  role: 'superadmin' | 'admin' | 'viewer';
  status: string;
  lastLoginAt: string | null;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export type NotificationStatus = 'queued' | 'sent' | 'failed';

export interface EmailNotification {
  id: number;
  orderId: number | null;
  orderCode: string | null;
  recipient: string;
  template: string;
  subject: string;
  status: NotificationStatus;
  error: string | null;
  attempts: number;
  createdAt: string | null;
  sentAt: string | null;
}

export interface EmailNotificationDetail extends EmailNotification {
  bodyHtml: string;
}

export interface ApiKey {
  id: number;
  name: string;
  keyPrefix: string;
  role: 'admin' | 'viewer';
  permissions: string[];
  expiresAt: string | null;
  rateLimitPerMinute: number | null;
  enabled: boolean;
  createdBy: string | null;
  lastUsedAt: string | null;
  createdAt: string | null;
  revokedAt: string | null;
}


export interface ProductListItem {
  id: number;
  name: string;
  slug: string;
  description: string;
  enabled: boolean;
  featuredAsset: string | null;
  collectionId: number | null;
  collectionName: string | null;
  collectionNames: string[];
  variantCount: number;
  minPrice: number;
  maxPrice: number;
  stock: number;
  createdAt: string;
  updatedAt: string;
}

export interface Variant {
  id?: number;
  sku: string;
  name: string;
  priceCents: number;
  stockOnHand: number;
  enabled: boolean;
}

export interface Translation {
  language: string;
  name: string;
  description: string;
  slug: string;
}

export type CustomFieldEntity = 'product' | 'customer';
export type CustomFieldType = 'text' | 'number' | 'boolean' | 'select';
export type CustomFieldValues = Record<string, string | number | boolean>;

export interface CustomFieldDef {
  id: number;
  entity: CustomFieldEntity;
  key: string;
  label: string;
  type: CustomFieldType;
  required: boolean;
  options: string[];
  public: boolean;
  position: number;
  createdAt: string;
}

export interface ProductDetail {
  id: number;
  name: string;
  slug: string;
  description: string;
  language: string;
  defaultLanguage: string;
  translations: Translation[];
  customFields: CustomFieldValues;
  enabled: boolean;
  featuredAsset: string | null;
  collectionId: number | null;
  collectionName: string | null;
  collectionIds: number[];
  collections: Array<{ id: number; name: string; slug: string | null }>;
  createdAt: string;
  updatedAt: string;
  variants: Variant[];
  facetValues: Array<{
    id: number;
    name: string;
    code: string;
    facetId: number;
    facetName: string;
    facetCode: string;
  }>;
  facetValueIds: number[];
}

export interface FacetValue {
  id: number;
  name: string;
  code: string;
  productCount: number;
}

export interface Facet {
  id: number;
  name: string;
  code: string;
  description: string;
  language?: string;
  translations?: Translation[];
  valueCount: number;
  productCount: number;
  values: FacetValue[];
  createdAt: string;
}

export interface AssetItem {
  id: number;
  name: string;
  sourceUrl: string;
  previewUrl: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  fileSize: number | null;
  usageCount: number;
  createdAt: string;
}

export interface Promotion {
  id: number;
  name: string;
  code: string;
  description: string;
  enabled: boolean;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  appliesTo: 'order' | 'product';
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usageCount: number;
  status: 'active' | 'scheduled' | 'expired' | 'disabled';
  createdAt: string;
}

export interface Collection {
  id: number;
  name: string;
  slug: string;
  description: string;
  language?: string;
  translations?: Translation[];
  parentId: number | null;
  depth: number;
  path: string;
  productCount: number;
}

export interface OrderListItem {
  id: number;
  code: string;
  state: string;
  paymentState: string;
  fulfillmentState: string;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  currency: string;
  couponCodes?: string[];
  shippingMethodCode?: string | null;
  paymentMethodCode?: string | null;
  placedAt: string | null;
  createdAt: string;
  customerId: number | null;
  customerName: string;
  customerEmail: string | null;
  lineCount: number;
}

export interface OrderLine {
  id: number;
  sku: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  discountCents: number;
  fulfilledQuantity: number;
  refundedQuantity: number;
  totalCents: number;
}

export interface OrderFulfillment {
  id: number;
  code: string;
  state: string;
  carrier: string | null;
  trackingNumber: string | null;
  createdBy: string | null;
  createdAt: string | null;
  lines: Array<{ orderLineId: number; sku: string; name: string; quantity: number }>;
}

export interface OrderRefund {
  id: number;
  amountCents: number;
  reason: string | null;
  state: string;
  createdBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface OrderRedemption {
  id: number;
  promotionId: number;
  name: string;
  code: string;
  discountCents: number;
  reversedAt: string | null;
}

export interface OrderEvent {
  id: number;
  type: string;
  message: string;
  author: string | null;
  createdAt: string;
}

export interface OrderTransition {
  id: string;
  label: string;
  to: string;
  tone: 'primary' | 'neutral' | 'danger';
}

export interface Address {
  id: number;
  fullName: string;
  street: string;
  city: string;
  province: string | null;
  postalCode: string | null;
  country: string;
  phone: string | null;
  isDefault: boolean;
}

export interface OrderDetail extends OrderListItem {
  lines: OrderLine[];
  events: OrderEvent[];
  fulfillments: OrderFulfillment[];
  refunds: OrderRefund[];
  promotions: OrderRedemption[];
  shippingAddress: Address | null;
  transitions: OrderTransition[];
}

export interface OrderFormOptions {
  customers: Array<{ id: number; email: string; name: string }>;
  variants: Array<{
    id: number;
    sku: string;
    name: string;
    priceCents: number;
    stockOnHand: number;
  }>;
  shippingMethods: Array<{
    code: string;
    name: string;
    calculator: string;
    rateCents: number;
    minOrderCents: number;
  }>;
  paymentMethods: Array<{ code: string; name: string }>;
  taxRate: number;
  currency: string;
}

export interface OrderListResponse extends Paginated<OrderListItem> {
  stateCounts: Record<string, number>;
  states: string[];
}

export interface CustomerListItem {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  name: string;
  phone: string | null;
  orderCount: number;
  totalSpentCents: number;
  lastOrderAt: string | null;
  groups: string[];
  createdAt: string;
}

export interface CustomerDetail extends Omit<CustomerListItem, 'groups'> {
  addresses: Address[];
  customFields: CustomFieldValues;
  orders: Array<{
    id: number;
    code: string;
    state: string;
    totalCents: number;
    placedAt: string | null;
  }>;
  groups: Array<{ id: number; name: string }>;
}

export interface CustomerGroup {
  id: number;
  name: string;
  description: string;
  memberCount: number;
  createdAt: string;
}

export interface CustomerGroupMember {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  name: string;
  joinedAt: string;
}

export interface CustomerGroupDetail extends CustomerGroup {
  members: CustomerGroupMember[];
}

export interface ShippingMethod {
  id: number;
  code: string;
  name: string;
  description: string;
  calculator: 'flat-rate' | 'free' | 'weight-based';
  rateCents: number;
  minOrderCents: number;
  estimatedDelivery: string;
  enabled: boolean;
  createdAt: string;
}

export interface PaymentMethod {
  id: number;
  code: string;
  name: string;
  description: string;
  handler: PaymentHandler;
  testMode: boolean;
  enabled: boolean;
  createdAt: string;
}

export type PaymentHandler =
  | 'stripe'
  | 'cod'
  | 'bank-transfer'
  | 'paypal'
  | 'alipay'
  | 'wechat-pay';

export interface CnPaymentProvider {
  provider: 'alipay' | 'wechat-pay';
  displayName: string;
  appId: string;
  merchantId: string;
  notifyUrl: string;
  sandbox: boolean;
  enabled: boolean;
  configured: boolean;
  methodCount: number;
  enabledMethodCount: number;
  updatedAt: string | null;
}

export interface CnPaymentIntent {
  id: number;
  provider: 'alipay' | 'wechat-pay';
  orderCode: string | null;
  amountCents: number;
  currency: string;
  status: 'pending' | 'paid';
  qrPayload: string;
  signature: string;
  expiresAt: string;
  paidAt: string | null;
  createdAt: string;
}

export interface Plugin {
  id: number;
  key: string;
  name: string;
  description: string;
  version: string;
  author: string;
  category: 'payment' | 'operations' | 'marketing' | 'analytics' | string;
  builtin: boolean;
  installed: boolean;
  enabled: boolean;
  installedAt: string | null;
  createdAt: string;
  homepage: string | null;
  permissions: string[];
  dependencies: string[];
  routePrefix: string | null;
  hasPage: boolean;
  jobTypes: string[];
  navigation: Array<{ href: string; label: string; icon: string; section?: string }>;
  configSchema: Array<{
    key: string;
    label: string;
    type: 'text' | 'number' | 'boolean' | 'select';
    required?: boolean;
    options?: string[];
    defaultValue?: string;
    hint?: string;
  }>;
}

export interface PluginNavigation {
  sections: Array<{
    label: string;
    items: Array<{ href: string; label: string; icon: string; pluginKey: string }>;
  }>;
}

export interface TaxCategory {
  id: number;
  name: string;
  isDefault: boolean;
  rateCount: number;
  createdAt: string;
}

export interface TaxRate {
  id: number;
  name: string;
  categoryId: number;
  categoryName: string;
  zone: string;
  rate: number;
  enabled: boolean;
  createdAt: string;
}

export interface GlobalSettingsResponse {
  settings: Record<string, string>;
  items: Array<{ key: string; value: string; updatedAt: string }>;
}


export interface DashboardMetric {
  revenueCents: number;
  orders: number;
  newCustomers: number;
  averageOrderCents: number;
  revenueDelta: number | null;
  ordersDelta: number | null;
  customersDelta: number | null;
  averageOrderDelta: number | null;
}

export interface DashboardData {
  currency: string;
  range: { days: number; from: string; to: string };
  metrics: DashboardMetric;
  series: Array<{ day: string; revenueCents: number; orders: number }>;
  topProducts: Array<{
    variantId: number;
    name: string;
    sku: string;
    quantity: number;
    revenueCents: number;
  }>;
  orderStates: Array<{ state: string; count: number }>;
  lowStock: Array<{
    id: number;
    name: string;
    sku: string;
    stockOnHand: number;
    productId: number;
    productName: string;
  }>;
  recentOrders: Array<{
    id: number;
    code: string;
    state: string;
    totalCents: number;
    placedAt: string | null;
    customerName: string;
    customerEmail: string | null;
  }>;
  activity: Array<{
    id: number;
    type: string;
    message: string;
    author: string | null;
    createdAt: string;
    orderCode: string;
    orderId: number;
  }>;
}

export interface AdminUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  name: string;
  role: 'superadmin' | 'admin' | 'viewer';
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Channel {
  id: number;
  code: string;
  name: string;
  currency: string;
  defaultLanguage: string;
  taxIncluded: boolean;
  supportEmail: string | null;
  description: string | null;
  isDefault: boolean;
  productCount: number;
  orderCount: number;
  createdAt: string;
}

export interface RoleInfo {
  id: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface SystemStatus {
  database: { driver: 'postgres' | 'pglite'; connected: boolean };
  redis: { mode: 'redis' | 'memory'; connected: boolean; lastError: string | null };
  queue: {
    pending: number;
    running: number;
    processed: number;
    failed: number;
    recent: Array<{
      id: string;
      type: string;
      payload: Record<string, unknown>;
      createdAt: string;
      attempts: number;
      status: 'pending' | 'running' | 'done' | 'failed';
      lastError: string | null;
      finishedAt: string | null;
    }>;
    failedJobs: Array<{
      id: string;
      type: string;
      payload: Record<string, unknown>;
      attempts: number;
      maxAttempts: number;
      lastError: string | null;
      createdAt: string;
      finishedAt: string | null;
    }>;
  };
  migrations: Array<{ version: string; name: string; appliedAt: string | null }>;
  counts: { products: number; customers: number; orders: number; administrators: number };
  runtime: { node: string; uptimeSeconds: number; memoryMb: number; env: string };
}
