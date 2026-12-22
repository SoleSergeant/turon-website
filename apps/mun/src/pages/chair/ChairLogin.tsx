import PanelSignIn from '@/components/admin/PanelSignIn';

const ROLES = ['chair', 'co-chair', 'co_chair', 'director', 'superadmin'];
const home = () => (window.location.hostname.startsWith('chair.') ? '/dashboard' : '/chair-dashboard');

export default function ChairLogin() {
  return (
    <PanelSignIn
      subdomain="chair" title="Chair sign-in" tabTitle="Chair sign in · TuronMUN"
      intro="Run your committee: delegates, position papers and the live session."
      allows={role => ROLES.includes(role)} home={home} googleNext="/dashboard"
      denied="This account isn't set up as a chair. Use the email you applied with, or write to the TuronMUN team."
    />
  );
}
