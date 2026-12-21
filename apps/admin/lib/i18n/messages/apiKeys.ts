/**
 * API key management strings for the settings page.
 */
const apiKeys: Record<string, string> = {
  'API keys': 'API 密钥',
  'Programmatic access without sharing an administrator session.':
    '无需共享管理员会话即可进行程序化访问。',
  'Create API key': '新建 API 密钥',
  'No API keys yet': '还没有 API 密钥',
  'Create a key for scripts, integrations or reporting jobs.': '为脚本、集成或报表任务创建密钥。',
  'Key name': '密钥名称',
  'Key role': '密钥角色',
  'Read only': '只读',
  'Read and write': '读写',
  'The secret is shown once. Store it in your secret manager.': '密钥只显示一次，请存入密钥管理系统。',
  'Copy key': '复制密钥',
  'Copied to clipboard': '已复制到剪贴板',
  'Revoke {name}': '撤销 {name}',
  'Revoked keys stop working immediately.': '撤销后密钥立即失效。',
  Revoke: '撤销',
  Revoked: '已撤销',
  'Last used': '最近使用',
  'Never used': '从未使用',
  'Created by': '创建人',
  'API key created': 'API 密钥已创建',
  'API key revoked': 'API 密钥已撤销',
  'Could not create the API key': 'API 密钥创建失败',
  'Could not revoke the API key': 'API 密钥撤销失败',
  'Send it as x-api-key or Authorization: Bearer <key>.': '通过 x-api-key 或 Authorization: Bearer <key> 传递。',
};

export default apiKeys;
