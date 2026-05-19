import { useEffect, useState, useMemo, useCallback } from "react";
import { Link } from "react-router-dom";
import { useProjectStore } from "@/store/useProjectStore";
import { useAuthStore } from "@/store/useAuthStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination } from "@/components/ui/pagination";
import { getProjectStatusConfig } from "@/lib/statusConfig";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Plus,
  FolderOpen,
  Search,
  Filter,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Trash2,
  X,
} from "lucide-react";
import { Project } from "@/lib/types";
import { projectsApi, ArchivedProject } from "@/lib/api";
import { DeleteConfirmationDialog } from "@/components/ui/DeleteConfirmationDialog";
import { toast } from "@/hooks/use-toast";
import { extractErrorMessage } from "@/utils/errorUtils";

type SortField =
  | "project"
  | "client"
  | "progress"
  | "status"
  | "creator"
  | "created"
  | "updated";
type SortDirection = "asc" | "desc";

export default function ProjectsList() {
  usePageTitle("Projects");
  const { projects, isLoading, loadProjects, deleteProject, pagination } =
    useProjectStore();
  const { user } = useAuthStore();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [creatorFilter, setCreatorFilter] = useState("all");
  const [sortField, setSortField] = useState<SortField>("created");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(15);

  const [showDeleted, setShowDeleted] = useState(false);
  const [archivedProjects, setArchivedProjects] = useState<ArchivedProject[]>(
    [],
  );

  // Delete functionality state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    // Load all projects without pagination to enable proper filtering
    loadProjects();
  }, [loadProjects]);

  const handlePageChange = useCallback((page: number) => {
    setCurrentPage(page);
  }, []);

  // Delete functionality handlers
  const handleDeleteClick = useCallback((project: Project) => {
    setProjectToDelete(project);
    setDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!projectToDelete) return;

    setIsDeleting(true);
    try {
      await deleteProject(projectToDelete.id);
      toast({
        title: "Project deleted successfully",
        description: `Project "${projectToDelete.name}" has been deleted.`,
      });
    } catch (error: any) {
      const errorMessage = extractErrorMessage(
        error,
        "Failed to delete project",
      );
      toast({
        title: "Failed to delete project",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
      setDeleteDialogOpen(false);
      setProjectToDelete(null);
    }
  }, [projectToDelete, deleteProject]);

  const handleDeleteCancel = useCallback(() => {
    setDeleteDialogOpen(false);
    setProjectToDelete(null);
  }, []);

  // Clear filters function
  const handleClearFilters = useCallback(() => {
    setSearchTerm("");
    setStatusFilter("all");
    setCreatorFilter("all");
    setSortField("created");
    setSortDirection("desc");

    toast({
      title: "Filters cleared",
      description: "All filters have been reset to show all projects.",
    });
  }, []);

  // Check if any filters are active
  const hasActiveFilters = useMemo(() => {
    return (
      searchTerm !== "" ||
      statusFilter !== "all" ||
      creatorFilter !== "all" ||
      sortField !== "created" ||
      sortDirection !== "desc"
    );
  }, [searchTerm, statusFilter, creatorFilter, sortField, sortDirection]);

  // Count active filters
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchTerm !== "") count++;
    if (statusFilter !== "all") count++;
    if (creatorFilter !== "all") count++;
    if (sortField !== "created" || sortDirection !== "desc") count++;
    return count;
  }, [searchTerm, statusFilter, creatorFilter, sortField, sortDirection]);

  const filteredAndSortedProjects = useMemo(() => {
    const filtered = projects.filter((project) => {
      const matchesSearch =
        project.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        project.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        project.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (project.clientName ?? "").toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus =
        statusFilter === "all" || project.status === statusFilter;
      const matchesCreator =
        creatorFilter === "all" || project.creator === creatorFilter;
      return matchesSearch && matchesStatus && matchesCreator;
    });

    // Sort the filtered results
    const sortedProjects = [...filtered].sort((a, b) => {
      let aValue: string | number;
      let bValue: string | number;

      switch (sortField) {
        case "project":
          aValue = a.id.toLowerCase();
          bValue = b.id.toLowerCase();
          break;
        case "client":
          aValue = (a.clientName ?? "").toLowerCase();
          bValue = (b.clientName ?? "").toLowerCase();
          break;
        case "progress":
          aValue = a.progress;
          bValue = b.progress;
          break;
        case "status":
          aValue = a.status;
          bValue = b.status;
          break;
        case "creator":
          aValue = a.creator.toLowerCase();
          bValue = b.creator.toLowerCase();
          break;
        case "created":
          aValue = new Date(a.createdAt).getTime();
          bValue = new Date(b.createdAt).getTime();
          break;
        case "updated":
          aValue = new Date(a.updatedAt).getTime();
          bValue = new Date(b.updatedAt).getTime();
          break;
        default:
          return 0;
      }

      if (aValue < bValue) {
        return sortDirection === "asc" ? -1 : 1;
      }
      if (aValue > bValue) {
        return sortDirection === "asc" ? 1 : -1;
      }
      return 0;
    });

    return sortedProjects;
  }, [
    projects,
    searchTerm,
    statusFilter,
    creatorFilter,
    sortField,
    sortDirection,
  ]);

  // Client-side pagination
  const paginatedProjects = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    return filteredAndSortedProjects.slice(startIndex, endIndex);
  }, [filteredAndSortedProjects, currentPage, pageSize]);

  // Calculate total pages
  const totalPages = Math.ceil(filteredAndSortedProjects.length / pageSize);

  const uniqueCreators = useMemo(() => {
    return [...new Set(projects.map((p) => p.creator))];
  }, [projects]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, creatorFilter]);

  useEffect(() => {
    if (showDeleted && user?.role === "admin") {
      projectsApi
        .getArchived()
        .then(setArchivedProjects)
        .catch(() => setArchivedProjects([]));
    } else if (!showDeleted) {
      setArchivedProjects([]);
    }
  }, [showDeleted, user?.role]);

  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const getStatusBadge = (status: Project["status"]) => {
    const config = getProjectStatusConfig(status);
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="ml-2 h-4 w-4" />;
    }
    return sortDirection === "asc" ? (
      <ArrowUp className="ml-2 h-4 w-4" />
    ) : (
      <ArrowDown className="ml-2 h-4 w-4" />
    );
  };

  // Keyboard shortcut for clearing filters (Ctrl/Cmd + K)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "k") {
        event.preventDefault();
        if (hasActiveFilters) {
          handleClearFilters();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [hasActiveFilters, handleClearFilters]);

  if (isLoading) {
    return (
      <>
        {/* Header skeleton */}
        <div className="flex justify-between items-center mb-6">
          <div>
            <Skeleton className="h-9 w-32 mb-2" />
            <Skeleton className="h-5 w-64" />
          </div>
          <Skeleton className="h-10 w-32" />
        </div>

        {/* Filters skeleton */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <Skeleton className="h-10 flex-1" />
          <Skeleton className="h-10 w-[140px]" />
          <Skeleton className="h-10 w-[140px]" />
          <Skeleton className="h-10 w-[160px]" />
        </div>

        {/* Table skeleton */}
        <div className="border rounded-lg">
          <div className="p-4 border-b">
            <div className="grid grid-cols-12 gap-4">
              <Skeleton className="h-4 col-span-4" />
              <Skeleton className="h-4 col-span-2" />
              <Skeleton className="h-4 col-span-2" />
              <Skeleton className="h-4 col-span-2" />
              <Skeleton className="h-4 col-span-1" />
              <Skeleton className="h-4 col-span-1" />
            </div>
          </div>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="p-4 border-b last:border-b-0">
              <div className="grid grid-cols-12 gap-4 items-center">
                <div className="col-span-4 flex flex-col gap-2">
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-full" />
                </div>
                <div className="col-span-2">
                  <Skeleton className="h-5 w-20" />
                </div>
                <div className="col-span-2">
                  <Skeleton className="h-5 w-24" />
                </div>
                <div className="col-span-2">
                  <Skeleton className="h-4 w-20" />
                </div>
                <div className="col-span-1">
                  <Skeleton className="h-4 w-20" />
                </div>
                <div className="col-span-1 flex justify-end">
                  <Skeleton className="h-8 w-8" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  if (projects.length === 0 && !isLoading) {
    return (
      <div className="container mx-auto p-6">
        <EmptyState
          icon={FolderOpen}
          title="No Projects Yet"
          description="Create your first localization QA project to get started"
        >
          <Button asChild>
            <Link to="/new-project">
              <Plus className="mr-2 h-4 w-4" />
              New Project
            </Link>
          </Button>
        </EmptyState>
      </div>
    );
  }

  return (
    <>
      {/* Header */}
      <div
        id="tour-projects-header"
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Projects</h1>
          <p className="text-muted-foreground text-sm sm:text-base">
            Manage your localization QA projects
          </p>
        </div>
        <Button id="tour-new-project-btn" asChild className="w-full sm:w-auto">
          <Link to="/new-project">
            <Plus className="mr-2 h-4 w-4" />
            New Project
          </Link>
        </Button>
      </div>

      {/* Filter Status */}
      {hasActiveFilters && (
        <div className="flex items-center gap-2 mb-4">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">
            {filteredAndSortedProjects.length} of {projects.length} projects
          </span>
          <span className="text-xs text-muted-foreground">
            (filters applied)
          </span>
        </div>
      )}

      {/* Filters */}
      <div className="space-y-4 mb-6">
        {/* Search Bar */}
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search projects..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-8"
          />
        </div>

        {/* Filter Controls */}
        <div className="flex flex-col sm:flex-row gap-3">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-[140px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              {/* <SelectItem value="active">Active</SelectItem> */}
              <SelectItem value="inProgress">In Progress</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              {/* <SelectItem value="cancelled">Cancelled</SelectItem> */}
            </SelectContent>
          </Select>

          {/* <Select value={creatorFilter} onValueChange={setCreatorFilter}>
            <SelectTrigger className="w-full sm:w-[160px]">
              <SelectValue placeholder="Creator" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Creators</SelectItem>
              {uniqueCreators.map((creator) => (
                <SelectItem key={creator} value={creator}>
                  {creator}
                </SelectItem>
              ))}
            </SelectContent>
          </Select> */}

          {/* Clear Filters Button */}
          {hasActiveFilters && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleClearFilters}
              className="w-full sm:w-auto flex items-center gap-2 hover:bg-destructive/10 hover:text-destructive hover:border-destructive/20 transition-colors"
              title={`Clear ${activeFiltersCount} active filter${activeFiltersCount > 1 ? "s" : ""} (Ctrl+K)`}
            >
              <X className="h-4 w-4" />
              Clear Filters
              {/* {activeFiltersCount > 0 && (
                <span className="ml-1 px-1.5 py-0.5 text-xs bg-muted rounded-full">
                  {activeFiltersCount}
                </span>
              )} */}
            </Button>
          )}
        </div>
      </div>

      {user?.role === "admin" && (
        <label className="mb-2 flex items-center gap-2 text-sm cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showDeleted}
            onChange={(e) => setShowDeleted(e.target.checked)}
            className="h-4 w-4"
          />
          Show deleted projects (appear at the bottom of this page)
        </label>
      )}

      {/* Projects Table Container with Fixed Height and Scrolling */}
      <div
        id="tour-projects-table"
        className="flex flex-col h-[calc(100vh-240px)] rounded-md border overflow-hidden"
      >
        <div className="flex-1 overflow-auto">
          <Table>
            <TableHeader className="sticky top-0 bg-background z-10">
              <TableRow>
                <TableHead
                  className="cursor-pointer hover:bg-muted/50 select-none min-w-[200px]"
                  onClick={() => handleSort("project")}
                >
                  <div className="flex items-center">
                    Project
                    {getSortIcon("project")}
                  </div>
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/50 select-none hidden sm:table-cell"
                  onClick={() => handleSort("client")}
                >
                  <div className="flex items-center">
                    Client
                    {getSortIcon("client")}
                  </div>
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/50 select-none hidden sm:table-cell"
                  onClick={() => handleSort("status")}
                >
                  <div className="flex items-center">
                    Status
                    {getSortIcon("status")}
                  </div>
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/50 select-none hidden md:table-cell"
                  onClick={() => handleSort("creator")}
                >
                  <div className="flex items-center">
                    Creator
                    {getSortIcon("creator")}
                  </div>
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/50 select-none hidden lg:table-cell"
                  onClick={() => handleSort("created")}
                >
                  <div className="flex items-center">
                    Created
                    {getSortIcon("created")}
                  </div>
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/50 select-none hidden lg:table-cell"
                  onClick={() => handleSort("updated")}
                >
                  <div className="flex items-center">
                    Updated
                    {getSortIcon("updated")}
                  </div>
                </TableHead>
                <TableHead className="text-right w-[80px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedProjects.map((project) => {
                const projectDisplay = `${project.name}`;

                return (
                  <TableRow key={project.id}>
                    <TableCell>
                      <div className="flex flex-col">
                        <Link
                          to={`/projects/${project.id}`}
                          rel="noopener noreferrer"
                          className="font-medium text-blue-600 hover:text-blue-800 hover:underline"
                        >
                          {projectDisplay}
                        </Link>
                        {/* Show client, status and creator on mobile */}
                        <div className="flex flex-col gap-1 mt-1 sm:hidden">
                          <span className="text-xs text-muted-foreground">
                            Client: {project.clientName ?? "—"}
                          </span>
                          <div className="flex items-center gap-2">
                            {getStatusBadge(project.status)}
                            <span className="text-xs text-muted-foreground">
                              by {project.creator}
                            </span>
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {project.clientName ?? "—"}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {getStatusBadge(project.status)}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {project.creator}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {formatDate(project.createdAt)}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {formatDate(project.updatedAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteClick(project)}
                        className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {filteredAndSortedProjects.length === 0 && projects.length > 0 && (
            <div className="text-center py-8 text-muted-foreground">
              <Filter className="mx-auto h-8 w-8 mb-2" />
              <p className="text-lg font-medium mb-2">
                No projects match the current filters
              </p>
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="border-t bg-background p-4">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              total={filteredAndSortedProjects.length}
              limit={pageSize}
              onPageChange={handlePageChange}
            />
          </div>
        )}
      </div>

      {showDeleted && user?.role === "admin" && archivedProjects.length > 0 && (
        <div className="mt-6 rounded-md border">
          <div className="px-4 py-3 bg-muted/40 border-b">
            <h3 className="text-sm font-medium">Deleted projects</h3>
            <p className="text-xs text-muted-foreground">
              Content has been permanently removed. The records below are
              retained for billing.
            </p>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[200px]">Project</TableHead>
                <TableHead className="hidden sm:table-cell">Client</TableHead>
                <TableHead className="hidden md:table-cell">Creator</TableHead>
                <TableHead className="hidden lg:table-cell">Created</TableHead>
                <TableHead className="hidden lg:table-cell">Deleted</TableHead>
                <TableHead className="text-right w-[80px]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {archivedProjects.map((a) => (
                <TableRow key={`archive-${a.id}`} className="opacity-60">
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-muted-foreground">
                        {a.title}
                      </span>
                      <Badge variant="secondary">Deleted</Badge>
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {a.clientName ?? "—"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {a.userName}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {formatDate(new Date(a.createdAt))}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {formatDate(new Date(a.deletedAt))}
                  </TableCell>
                  <TableCell className="text-right" />
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmationDialog
        isOpen={deleteDialogOpen}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete project?"
        description="This will permanently delete all files, QA analyses, segments, and reports for this project. This cannot be undone."
        itemName={projectToDelete?.name}
        isLoading={isDeleting}
      />
    </>
  );
}
