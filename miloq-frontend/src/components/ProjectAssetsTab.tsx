import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FileUpload } from "@/components/ui/FileUpload";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FileText,
  Download,
  Settings,
  FileSpreadsheet,
  Sparkles,
  Loader2,
} from "lucide-react";
import { UserAIPreference } from "@/lib/api";

interface ProjectFile {
  id: string;
  fileName: string;
  fileSize: number;
  type: string;
  createdAt: string;
  fileUrl: string;
}

interface ProjectInstructions {
  projectContext: string;
  tone: string;
  genderHandling: string;
  styleGuideHighlights: string;
}

interface ProjectFileStatus {
  projectId: string;
  canUpload: boolean;
  hasFiles: boolean;
  projectInstructions?: {
    projectContext?: string;
    tone?: string;
    genderHandling?: string;
    styleGuideHighlights?: string;
  } | null;
  audience?: string | null;
}

interface ProjectAssetsTabProps {
  isLoadingStatus: boolean;
  selectedXliffFile: File | File[] | null;
  selectedCsvFile: File | null;
  isUploading: boolean;
  uploadProgress: number;
  projectFiles: ProjectFile[];
  projectInstructions: ProjectInstructions;
  audience: string;
  projectStatus: ProjectFileStatus | null;
  currentJobId: string | null;
  jobStartTime: number | null;
  jobDuration: string;
  isRunningQA: boolean;
  project?: any;
  userAIPreference: UserAIPreference | null;
  isLoadingAIPreference: boolean;
  isUpdatingAIPreference: boolean;
  isAdmin: boolean;
  onXliffFileSelect: (file: File | File[]) => void;
  onXliffFileRemove: (index?: number) => void;
  onCsvFileSelect: (file: File) => void;
  onCsvFileRemove: () => void;
  onUploadFiles: () => void;
  onDownloadFile: (file: ProjectFile) => void;
  onProjectInstructionsChange: (instructions: ProjectInstructions) => void;
  onAudienceChange: (audience: string) => void;
  onSaveInstructions: () => void;
  onAIModelChange: (aiMode: string | null) => void;
}

