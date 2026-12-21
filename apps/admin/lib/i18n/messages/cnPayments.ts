/**
 * Alipay / WeChat Pay plugin strings. Kept in a dedicated chunk so the plugin
 * can be removed or promoted to a standalone package without touching the
 * core payment dictionary.
 */
const cnPayments: Record<string, string> = {
  'Chinese wallets': '中国本地支付',
  'Alipay + WeChat Pay': '支付宝 + 微信',
  'Alipay / WeChat Pay': '支付宝 / 微信支付',
  'QR payments for Chinese wallets. Sandbox intents can be generated and settled from this page.':
    '面向中国本地钱包的扫码支付。可在此生成沙箱支付意图并模拟结算。',
  Alipay: '支付宝',
  'WeChat Pay': '微信支付',
  Sandbox: '沙箱',
  'Live mode': '生产',
  'App ID': 'App ID',
  'Merchant ID': '商户号',
  'Notify URL': '回调地址',
  'Checkout methods': '可用方式',
  Configure: '配置',
  'Configure {name}': '配置 {name}',
  'Test payment': '测试支付',
  'Test {name} payment': '测试{name}支付',
  'Needs credentials': '待填写凭证',
  configured: '已配置',
  'Not set': '未设置',
  'Save provider': '保存配置',
  'Provider updated': '渠道配置已更新',
  'Recent sandbox payments': '最近沙箱支付',
  'No sandbox payments yet. Generate one from a provider above.':
    '暂无沙箱支付记录，可从上方渠道生成一笔。',
  'Mark as paid': '模拟支付成功',
  'Payment marked as paid': '已标记为支付成功',
  'Could not mark the payment as paid': '标记支付失败',
  Paid: '已支付',
  Pending: '待支付',
  'QR payload': '二维码内容',
  Signature: '签名',
  Copy: '复制',
  'Copied to clipboard': '已复制到剪贴板',
  'Copy failed': '复制失败',
  Details: '详情',
  'Amount (CNY)': '金额（元）',
  'Order code': '订单号',
  'Leave blank to generate one automatically.': '留空将自动生成。',
  'Enter an amount greater than zero': '请输入大于 0 的金额',
  'Generate QR intent': '生成二维码',
  'Sandbox payment created': '沙箱支付已创建',
  'Creates a sandbox QR intent that never reaches the real network.':
    '创建沙箱二维码支付意图，不会访问真实支付网络。',
  'Expires {time}': '过期时间 {time}',
  'Alipay uses the 16-digit app ID; WeChat Pay uses the wx app ID.':
    '支付宝填 16 位应用 ID，微信支付填 wx 开头的应用 ID。',
  'PID for Alipay, mchid for WeChat Pay.': '支付宝填 PID，微信支付填 mchid。',
  'HTTPS endpoint that receives payment callbacks.': '接收支付回调的 HTTPS 地址。',
  'Sandbox issues test intents; live capture requires the provider SDK.':
    '沙箱模式仅生成测试意图；生产收款需要渠道 SDK 与证书。',
  'Allow new payments through this provider': '允许通过该渠道发起新支付',
  'Credentials are stored in the workspace database and never sent back in full.':
    '凭证保存在工作区数据库中，接口不会回传完整内容。',
};

export default cnPayments;
