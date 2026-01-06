import { toast } from "sonner";
import { getActiveToken } from "@/utils/embeddedMode";

export interface JobStatus {
  id: string;
  userId: string;
  projectId?: string;
  status: "pending" | "in-progress" | "completed" | "failed";
  progress: number;
  createdAt: string;
  completedAt?: string;
}

export interface TrackedJob {
  jobId: string;
  projectId: string;
  startTime: number;
  toastId?: string | number;
  eventSource?: EventSource;
  onComplete?: (jobId: string, success: boolean, error?: string) => void;
}

class JobTracker {
  private trackedJobs: Map<string, TrackedJob> = new Map();
  private readonly STORAGE_KEY = "miloq-active-jobs";

  constructor() {
    this.loadFromStorage();
    this.startPeriodicCleanup();

    // Resume any active jobs on initialization
    this.resumeActiveJobs();
  }

  private loadFromStorage() {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      if (stored) {
        const jobs: TrackedJob[] = JSON.parse(stored);
        jobs.forEach((job) => {
          // Only restore jobs that are less than 10 minutes old
          if (Date.now() - job.startTime < 10 * 60 * 1000) {
            this.trackedJobs.set(job.jobId, job);
          }
        });
      }
    } catch (error) {
      console.error("Error loading tracked jobs from storage:", error);
    }
  }

  private saveToStorage() {
    try {
      const jobs = Array.from(this.trackedJobs.values()).map((job) => ({
        jobId: job.jobId,
        projectId: job.projectId,
        startTime: job.startTime,
        // Don't store eventSource or toastId as they can't be serialized
      }));
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(jobs));
    } catch (error) {
      console.error("Error saving tracked jobs to storage:", error);
    }
  }

  private async resumeActiveJobs() {
    for (const [jobId, job] of this.trackedJobs) {
      try {
        // Check job status via API first
        const token = getActiveToken();
        const response = await fetch(
          `${import.meta.env.VITE_API_BASE_URL}/files/jobs/${jobId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );

        if (!response.ok) {
          // Job not found, remove from tracking
          this.stopTracking(jobId);
          continue;
        }

        const jobStatus: JobStatus = await response.json();

        if (jobStatus.status === "completed" || jobStatus.status === "failed") {
          // Job already finished, show final notification and stop tracking
          if (jobStatus.status === "completed") {
            toast.success("QA Analysis completed while you were away!", {
              duration: 5000,
              dismissible: true,
            });
          } else {
            toast.error("QA Analysis failed while you were away.", {
              duration: 5000,
              dismissible: true,
            });
          }
          this.stopTracking(jobId);

          // Dispatch custom event for job completed
          window.dispatchEvent(
            new CustomEvent("job-completed", {
              detail: { jobId, success: jobStatus.status === "completed" },
            })
          );
        } else {
          // Job still running, resume SSE tracking
          this.startSSETracking(jobId, job.projectId);
        }
      } catch (error) {
        console.error(`Error resuming job ${jobId}:`, error);
        // Remove failed jobs from tracking
        this.stopTracking(jobId);
      }
    }
  }

  async startTracking(
    jobId: string,
    projectId: string,
    onComplete?: (jobId: string, success: boolean) => void
  ): Promise<void> {
    const job: TrackedJob = {
      jobId,
      projectId,
      startTime: Date.now(),
      onComplete,
    };

    // Show initial toast
    const toastId = toast(
      "QA Analysis started. Processing segments...",
      {
        duration: Infinity, // Don't auto-dismiss until job completes
        dismissible: false, // Prevent manual dismissal during processing
      }
    );

    job.toastId = toastId;
    this.trackedJobs.set(jobId, job);
    this.saveToStorage();

    // Dispatch custom event for job started
    window.dispatchEvent(
      new CustomEvent("job-started", { detail: { jobId, projectId } })
    );

    // Start SSE tracking with retry logic
    this.startSSETracking(jobId, projectId);
  }

  private startSSETracking(jobId: string, projectId: string, retryCount = 0) {
    const job = this.trackedJobs.get(jobId);
    if (!job) return;

    const token = getActiveToken();

    const eventSourceUrl = `${
      import.meta.env.VITE_API_BASE_URL
    }/files/stream/${jobId}${
      token ? `?token=${encodeURIComponent(token)}` : ""
    }`;

    try {
      const eventSource = new EventSource(eventSourceUrl);
      job.eventSource = eventSource;

      eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleJobUpdate(jobId, data);
        } catch (error) {
          console.error("Error parsing SSE data:", error);
        }
      };

      eventSource.onerror = (error) => {
        console.error("SSE connection error:", error);
        console.error("EventSource readyState:", eventSource.readyState);
        eventSource.close();

        // Check if it's an authentication error by inspecting the EventSource state
        if (eventSource.readyState === EventSource.CLOSED) {
          console.error(
            "SSE connection was closed, possibly due to authentication failure"
          );
        }

        // Retry logic with exponential backoff
        if (retryCount < 5) {
          const delay = Math.min(1000 * Math.pow(2, retryCount), 30000);
          console.log(
            `Retrying SSE connection in ${delay}ms (attempt ${
              retryCount + 1
            }/5)`
          );

          setTimeout(() => {
            this.startSSETracking(jobId, projectId, retryCount + 1);
          }, delay);
        } else {
          // Max retries reached, fall back to polling
          toast.error("Connection lost. Switching to polling mode...", {
            duration: 3000,
            dismissible: true,
          });
          this.startPolling(jobId);
        }
      };

      eventSource.onopen = () => {
        console.log(`SSE connected for job ${jobId}`);
        // Reset retry count on successful connection
        retryCount = 0;
      };
    } catch (error) {
      console.error("Error creating EventSource:", error);
      // Fall back to polling immediately
      this.startPolling(jobId);
    }
  }

  private async startPolling(jobId: string) {
    const job = this.trackedJobs.get(jobId);
    if (!job) return;

    const pollInterval = setInterval(async () => {
      try {
        const token = getActiveToken();
        const response = await fetch(
          `${import.meta.env.VITE_API_BASE_URL}/files/jobs/${jobId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );

        if (!response.ok) {
          clearInterval(pollInterval);
          this.stopTracking(jobId);
          return;
        }

        const jobStatus: JobStatus = await response.json();
        this.handleJobUpdate(jobId, jobStatus);

        if (jobStatus.status === "completed" || jobStatus.status === "failed") {
          clearInterval(pollInterval);
        }
      } catch (error) {
        console.error("Error polling job status:", error);
      }
    }, 2000); // Poll every 2 seconds
  }

  private handleJobUpdate(jobId: string, data: Partial<JobStatus>) {
    const job = this.trackedJobs.get(jobId);
    if (!job) return;

    // Update persistent toast with progress
    if (data.status === "pending") {
      toast("Job starting...", {
        id: job.toastId,
        duration: Infinity,
        dismissible: false,
      });
    } else if (data.status === "in-progress") {
      toast(`Processing segments: ${data.progress}% complete`, {
        id: job.toastId,
        duration: Infinity,
        dismissible: false,
      });

      // Notify Cavya that credits were deducted via localStorage
      // Credits are deducted when job moves to "in-progress" status
      if (data.progress === 5) {
        // Only notify once at the start (progress = 5%)
        console.log('[JobTracker] Job started, notifying Cavya about credit update');

        // Use localStorage to communicate with Cavya
        // This works across separate JS contexts (Vite app + Next.js app)
        localStorage.setItem('miloq-credits-updated', Date.now().toString());

        // Also dispatch regular event (fallback)
        window.dispatchEvent(new CustomEvent('miloq-credits-updated'));
      }
    } else if (data.status === "completed") {
      // Dismiss the progress toast and show success
      if (job.toastId) {
        toast.dismiss(job.toastId);
      }
      toast.success("QA Analysis completed successfully!", {
        duration: 5000,
        dismissible: true,
      });

      // Call completion callback if provided
      if (job.onComplete) {
        job.onComplete(jobId, true);
      }

      this.stopTracking(jobId);

      // Dispatch custom event for job completed
      window.dispatchEvent(
        new CustomEvent("job-completed", { detail: { jobId, success: true } })
      );

      // Trigger page refresh if we're on the project page
      if (window.location.pathname.includes(`/projects/${job.projectId}`)) {
        window.location.reload();
      }
    } else if (data.status === "failed") {
      // Dismiss the progress toast and show error
      if (job.toastId) {
        toast.dismiss(job.toastId);
      }

      // Check for credit-specific errors
      const errorMessage = (data as any).error || "QA Analysis failed. Please try again.";
      const isCreditError = errorMessage.includes("Insufficient credits") || errorMessage.includes("credits");

      if (isCreditError) {
        toast.error("Insufficient credits to run analysis. Please purchase more credits in Cavya.", {
          duration: 5000,
          dismissible: true,
        });
      } else {
        toast.error(errorMessage, {
          duration: 5000,
          dismissible: true,
        });
      }

      // Call completion callback if provided
      if (job.onComplete) {
        job.onComplete(jobId, false, errorMessage);
      }

      this.stopTracking(jobId);

      // Dispatch custom event for job completed (failed)
      window.dispatchEvent(
        new CustomEvent("job-completed", { detail: { jobId, success: false, error: errorMessage } })
      );
    }
  }

  stopTracking(jobId: string) {
    const job = this.trackedJobs.get(jobId);
    if (job) {
      // Close EventSource if it exists
      if (job.eventSource) {
        job.eventSource.close();
      }

      // Dismiss toast if it exists
      if (job.toastId) {
        toast.dismiss(job.toastId);
      }
    }

    this.trackedJobs.delete(jobId);
    this.saveToStorage();
  }

  isTracking(jobId: string): boolean {
    return this.trackedJobs.has(jobId);
  }

  getTrackedJobs(): TrackedJob[] {
    return Array.from(this.trackedJobs.values());
  }

  private startPeriodicCleanup() {
    // Clean up old jobs every 5 minutes
    setInterval(
      () => {
        const now = Date.now();
        for (const [jobId, job] of this.trackedJobs) {
          // Remove jobs older than 10 minutes
          if (now - job.startTime > 10 * 60 * 1000) {
            this.stopTracking(jobId);
          }
        }
      },
      5 * 60 * 1000
    );
  }
}

// Create global instance
export const jobTracker = new JobTracker();
