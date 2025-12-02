import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Home, FolderOpen, Settings } from "lucide-react";

export function Header() {
  const location = useLocation();

  const isActive = (path: string) => {
    if (path === "/") {
      return location.pathname === "/";
    }
    return location.pathname.startsWith(path);
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 h-header bg-background/95 backdrop-blur-sm border-b border-border">
      <div className="container flex h-full items-center justify-between">
        <div className="flex items-center space-x-6">
          <Link to="/" className="flex items-center">
            <div className="w-10 h-10 flex items-center justify-center">
              <img
                src="/Logo_bg_removed.png"
                alt="Logo"
                className="w-10 h-10 object-contain"
              />
            </div>
          </Link>

          <nav className="hidden md:flex items-center space-x-1">
            <Button
              variant={isActive("/") ? "secondary" : "ghost"}
              size="sm"
              asChild
            >
              <Link to="/">
                <Home className="w-4 h-4 mr-2" />
                Dashboard
              </Link>
            </Button>

            <Button
              variant={isActive("/projects") ? "secondary" : "ghost"}
              size="sm"
              asChild
            >
              <Link to="/projects">
                <FolderOpen className="w-4 h-4 mr-2" />
                Projects
              </Link>
            </Button>
          </nav>
        </div>

        <div className="flex items-center space-x-2">
          <Button variant="ghost" size="sm">
            <Settings className="w-4 h-4" />
          </Button>

          <Button variant="secondary" asChild>
            <Link to="/new-project">New Project</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
