import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent } from "@/components/ui/card";
import { Upload, FileText, X, CheckCircle2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface FileUploadProps {
  onFileSelect: (file: File | File[]) => void;
  onFileRemove?: (index?: number) => void;
  selectedFile?: File | File[] | null;
  isUploading?: boolean;
  uploadProgress?: number;
  accept?: string;
  maxSize?: number; // in MB
  className?: string;
  title?: string;
  description?: string;
  fileType?: "xliff" | "csv" | "any";
  multiple?: boolean; // Allow multiple file selection
  infoText?: string; // Informational text displayed above Choose File button
}

export function FileUpload({
  onFileSelect,
  onFileRemove,
  selectedFile,
  isUploading = false,
  uploadProgress = 0,
  accept = ".xliff,.xlf,.sdlxliff,.mqxliff,.mxliff",
  // accept = ".xliff,.xlf,.sdlxliff",
  maxSize = 10,
  className,
  title = "Upload File",
  description = "Drag and drop your file here, or click to browse",
  fileType = "any",
  multiple = false,
  infoText,
}: FileUploadProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateFile = (file: File): boolean => {
    // Validate file size
    if (file.size > maxSize * 1024 * 1024) {
      setError(`File ${file.name} is larger than ${maxSize}MB`);
      return false;
    }

    // Validate file type
    const allowedExtensions = accept
      .split(",")
      .map((ext) => ext.trim().toLowerCase());
    const fileExtension = "." + file.name.split(".").pop()?.toLowerCase();

    if (!allowedExtensions.includes(fileExtension)) {
      const fileTypeText =
        fileType === "xliff"
          ? "XLIFF or SDLXLIFF"
          : fileType === "csv"
            ? "CSV, XLSX, or XLS"
            : "supported";
      setError(
        `File ${file.name} is not supported. Please upload ${fileTypeText} files.`,
      );
      return false;
    }

    return true;
  };

  const handleFileSelect = (files: File | File[]) => {
    setError(null);

    if (multiple && Array.isArray(files)) {
      // Validate all files
      const validFiles = files.filter((file) => validateFile(file));
      if (validFiles.length > 0) {
        onFileSelect(validFiles);
      }
    } else {
      const file = Array.isArray(files) ? files[0] : files;
      if (validateFile(file)) {
        onFileSelect(file);
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      handleFileSelect(multiple ? files : files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFileSelect(multiple ? Array.from(files) : files[0]);
    }
  };

  const handleRemoveFile = (index?: number) => {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setError(null);
    onFileRemove?.(index);
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const files = selectedFile
    ? Array.isArray(selectedFile)
      ? selectedFile
      : [selectedFile]
    : [];
  const hasFiles = files.length > 0;

  return (
    <div className={cn("w-full", className)}>
      <Card
        className={cn(
          "border-2 border-dashed transition-colors",
          isDragOver && "border-primary bg-primary/5",
          error && "border-destructive",
          hasFiles &&
            !error &&
            "border-green-500 bg-green-50 dark:bg-green-950",
        )}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        <CardContent className="p-6">
          {!hasFiles ? (
            <div className="text-center">
              <Upload className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">
                {title}
              </h3>
              <p className="text-muted-foreground mb-4">{description}</p>
              {infoText && (
                <p className="text-sm text-primary mb-3 font-bold">
                  {infoText}
                </p>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
              >
                <Upload className="mr-2 h-4 w-4" />
                Choose File{multiple ? "s" : ""}
              </Button>
              <p className="text-xs text-muted-foreground mt-2">
                Maximum file size: {maxSize}MB{multiple ? " each" : ""}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {files.map((file, index) => (
                <div key={index} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <FileText className="h-8 w-8 text-primary" />
                    <div>
                      <p className="font-medium text-foreground">{file.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatFileSize(file.size)}
                      </p>
                    </div>
                  </div>
                  {!isUploading && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveFile(index)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}

              {isUploading && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Uploading...</span>
                    <span className="text-muted-foreground">
                      {uploadProgress}%
                    </span>
                  </div>
                  <Progress value={uploadProgress} className="h-2" />
                </div>
              )}

              {!isUploading && !error && (
                <div className="flex items-center gap-2 text-green-600 dark:text-green-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span className="text-sm">
                    {files.length} file{files.length > 1 ? "s" : ""} ready for
                    upload
                  </span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 text-destructive mt-4">
              <AlertCircle className="h-4 w-4" />
              <span className="text-sm">{error}</span>
            </div>
          )}
        </CardContent>
      </Card>

      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleFileInputChange}
        className="hidden"
      />
    </div>
  );
}
