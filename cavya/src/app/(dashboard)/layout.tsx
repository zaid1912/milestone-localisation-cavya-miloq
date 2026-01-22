"use client";

import type React from "react";
import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  FileText,
  Book,
  LogOut,
  Table2,
  BarChartIcon as ChartColumn,
  BookText,
  Bot,
  KeyRound,
  Users2Icon,
  Activity,
  Menu as MenuIcon,
  ArrowLeft,
  X as CloseIcon,
  LucideMail,
  MessageSquare,
  FileSearch,
  Languages,
  Home,
  ArrowRight,
} from "lucide-react";
import Image from "next/image";
import { useUser } from "@/contexts/UserContext";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import LoadingState from "@/components/shared/LoadingState";
import CreditsDisplay from "@/components/shared/CreditsDisplay";
import RoleSelectionModal from "@/components/auth/RoleSelectionModal";

type NavItemType = {
  href: string;
  title: string;
  icon: React.ElementType;
  isProminent?: boolean; // For highlighting special nav items like "Back to Home"
  badge?: string;
};

const NavItem = ({
  item,
  pathname,
  setIsDialogOpen,
  isCollapsed = false,
}: {
  item: NavItemType;
  pathname: string;
  setIsDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isCollapsed?: boolean;
}) => {
  const router = useRouter();

  const handleClick = (e: React.MouseEvent) => {
    if (pathname === item.href) {
      e.preventDefault(); // prevent Next.js from doing its usual routing
      // router.replace(item.href); // triggers reload
      window.location.href = item.href; // full browser reload
    } else {
      router.push(item.href); // normal navigation
    }
    setIsDialogOpen(false);
  };

  // Special styling for prominent items (like "Back to Home" in Miloq)
  const prominentStyles = item.isProminent
    ? "bg-teal/100 border border-teal/90 hover:bg-teal/90"
    : "";

  return (
    <TooltipProvider>
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <Link
            key={item.href}
            href={item.href}
            onClick={handleClick}
            className={`flex items-center ${
              isCollapsed ? "justify-center px-2" : "space-x-3 px-3"
            } py-2 text-[14px] rounded-lg transition-colors ${
              item.isProminent
                ? prominentStyles + " text-white "
                : pathname === item.href
                  ? "bg-border text-popover-foreground font-bold"
                  : "text-secondary hover:text-popover hover:bg-accent-foreground"
            }`}
          >
            <item.icon className="w-5 h-5 flex-shrink-0" />
            {!isCollapsed && (
              <span className="flex items-center gap-2 justify-center align-middle">
                {item.title}
                {item.badge && (
                  <span className="px-2 py-0.5 text-[11px] font-bold bg-teal/90 text-white rounded-full uppercase tracking-wide">
                    {item.badge}
                  </span>
                )}
              </span>
            )}
          </Link>
        </TooltipTrigger>
        {isCollapsed && (
          <TooltipContent
            side="right"
            className="bg-zinc-700 text-zinc-100 border-zinc-700"
          >
            <p>{item.title}</p>
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );
};

const SimpleNavItem = ({ item }: { item: NavItemType }) => {
  return (
    <Link
      key={item.href}
      href={item.href}
      target="_blank"
      className={`flex items-center space-x-3 px-3 py-2 text-[14px] rounded-lg transition-colors text-secondary hover:text-popover hover:bg-accent-foreground`}
    >
      <item.icon className="w-5 h-5" />
      <span>{item.title}</span>
    </Link>
  );
};

// Custom animated overlay component
const AnimatedOverlay = ({
  isOpen,
  onClose,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) => {
  const [shouldRender, setShouldRender] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
    } else {
      const timer = setTimeout(() => setShouldRender(false), 300);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  if (!shouldRender) return null;

  return (
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/20 transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />

      {/* Slide-in menu */}
      <div
        className={`fixed inset-y-0 left-0 w-80 max-w-[85vw] bg-background shadow-xl transform transition-transform duration-300 ease-out ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col h-full p-4">{children}</div>
      </div>
    </div>
  );
};

const DashboardLayout = ({ children }: { children: React.ReactNode }) => {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout, refreshUser } = useUser();
  const isSuperAdmin = user?.role === "superadmin";
  const isMarketing = user?.role === "marketing";
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [roleModalLoading, setRoleModalLoading] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Check if user needs to select a role (all non-admin users without role)
  useEffect(() => {
    if (user && user.role !== "superadmin" && !user.userRoleLabel) {
      setShowRoleModal(true);
    }
  }, [user]);

  const handleRoleSubmit = async (role: string) => {
    setRoleModalLoading(true);

    try {
      const response = await fetch("/api/auth/update-role", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ userRoleLabel: role }),
      });

      if (response.ok) {
        await refreshUser(); // Refresh user context to get updated role
        setShowRoleModal(false);
      } else {
        console.error("Failed to update role");
      }
    } catch (error) {
      console.error("Error updating role:", error);
    } finally {
      setRoleModalLoading(false);
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: { target: unknown }) => {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target as Node)
      ) {
        setIsProfileOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [profileRef]);

  // Close menu on escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isDialogOpen) {
        setIsDialogOpen(false);
      }
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isDialogOpen]);

  // Prevent body scroll when menu is open
  useEffect(() => {
    if (isDialogOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }

    return () => {
      document.body.style.overflow = "";
    };
  }, [isDialogOpen]);

  // Hide Cavya sidebar when viewing Miloq (embedded app has its own navigation)
  const isMiloqRoute = pathname.startsWith("/miloq");

  // Miloq-specific navigation items (shown when on /miloq route)
  const miloqNavItems = [
    { title: "Back to Home", href: "/welcome", icon: Home, isProminent: true },
    { title: "Projects", href: "/miloq/projects", icon: FileText },
    { title: "New Project", href: "/miloq/new-project", icon: FileText },
  ];

  // Miloq admin items (shown when on /miloq route and user is admin)
  const miloqAdminItems = [
    { title: "Usage", href: "/miloq/admin/usage", icon: ChartColumn },
    { title: "Settings", href: "/miloq/settings", icon: Table2 },
  ];

  // Main Cavya navigation items
  const navItems = [
    { title: "CavyaQA", href: "/miloq", icon: Languages, badge: "beta" },
    { title: "Style Guide Generator", href: "/style-guide", icon: FileText },
    { title: "Glossary Generator", href: "/glossary", icon: Book },
    { title: "Smart Document Analyser", href: "/analyser", icon: FileSearch },
    { title: "Your Activity", href: "/history", icon: Activity },
  ];

  // Define admin navigation items first (before using them)
  const userMgmt = {
    title: "User Management",
    href: "/user-dashboard",
    icon: Users2Icon,
    admin: true,
  };
  const usageRpt = {
    title: "Usage Report",
    href: "/usage",
    icon: ChartColumn,
    admin: true,
  };
  const marketingItems = [userMgmt, usageRpt];

  const supportNavItems = isSuperAdmin
    ? []
    : [
        {
          title: "Support",
          href: "mailto:support@cavya.ai",
          icon: LucideMail,
          admin: false,
        },
        {
          title: "Feedback",
          href: "https://cavya.ai/feedback/",
          icon: MessageSquare,
          admin: false,
        },
      ];
  const adminNavItems = isSuperAdmin
    ? [
        userMgmt,
        {
          title: "Prompt Management",
          href: "/prompts",
          icon: Table2,
          admin: true,
        },
        usageRpt,
        {
          title: "Document Types",
          href: "/document-types",
          icon: BookText,
          admin: true,
        },
        {
          title: "AI Providers",
          href: "/settings",
          icon: Bot,
          admin: true,
        },
      ]
    : isMarketing
      ? marketingItems
      : [];

  // Use Miloq navigation if on Miloq route, otherwise use Cavya navigation
  const currentNavItems = isMiloqRoute ? miloqNavItems : navItems;
  const currentAdminItems = isMiloqRoute
    ? isSuperAdmin
      ? miloqAdminItems
      : []
    : adminNavItems;

  if (loading) {
    return <LoadingState />;
  }

  const Sidebar = ({ isCollapsed = false }: { isCollapsed?: boolean }) => {
    return (
      <>
        <nav className="space-y-2 flex-1 overflow-y-auto">
          {currentNavItems.map((item) => (
            <NavItem
              key={item.href}
              item={item}
              pathname={pathname}
              setIsDialogOpen={setIsDialogOpen}
              isCollapsed={isCollapsed}
            />
          ))}

          <>
            {currentAdminItems.length ? (
              <>
                {!isCollapsed && (
                  <p className="uppercase font-semibold text-[11px] px-3 text-zinc-700 -tracking-tighter py-1">
                    {isMiloqRoute ? "Admin" : "Admin"}
                  </p>
                )}
                {currentAdminItems.map((item) => (
                  <NavItem
                    key={item.href}
                    item={item}
                    pathname={pathname}
                    setIsDialogOpen={setIsDialogOpen}
                    isCollapsed={isCollapsed}
                  />
                ))}
              </>
            ) : null}
          </>
        </nav>

        {!isCollapsed && <CreditsDisplay setIsDialogOpen={setIsDialogOpen} />}
        {supportNavItems.length > 0 && !isCollapsed ? (
          <div className="mt-auto border-t border-zinc-200 py-1">
            {supportNavItems.map((item) => (
              <SimpleNavItem key={item.href} item={item} />
            ))}
          </div>
        ) : null}
        <div className="mt-auto border-t border-zinc-200 pt-4">
          <div className="relative" ref={profileRef}>
            <TooltipProvider>
              <Tooltip delayDuration={300}>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => setIsProfileOpen(!isProfileOpen)}
                    className={`flex items-center w-full ${
                      isCollapsed ? "justify-center px-2" : "px-3 space-x-3"
                    } py-2 text-[14px] text-secondary hover:text-popover hover:bg-accent-foreground transition-colors rounded-lg`}
                  >
                    <div className="flex-shrink-0 w-8 h-8 rounded-full bg-zinc-300 flex items-center justify-center text-zinc-700">
                      {user?.email?.charAt(0).toUpperCase()}
                    </div>
                    {!isCollapsed && (
                      <span className="font-medium truncate max-w-[calc(100%-80px)] inline-block">
                        {user?.firstName && user?.lastName
                          ? `${user.firstName} ${user.lastName}`
                          : user?.fullName || user?.email}
                      </span>
                    )}
                  </button>
                </TooltipTrigger>
                {isCollapsed && (
                  <TooltipContent
                    side="right"
                    className="bg-zinc-700 text-zinc-100 border-zinc-700"
                  >
                    <p>{user?.email}</p>
                  </TooltipContent>
                )}
              </Tooltip>
            </TooltipProvider>

            {isProfileOpen && (
              <div className="absolute bottom-full mb-2 left-0 w-full bg-accent-foreground rounded-lg drop-shadow-xl py-2 z-50 animate-in slide-in-from-bottom-2 duration-200">
                <button
                  onClick={() => {
                    router.push("/profile-settings");
                    setIsProfileOpen(false);
                    setIsDialogOpen(false);
                  }}
                  className="flex items-center h-full space-x-3 px-3 py-2 w-full text-popover text-left hover:text-secondary hover:bg-background transition-colors"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Profile Settings</span>
                </button>
                <div className="border-t border-zinc-700"></div>
                <button
                  onClick={() => {
                    logout();
                    router.push("/");
                    setIsProfileOpen(false);
                    setIsDialogOpen(false);
                  }}
                  className="flex items-center space-x-3 px-3 py-2 w-full text-popover text-left hover:text-secondary hover:bg-background transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </>
    );
  };

  return (
    <>
      <RoleSelectionModal
        isOpen={showRoleModal}
        onSubmit={handleRoleSubmit}
        loading={roleModalLoading}
        isMandatory={true}
      />

      <div className="min-h-screen flex relative">
        {/* Sidebar: Always visible on desktop */}
        <div
          className={`hidden lg:flex flex-col fixed h-full text-zinc-900 pl-2 py-2 pr-2 bg-background shadow-sm transition-all duration-300 ${
            isSidebarCollapsed ? "w-20" : "w-64"
          }`}
        >
          <div className="mb-8 relative">
            {!isSidebarCollapsed && (
              <h1
                onClick={() => router.push("/welcome")}
                className="text-xl font-bold mt-4 flex cursor-pointer flex-1 items-center justify-center align-middle"
              >
                <Image
                  src="/cavya-ai-cropped-bgremoved.png"
                  alt="Cavya Logo"
                  width={150}
                  height={150}
                  priority
                />
              </h1>
            )}
            <button
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              className={`p-2 hover:bg-gray-100 rounded-md transition-colors ${
                isSidebarCollapsed
                  ? "mt-4 mx-auto block"
                  : "absolute top-4 right-2"
              }`}
              aria-label={
                isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
              }
            >
              {isSidebarCollapsed ? (
                <ArrowRight className="w-5 h-5" />
              ) : (
                <ArrowLeft className="w-5 h-5" />
              )}
            </button>
          </div>

          <Sidebar isCollapsed={isSidebarCollapsed} />
        </div>

        {/* Mobile Header with Menu Trigger - Only on mobile */}
        <div className="flex lg:hidden fixed w-full items-center bg-white py-3 px-4 border-b z-40">
          <button
            aria-label="Open menu"
            onClick={() => setIsDialogOpen(true)}
            className="p-1 hover:bg-gray-100 rounded-md transition-colors"
          >
            <MenuIcon className="w-6 h-6" />
          </button>

          <div
            className="w-full flex justify-center cursor-pointer"
            onClick={() => router.push("/welcome")}
          >
            <Image
              src="/cavya-ai-cropped-bgremoved.png"
              alt="Cavya Logo"
              width={120}
              height={120}
              priority
            />
          </div>
        </div>

        {/* Animated Mobile Menu */}
        <AnimatedOverlay
          isOpen={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
        >
          {/* Menu Header */}
          <div className="flex justify-between items-center mb-6">
            <div
              className="flex items-center cursor-pointer"
              onClick={() => {
                router.push("/welcome");
                setIsDialogOpen(false);
              }}
            >
              <Image
                src="/cavya-ai-cropped-bgremoved.png"
                alt="Cavya Logo"
                width={80}
                height={80}
                priority
              />
            </div>
            <button
              aria-label="Close menu"
              onClick={() => setIsDialogOpen(false)}
              className="p-2 hover:bg-gray-100 rounded-md transition-colors"
            >
              <CloseIcon className="w-6 h-6" />
            </button>
          </div>

          {/* Menu Content */}
          <div className="flex-1 flex flex-col">
            <Sidebar />
          </div>
        </AnimatedOverlay>

        {/* Main content area */}
        <div
          className={`flex-1 mt-[62px] lg:mt-0 bg-background overflow-hidden inset-y-0 lg:fixed right-0 transition-all duration-300 rounded-lg my-4 ${
            isSidebarCollapsed ? "lg:left-20" : "lg:left-64"
          } ${
            isDialogOpen
              ? "opacity-50 pointer-events-none lg:opacity-100 lg:pointer-events-auto"
              : ""
          }`}
        >
          <div className="m-2 h-[calc(100vh-74px)] lg:h-[calc(100vh-16px)] border bg-white rounded-xl flex flex-col overflow-hidden">
            <main
              className={`${
                isMiloqRoute
                  ? "p-0" // No padding for Miloq
                  : "p-4 lg:p-6 !pb-0"
              } overflow-y-auto flex-1 overscroll-contain`}
            >
              {children}
            </main>
          </div>
        </div>
      </div>
    </>
  );
};

export default DashboardLayout;
