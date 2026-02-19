import { Outlet, NavLink } from "react-router-dom";
import { TourButton } from "@/components/tour/TourButton";
import { isEmbeddedMode } from "@/utils/embeddedMode";
import {
  LayoutDashboard,
  FolderOpen,
  Plus,
  Settings,
  LogOut,
  BarChart3,
} from "lucide-react";
import { useAuthStore } from "@/store/useAuthStore";

const navigation = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "Projects", url: "/projects", icon: FolderOpen },
  { title: "New Project", url: "/new-project", icon: Plus },
];

const adminNavigation = [
  { title: "Usage", url: "/admin/usage", icon: BarChart3 },
  { title: "Settings", url: "/settings", icon: Settings },
];

export function AppLayout() {
  const embedded = isEmbeddedMode();
  const logout = useAuthStore((state) => state.logout);
  const user = useAuthStore((state) => state.user);

  const handleLogout = () => {
    logout();
    if (isEmbeddedMode()) {
      window.location.href = "http://localhost:3001";
    } else {
      window.location.href = "/login";
    }
  };

  // Hide Miloq sidebar in embedded mode (use Cavya sidebar instead)
  if (embedded) {
    return (
      <main className="flex-1 overflow-y-auto p-4 lg:p-6">
        <div className="space-y-6">
          <Outlet />
        </div>
        <TourButton />
      </main>
    );
  }

  // Standalone mode with Miloq sidebar
  return (
    <div className="min-h-screen flex relative">
      {/* Fixed Sidebar - Always visible on desktop */}
      <div className="hidden lg:flex flex-col fixed w-64 h-full bg-background border-r border-border">
        {/* Logo */}
        <div className="p-6 border-b border-border">
          <img
            src="/Logo-bg-removed.png"
            alt="MiloQ"
            className="w-32 h-auto mx-auto"
          />
        </div>

        {/* Main Navigation */}
        <nav className="flex-1 p-4 space-y-1">
          {navigation.map((item) => (
            <NavLink
              key={item.url}
              to={item.url}
              end={item.url === "/"}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  isActive
                    ? "bg-primary text-primary-foreground font-medium"
                    : "hover:bg-accent hover:text-accent-foreground"
                }`
              }
            >
              <item.icon className="w-5 h-5" />
              {item.title}
            </NavLink>
          ))}

          {/* Admin Section */}
          {user?.role === "admin" && (
            <>
              <div className="pt-4 pb-2">
                <p className="px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Admin
                </p>
              </div>
              {adminNavigation.map((item) => (
                <NavLink
                  key={item.url}
                  to={item.url}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                      isActive
                        ? "bg-primary text-primary-foreground font-medium"
                        : "hover:bg-accent hover:text-accent-foreground"
                    }`
                  }
                >
                  <item.icon className="w-5 h-5" />
                  {item.title}
                </NavLink>
              ))}
            </>
          )}
        </nav>

        {/* Logout Button */}
        <div className="p-4 border-t border-border">
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm w-full hover:bg-accent hover:text-accent-foreground transition-colors"
          >
            <LogOut className="w-5 h-5" />
            Sign out
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 lg:ml-64">
        <main className="p-4 lg:p-6">
          <div className="space-y-6">
            <Outlet />
          </div>
        </main>
      </div>
      <TourButton />
    </div>
  );
}
