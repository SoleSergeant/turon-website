import PanelSignIn from '@/components/admin/PanelSignIn';

const home = () => {
  if (window.location.hostname.startsWith('admin.')) return '/today';
  return new URLSearchParams(window.location.search).get('subdomain') === 'admin' ? '/today?subdomain=admin' : '/admin/today';
};

export default function AdminLogin() {
  return (
    <PanelSignIn
      subdomain="admin" title="Turon admin" tabTitle="Sign in · Turon Admin"
      intro="Sign in with the email an owner added for you."
      allows={() => true} home={home} googleNext="/today"
      denied="This account has no admin access. Ask an owner to add it."
    />
  );
}
