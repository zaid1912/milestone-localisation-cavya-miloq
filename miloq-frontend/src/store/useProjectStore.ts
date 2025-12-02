import { create } from "zustand";
import { devtools } from "zustand/middleware";
import { Project, ProjectsState } from "@/lib/types";
import { projectsApi, ProjectResponse, CreateProjectRequest } from "@/lib/api";
import { extractErrorMessage } from "@/utils/errorUtils";

// Helper function to transform API response to frontend Project type
const transformProjectResponse = (apiProject: ProjectResponse): Project => ({
  id: apiProject.id,
  name: apiProject.title,
  title: apiProject.title,
  description: apiProject.description,
  projectInstructions: apiProject.projectInstructions,
  // typeof apiProject.projectInstructions === "string"
  //   ? { projectContext: apiProject.projectInstructions }
  //   : apiProject.projectInstructions,
  clientName: apiProject.clientName,
  domain: apiProject.domain,
  status: apiProject.status as
    | "draft"
    | "active"
    | "inProgress"
    | "completed"
    | "cancelled",
  creator: apiProject.creator,
  progress: apiProject.progress,
  createdAt: new Date(apiProject.createdAt),
  updatedAt: new Date(apiProject.updatedAt),
});

interface ProjectStore extends ProjectsState {
  // Pagination state
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  // Actions
  loadProjects: (page?: number, limit?: number) => Promise<void>;
  loadProject: (id: string) => Promise<Project>;
  createProject: (project: CreateProjectRequest) => Promise<Project>;
  updateProject: (
    id: string,
    updates: Partial<CreateProjectRequest>
  ) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  setCurrentProject: (project: Project | null) => void;
}

export const useProjectStore = create<ProjectStore>()(
  devtools(
    (set, get) => ({
      projects: [],
      currentProject: null,
      isLoading: false,
      error: null,
      pagination: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
      },

      loadProjects: async (page?: number, limit?: number) => {
        set({ isLoading: true, error: null });
        try {
          const response = await projectsApi.getAll(page, limit);

          // Handle both paginated and non-paginated responses
          if (Array.isArray(response)) {
            // Non-paginated response (backward compatibility)
            const projects = response.map(transformProjectResponse);
            set({
              projects,
              isLoading: false,
              pagination: {
                page: 1,
                limit: response.length,
                total: response.length,
                totalPages: 1,
              },
            });
          } else {
            // Paginated response
            const projects = response.data.map(transformProjectResponse);
            set({
              projects,
              isLoading: false,
              pagination: response.meta,
            });
          }
        } catch (error: any) {
          console.error("Failed to load projects:", error);

          const errorMessage = extractErrorMessage(
            error,
            "Failed to load projects"
          );
          set({ error: errorMessage, isLoading: false });
        }
      },

      loadProject: async (id: string) => {
        set({ isLoading: true, error: null });
        try {
          const apiProject = await projectsApi.getOne(id);
          console.log("api project", apiProject);
          const project = transformProjectResponse(apiProject);
          console.log("project after transform", project);

          // Add to projects array if not already there
          const { projects } = get();
          const existingProject = projects.find((p) => p.id === id);
          if (!existingProject) {
            set({ projects: [...projects, project] });
          }

          set({ currentProject: project, isLoading: false });
          return project;
        } catch (error: any) {
          console.error("Failed to load project:", error);

          const errorMessage = extractErrorMessage(
            error,
            "Failed to load project"
          );
          set({ error: errorMessage, isLoading: false });
          throw error;
        }
      },

      createProject: async (projectData) => {
        set({ isLoading: true, error: null });
        try {
          const apiProject = await projectsApi.create(projectData);
          const project = transformProjectResponse(apiProject);

          const { projects } = get();
          const updatedProjects = [...projects, project];
          set({ projects: updatedProjects, isLoading: false });

          return project;
        } catch (error: any) {
          console.error("Failed to create project:", error);

          const errorMessage = extractErrorMessage(
            error,
            "Failed to create project"
          );
          set({ error: errorMessage, isLoading: false });
          throw error;
        }
      },

      updateProject: async (id, updates) => {
        set({ isLoading: true, error: null });
        try {
          const apiProject = await projectsApi.update(id, updates);
          const updatedProject = transformProjectResponse(apiProject);

          const { projects } = get();
          const updatedProjects = projects.map((p) =>
            p.id === id ? updatedProject : p
          );

          set({ projects: updatedProjects, isLoading: false });

          // Update current project if it's the one being updated
          const { currentProject } = get();
          if (currentProject?.id === id) {
            set({ currentProject: updatedProject });
          }
        } catch (error: any) {
          console.error("Failed to update project:", error);

          const errorMessage = extractErrorMessage(
            error,
            "Failed to update project"
          );
          set({ error: errorMessage, isLoading: false });
        }
      },

      deleteProject: async (id) => {
        set({ isLoading: true, error: null });
        try {
          await projectsApi.delete(id);

          const { projects } = get();
          const updatedProjects = projects.filter((p) => p.id !== id);
          set({ projects: updatedProjects, isLoading: false });

          // Clear current project if it's the one being deleted
          const { currentProject } = get();
          if (currentProject?.id === id) {
            set({ currentProject: null });
          }
        } catch (error: any) {
          console.error("Failed to delete project:", error);

          const errorMessage = extractErrorMessage(
            error,
            "Failed to delete project"
          );
          set({ error: errorMessage, isLoading: false });
        }
      },

      setCurrentProject: (project) => {
        set({ currentProject: project });
      },
    }),
    {
      name: "project-store",
    }
  )
);
