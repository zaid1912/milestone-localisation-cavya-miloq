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
  X as CloseIcon,
  LucideMail,
  MessageSquare,
  FileSearch,
  Languages,
  LayoutDashboard,
  Home,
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
};

const NavItem = ({
  item,
  pathname,
  setIsDialogOpen,
}: {
  item: NavItemType;
  pathname: string;
  setIsDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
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

  return (
    <Link
      key={item.href}
      href={item.href}
      onClick={handleClick}
      className={`flex items-center space-x-3 px-3 py-2 text-[14px] rounded-lg transition-colors ${
        pathname === item.href
          ? "bg-border text-popover-foreground font-bold"
          : "text-secondary hover:text-popover hover:bg-accent-foreground"
      }`}
    >
      <item.icon className="w-5 h-5" />
      <span>{item.title}</span>
    </Link>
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
  const isMiloqRoute = pathname.startsWith('/miloq');

  // Miloq-specific navigation items (shown when on /miloq route)
  const miloqNavItems = [
    { title: "Back to Home", href: "/welcome", icon: Home },
    { title: "Dashboard", href: "/miloq", icon: LayoutDashboard },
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
    { title: "Style Guide Generator", href: "/style-guide", icon: FileText },
    { title: "Glossary Generator", href: "/glossary", icon: Book },
    { title: "Smart Document Analyser", href: "/analyser", icon: FileSearch },
    { title: "Miloq QA", href: "/miloq", icon: Languages },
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
  const currentAdminItems = isMiloqRoute ? miloqAdminItems : adminNavItems;

  if (loading) {
    return <LoadingState />;
  }

  const Sidebar = () => {
    return (
      <>
        <nav className="space-y-2 flex-1 overflow-y-auto">
          {currentNavItems.map((item) => (
            <NavItem
              key={item.href}
              item={item}
              pathname={pathname}
              setIsDialogOpen={setIsDialogOpen}
            />
          ))}

          <>
            {currentAdminItems.length ? (
              <>
                <p className="uppercase font-semibold text-[11px] px-3 text-zinc-700 -tracking-tighter py-1">
                  {isMiloqRoute ? 'Admin' : 'Admin'}
                </p>
                {currentAdminItems.map((item) => (
                  <NavItem
                    key={item.href}
                    item={item}
                    pathname={pathname}
                    setIsDialogOpen={setIsDialogOpen}
                  />
                ))}
              </>
            ) : null}
          </>
        </nav>

        <CreditsDisplay setIsDialogOpen={setIsDialogOpen} />
        {supportNavItems.length > 0 ? (
          <div className="mt-auto border-t border-zinc-200 py-1">
            {supportNavItems.map((item) => (
              <SimpleNavItem key={item.href} item={item} />
            ))}
          </div>
        ) : null}
        <div className="mt-auto border-t border-zinc-200 pt-4">
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => setIsProfileOpen(!isProfileOpen)}
              className="flex items-center w-full px-3 py-2 text-[14px] text-secondary hover:text-popover hover:bg-accent-foreground transition-colors rounded-lg justify-between"
            >
              <div className="flex items-center space-x-3 w-full overflow-hidden">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-zinc-300 flex items-center justify-center text-zinc-700">
                  {user?.email?.charAt(0).toUpperCase()}
                </div>
                <TooltipProvider>
                  <Tooltip delayDuration={300}>
                    <TooltipTrigger asChild>
                      <span className="font-medium truncate max-w-[calc(100%-80px)] inline-block">
                        {user?.firstName && user?.lastName
                          ? `${user.firstName} ${user.lastName}`
                          : user?.fullName || user?.email}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent className="bg-zinc-700 text-zinc-100 border-zinc-700 mb-5">
                      <p>{user?.email}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
            </button>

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
      {/* Sidebar: hidden on mobile and hidden when viewing Miloq */}
      {!isMiloqRoute && (
        <div className="hidden lg:flex flex-col fixed w-64 h-full text-zinc-900 pl-2 py-2 pr-0">
          <div className="mb-8">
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
          </div>

          <Sidebar />
        </div>
      )}

      {/* Mobile Header with Menu Trigger - Also shown on desktop for Miloq route */}
      <div className={`${isMiloqRoute ? 'flex' : 'flex lg:hidden'} fixed w-full items-center bg-white py-3 px-4 border-b z-40`}>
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
        className={`flex-1 mt-[62px] ${
          isMiloqRoute ? 'lg:mt-[62px] lg:left-0' : 'lg:mt-0 lg:left-64'
        } bg-background overflow-hidden inset-y-0 lg:fixed right-0 transition-opacity duration-300 ${
          isDialogOpen
            ? "opacity-50 pointer-events-none lg:opacity-100 lg:pointer-events-auto"
            : ""
        }`}
      >
        <div className={`${
          isMiloqRoute
            ? 'h-screen w-full' // Full screen for Miloq, no borders/padding
            : 'm-2 h-[calc(100vh-74px)] lg:h-[calc(100vh-16px)] border bg-white rounded-xl'
        } flex flex-col`}>
          <main className={`${
            isMiloqRoute
              ? 'p-0' // No padding for Miloq
              : 'p-4 lg:p-6 !pb-0'
          } overflow-y-auto flex-1 overscroll-contain`}>
            {children}
          </main>
        </div>
      </div>
    </div>
    </>
  );
};

export default DashboardLayout;
