/** Promotion list, create/edit drawer and delete dialog. */
const messages: Record<string, string> = {
  // List header + summary cards
  'Promotions': '促销',
  'Coupon campaigns and automatic discounts for the channel.': '渠道的优惠券活动与自动折扣。',
  '{count} promotions': '{count} 个促销',
  'New promotion': '新建促销',
  'All': '全部',
  'Active': '已启用',
  'Scheduled': '待开始',
  'Expired': '已过期',
  'Disabled': '已禁用',

  // Filters + empty state
  'Search name or coupon code…': '搜索名称或优惠码…',
  'No promotions match': '没有符合条件的促销',
  'Create a coupon campaign or clear the filters.': '创建优惠券活动，或清除筛选条件。',

  // Table
  'Promotion': '促销',
  'Discount': '折扣',
  'Applies to': '适用范围',
  'Window': '有效期',
  'Usage': '使用量',
  'Status': '状态',
  'Actions': '操作',
  '{value}% off': '立减 {value}%',
  '{amount} off': '立减 {amount}',
  'Order': '订单',
  'Product': '商品',
  'Always on': '长期有效',
  'until {date}': '至 {date}',
  'no end date': '无结束日期',
  'Toggle {code}': '切换 {code}',
  'Edit': '编辑',
  'Delete': '删除',

  // Create / edit drawer
  'Edit promotion': '编辑促销',
  'Coupon codes are matched case-insensitively at checkout.': '优惠码在结账时不区分大小写。',
  'Cancel': '取消',
  'Save changes': '保存更改',
  'Create promotion': '创建促销',
  'Name': '名称',
  'Welcome discount': '欢迎折扣',
  'Coupon code': '优惠码',
  'Whole order': '整单',
  'Specific products': '指定商品',
  'Description': '描述',
  'Discount type': '折扣类型',
  'Percentage': '按比例',
  'Fixed amount': '固定金额',
  'Percentage off': '折扣比例',
  'Amount off (USD)': '优惠金额 (USD)',
  'Between 1 and 100': '请输入 1 到 100',
  'Starts': '开始日期',
  'Leave blank to start immediately': '留空表示立即开始',
  'Ends': '结束日期',
  'Leave blank for no end date': '留空表示无结束日期',
  'Usage limit': '使用次数上限',
  'Leave blank for unlimited': '留空表示不限次数',
  'Enabled': '已启用',
  'Available at checkout': '结账时可用',
  'A promotion name and coupon code are required': '促销名称和优惠码为必填项',
  'Enter a discount value greater than zero': '请输入大于零的折扣值',

  // Toasts
  'Promotion updated': '促销已更新',
  'Promotion created': '促销已创建',
  'Promotion paused': '促销已暂停',
  'Promotion enabled': '促销已启用',
  'Could not update promotion': '无法更新促销',
  'Promotion deleted': '促销已删除',
  'Could not delete promotion': '无法删除促销',

  // Delete dialog
  'Delete promotion': '删除促销',
  'Historical orders keep their totals; the code stops working immediately.':
    '历史订单金额不受影响，该优惠码将立即失效。',
  'Remove': '移除',
};

export default messages;
