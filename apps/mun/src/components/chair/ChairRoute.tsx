import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Loader2 } from 'lucide-react';
import { LoadFailedPage } from '@/components/LoadFailed';

interface ChairRouteProps {
  children: React.ReactNode;
}

export default function ChairRoute({ children }: ChairRouteProps) {
  const [loading, setLoading] = useState(true);
  const [isChair, setIsChair] = useState(false);
  const [failed, setFailed] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const checkChairRole = async () => {
      try {
        // Get current user
        const { data: { session } } = await supabase.auth.getSession();
        const user = session?.user;
        if (!user) {
          setIsChair(false);
          setLoading(false);
          return;
        }

        // Check if user is an admin with chair role
        const { data: adminUser, error } = await supabase
          .from('admin_users')
          .select('role')
          .eq('email', (user.email || '').toLowerCase())
          .eq('is_active', true)
          .maybeSingle();

        // Not being able to ask is not the same as not being a chair.
        if (error) throw error;
        if (!adminUser) {
          setIsChair(false);
          setLoading(false);
          return;
        }

        // Allow chair / co-chair (the role intended for this dashboard), plus
        // SG and legacy admin/superadmin for QA + override access.
        // Academics and registration are explicitly NOT allowed here.
        const allowedRoles = [
          'chair', 'co-chair', 'co_chair',
          'sg', 'admin', 'superadmin', 'director',
        ];
        const userRole = (adminUser as any)?.role?.toLowerCase();
        const isChairOrAdmin = userRole && allowedRoles.includes(userRole);
        setIsChair(!!isChairOrAdmin);
        setLoading(false);
      } catch (error) {
        console.error('Error checking chair role:', error);
        setFailed(true);
        setLoading(false);
      }
    };

    checkChairRole();
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F6FB]">
        <Loader2 className="h-8 w-8 animate-spin text-[#013399]" role="status" aria-label="Loading" />
      </div>
    );
  }

  if (failed) return <LoadFailedPage />;

  if (!isChair && !loading) {
    const isChairSubdomain = window.location.hostname.startsWith('chair.');
    return <Navigate to={isChairSubdomain ? "/" : "/chair-login"} state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
