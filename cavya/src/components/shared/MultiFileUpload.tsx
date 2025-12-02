"use client";

import type React from "react";
import { useState, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import clsx from "clsx";
import {
  fileSizeinMB,
  getFileSize,
  IconsByExtension,
  MAX_FILE_SIZE,
} from "@/utils/constants";
import FileItem from "./FileItem";

interface MultiFileUploadProps {
  files: File[];
  setFiles: React.Dispatch<React.SetStateAction<File[]>>;
  maxFiles?: number;
  maxFileSize?: number;
  totalMaxSize?: number;
}

const MultiFileUpload: React.FC<MultiFileUploadProps> = ({
  files,
  setFiles,
  maxFiles = 10,
  maxFileSize = MAX_FILE_SIZE, // 30MB
  totalMaxSize = MAX_FILE_SIZE, // 30MB
}) => {
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Calculate current total size of files
  const currentTotalSize = files.reduce((total, file) => total + file.size, 0);

  const handleFiles = useCallback(
    (uploadedFiles: FileList) => {
      const newFiles: File[] = [];
      const unsupportedFiles: string[] = [];
      let errorMessage: string | null = null;

      const supportedExtensions = Object.keys(IconsByExtension);

      // Calculate size of new files
      const newFilesSize = Array.from(uploadedFiles).reduce(
        (total, file) => total + file.size,
        0
      );

      // Check if adding new files would exceed the maximum count
      if (files.length + uploadedFiles.length > maxFiles) {
        errorMessage = `You can upload a maximum of ${maxFiles} files.`;
      }
      // Check if adding new files would exceed the total size limit
      else if (currentTotalSize + newFilesSize > totalMaxSize) {
        const remainingSize = totalMaxSize - currentTotalSize;
        errorMessage = `Total size limit of ${getFileSize(
          totalMaxSize
        )} exceeded. You have ${getFileSize(remainingSize)} remaining.`;
      } else {
        // Process each file
        Array.from(uploadedFiles).forEach((file) => {
          const extension = file.name.split(".").pop()?.toLowerCase() || "";
          if (!supportedExtensions.includes(extension)) {
            unsupportedFiles.push(file.name);
          } else if (file.size > maxFileSize) {
            errorMessage = `One or more files exceed the ${fileSizeinMB}MB size limit.`;
          } else {
            newFiles.push(file);
          }
        });

        if (unsupportedFiles.length > 0) {
          errorMessage = `Unsupported file type(s): ${unsupportedFiles.join(
            ", "
          )}`;
        }
      }

      if (errorMessage) {
        setError(errorMessage);
      } else {
        setError(null);
        setFiles((prevFiles) => [...prevFiles, ...newFiles]);
      }
    },
    [files, setFiles, maxFiles, maxFileSize, totalMaxSize, currentTotalSize]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFiles = e.target.files;
    if (uploadedFiles && uploadedFiles.length > 0) handleFiles(uploadedFiles);
    // Reset the input so the same file can be selected again
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);

    const droppedFiles = e.dataTransfer.files;
    if (droppedFiles && droppedFiles.length > 0) handleFiles(droppedFiles);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const removeFile = (index: number) => {
    setFiles((prevFiles) => prevFiles.filter((_, i) => i !== index));
    setError(null);
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="file">
        File Upload (Max {maxFiles} files,{" "}
        {parseInt(getFileSize(totalMaxSize)).toFixed(0)}MB total)
      </Label>
      <div
        onDrop={(e) => {
          if (files.length < maxFiles) handleDrop(e);
          else e.preventDefault();
        }}
        onDragOver={(e) => {
          if (files.length < maxFiles) handleDragOver(e);
          else e.preventDefault();
        }}
        onDragEnter={() => {
          if (files.length < maxFiles) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onClick={() => {
          if (files.length < maxFiles) {
            document.getElementById("file")?.click();
          }
        }}
        className={clsx(
          "flex items-center justify-center bg-muted border-2 border-dashed rounded-md transition-colors h-42 w-full p-4 text-center",
          {
            "cursor-pointer hover:bg-zinc-50": files.length < maxFiles,
            "cursor-not-allowed opacity-60": files.length >= maxFiles,
            "border-blue-500 bg-blue-50": isDragging,
            "border-muted": !isDragging,
          }
        )}
      >
        <Input
          id="file"
          type="file"
          accept=".docx,.ppt,.pdf,.pptx,.doc,.txt,.csv,.xlsx,.xls,.json,.xml,.srt,.xliff,.xlf,.po"
          className="hidden"
          onChange={handleFileChange}
          multiple
        />
        <div className="flex flex-col items-center gap-2 pointer-events-none">
          <Upload className="h-6 w-6" />
          <span className="text-sm">Click or drag files here to upload</span>
          <p className="text-sm font-medium text-muted-foreground">
            {files.length} of {maxFiles} files uploaded • Maximum file size is{" "}
            {fileSizeinMB}MB
          </p>
          {files.length > 0 && (
            <p className="text-sm font-medium text-muted-foreground">
              <b>Total size:</b> {getFileSize(currentTotalSize)} of{" "}
              {parseInt(getFileSize(totalMaxSize)).toFixed(0)}MB used
            </p>
          )}
          <p className="text-sm font-medium text-muted-foreground">
            <b>Supported formats: </b>
            <span className="break-words">
              .docx, .doc, .ppt, .pptx, .pdf (max 100 pages), .txt, .csv, .xlsx,
              .xls, .json, .xml, .srt, .xliff, .xlf, .po
            </span>
          </p>
        </div>
      </div>

      {files.length > 0 && (
        <div className="mt-4 space-y-2">
          <Label className="font-semibold">
            Following files will be uploaded:
          </Label>
          <div className="space-y-2">
            {files.map((file, index) => (
              <div
                key={`${file.name}-${index}`}
                className="flex items-center justify-between p-2 bg-muted rounded border"
              >
                <div className="truncate flex flex-row items-center mr-2">
                  <span className="text-sm font-medium truncate">
                    <FileItem fileName={file.name} />
                  </span>
                  <span className="text-xs text-muted-foreground ml-2 whitespace-nowrap">
                    ({getFileSize(file.size)})
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeFile(index)}
                  className="h-6 w-6 p-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-red-500 text-sm">{error}</p>}
    </div>
  );
};

export default MultiFileUpload;
