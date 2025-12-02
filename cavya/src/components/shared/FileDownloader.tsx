"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, ChevronDown, Loader2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import FileItem from "./FileItem";

// File structure coming from Supabase
export interface FileInfo {
  id: string;
  glossary_id?: string;
  style_guide_id?: string;
  file_name: string;
  file_type: string;
  file_url: string;
  created_at: string;
}

interface FileDownloaderProps {
  files: FileInfo[];
  isMultipleFiles?: boolean;
  buttonVariant?:
    | "default"
    | "destructive"
    | "outline"
    | "secondary"
    | "ghost"
    | "link";
  buttonText?: string;
}

const FileDownloader = ({
  files,
  isMultipleFiles = false,
  buttonVariant = "outline",
  buttonText = "Download Original File",
}: FileDownloaderProps) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const [currentFileId, setCurrentFileId] = useState<string | null>(null);

  const handleDownloadFile = async (
    fileUrl: string,
    fileName: string,
    fileId: string
  ) => {
    try {
      setIsDownloading(true);
      setCurrentFileId(fileId);

      const response = await fetch(fileUrl);
      const blob = await response.blob();

      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error("Error downloading file:", error);
    } finally {
      setIsDownloading(false);
      setCurrentFileId(null);
    }
  };

  // If there are no files or if files array is empty, don't render anything
  if (!files || files.length === 0) {
    return null;
  }

  // Single file download button (or when isMultipleFiles is false)
  if (!isMultipleFiles || files.length === 1) {
    const file = files[0];
    return (
      <Button
        variant={buttonVariant}
        onClick={() =>
          handleDownloadFile(file.file_url, file.file_name, file.id)
        }
        className="flex items-center gap-2"
        disabled={isDownloading}
      >
        <Download className="h-4 w-4" />
        {isDownloading ? "Downloading..." : buttonText}
      </Button>
    );
  }

  // Multiple files dropdown
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={buttonVariant}
          className="flex items-center gap-2"
          disabled={isDownloading}
        >
          <Download className="h-4 w-4" />
          {isDownloading && currentFileId
            ? (() => {
                const currentFile = files.find((f) => f.id === currentFileId);
                return currentFile
                  ? `Downloading ${currentFile.file_name.substring(0, 20)}${
                      currentFile.file_name.length > 20 ? "..." : ""
                    }`
                  : "Downloading...";
              })()
            : "Download Files"}
          <ChevronDown className="h-4 w-4 ml-1" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {files.map((file) => (
          <DropdownMenuItem
            key={file.id}
            onClick={() =>
              handleDownloadFile(file.file_url, file.file_name, file.id)
            }
            disabled={isDownloading}
            className="flex items-center justify-between gap-2 cursor-pointer"
          >
            <div className="truncate max-w-[300px] transition-colors duration-200 hover:bg-primary/10 hover:text-primary group">
              <FileItem fileName={file.file_name} />
            </div>
            <div className="flex items-center gap-1">
              {isDownloading && currentFileId === file.id ? (
                <span className="flex items-center gap-1 text-xs font-medium">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Downloading...
                </span>
              ) : (
                <Download className="h-4 w-4 opacity-70 group-hover:opacity-100 group-hover:text-primary" />
              )}
            </div>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default FileDownloader;
