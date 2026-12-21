/** Customer group list, group form drawer, members drawer and delete dialog. */
const messages: Record<string, string> = {
  // Group form drawer
  'Edit customer group': '编辑客户分组',
  'New customer group': '新建客户分组',
  'Groups let you target promotions and segment your customer base.':
    '分组可用于定向发放促销，并对客户群进行分层。',
  'A group name is required': '分组名称为必填项',
  'Customer group updated': '客户分组已更新',
  'Customer group created': '客户分组已创建',
  'Save changes': '保存更改',
  'Create group': '创建分组',
  'Cancel': '取消',
  'Group name': '分组名称',
  'VIP customers': 'VIP 客户',
  'Description': '描述',
  'Visible only in the admin panel.': '仅在管理后台可见。',

  // Members drawer
  'Customer group': '客户分组',
  'Manage the customers in this group.': '管理该分组中的客户。',
  'Add a customer': '添加客户',
  'Search by name or email…': '按姓名或邮箱搜索…',
  'Searching…': '搜索中…',
  'No matching customers': '没有匹配的客户',
  'In group': '已在分组中',
  'Add': '添加',
  'Members': '成员',
  'No customers in this group yet.': '该分组暂无客户。',
  'joined {date}': '加入于 {date}',
  'Remove {name}': '移除 {name}',
  'Customer added to group': '客户已添加到分组',
  'Could not add customer': '无法添加客户',
  'Customer removed from group': '客户已从分组移除',
  'Could not remove customer': '无法移除客户',

  // List header + summary
  'Customer groups': '客户分组',
  'Segment customers for promotions, pricing and targeted campaigns.':
    '按客户分群，用于促销、定价与定向推广。',
  '{count} groups': '{count} 个分组',
  'New group': '新建分组',
  'Groups': '客户分组',
  'Memberships': '成员关系',
  'Largest group': '最大分组',
  'All groups': '全部分组',
  'Members can belong to more than one group.': '客户可以同时属于多个分组。',
  'No customer groups yet': '暂无客户分组',
  'Create a group to start segmenting your customers.': '创建分组，开始对客户进行分群。',

  // Table
  'Group': '分组',
  'Created': '创建时间',
  'Actions': '操作',
  'Manage members': '管理成员',
  'Edit {name}': '编辑 {name}',
  'Delete {name}': '删除 {name}',

  // Delete dialog + toasts
  'Delete customer group': '删除客户分组',
  'Customers keep their records; only the group assignment is removed.':
    '客户记录保留，仅移除分组归属。',
  'Delete group': '删除分组',
  'Remove': '移除',
  'and its {count} memberships?': '及其 {count} 个成员关系？',
  'Customer group deleted': '客户分组已删除',
  'Could not delete group': '无法删除分组',
};

export default messages;
