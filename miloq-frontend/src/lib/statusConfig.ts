// Centralized status configuration for consistent badge colors across the application

export type ProjectStatus =
  | "draft"
  | "active"
  | "inProgress"
  | "completed"
  | "cancelled";
export type RunStatus = "running" | "completed" | "failed" | "cancelled";
export type QAStatus = "confirmed" | "not_sure" | "none";

// Badge variant types from shadcn/ui
type BadgeVariant =
  | "default"
  | "secondary"
  | "destructive"
  | "outline"
  | "success"
  | "warning";

interface StatusConfig {
  label: string;
  variant: BadgeVariant;
}

// Project status configuration
export const PROJECT_STATUS_CONFIG: Record<ProjectStatus, StatusConfig> = {
  draft: { label: "Draft", variant: "secondary" },
  active: { label: "Active", variant: "warning" },
  inProgress: { label: "In Progress", variant: "warning" },
  completed: { label: "Completed", variant: "success" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

// Run status configuration
export const RUN_STATUS_CONFIG: Record<RunStatus, StatusConfig> = {
  running: { label: "Running", variant: "warning" },
  completed: { label: "Completed", variant: "success" },
  failed: { label: "Failed", variant: "destructive" },
  cancelled: { label: "Cancelled", variant: "secondary" },
};

// QA status configuration
export const QA_STATUS_CONFIG: Record<QAStatus, StatusConfig> = {
  confirmed: { label: "Confirmed", variant: "destructive" },
  not_sure: { label: "Not Sure", variant: "warning" },
  none: { label: "No Issues", variant: "success" },
};

// Helper function to get project status config
export const getProjectStatusConfig = (status: string): StatusConfig => {
  return (
    PROJECT_STATUS_CONFIG[status as ProjectStatus] || {
      label: status,
      variant: "secondary",
    }
  );
};

// Helper function to get run status config
export const getRunStatusConfig = (status: string): StatusConfig => {
  return (
    RUN_STATUS_CONFIG[status as RunStatus] || {
      label: status,
      variant: "secondary",
    }
  );
};

// Helper function to get QA status config
export const getQAStatusConfig = (status: string): StatusConfig => {
  return (
    QA_STATUS_CONFIG[status as QAStatus] || {
      label: status,
      variant: "secondary",
    }
  );
};
