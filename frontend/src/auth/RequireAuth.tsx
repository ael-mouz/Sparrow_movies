import { Navigate, Outlet, useLocation } from 'react-router';
import { useMe } from './useAuth';

export function RequireAuth() {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) return <p className="m-auto text-white/60">…</p>;
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <Outlet />;
}

export function GuestOnly() {
  const me = useMe();
  if (me.isPending) return <p className="m-auto text-white/60">…</p>;
  if (me.data) return <Navigate to="/library" replace />;
  return <Outlet />;
}
