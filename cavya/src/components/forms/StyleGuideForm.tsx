"use client";

import { useState, useEffect } from "react";
import { createAdminClient } from "@/utils/supabase/admin";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Download, ChevronLeft, ChevronRight, FileText } from "lucide-react";
import {
  extractTextFromFile,
  languageOptions,
  handleDownload,
  MAX_NUMBER_OF_REVISIONS,
  uploadFileToStorage,
  validatePDF,
  DefaultGeminiModel,
  sanitizeResponse,
} from "@/utils/constants";
import FullPageSpinner from "../shared/FullPageSpinner";
import { styleGuideService } from "@/app/services/styleguide.service";
import { fetchSSE, StreamMeta } from "@/lib/api";
import { useUser } from "@/contexts/UserContext";
import { useCredits } from "@/contexts/CreditsContext"; // Import the credits context
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Textarea } from "../ui/textarea";
import { MultiSelect } from "../shared/MultiSelect";
import DropDownSelect from "../shared/DocumentSelect";
import MultiFileUpload from "../shared/MultiFileUpload";
import { getActiveModel } from "@/utils/modelLoader";
import { sampleFiles, loadSampleFile } from "@/utils/sampleFiles";

const StyleGuideForm = () => {
  const [files, setFiles] = useState<File[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);
  const [sourceLanguage, setSourceLanguage] = useState<string>("");
  const [fileContents, setFileContents] = useState<string[]>([]);
  const [fileTypes, setFileTypes] = useState<string[]>([]);
  const [fileNames, setFileNames] = useState<string[]>([]);

  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [isRevision, setIsRevision] = useState(false);
  const [responseHistory, setResponseHistory] = useState<string[]>([]);
  const [currentVersionIndex, setCurrentVersionIndex] = useState(0);
  const { user } = useUser();
  // Use the credits context instead of local state
  const { credits, refetchCredits, isLoading: creditsLoading } = useCredits();
  const [changeRequest, setChangeRequest] = useState("");
  const [styleGuideId, setStyleGuideId] = useState<string>("");
  const [numberOfRevisions, setNumberOfRevisions] = useState<number>(0);
  const [threadId, setThreadId] = useState<string>("");
  const [model, setModel] = useState<{
    keyname: string;
    provider_id: number;
  } | null>(null);
  const [, setLastLoadedSampleIndex] = useState<number | null>(null);

  const revisionLimitText =
    "You have used all the change requests available in this session: Start a new session now!";
  // Current response is derived from history and current index
  const response = responseHistory[currentVersionIndex] || "";

  useEffect(() => {
    const fetchModel = async () => {
      const activeModel = await getActiveModel();
      setModel(activeModel);
    };
    fetchModel();
  }, []);

  // Check if user has enough credits (2 credits for style guide creation)
  const hasEnoughCredits = credits !== null && credits >= 2;

  // For revisions, user only needs to have completed initial creation (styleGuideId exists)
  // and not exceeded revision limit
  const hasEnoughCreditsForRevision =
    styleGuideId !== null && numberOfRevisions < MAX_NUMBER_OF_REVISIONS;

  const isGenerateDisabled = files.length === 0 || !languages || isLoading;
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      toast("Please upload at least one file");
      return;
    }

    if (!hasEnoughCredits) {
      toast.error(
        "You don't have enough credits to generate a style guide. Please purchase more credits.",
      );
      return;
    }

    try {
      setIsLoading(true);
      setIsRevision(false);
      setChangeRequest("");
      const contents: string[] = [];
      const fileUrls: string[] = [];
      const types: string[] = [];
      const names: string[] = [];
      // let useGptModel = false;
      const totalFileSize = files.reduce((sum, file) => sum + file.size, 0);
      const useGeminiModel = totalFileSize > 10 * 1024 * 1024; // 10MB in bytes

      for (const file of files) {
        if (file.type === "application/pdf") {
          const result = await validatePDF(file);
          if (!result) {
            toast.error("Invalid PDF file");
            return;
          }
        }
        const fileUrl = await uploadFileToStorage(
          await createAdminClient(),
          file,
          user!.id,
          "style-guides",
        );
        fileUrls.push(fileUrl);
        types.push(file.type);
        names.push(file.name);

        // For PDF files, we store the URL as "content"
        // For text files, we extract the actual text content
        const content =
          file.type === "application/pdf"
            ? fileUrl // PDF content is the uploaded URL
            : await extractTextFromFile(file);

        contents.push(content);
      }

      setFileContents(contents);
      setFileTypes(types);
      setFileNames(names);

      const modelParams = useGeminiModel
        ? { keyname: DefaultGeminiModel, provider_id: 3 }
        : model || { keyname: "", provider_id: 2 };

      const isMultipleFiles = files.length > 1;
      let response;
      if (isMultipleFiles) {
        // Use multiple files endpoint
        response = await styleGuideService.generateOrReviseMultipleFiles({
          file_content: contents,
          file_urls: fileUrls,
          target_languages: languages,
          user_id: user!.id,
          file_types: types,
          file_names: names,
          // previous_style_guide: "",
          source_language: sourceLanguage,
          MODEL: modelParams.keyname,
          provider_id: modelParams.provider_id,
          totalFileSize: totalFileSize,
        });
      } else if (modelParams.provider_id === 3) {
        // Gemini single file - use non-streaming endpoint
        response = await styleGuideService.generateOrRevise({
          content: contents[0],
          fileUrl: fileUrls[0],
          target_languages: languages,
          source_language: sourceLanguage,
          user_id: user!.id,
          file_name: names[0],
          file_type: types[0],
          MODEL: modelParams.keyname,
          provider_id: modelParams.provider_id,
          totalFileSize: totalFileSize,
        });
      } else {
        // Claude single file - use streaming to keep connection alive & prevent 504
        let fullText = "";
        const streamMeta: StreamMeta = {};
        try {
          const streamResult = await fetchSSE(
            "/api/style-guide",
            {
              content: contents[0],
              fileUrl: fileUrls[0],
              target_languages: languages,
              source_language: sourceLanguage,
              user_id: user!.id,
              file_name: names[0],
              file_type: types[0],
              MODEL: modelParams.keyname,
              provider_id: modelParams.provider_id,
              totalFileSize: totalFileSize,
            },
            (text) => {
              fullText += text;
            },
            streamMeta,
          );
          response = streamResult;
        } catch (streamError) {
          // If the stream was cut off (e.g., Vercel 300s timeout) but we
          // already received substantial text, show it as a partial result
          // rather than throwing everything away.
          // Credits were already deducted server-side after the first chunk.
          if (fullText.length > 200) {
            console.warn(
              "Stream interrupted but partial result available:",
              streamError,
            );
            toast(
              "Generation was interrupted, but a partial style guide was recovered. You may request changes to complete it.",
            );
            setResponseHistory([fullText]);
            setCurrentVersionIndex(0);
            if (streamMeta.styleGuideId) {
              setStyleGuideId(streamMeta.styleGuideId);
            }
            await refetchCredits();
            setIsLoading(false);
            return;
          }
          throw streamError;
        }
      }

      if (response.data[0].style_guide_id) {
        // Update credits using context since credits are now deducted in the API
        await refetchCredits();

        // Optional: inform user about credit usage
        if (response.remainingCredits !== undefined) {
          toast.success(
            `Generated style guide. ${response.remainingCredits} credits remaining.`,
          );
        } else {
          toast.success("Generated style guide successfully.");
        }
      }

      setResponseHistory([response.result]);
      setCurrentVersionIndex(0);
      setStyleGuideId(response.data[0].style_guide_id);
      setNumberOfRevisions(response.revision_count || 0);
      setThreadId(response.thread_id);
    } catch (error) {
      console.error("Error:", error);
      toast(
        error instanceof Error
          ? error.message
          : "Failed to generate style guide",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangeRequest = async () => {
    if (!changeRequest.trim()) {
      toast("Please describe what changes you need");
      return;
    }

    if (numberOfRevisions >= MAX_NUMBER_OF_REVISIONS) {
      toast(`Maximum of ${MAX_NUMBER_OF_REVISIONS} revisions reached`);
      return;
    }

    try {
      setIsLoading(true);
      setIsRevision(true);
      // let useGptModel = false;

      // Calculate total file size to determine model usage
      const totalFileSize = files.reduce((sum, file) => sum + file.size, 0);
      const useGeminiModel = totalFileSize > 10 * 1024 * 1024; // 10MB in bytes
      const modelParams = useGeminiModel
        ? { keyname: DefaultGeminiModel, provider_id: 3 }
        : model || { keyname: "", provider_id: 2 };

      const isMultipleFiles = files.length > 1;

      let result;
      if (isMultipleFiles) {
        // Use multiple files revision endpoint
        result = await styleGuideService.generateOrReviseMultipleFiles({
          file_content: fileContents,
          target_languages: languages,
          user_id: user!.id,
          file_types: fileTypes,
          file_names: fileNames,
          style_guide_id: styleGuideId,
          revision_prompt: changeRequest,
          previous_style_guide: responseHistory[currentVersionIndex],
          thread_id: threadId,
          source_language: sourceLanguage,
          file_urls: [],
          MODEL: modelParams.keyname,
          provider_id: modelParams.provider_id,
          totalFileSize: totalFileSize,
        });
      } else {
        // Use single file revision endpoint
        result = await styleGuideService.generateOrRevise({
          content: fileContents[0],
          fileUrl: "",
          target_languages: languages,
          user_id: user!.id,
          file_type: fileTypes[0],
          file_name: fileNames[0],
          style_guide_id: styleGuideId,
          revision_prompt: changeRequest,
          previous_style_guide: responseHistory[currentVersionIndex],
          thread_id: threadId,
          source_language: sourceLanguage,
          MODEL: modelParams.keyname,
          provider_id: modelParams.provider_id,
          totalFileSize: totalFileSize,
        });
      }

      setResponseHistory((prev) => [...prev, result.result]);
      setCurrentVersionIndex((prev) => prev + 1);
      setChangeRequest("");
      setNumberOfRevisions(result.revision_count);
    } catch (error) {
      console.error("Error:", error);
      toast(
        error instanceof Error ? error.message : "Failed to update style guide",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const goToPreviousVersion = () => {
    if (currentVersionIndex > 0) {
      setCurrentVersionIndex((prev) => prev - 1);
    }
  };

  const goToNextVersion = () => {
    if (currentVersionIndex < responseHistory.length - 1) {
      setCurrentVersionIndex((prev) => prev + 1);
    }
  };

  // Function to download the current version
  const downloadCurrentVersion = () => {
    handleDownload(response, "style_guide");
  };

  return (
    <div className="min-h-[84vh] flex flex-col">
      <div className="flex-1 space-y-8">
        {!creditsLoading && !hasEnoughCredits && (
          <div className="">
            <p className="text-red-700 text-center flex items-center justify-center">
              <span className="mr-2">⚠️</span>
              <strong>Insufficient Credits:</strong>{" "}
              <span className="ml-1">
                {credits !== null
                  ? `${credits} credits available`
                  : "Loading..."}
              </span>
            </p>
            <p className="text-sm text-amber-600 text-center mt-2">
              You don&apos;t have enough credits to generate a style guide.
              Please purchase more credits.
            </p>
          </div>
        )}

        <Card className="w-full max-w-4xl mx-auto">
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} className="space-y-6">
              <MultiFileUpload files={files} setFiles={setFiles} />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <DropDownSelect
                    label="Source Language"
                    placeholder="Select language"
                    options={languageOptions}
                    value={sourceLanguage}
                    onChange={setSourceLanguage}
                  />
                </div>

                <div className="space-y-2">
                  <MultiSelect
                    label="Target Languages"
                    placeholder="Select languages"
                    options={languageOptions}
                    defaultValue={languages}
                    onValueChange={setLanguages}
                    showSelectAll={false}
                    maxSelection={5}
                    className="h-fit"
                    key={`target-languages-${languages.join(",")}`}
                  />
                </div>
              </div>

              <Button
                type="submit"
                className="w-full transition-all"
                disabled={
                  isGenerateDisabled ||
                  MAX_NUMBER_OF_REVISIONS <= numberOfRevisions ||
                  styleGuideId !== "" || // Disable button if a style guide is already generated
                  !hasEnoughCredits
                }
              >
                {isLoading ? "Generating..." : "Generate Style Guide"}
              </Button>
              {isLoading && (
                <span>
                  <p className="text-md text-muted-foreground text-center mt-2">
                    This can take a few minutes depending on the size of your
                    files and the number of languages selected.
                  </p>
                </span>
              )}
            </form>

            {/* Sample File Options */}
            {!creditsLoading && credits !== null && credits > 7 && (
              <div className="pt-4 border-t border-gray-100">
                <div className="text-center space-y-3">
                  <p className="text-sm text-gray-600 mb-3">
                    Don&apos;t have a file ready? Try one of our sample files
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {sampleFiles.map((sampleFile, index) => (
                      <Button
                        key={sampleFile.name}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-sm"
                        onClick={async () => {
                          try {
                            setIsLoading(true);
                            const file = await loadSampleFile(sampleFile);
                            setFiles([file]);
                            setSourceLanguage(sampleFile.sourceLanguage);
                            setLanguages(sampleFile.targetLanguages);
                            setLastLoadedSampleIndex(index);
                            toast.success(
                              `Loaded sample file: ${sampleFile.name}`,
                            );
                          } catch (error) {
                            console.error("Error loading sample file:", error);
                            toast.error("Failed to load sample file");
                          } finally {
                            setIsLoading(false);
                          }
                        }}
                        disabled={isLoading || styleGuideId !== ""}
                      >
                        <FileText className="w-4 h-4 mr-2" />
                        {sampleFile.name}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        {isLoading && (
          <FullPageSpinner
            message="Generating style guide..."
            isRevision={isRevision}
          />
        )}
        {responseHistory.length > 0 && !isLoading && (
          <div className="w-full max-w-4xl mx-auto">
            <>
              <div className="flex justify-between items-center mb-3">
                <h2 className="font-bold text-lg">
                  Your style guide is ready!
                </h2>
                <Button
                  className="transition-all hover:brightness-125"
                  size="sm"
                  onClick={downloadCurrentVersion}
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download .docx
                </Button>
              </div>

              {/* Version navigation bar */}
              {responseHistory.length > 1 && (
                <div className="bg-gray-100 rounded-t-lg p-2 flex items-center justify-center border border-gray-300 border-b-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={goToPreviousVersion}
                    disabled={currentVersionIndex === 0}
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </Button>

                  <span className="mx-4 text-sm font-medium">
                    Version {currentVersionIndex + 1} of{" "}
                    {responseHistory.length}
                  </span>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={goToNextVersion}
                    disabled={
                      currentVersionIndex === responseHistory.length - 1
                    }
                  >
                    <ChevronRight className="w-5 h-5" />
                  </Button>
                </div>
              )}

              <div
                className={`mb-4 max-h-[500px] overflow-y-auto p-4 border border-gray-300 rounded-lg ${
                  responseHistory.length > 1 ? "rounded-t-none" : ""
                } bg-white`}
              >
                <div className="markdown-body prose prose-sm leading-relaxed break-words">
                  <Markdown remarkPlugins={[remarkGfm]}>
                    {sanitizeResponse(response)}
                  </Markdown>
                </div>
              </div>

              {/* Only show revision input when viewing the latest version */}
              {currentVersionIndex === responseHistory.length - 1 &&
              numberOfRevisions < MAX_NUMBER_OF_REVISIONS ? (
                <div className="mt-6 space-y-3">
                  <div>
                    <h3 className="font-semibold">
                      Need to change something? You will be able to request 2
                      changes to the style guide.
                    </h3>
                  </div>
                  <div className="relative">
                    <Textarea
                      value={changeRequest}
                      onChange={(e) => setChangeRequest(e.target.value)}
                      placeholder={`Describe what changes you need to the document.
Give a detailed command, including as much information as possible.

e.g. Make the following changes:
  1. Under 'Abbreviations and acronyms', add more examples from the document with their translations.
  2. Remove section 9 about Capitalisation`}
                      className="pr-12 min-h-[120px] resize-none"
                      disabled={isLoading}
                    />
                  </div>
                </div>
              ) : (
                <>
                  {/* Show message when viewing an old version */}
                  {currentVersionIndex !== responseHistory.length - 1 && (
                    <div className="mt-2 text-sm text-gray-500 text-center italic">
                      You are viewing a previous version. Navigate to the latest
                      version to make changes.
                    </div>
                  )}
                </>
              )}
            </>

            {responseHistory.length > 0 && (
              <div className="mt-4">
                {MAX_NUMBER_OF_REVISIONS <= numberOfRevisions && (
                  <p className="text-center text-gray-500 mt-2">
                    {revisionLimitText}
                  </p>
                )}
                <div className="w-full mt-2 flex gap-2">
                  <Button
                    className="w-full flex-1 h-12"
                    disabled={
                      isLoading ||
                      !changeRequest.trim() ||
                      !hasEnoughCreditsForRevision
                    }
                    onClick={handleChangeRequest}
                  >
                    Request Change
                  </Button>
                  <Button
                    className="w-full flex-1 h-12"
                    disabled={isLoading}
                    onClick={() => router.push(`/feedback/1/${styleGuideId}`)}
                  >
                    End Session
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default StyleGuideForm;
