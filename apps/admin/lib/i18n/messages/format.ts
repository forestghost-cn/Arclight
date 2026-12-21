/** Formatters: order states, relative time and empty values. */
const messages: Record<string, string> = {
  Draft: '草稿',
  'Adding items': '添加商品中',
  'Awaiting payment': '等待付款',
  'Payment authorized': '付款已授权',
  'Payment settled': '付款已结算',
  'Partially shipped': '部分发货',
  Shipped: '已发货',
  'Partially delivered': '部分送达',
  Delivered: '已送达',
  Cancelled: '已取消',
  'just now': '刚刚',
  '{count}m ago': '{count} 分钟前',
  '{count}h ago': '{count} 小时前',
  '{count}d ago': '{count} 天前',
  Pending: '待处理',
  Authorized: '已授权',
  Settled: '已结算',
  Declined: '已拒付',
};

export default messages;
