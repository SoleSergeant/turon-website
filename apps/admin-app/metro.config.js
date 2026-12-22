// The rules the website's admin uses (apps/mun/src/lib) are shared, not copied: "@/…" points there.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const mun = path.resolve(__dirname, '../mun/src');
const OWN = {
  '@/integrations/supabase/client': path.resolve(__dirname, 'src/supabase.ts'),
  '@/lib/domains': path.resolve(__dirname, 'src/domains.ts'),
};
config.watchFolders = [mun];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
config.resolver.resolveRequest = (context, name, platform) => {
  const target = OWN[name] ?? (name.startsWith('@/') ? path.join(mun, name.slice(2)) : name);
  return context.resolveRequest(context, target, platform);
};
module.exports = config;
