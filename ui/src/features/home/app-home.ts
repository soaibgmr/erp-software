import { useAuth } from "@/app/auth";
import { usePlatformToken } from "@/features/platform/api";

// Where a signed-in visitor's app starts: the shop dashboard, or the platform admin console.
// null when nobody is signed in (the landing page then offers Log in / Sign up).
export function useAppHome(): "/dashboard" | "/admin" | null {
  const { status } = useAuth();
  const { token } = usePlatformToken();
  if (status === "signed-in") return "/dashboard";
  if (token) return "/admin";
  return null;
}
