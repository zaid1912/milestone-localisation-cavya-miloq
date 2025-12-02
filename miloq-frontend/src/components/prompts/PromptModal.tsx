
import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PromptText } from "./PromptText";
import { VariableList } from "./VariableList";
import {
  FileText,
  Code,
  Type,
  Variable,
  Sparkles,
  ArrowRight,
  AlertTriangle,
  SquarePen,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { extractTags, validateRequiredTags, type Prompt } from "@/lib/data";
import { generateAISummary } from "@/app/services/prompts.service";
// import { glossaryDocumentOptionsService } from "@/app/services/glossary.service";
import { TagList } from "./TagList";

interface PromptModalProps {
  prompt: Prompt | null;
  mode: "view" | "edit";
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    id: string,
    updates: { prompt_text: string; description: string; ai_summary?: string }
  ) => Promise<void>;
}

export function PromptModal({
  prompt,
  mode,
  isOpen,
  onClose,
  onSave,
}: PromptModalProps) {
  const [description, setDescription] = useState("");
  const [promptText, setPromptText] = useState("");
  const [originalPromptText, setOriginalPromptText] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [cursorPosition, setCursorPosition] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState("edit");
  const [summary, setSummary] = useState("");
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [summaryGenerated, setSummaryGenerated] = useState(false);
  const [promptModified, setPromptModified] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const summaryTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [documentTypes, setDocumentTypes] = useState<
    { label: string; value: string }[]
  >([]);
  useEffect(() => {
    // const fetchDocumentTypes = async () => {
    //   try {
    //     const types = await glossaryDocumentOptionsService.getDocumentOptions();
    //     setDocumentTypes(
    //       types.map((dt: { display_label: string; value: string }) => ({
    //         label: dt.display_label,
    //         value: dt.value,
    //       }))
    //     );
    //   } catch (error) {
    //     console.error("Error fetching document types:", error);
    //   }
    // };

    // fetchDocumentTypes();
  }, []);

  useEffect(() => {
    if (prompt) {
      setDescription(prompt.description);
      setPromptText(prompt.prompt_text);
      setOriginalPromptText(prompt.prompt_text);
      setActiveTab("edit"); // Reset to edit tab when prompt changes
      setSummary(prompt?.ai_summary || ""); // Clear summary when prompt changes
      setSummaryGenerated(prompt?.ai_summary ? true : false);
      setPromptModified(false);
    }
  }, [prompt]);

  // Check if prompt text has been modified
  useEffect(() => {
    if (originalPromptText && promptText !== originalPromptText) {
      setPromptModified(true);
      // Clear summary when prompt text changes
      setSummary("");
      setSummaryGenerated(false);
    } else {
      setPromptModified(false);
    }
  }, [promptText, originalPromptText]);

  const handleSave = async () => {
    if (!prompt) return;

    // For style guides, require a summary
    // if (prompt.type === "style-guide") {
    //   if (!summary.trim()) {
    //     toast.error("Please generate and review a summary before saving.");
    //     setActiveTab("summary");
    //     return;
    //   }

    //   if (promptModified && !summaryGenerated) {
    //     toast.error("Your prompt has changed. Please regenerate the summary.");
    //     setActiveTab("summary");
    //     return;
    //   }
    // }
    // Check for required tags in any prompt type that has them
    if (prompt.required_tags && prompt.required_tags.length > 0) {
      const { isValid, missingTags } = validateRequiredTags(promptText, prompt.required_tags);

      if (!isValid) {
        toast({
          title: "Missing required tags",
          description: `Missing required tags: ${missingTags.join(", ")}`,
          variant: "destructive",
        });
        return;
      }
    }

    setIsSaving(true);
    try {
      await onSave(prompt.id, {
        prompt_text: promptText,
        description: description,
        ai_summary: summary ? summary : "",
      });
      toast({
        title: "Success",
        description: "Prompt and summary saved successfully.",
      });
      onClose();
    } catch (error) {
      console.error("Error saving prompt:", error);
    } finally {
      setIsSaving(false);
    }
  };

  const insertVariable = (variable: string) => {
    if (!textareaRef.current) return;

    const textarea = textareaRef.current;
    const position =
      cursorPosition !== null ? cursorPosition : textarea.selectionStart;
    const textBefore = promptText.substring(0, position);
    const textAfter = promptText.substring(position);

    const newText = `${textBefore}\${${variable}}${textAfter}`;
    setPromptText(newText);

    // Set cursor position after the inserted variable
    const newPosition = position + variable.length + 3; // +3 for ${} characters
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(newPosition, newPosition);
    }, 0);
  };

  const handleTextareaSelect = () => {
    if (textareaRef.current) {
      setCursorPosition(textareaRef.current.selectionStart);
    }
  };

  const generateSummary = async () => {
    setIsGeneratingSummary(true);

    try {
      const response = await generateAISummary(promptText);
      setSummary(response);
      setIsGeneratingSummary(false);
      setSummaryGenerated(true);

      // Focus the summary textarea for editing
      setTimeout(() => {
        if (summaryTextareaRef.current) {
          summaryTextareaRef.current.focus();
        }
      }, 100);
    } catch (error) {
      console.error("Error generating summary:", error);
      toast({
        title: "Failed to generate summary",
        description: "Please try again.",
        variant: "destructive",
      });
      setIsGeneratingSummary(false);
      return;
    }
  };

  const handleTabChange = (value: string) => {
    // If switching to summary tab and prompt has been modified or summary is empty, auto-generate one
    if (
      value === "summary" &&
      !isGeneratingSummary &&
      prompt?.type === "style-guide" &&
      ((promptModified && !summaryGenerated) || summary === "")
    ) {
      generateSummary();
    }
    setActiveTab(value);
  };

  if (!prompt) return null;

  const isStyleGuide = prompt.summarizable ? true : false;
  const needsSummaryUpdate =
    isStyleGuide && promptModified && !summaryGenerated;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[900px] max-h-[90vh] overflow-y-auto p-0">
        <DialogHeader className="px-6 pt-6 pb-2 border-b sticky top-0 bg-background z-10">
          <DialogTitle className="text-xl flex items-center gap-2">
            {mode === "view" ? (
              <FileText className="h-5 w-5 text-primary" />
            ) : (
              <Code className="h-5 w-5 text-primary" />
            )}
            {mode === "view" ? "View Prompt" : "Edit Prompt"}
          </DialogTitle>
        </DialogHeader>

        <div className="px-6 py-4 space-y-6 overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6">
            <div className="space-y-6">
              <div className="space-y-2">
                <label
                  htmlFor="description"
                  className="text-sm font-medium leading-none"
                >
                  Description
                </label>
                {mode === "edit" ? (
                  <input
                    id="description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-md border border-input bg-popover px-3 py-2 text-sm"
                  />
                ) : (
                  <div className="text-sm rounded-md bg-muted px-3 py-2">
                    {prompt.description}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium leading-none">
                  <Type className="h-4 w-4" />
                  Type
                </div>
                <div className="text-sm rounded-md bg-muted px-3 py-2 capitalize">
                  {prompt.type}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium leading-none">
                  <Variable className="h-4 w-4" />
                  Required Variables
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {prompt.required_variables.map((variable, index) => (
                    <Badge
                      key={index}
                      className="text-xs bg-popover text-popover-foreground"
                    >
                      {variable}
                    </Badge>
                  ))}
                </div>
              </div>

              {prompt.required_tags && prompt.required_tags.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium leading-none">
                    <Type className="h-4 w-4" />
                    Required Tags
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {prompt.required_tags.map((tag, index) => (
                      <Badge
                        key={index}
                        className="text-xs bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400"
                      >
                        &lt;{tag}&gt;
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {mode === "edit" && isStyleGuide && (
                <div className="pt-4">
                  <div className="flex flex-col items-center space-y-2 bg-accent-foreground p-3 rounded-md">
                    <div className="text-sm font-medium text-popover text-center">
                      Workflow
                    </div>
                    <ol className="text-xs space-y-2 w-full bg-primary text-popover ">
                      <li className="flex items-center gap-1">
                        <span className=" rounded-full w-5 h-5 flex items-center justify-center text-xs">
                          1
                        </span>
                        <span>Edit prompt text</span>
                      </li>
                      <li className="flex items-center gap-1">
                        <span className=" rounded-full w-5 h-5 flex items-center justify-center text-xs">
                          2
                        </span>
                        <span>Generate & edit summary</span>
                      </li>
                      <li className="flex items-center gap-1">
                        <span className=" rounded-full w-5 h-5 flex items-center justify-center text-xs">
                          3
                        </span>
                        <span>Save changes</span>
                      </li>
                    </ol>
                  </div>
                </div>
              )}

              {needsSummaryUpdate && (
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-md p-3 text-amber-800 dark:text-amber-300">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                    <div className="text-xs">
                      <p className="font-medium">Prompt text has changed</p>
                      <p className="mt-1">
                        You need to regenerate the summary before saving.
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-2 h-7 text-xs border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900"
                        onClick={() => setActiveTab("summary")}
                      >
                        Go to Summary
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-4">
              {mode === "edit" && isStyleGuide ? (
                <Tabs
                  value={activeTab}
                  onValueChange={handleTabChange}
                  className="w-full"
                >
                  <div className="border-b">
                    <TabsList className="bg-transparent h-12">
                      <TabsTrigger
                        value="edit"
                        className="data-[state=active]:bg-transparent data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none data-[state=active]:text-primary rounded-none gap-1"
                      >
                        <SquarePen className="h-4 w-4 text-primary" />
                        Prompt
                      </TabsTrigger>
                      <TabsTrigger
                        value="summary"
                        className="data-[state=active]:bg-transparent data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none data-[state=active]:text-primary rounded-none gap-1"
                      >
                        <Sparkles className="h-4 w-4 text-primary" />
                        Summary
                        {needsSummaryUpdate && (
                          <span className="ml-1.5 bg-amber-500 text-white text-xs px-1.5 py-0.5 rounded-full">
                            !
                          </span>
                        )}
                      </TabsTrigger>
                    </TabsList>
                  </div>

                  <TabsContent value="edit" className="mt-4 space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="prompt-text"
                          className="text-sm font-medium leading-none"
                        >
                          Prompt Text
                        </label>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleTabChange("summary")}
                          className="flex items-center gap-1"
                        >
                          Next: Summary <ArrowRight className="h-3 w-3" />
                        </Button>
                      </div>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <span className="text-sm">Insert Variable:</span>
                          <select
                            className="rounded-md border border-input bg-popover  px-3 py-1 text-sm"
                            onChange={(e) => {
                              if (e.target.value) {
                                insertVariable(e.target.value);
                                e.target.value = ""; // Reset select after insertion
                              }
                            }}
                            value=""
                          >
                            <option value="" disabled>
                              Select variable...
                            </option>
                            {prompt.required_variables.map((variable) => (
                              <option key={variable} value={variable}>
                                {variable}
                              </option>
                            ))}
                          </select>
                        </div>
                        <Card>
                          <CardContent className="p-0">
                            <Textarea
                              ref={textareaRef}
                              id="prompt-text"
                              value={promptText}
                              onChange={(e) => setPromptText(e.target.value)}
                              onSelect={handleTextareaSelect}
                              onClick={handleTextareaSelect}
                              className="min-h-[400px] font-mono text-sm border-0 rounded-none bg-popover focus-visible:ring-0 focus-visible:ring-offset-0"
                              placeholder="Enter prompt text (use ${text} for required variables)"
                            />
                          </CardContent>
                        </Card>
                        <div>
                          <VariableList
                            text={promptText}
                            requiredVariables={prompt.required_variables}
                            isEditing={true}
                          />
                        </div>
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="summary" className="mt-4 space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-sm font-medium leading-none flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-primary" />
                          AI Summary
                          {needsSummaryUpdate && (
                            <span className="ml-1 text-xs text-amber-600 dark:text-amber-400 font-normal">
                              (Needs update)
                            </span>
                          )}
                        </label>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setActiveTab("edit")}
                          >
                            Back to Edit
                          </Button>
                          <Button
                            size="sm"
                            onClick={generateSummary}
                            disabled={isGeneratingSummary}
                            style={{ backgroundColor: "#40426b" }}
                          >
                            {isGeneratingSummary
                              ? "Generating..."
                              : summaryGenerated
                              ? "Regenerate"
                              : "Generate Summary"}
                          </Button>
                        </div>
                      </div>
                      <Card>
                        <CardContent className="p-0">
                          {isGeneratingSummary ? (
                            <div className="flex flex-col items-center justify-center h-[400px] space-y-4">
                              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                              <p className="text-sm text-muted-foreground">
                                Generating summary...
                              </p>
                            </div>
                          ) : needsSummaryUpdate && !summaryGenerated ? (
                            <div className="flex flex-col items-center justify-center h-[400px] space-y-4 text-center">
                              <AlertTriangle className="h-12 w-12 text-amber-500" />
                              <div className="space-y-2 max-w-md">
                                <p className="text-sm font-medium">
                                  Your prompt text has changed
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  The summary needs to be regenerated to reflect
                                  your changes.
                                </p>
                                <Button
                                  size="sm"
                                  onClick={generateSummary}
                                  style={{ backgroundColor: "#40426b" }}
                                  className="mt-2"
                                >
                                  Generate New Summary
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <Textarea
                              ref={summaryTextareaRef}
                              value={summary}
                              onChange={(e) => setSummary(e.target.value)}
                              className="min-h-[400px] text-sm border-0 rounded-none bg-popover focus-visible:ring-0 focus-visible:ring-offset-0"
                              placeholder="Your AI-generated summary will appear here. You can edit it after generation."
                              disabled={!summaryGenerated}
                            />
                          )}
                        </CardContent>
                      </Card>
                      {summaryGenerated && !needsSummaryUpdate && (
                        <div className="text-sm text-muted-foreground">
                          <p>Edit the summary as needed before saving.</p>
                        </div>
                      )}
                    </div>
                  </TabsContent>
                </Tabs>
              ) : (
                <div className="space-y-2">
                  <label
                    htmlFor="prompt-text"
                    className="text-sm font-medium leading-none"
                  >
                    Prompt Text
                  </label>
                  {mode === "edit" ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">Insert Variable:</span>
                        <select
                          className="rounded-md border border-input bg-white px-3 py-1 text-sm"
                          onChange={(e) => {
                            if (e.target.value) {
                              insertVariable(e.target.value);
                              e.target.value = ""; // Reset select after insertion
                            }
                          }}
                          value=""
                        >
                          <option value="" disabled>
                            Select variable...
                          </option>
                          {prompt.required_variables.map((variable) => (
                            <option key={variable} value={variable}>
                              {variable}
                            </option>
                          ))}
                        </select>
                      </div>
                      <Card>
                        <CardContent className="p-0">
                          <Textarea
                            ref={textareaRef}
                            id="prompt-text"
                            value={promptText}
                            onChange={(e) => setPromptText(e.target.value)}
                            onSelect={handleTextareaSelect}
                            onClick={handleTextareaSelect}
                            className="min-h-[400px] font-mono text-sm border bg-white rounded-lg focus-visible:ring-0 focus-visible:ring-offset-0"
                            placeholder="Enter prompt text (use ${text} for required variables)"
                          />
                        </CardContent>
                      </Card>
                      <div>
                        <VariableList
                          text={promptText}
                          requiredVariables={prompt.required_variables}
                          isEditing={true}
                        />
                      </div>
                      {prompt.required_tags && prompt.required_tags.length > 0 && (
                        <div className="mt-4">
                          <TagList
                            text={promptText}
                            requiredTags={prompt.required_tags}
                            isEditing={true}
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <Card>
                      <CardContent className="p-4 min-h-[400px] overflow-y-auto">
                        <PromptText text={prompt.prompt_text} />
                      </CardContent>
                    </Card>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 border-t">
          <Button variant="outline" onClick={onClose}>
            {mode === "view" ? "Close" : "Cancel"}
          </Button>
          {mode === "edit" && (
            <Button
              style={{ backgroundColor: "#40426b" }}
              onClick={handleSave}
              disabled={
                isSaving ||
                (isStyleGuide && (!summaryGenerated || needsSummaryUpdate))
              }
            >
              {isSaving ? "Saving..." : "Save Changes"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