export const ProjectAssetsTab: React.FC<ProjectAssetsTabProps> = ({
  isLoadingStatus,
  selectedXliffFile,
  selectedCsvFile,
  isUploading,
  uploadProgress,
  projectFiles,
  projectInstructions,
  audience,
  projectStatus,
  currentJobId,
  jobStartTime,
  jobDuration,
  isRunningQA,
  project,
  userAIPreference,
  isLoadingAIPreference,
  isUpdatingAIPreference,
  isAdmin,
  onXliffFileSelect,
  onXliffFileRemove,
  onCsvFileSelect,
  onCsvFileRemove,
  onUploadFiles,
  onDownloadFile,
  onProjectInstructionsChange,
  onAudienceChange,
  onSaveInstructions,
  onAIModelChange,
}) => {
  const getAIModelLabel = (mode: string) => {
    const labels: Record<string, string> = {
      dual: "Dual AI Mode (Claude + Gemini)",
      "claude-sonnet": "Claude Sonnet 4",
      "claude-haiku": "Claude 4.5 Haiku",
      "gemini-flash": "Gemini 2.5 Flash",
      "gemini-lite": "Gemini 2.5 Flash Lite",
    };
    return labels[mode] || mode;
  };
  console.log("projectStatus:", projectStatus);
  console.log("projectInstructions:", projectInstructions);
  return (
    <div className="space-y-4 sm:space-y-6">
      {isLoadingStatus ? (
        <Card>
          <CardContent className="p-4 sm:p-6">
            <div className="text-center">
              <Loader2 className="h-6 w-6 sm:h-8 sm:w-8 animate-spin text-primary mx-auto mb-4" />
              <p className="text-muted-foreground text-sm sm:text-base">
                Checking project status...
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* File Upload Form - Always available for multiple file uploads */}
          <Card>
            <CardHeader className="p-6 md:px-4 md:pb-0">
              <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                <FileText className="h-4 w-4 sm:h-5 sm:w-5" />
                Upload Files
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <div className="space-y-4 sm:space-y-6">
                {/* AI Model Selector - Only visible to admins */}
                {/* {isAdmin && (
                  <div className="space-y-2">
                    <Label
                      htmlFor="ai-model"
                      className="text-sm font-medium flex items-center gap-2"
                    >
                      <Sparkles className="h-4 w-4" />
                      AI Model for Analysis
                    </Label>
                    {isLoadingAIPreference ? (
                      <div className="flex items-center gap-2 p-3 border rounded-md">
                        <Loader2 className="h-4 w-4 animate-spin text-primary" />
                        <span className="text-sm text-muted-foreground">
                          Loading preference...
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="relative">
                          <Select
                            value={
                              userAIPreference?.preferredAiMode || "default"
                            }
                            onValueChange={(value) =>
                              onAIModelChange(
                                value === "default" ? null : value
                              )
                            }
                            disabled={isUpdatingAIPreference}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="default">
                                <div className="flex flex-col items-start">
                                  <span>Use Admin Default</span>
                                  <span className="text-xs text-muted-foreground">
                                    {userAIPreference
                                      ? getAIModelLabel(
                                          userAIPreference.globalAiMode
                                        )
                                      : "Loading..."}
                                  </span>
                                </div>
                              </SelectItem>
                              <SelectItem value="dual">
                                Dual AI Mode (Claude + Gemini)
                              </SelectItem>
                              <SelectItem value="claude-sonnet">
                                Claude Sonnet 4
                              </SelectItem>
                              <SelectItem value="claude-haiku">
                                Claude Haiku 4.5
                              </SelectItem>
                              <SelectItem value="gemini-flash">
                                Gemini 2.5 Flash
                              </SelectItem>
                              <SelectItem value="gemini-lite">
                                Gemini 2.5 Flash Lite
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          {isUpdatingAIPreference && (
                            <div className="absolute inset-0 bg-background/50 flex items-center justify-center rounded-md">
                              <div className="flex items-center gap-2 bg-background px-3 py-1.5 rounded-md border shadow-sm">
                                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                                <span className="text-sm text-muted-foreground">
                                  Updating...
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                        {!isUpdatingAIPreference && (
                          <p className="text-xs text-muted-foreground">
                            {userAIPreference?.isUsingGlobal ? (
                              <span>
                                Using admin default:{" "}
                                <strong>
                                  {getAIModelLabel(
                                    userAIPreference.effectiveAiMode
                                  )}
                                </strong>
                              </span>
                            ) : (
                              <span>
                                Your preference:{" "}
                                <strong>
                                  {userAIPreference
                                    ? getAIModelLabel(
                                        userAIPreference.effectiveAiMode
                                      )
                                    : ""}
                                </strong>
                              </span>
                            )}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )} */}

                <div className="space-y-2">
                  <Label htmlFor="xliff-file" className="text-sm font-medium">
                    XLIFF File(s){" "}
                    {projectFiles.filter((f) => f.type === "xliff").length ===
                    0 ? (
                      <span className="text-destructive">*</span>
                    ) : (
                      <span className="text-muted-foreground">(Optional)</span>
                    )}
                  </Label>
                  <FileUpload
                    onFileSelect={onXliffFileSelect}
                    onFileRemove={onXliffFileRemove}
                    selectedFile={selectedXliffFile}
                    isUploading={isUploading}
                    uploadProgress={uploadProgress}
                    // accept=".xliff,.xlf,.sdlxliff,.mqxliff,.mxliff"
                    accept=".xliff,.xlf,.sdlxliff"
                    maxSize={10}
                    title="Upload XLIFF File(s)"
                    // description="Drag and drop your XLIFF, SDLXLIFF, MQXLIFF, or MXLIFF file(s) here, or click to browse. You can select multiple files."
                    description="Drag and drop your XLIFF or SDLXLIFF file(s) here, or click to browse. You can select multiple files."
                    fileType="xliff"
                    multiple={true}
                    infoText="All files must be for the same language pair"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="csv-file" className="text-sm font-medium">
                    Term List File{" "}
                    <span className="text-muted-foreground">(Optional)</span>
                  </Label>
                  <FileUpload
                    onFileSelect={onCsvFileSelect}
                    onFileRemove={onCsvFileRemove}
                    selectedFile={selectedCsvFile}
                    isUploading={isUploading}
                    uploadProgress={uploadProgress}
                    accept=".csv,.xlsx,.xls"
                    maxSize={5}
                    title="Upload Term List File"
                    description="Drag and drop your term list CSV, XLSX, or XLS file here, or click to browse."
                    fileType="csv"
                    infoText="The term list must be a bilingual file with the source and target terms organised in two columns"
                  />
                </div>

                <div className="pt-2 sm:pt-4">
                  <Button
                    onClick={onUploadFiles}
                    disabled={isUploading}
                    className="w-full"
                    size="lg"
                  >
                    {isUploading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin text-white" />
                        <span className="text-sm sm:text-base">
                          Uploading Files...
                        </span>
                      </>
                    ) : (
                      <>
                        <FileText className="mr-2 h-4 w-4" />
                        <span className="text-sm sm:text-base">
                          Upload Files
                        </span>
                      </>
                    )}
                  </Button>
                  {currentJobId && (
                    <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                      <div className="text-center text-sm text-blue-700">
                        <p className="font-medium">Job ID: {currentJobId}</p>
                        <p className="font-medium text-orange-600">
                          Status: In Progress
                        </p>
                        {jobStartTime && (
                          <p className="text-xs mt-1">
                            Started:{" "}
                            {new Date(jobStartTime).toLocaleTimeString()}
                            {jobDuration && ` | Duration: ${jobDuration}`}
                          </p>
                        )}
                        <p>
                          Processing in background - check toast notifications
                          for progress
                        </p>
                        <p className="text-xs mt-1">
                          ✨ You can safely leave this page - tracking continues
                          automatically!
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="p-4 sm:p-6">
              <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                <FileText className="h-4 w-4 sm:h-5 sm:w-5" />
                Project Files
              </CardTitle>
            </CardHeader>
            <CardContent>
              {projectFiles.length === 0 ? (
                <div className="text-center py-8">
                  <FileText className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium text-foreground mb-2">
                    No Files Available
                  </h3>
                  <p className="text-muted-foreground">
                    Files will appear here once uploaded and processed.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {projectFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between p-3 border rounded-lg"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-gray-100 dark:bg-gray-800 rounded-lg">
                          {file.type === "xliff" ? (
                            <FileText className="h-6 w-6 text-primary" />
                          ) : file.type === "termList" ? (
                            <FileSpreadsheet className="h-6 w-6 text-green-600" />
                          ) : (
                            <Download className="h-6 w-6 text-blue-600" />
                          )}
                        </div>
                        <div>
                          <p className="text-xs md:text-sm font-medium text-foreground">
                            {file.fileName}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {(file.fileSize / 1024).toFixed(1)} KB •{" "}
                            {new Date(file.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="capitalize">
                          {file.type}
                        </Badge>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onDownloadFile(file)}
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="p-4 sm:p-6">
              <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                <Settings className="h-4 w-4 sm:h-5 sm:w-5" />
                Project Instructions
              </CardTitle>
            </CardHeader>
            {projectStatus?.canUpload || projectStatus?.hasFiles ? (
              <CardContent className="space-y-4">
                {/* Project Context */}
                {/* <div className="space-y-2">
                  <Label
                    htmlFor="project-context"
                    className="text-sm font-medium"
                  >
                    Project Context{" "}
                    <span className="text-muted-foreground">(Optional)</span>
                  </Label>
                  <Textarea
                    id="project-context"
                    placeholder="Describe the project context, background, or specific requirements..."
                    value={projectInstructions.projectContext}
                    onChange={(e) =>
                      onProjectInstructionsChange({
                        ...projectInstructions,
                        projectContext: e.target.value,
                      })
                    }
                    disabled={isRunningQA || isUploading}
                    className="min-h-[80px]"
                  />
                </div> */}

                {/* Tone */}
                <div className="space-y-2">
                  <Label htmlFor="tone" className="text-sm font-medium">
                    Tone{" "}
                    <span className="text-muted-foreground">(Optional)</span>
                  </Label>
                  <p className="text-xs text-yellow-800">
                    The character limit is 350
                  </p>
                  <Textarea
                    id="tone"
                    placeholder="Specify the desired tone (e.g., formal, informal, technical, conversational)..."
                    value={projectInstructions.tone}
                    maxLength={350}
                    onChange={(e) =>
                      onProjectInstructionsChange({
                        ...projectInstructions,
                        tone: e.target.value,
                      })
                    }
                    disabled={isRunningQA || isUploading}
                    className="min-h-[80px]"
                  />
                </div>

                {/* Gender Handling */}
                <div className="space-y-2">
                  <Label
                    htmlFor="gender-handling"
                    className="text-sm font-medium"
                  >
                    How to Handle Gender{" "}
                    <span className="text-muted-foreground">(Optional)</span>
                  </Label>
                  <p className="text-xs text-yellow-800">
                    The character limit is 350
                  </p>
                  <Textarea
                    id="gender-handling"
                    placeholder="Provide guidelines for handling gender-specific language and terms..."
                    value={projectInstructions.genderHandling}
                    maxLength={350}
                    onChange={(e) =>
                      onProjectInstructionsChange({
                        ...projectInstructions,
                        genderHandling: e.target.value,
                      })
                    }
                    disabled={isRunningQA || isUploading}
                    className="min-h-[80px]"
                  />
                </div>

                {/* Style Guide Highlights */}
                <div className="space-y-2">
                  <Label
                    htmlFor="style-guide-highlights"
                    className="text-sm font-medium"
                  >
                    Style Guide Highlights{" "}
                    <span className="text-muted-foreground">(Optional)</span>{" "}
                    <br />
                    For best results, keep these instructions brief and to the
                    point
                  </Label>
                  <p className="text-xs text-yellow-800">
                    The character limit is 500
                  </p>
                  <Textarea
                    id="style-guide-highlights"
                    placeholder="Key style guide points and specific requirements..."
                    value={projectInstructions.styleGuideHighlights}
                    maxLength={500}
                    onChange={(e) =>
                      onProjectInstructionsChange({
                        ...projectInstructions,
                        styleGuideHighlights: e.target.value,
                      })
                    }
                    disabled={isRunningQA || isUploading}
                    className="min-h-[120px]"
                  />
                </div>

                {/* Audience */}
                <div className="space-y-2">
                  <Label htmlFor="audience" className="text-sm font-medium">
                    Audience{" "}
                    <span className="text-muted-foreground">(Optional)</span>
                  </Label>
                  <p className="text-xs text-yellow-800">
                    The character limit is 350
                  </p>
                  <Input
                    id="audience"
                    placeholder="Target audience for the translations..."
                    value={audience}
                    maxLength={350}
                    onChange={(e) => onAudienceChange(e.target.value)}
                    disabled={isRunningQA || isUploading}
                  />
                </div>

                {/* Save Instructions Button */}
                <div className="pt-4 border-t">
                  <Button
                    onClick={onSaveInstructions}
                    disabled={isRunningQA || isUploading}
                    className="w-full"
                    size="lg"
                  >
                    <Settings className="mr-2 h-4 w-4" />
                    Save Instructions
                  </Button>
                </div>
              </CardContent>
            ) : (
              <>
                {(projectStatus?.projectInstructions ||
                  projectStatus?.audience ||
                  project?.title ||
                  project?.clientName ||
                  project?.domain) && (
                  <CardContent className="p-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Project Information Column */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider border-b pb-2">
                          Project Information
                        </h3>

                        <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                          <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            Target Audience
                          </Label>
                          <p className="mt-1 text-sm font-medium text-foreground">
                            {projectStatus?.audience || "--"}
                          </p>
                        </div>

                        <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                          <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            Project Context
                          </Label>
                          <p className="mt-1 text-sm text-sm font-medium text-foreground leading-relaxed">
                            {projectStatus?.projectInstructions
                              ?.projectContext || "--"}
                          </p>
                        </div>

                        <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                          <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            Gender Handling
                          </Label>
                          <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                            {projectStatus?.projectInstructions
                              ?.genderHandling || "--"}
                          </p>
                        </div>
                      </div>

                      {/* Instructions Column */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider border-b pb-2">
                          Analysis Instructions
                        </h3>

                        <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                          <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            Tone
                          </Label>
                          <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                            {projectStatus?.projectInstructions?.tone || "--"}
                          </p>
                        </div>

                        <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                          <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            Style Guide Highlights
                          </Label>
                          <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-foreground leading-relaxed">
                            {projectStatus?.projectInstructions
                              ?.styleGuideHighlights || "--"}
                          </p>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                )}
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};
