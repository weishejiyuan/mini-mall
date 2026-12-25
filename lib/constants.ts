export const USER_ROLES = ['ADMIN', 'CUSTOMER'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAID',
  'SHIPPED',
  'COMPLETED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PRODUCT_SORTS = ['default', 'price_asc', 'price_desc'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const SESSION_COOKIE_NAME = 'mini_mall_session';
export const DEFAULT_PRODUCT_IMAGE = '/images/default-product.svg';
export const DEFAULT_RECEIVER = {
  receiverName: '测试买家',
  receiverPhone: '13800138000',
  receiverAddress: '北京市海淀区测试路 88 号',
} as const;
