import { create } from "zustand";
import { devtools } from "zustand/middleware";
import localforage from "localforage";
import { FileUpload, FilesState } from "@/lib/types";
import { nanoid } from "nanoid";

const fileStorage = localforage.createInstance({
  name: "ai-qa-workflow",
  storeName: "files",
});

interface FileStore extends FilesState {
  uploadFile: (
    projectId: string,
    file: File,
    type: FileUpload["type"],
  ) => Promise<FileUpload>;
  getFile: (fileId: string) => Promise<FileUpload | null>;
  getProjectFiles: (projectId: string) => Promise<FileUpload[]>;
  deleteFile: (fileId: string) => Promise<void>;
}

export const useFileStore = create<FileStore>()(
  devtools((set, get) => ({
    files: {},
    isUploading: false,
    uploadProgress: 0,

    uploadFile: async (
      projectId: string,
      file: File,
      type: FileUpload["type"],
    ) => {
      set({ isUploading: true, uploadProgress: 0 });

      try {
        // Simulate upload progress
        for (let i = 0; i <= 100; i += 10) {
          set({ uploadProgress: i });
          await new Promise((resolve) => setTimeout(resolve, 50));
        }

        const content = await file.arrayBuffer();
        const fileUpload: FileUpload = {
          id: nanoid(),
          projectId,
          name: file.name,
          type,
          size: file.size,
          content,
          uploadedAt: new Date(),
        };

        await fileStorage.setItem(fileUpload.id, fileUpload);

        const { files } = get();
        set({
          files: { ...files, [fileUpload.id]: fileUpload },
          isUploading: false,
          uploadProgress: 0,
        });

        return fileUpload;
      } catch (error) {
        set({ isUploading: false, uploadProgress: 0 });
        throw error;
      }
    },

    getFile: async (fileId: string) => {
      const file = await fileStorage.getItem<FileUpload>(fileId);
      return file || null;
    },

    getProjectFiles: async (projectId: string) => {
      const files: FileUpload[] = [];
      await fileStorage.iterate<FileUpload, void>((file) => {
        if (file.projectId === projectId) {
          files.push(file);
        }
      });
      return files;
    },

    deleteFile: async (fileId: string) => {
      await fileStorage.removeItem(fileId);
      const { files } = get();
      const newFiles = { ...files };
      delete newFiles[fileId];
      set({ files: newFiles });
    },
  })),
);
