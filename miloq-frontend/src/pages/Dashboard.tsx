import { useEffect, useState } from "react";
import { useProjectStore } from "@/store/useProjectStore";
import { useRunStore } from "@/store/useRunStore";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/usePageTitle";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link } from "react-router-dom";
import { Plus, BarChart3, Clock, CheckCircle2, Play } from "lucide-react";
import { jobTracker } from "@/lib/jobTracker";

export default function Dashboard() {
  usePageTitle("Dashboard");
  const { projects, isLoading, loadProjects } = useProjectStore();
  const { runs, getRunningCount } = useRunStore();
  const [runningJobsCount, setRunningJobsCount] = useState(0);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // Update running jobs count in real-time based on jobTracker
  useEffect(() => {
    const updateRunningJobsCount = () => {
      const trackedJobs = jobTracker.getTrackedJobs();
      setRunningJobsCount(trackedJobs.length);
    };

    // Initial count
    updateRunningJobsCount();

    // Update count more frequently for real-time updates
    const interval = setInterval(updateRunningJobsCount, 1000);

    // Also listen for changes in tracked jobs by creating a custom event listener
    const handleJobStatusChange = (event: CustomEvent) => {
      updateRunningJobsCount();
      // Refresh projects to get updated status when jobs start/complete
      loadProjects();
    };

    // Add event listeners for job tracking changes
    window.addEventListener("job-started", handleJobStatusChange);
    window.addEventListener("job-completed", handleJobStatusChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener("job-started", handleJobStatusChange);
      window.removeEventListener("job-completed", handleJobStatusChange);
    };
  }, [loadProjects]);

  const stats = {
    total: projects.length,
    active: projects.filter(
      (p) => p.status === "active" || p.status === "inProgress"
    ).length,
    completed: projects.filter((p) => p.status === "completed").length,
    recent: projects.filter((p) => {
      const daysSinceUpdate =
        (Date.now() - new Date(p.updatedAt).getTime()) / (1000 * 60 * 60 * 24);
      return daysSinceUpdate <= 7;
    }).length,
  };

  if (isLoading) {
    return (
      <>
        {/* Header skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-8 sm:h-9 w-48 mb-2" />
            <Skeleton className="h-4 sm:h-5 w-full max-w-96" />
          </div>
          <Skeleton className="h-11 w-full sm:w-36" />
        </div>

        {/* Stats Cards skeleton */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-4" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-8 w-16 mb-2" />
                <Skeleton className="h-3 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Projects Section skeleton */}
        <div className="space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
            <Skeleton className="h-7 sm:h-8 w-48" />
            <Skeleton className="h-10 w-full sm:w-20" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {[...Array(6)].map((_, i) => (
              <Card key={i}>
                <CardHeader className="pb-3">
                  <Skeleton className="h-6 w-16 mb-2" />
                  <Skeleton className="h-5 w-3/4 mb-2" />
                  <Skeleton className="h-4 w-full" />
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="h-6 w-6" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Dashboard
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground mt-1">
            Manage your localization QA projects and track progress
          </p>
        </div>
        <Button
          variant="default"
          asChild
          className="w-full sm:w-auto self-start sm:self-center"
        >
          <Link to="/new-project">
            <Plus className="w-4 h-4 mr-2" />
            New Project
          </Link>
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Total Projects
            </CardTitle>
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold">{stats.total}</div>
            <p className="text-xs text-muted-foreground">
              All projects in your workspace
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Active Projects
            </CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold">{stats.active}</div>
            <p className="text-xs text-muted-foreground">
              Currently in progress
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Completed
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold">
              {stats.completed}
            </div>
            <p className="text-xs text-muted-foreground">
              Successfully finished
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Running Jobs
            </CardTitle>
            <Play className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold text-warning">
              {runningJobsCount}
            </div>
            <p className="text-xs text-muted-foreground">QA runs in progress</p>
          </CardContent>
        </Card>
      </div>

      {/* Projects Section */}
      <div className="space-y-4 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
          <h2 className="text-xl sm:text-2xl font-semibold">Recent Projects</h2>
          {projects.length > 0 && (
            <Button
              variant="outline"
              asChild
              className="w-full sm:w-auto self-start sm:self-center"
            >
              <Link to="/projects">View All</Link>
            </Button>
          )}
        </div>

        {projects.length === 0 ? (
          <EmptyState
            title="No projects yet"
            description="Create your first localization QA project to get started"
            action={
              <Button variant="default" asChild>
                <Link to="/new-project">
                  <Plus className="w-4 h-4 mr-2" />
                  Create Project
                </Link>
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {projects.slice(0, 6).map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
