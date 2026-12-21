import common from './common';
import shell from './shell';
import auth from './auth';
import dashboard from './dashboard';
import format from './format';
import products from './products';
import orders from './orders';
import customers from './customers';
import promotions from './promotions';
import catalog from './catalog';
import configuration from './configuration';
import groups from './groups';
import settings from './settings';
import cnPayments from './cnPayments';
import plugins from './plugins';
import notifications from './notifications';
import apiKeys from './apiKeys';

const zhMessages: Record<string, string> = {
  ...common,
  ...shell,
  ...auth,
  ...dashboard,
  ...format,
  ...products,
  ...orders,
  ...customers,
  ...promotions,
  ...catalog,
  ...configuration,
  ...groups,
  ...settings,
  ...cnPayments,
  ...plugins,
  ...notifications,
  ...apiKeys,
};

export { zhMessages };
