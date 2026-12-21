/** Order list, detail panel and transition dialog. */
const messages: Record<string, string> = {
  // List header + filters
  'Orders': '订单',
  'Track and progress every order through the pipeline.': '跟踪并推进每笔订单的流转。',
  '{count} orders': '{count} 个订单',
  'Refresh': '刷新',
  'All': '全部',
  'Awaiting payment': '等待付款',
  'Authorized': '已授权',
  'Paid': '已支付',
  'Shipped': '已发货',
  'Delivered': '已送达',
  'Cancelled': '已取消',
  'Search order code, customer or email…': '搜索订单号、客户或邮箱…',
  'No orders here': '暂无订单',
  'Try another state filter or search term.': '试试其他状态筛选或搜索词。',

  // Table
  'Order': '订单',
  'Customer': '客户',
  'Items': '商品数',
  'Total': '合计',
  'Payment': '支付',
  'Fulfilment': '履约',
  'State': '状态',

  // Detail header
  'Order not found': '未找到该订单',
  'Back to orders': '返回订单列表',
  'Placed {date} · {count} line items · {currency}': '下单于 {date} · {count} 件商品 · {currency}',
  'This order was cancelled. Stock was restored and the payment record is void.':
    '该订单已取消，库存已恢复，支付记录已作废。',

  // Line items
  'Line items': '订单行',
  '{count} items': '{count} 件商品',
  'Item': '商品',
  'Unit price': '单价',
  'Qty': '数量',
  'Subtotal': '小计',
  'Shipping': '运费',
  'Tax': '税费',

  // Side panels
  'Timeline': '时间线',
  'Immutable event history': '不可变更的事件记录',
  'System': '系统',
  'No customer attached': '未关联客户',
  'Open customer': '查看客户',
  'Shipping address': '收货地址',
  'No address on file': '暂无地址记录',
  'Amount': '金额',
  'Placed': '下单时间',

  // Transition dialog + toasts
  'Order cancelled': '订单已取消',
  'Order updated': '订单已更新',
  'Transition failed': '状态流转失败',
  'Update order': '更新订单',
  'Move the order from {from} to {to}.': '将订单从 {from} 变更为 {to}。',
  'Cancel': '取消',
  'Apply': '应用',
  'Note (optional)': '备注（可选）',
  'Stored on the order timeline and visible to operators.': '将记录在订单时间线上，运营人员可见。',
  'e.g. Tracking number added': '例如：已添加物流单号',

  'Add items and place order': '添加商品并下单',
  'Place order': '提交订单',
  'Authorize payment': '授权付款',
  'Settle payment': '结算付款',
  'Mark as shipped': '标记为已发货',
  'Mark as delivered': '标记为已送达',
  'Cancel order': '取消订单',
};

export default messages;
