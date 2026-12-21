/**
 * Plugin manager strings. Kept in a dedicated chunk so the catalogue page and
 * future plugin-specific copy stay together.
 */
const plugins: Record<string, string> = {
  Plugins: '插件',
  'Install, enable and remove modules that extend the workspace.': '安装、启用与卸载扩展模块。',
  '{count} installed': '已安装 {count} 个',
  Catalogue: '插件总数',
  Installed: '已安装',
  Available: '可安装',
  'All plugins': '全部插件',
  'Search plugins…': '搜索插件…',
  'No plugins match your filters': '没有符合筛选条件的插件',
  'Adjust the filter or search for another module.': '调整筛选条件，或搜索其他模块。',
  'Built-in': '内置',
  'Built-in plugins cannot be uninstalled': '内置插件不可卸载',
  'Not installed': '未安装',
  Install: '安装',
  Uninstall: '卸载',
  'Uninstall {name}': '卸载 {name}',
  'The plugin is removed from the workspace. Existing data stays untouched.':
    '插件将从工作区移除，已有数据不受影响。',
  'Plugin installed': '插件已安装',
  'Plugin uninstalled': '插件已卸载',
  'Plugin enabled': '插件已启用',
  'Plugin disabled': '插件已停用',
  'Could not update the plugin': '插件更新失败',
  'Installed {date}': '安装于 {date}',
  'Download orders CSV': '导出订单 CSV',
  payment: '支付',
  operations: '运营',
  marketing: '营销',
  analytics: '分析',
  'Order CSV export': '订单 CSV 导出',
};

export default plugins;
