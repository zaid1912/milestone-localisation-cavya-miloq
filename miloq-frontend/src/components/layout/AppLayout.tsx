import { Outlet } from "react-router-dom";
import {
  SidebarProvider,
  SidebarTrigger,
  SidebarInset
} from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { isEmbeddedMode } from "@/utils/embeddedMode";

export function AppLayout() {
  const embedded = isEmbeddedMode();

  return (
    <SidebarProvider>
      {/* Hide Miloq sidebar in embedded mode - Cavya's sidebar will be used instead */}
      {!embedded && <AppSidebar />}
      <SidebarInset className={embedded ? "ml-0" : ""}>
        {/* Hide mobile header in embedded mode */}
        {!embedded && (
          <header className="flex lg:hidden sticky top-0 z-50 h-16 shrink-0 items-center gap-2 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 px-4">
            <SidebarTrigger className="-ml-1" />
            <div className="flex-1">
              <h2 className="text-lg font-semibold">MiloQ</h2>
            </div>
          </header>
        )}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <div className="space-y-6">
            <Outlet />
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
