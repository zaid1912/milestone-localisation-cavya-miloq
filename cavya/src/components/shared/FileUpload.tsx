"use client";

import type React from "react";
import { useState, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Upload } from "lucide-react";
import clsx from "clsx";
import { MAX_FILE_SIZE } from "@/utils/constants";

interface FileUploadProps {
  file: File | null;
  setFile: React.Dispatch<React.SetStateAction<File | null>>;
}

const FileUpload: React.FC<FileUploadProps> = ({ file, setFile }) => {
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFile = useCallback(
    (uploadedFile: File) => {
      if (uploadedFile.size > MAX_FILE_SIZE) {
        setError("File size must be 5MB or less.");
        setFile(null);
      } else {
        setError(null);
        setFile(uploadedFile);
      }
    },
    [setFile]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0];
    if (uploadedFile) handleFile(uploadedFile);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);

    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) handleFile(droppedFile);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="file">File Upload</Label>

      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragEnter={() => setIsDragging(true)}
        onDragLeave={() => setIsDragging(false)}
        className={clsx(
          "flex items-center justify-center border-2 border-dashed rounded-md cursor-pointer transition-colors w-full p-4 text-center hover:bg-zinc-50",
          {
            "border-blue-500 bg-blue-50": isDragging,
            "border-gray-300": !isDragging,
          }
        )}
        onClick={() => document.getElementById("file")?.click()}
      >
        <Input
          id="file"
          type="file"
          accept=".docx,.ppt,.pdf,.pptx,.doc,.txt,.csv,.xlsx,.xls,.json,.xml,.srt,.xliff,.xlf"
          className="hidden"
          onChange={handleFileChange}
        />
        <div className="flex flex-col items-center gap-2 pointer-events-none">
          <Upload className="h-6 w-6" />
          <span className="text-base font-medium">
            {file ? file.name : "Click or drag a file here to upload"}
          </span>
          <p className="text-sm font-medium text-muted-foreground">
            Maximum file size is 5MB
          </p>
          <p className="text-sm font-medium text-muted-foreground">
            <b>Supported formats: </b>
            <span className="break-words">
              .docx, .doc, .ppt, .pptx, .pdf (max 100 pages), .txt, .csv, .xlsx,
              .xls, .json, .xml, .srt, .xliff, .xlf
            </span>
          </p>
        </div>
      </div>

      {error && <p className="text-red-500 text-sm">{error}</p>}
    </div>
  );
};

export default FileUpload;
