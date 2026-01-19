import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QAChecksTab } from "./QAChecksTab";
import { FileBasedChecksTab } from "./checks/FileBasedChecksTab";
import { FileText, BarChart3 } from "lucide-react";
import type { QAAnalysisWithFiles } from "@/lib/api";

interface UnifiedChecksTabProps {
  projectId: string;
  availableQAAnalyses: QAAnalysisWithFiles[];
  selectedQAAnalysisId: string;
  onQAAnalysisChange: (id: string) => void;
}

export function UnifiedChecksTab({
  projectId,
  availableQAAnalyses,
  selectedQAAnalysisId,
  onQAAnalysisChange,
}: UnifiedChecksTabProps) {
  const [activeTab, setActiveTab] = useState<"analysis" | "files">("files");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Quality Checks</h2>
        <p className="text-muted-foreground">
          Run and review quality checks on your translations
        </p>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "analysis" | "files")}
      >
        {/* <TabsList className="grid w-full max-w-md grid-cols-2"> */}
        <TabsList className="">
          {/* <TabsTrigger value="analysis" className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            <span>Analysis-Based Checks</span>
          </TabsTrigger> */}
          <TabsTrigger value="files" className="flex items-center gap-2">
            <FileText className="h-4 w-4" />
            <span>File-Based Checks</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="analysis" className="mt-6">
          <div className="space-y-4">
            <div className="rounded-lg border bg-card p-4">
              <h3 className="font-semibold mb-2">
                About Analysis-Based Checks
              </h3>
              <p className="text-sm text-muted-foreground">
                Run quality checks on segments from completed AI QA analyses.
                These checks are performed on the segments that were analyzed by
                Claude or Gemini.
              </p>
            </div>

            <QAChecksTab
              availableQAAnalyses={availableQAAnalyses}
              selectedQAAnalysisId={selectedQAAnalysisId}
              onQAAnalysisChange={onQAAnalysisChange}
            />
          </div>
        </TabsContent>

        <TabsContent value="files" className="mt-6">
          <div className="space-y-4">
            {/* <div className="rounded-lg border bg-card p-4">
              <h3 className="font-semibold mb-2">About File-Based Checks</h3>
              <p className="text-sm text-muted-foreground">
                Run quality checks directly on your uploaded XLIFF files without
                requiring AI analysis. Perfect for quick validation of
                terminology, formatting, and consistency across your files.
              </p>
            </div> */}

            <FileBasedChecksTab projectId={projectId} />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
