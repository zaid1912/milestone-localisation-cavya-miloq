import { create } from "zustand";
import { devtools } from "zustand/middleware";
import localforage from "localforage";
import { QArun } from "@/lib/types";
import { nanoid } from "nanoid";

const runStorage = localforage.createInstance({
  name: "ai-qa-workflow",
  storeName: "runs",
});

interface RunState {
  runs: Record<string, QArun[]>; // keyed by projectId
  runningCount: number;
  isLoading: boolean;
}

interface RunStore extends RunState {
  loadRuns: (projectId: string) => Promise<void>;
  createRun: (
    projectId: string,
    runData: Omit<QArun, "id" | "startedAt">,
  ) => Promise<QArun>;
  updateRun: (runId: string, updates: Partial<QArun>) => Promise<void>;
  deleteRun: (runId: string) => Promise<void>;
  startQAProcess: (projectId: string, totalSegments: number) => Promise<QArun>;
  getRunningCount: () => number;
}

export const useRunStore = create<RunStore>()(
  devtools((set, get) => ({
    runs: {},
    runningCount: 0,
    isLoading: false,

    loadRuns: async (projectId: string) => {
      set({ isLoading: true });
      try {
        const runs =
          (await runStorage.getItem<QArun[]>(`runs-${projectId}`)) || [];
        const { runs: currentRuns } = get();
        set({
          runs: { ...currentRuns, [projectId]: runs },
          isLoading: false,
        });
      } catch (error) {
        set({ isLoading: false });
      }
    },

    createRun: async (projectId: string, runData) => {
      const run: QArun = {
        ...runData,
        id: nanoid(),
        startedAt: new Date(),
      };

      const { runs } = get();
      const projectRuns = runs[projectId] || [];
      const updatedRuns = [...projectRuns, run];

      await runStorage.setItem(`runs-${projectId}`, updatedRuns);
      set({
        runs: { ...runs, [projectId]: updatedRuns },
        runningCount: get().getRunningCount(),
      });

      return run;
    },

    updateRun: async (runId: string, updates) => {
      const { runs } = get();
      let updatedRuns = { ...runs };
      let targetProjectId = "";

      // Find and update the run
      Object.keys(runs).forEach((projectId) => {
        const projectRuns = runs[projectId];
        const runIndex = projectRuns.findIndex((r) => r.id === runId);
        if (runIndex !== -1) {
          targetProjectId = projectId;
          updatedRuns[projectId] = projectRuns.map((r) =>
            r.id === runId ? { ...r, ...updates } : r,
          );
        }
      });

      if (targetProjectId) {
        await runStorage.setItem(
          `runs-${targetProjectId}`,
          updatedRuns[targetProjectId],
        );
        set({
          runs: updatedRuns,
          runningCount: get().getRunningCount(),
        });
      }
    },

    deleteRun: async (runId: string) => {
      const { runs } = get();
      let updatedRuns = { ...runs };
      let targetProjectId = "";

      Object.keys(runs).forEach((projectId) => {
        const projectRuns = runs[projectId];
        const filteredRuns = projectRuns.filter((r) => r.id !== runId);
        if (filteredRuns.length !== projectRuns.length) {
          targetProjectId = projectId;
          updatedRuns[projectId] = filteredRuns;
        }
      });

      if (targetProjectId) {
        await runStorage.setItem(
          `runs-${targetProjectId}`,
          updatedRuns[targetProjectId],
        );
        set({
          runs: updatedRuns,
          runningCount: get().getRunningCount(),
        });
      }
    },

    startQAProcess: async (projectId: string, totalSegments: number) => {
      const run = await get().createRun(projectId, {
        projectId,
        name: `QA Run ${new Date().toLocaleString()}`,
        status: "queued",
        progress: 0,
        totalSegments,
        processedSegments: 0,
        issuesFound: 0,
        tokensUsed: 0,
        estimatedCost: 0,
        enabledRules: [
          "term-adherence",
          "placeholder",
          "numeral",
          "punctuation",
          "capitalization",
          "length-delta",
          "style-guide",
        ],
        selectedTools: ["Tool A", "Tool B"],
      });

      // Simulate QA process
      setTimeout(async () => {
        await get().updateRun(run.id, { status: "running" });

        // Simulate progress updates
        for (let i = 1; i <= totalSegments; i++) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          const progress = Math.round((i / totalSegments) * 100);
          const issuesFound = Math.floor(Math.random() * i * 0.3); // 30% chance of issues
          const tokensUsed = i * (Math.random() * 50 + 20); // Random tokens per segment
          const estimatedCost = tokensUsed * 0.00002; // $0.00002 per token

          await get().updateRun(run.id, {
            progress,
            processedSegments: i,
            issuesFound,
            tokensUsed: Math.round(tokensUsed),
            estimatedCost: Number(estimatedCost.toFixed(4)),
          });
        }

        await get().updateRun(run.id, {
          status: "completed",
          completedAt: new Date(),
        });
      }, 500);

      return run;
    },

    getRunningCount: () => {
      const { runs } = get();
      let count = 0;
      Object.values(runs).forEach((projectRuns) => {
        count += projectRuns.filter(
          (run) => run.status === "running" || run.status === "queued",
        ).length;
      });
      return count;
    },
  })),
);
