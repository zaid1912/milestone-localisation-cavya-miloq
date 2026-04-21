"use client";

import { useEffect, useRef, useState } from "react";
import { useBeforeUnloadWarning } from "@/hooks/useBeforeUnloadWarning";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import DropDownSelect from "../shared/DocumentSelect";
import {
  extractTextFromFile,
  languageOptions,
  handleDownloadCSV,
  MAX_NUMBER_OF_REVISIONS,
  uploadFileToStorage,
  validatePDF,
  sanitizeResponse,
  DefaultGeminiModel,
} from "@/utils/constants";
import { Download, ChevronLeft, ChevronRight, FileText } from "lucide-react";
import FullPageSpinner from "../shared/FullPageSpinner";
import {
  glossaryDocumentOptionsService,
  glossaryService,
} from "@/app/services/glossary.service";
import { useUser } from "@/contexts/UserContext";
import { useCredits } from "@/contexts/CreditsContext"; // Import the credits context
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Textarea } from "../ui/textarea";
import { createAdminClient } from "@/utils/supabase/admin";
import { MultiSelect } from "../shared/MultiSelect";
import MultiFileUpload from "../shared/MultiFileUpload";
import { getActiveModel } from "@/utils/modelLoader";
import { sampleFiles, loadSampleFile } from "@/utils/sampleFiles";

const GlossaryForm = () => {
  const [files, setFiles] = useState<File[]>([]);
  const router = useRouter();
  // Use array for languages
  const [languages, setLanguages] = useState<string[]>([]);
  console.log("languages:", languages);
  const [sourceLanguage, setSourceLanguage] = useState<string>("");
  const [documentType, setDocumentType] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isRevision, setIsRevision] = useState(false);
  const [documentOptions, setDocumentOptions] = useState<
    { label: string; value: string }[]
  >([]);
  const [responseHistory, setResponseHistory] = useState<string[]>([]);
  const [currentVersionIndex, setCurrentVersionIndex] = useState(0);
  const [changeRequest, setChangeRequest] = useState("");
  const { user } = useUser();
  // Use the credits context instead of local state
  const { credits, refetchCredits, isLoading: creditsLoading } = useCredits();
  const [fileContents, setFileContents] = useState<string[]>([]);
  const [fileTypes, setFileTypes] = useState<string[]>([]);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [model, setModel] = useState<{
    keyname: string;
    provider_id: number;
  } | null>(null);
  const [glossaryId, setGlossaryId] = useState<string>("");
  const [numberOfRevisions, setNumberOfRevisions] = useState<number>(0);
  const [threadId, setThreadId] = useState<string>("");
  const [, setLastLoadedSampleIndex] = useState<
    number | null
  >(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  useBeforeUnloadWarning(isLoading);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const revisionLimitText =
    "You have used all the change requests available in this session: Start a new session now!";
  // Current response is derived from history and current index
  const response = responseHistory[currentVersionIndex] || "";
  // Update disabled condition to check languages array length and files array
  const isGenerateDisabled =
    files.length === 0 || languages.length === 0 || !documentType || isLoading;

  // Check if user has enough credits (1 credit for glossary creation)
  const hasEnoughCredits = credits !== null && credits >= 1;
  // For revisions, user only needs to have completed initial creation (glossaryId exists)
  // and not exceeded revision limit
  const hasEnoughCreditsForRevision =
    glossaryId !== null && numberOfRevisions < MAX_NUMBER_OF_REVISIONS;

  useEffect(() => {
    const fetchModel = async () => {
      const activeModel = await getActiveModel();
      setModel(activeModel);
    };
    fetchModel();
  }, []);

  useEffect(() => {
    const fetchDocumentOptions = async () => {
      try {
        const response =
          await glossaryDocumentOptionsService.getDocumentOptions();
        const formatted: { label: string; value: string }[] = response.map(
          (doc: {
            glossary_document_id: string;
            display_label: string;
            value: string;
          }) => ({
            label: doc.display_label,
            value: doc.value,
          })
        );
        setDocumentOptions(formatted);
        console.log("Loaded document options:", formatted);
      } catch (error) {
        console.error("Failed to fetch document options:", error);
      }
    };

    fetchDocumentOptions();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      toast("Please upload at least one file");
      return;
    }

    if (!hasEnoughCredits) {
      toast.error(
        "You don't have enough credits to generate a glossary. Please purchase more credits."
      );
      return;
    }

    try {
      setIsLoading(true);
      setIsRevision(false);
      setChangeRequest("");

      abortControllerRef.current = new AbortController();
      const { signal } = abortControllerRef.current;

      const client = createAdminClient();

      const contents: string[] = [];
      const fileUrls: string[] = [];
      const types: string[] = [];
      const names: string[] = [];

      // Calculate total file size first
      const totalFileSize = files.reduce((sum, file) => sum + file.size, 0);
      const useGeminiModel = totalFileSize > 10 * 1024 * 1024; // 10MB in bytes
      const totalFilesCount = files.length;

      // Process each file
      for (const file of files) {
        if (file.type === "application/pdf") {
          const result = await validatePDF(file);
          if (!result) {
            toast.error("Invalid PDF file");
            return;
          }
        }

        const fileUrl = await uploadFileToStorage(
          client,
          file,
          user!.id,
          "glossary"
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
      contents.push(
        ` there are a total of ${totalFilesCount}. Make sure you generate glossaries from all of these files and write this exact count at the end of your response that you have extracted terms from these many files`
      );

      setFileContents(contents);
      setFileTypes(types);
      setFileNames(names);

      const modelParams = useGeminiModel
        ? { keyname: DefaultGeminiModel, provider_id: 3 }
        : model || { keyname: "", provider_id: 2 };

      // Use multiple files endpoint if there are multiple files
      const isMultipleFiles = files.length > 1;
      console.log("model", model);

      let response;
      if (isMultipleFiles) {
        response = await glossaryService.generateOrReviseMultipleFiles(
          {
            file_content: contents,
            documentType,
            target_languages: languages,
            source_language: sourceLanguage,
            user_id: user!.id,
            file_types: types,
            file_names: names,
            // previous_glossary: "",
            file_urls: fileUrls,
            MODEL: modelParams.keyname,
            provider_id: modelParams.provider_id,
            totalFileSize: totalFileSize,
          },
          { signal },
        );
      } else {
        response = await glossaryService.generateOrRevise(
          {
            content: contents[0],
            fileUrl: fileUrls[0],
            documentType,
            target_languages: languages,
            user_id: user!.id,
            file_name: names[0],
            file_type: types[0],
            // previous_glossary: "",
            source_language: sourceLanguage,
            MODEL: modelParams.keyname,
            provider_id: modelParams.provider_id,
            totalFileSize: totalFileSize,
          },
          { signal },
        );
      }
      if (response.data[0].id) {
        // Update credits using context since credits are now deducted in the API
        await refetchCredits();

        // Optional: inform user about credit usage
        if (response.remainingCredits !== undefined) {
          toast.success(
            `Generated glossary. ${response.remainingCredits} credits remaining.`
          );
        } else {
          toast.success("Generated glossary successfully.");
        }
      }
      setResponseHistory([response.result]);
      setCurrentVersionIndex(0);
      setGlossaryId(response.data[0].id);
      setNumberOfRevisions(response.revision_count || 0);
      setThreadId(response.thread_id);
    } catch (error) {
      if ((error as Error | undefined)?.name === "AbortError") return;
      console.error("Error:", error);
      toast(
        error instanceof Error ? error.message : "Failed to generate glossary"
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

      abortControllerRef.current = new AbortController();
      const { signal } = abortControllerRef.current;

      // Calculate total file size to determine model usage
      const totalFileSize = files.reduce((sum, file) => sum + file.size, 0);
      const useGeminiModel = totalFileSize > 10 * 1024 * 1024; // 10MB in bytes

      const modelParams = useGeminiModel
        ? { keyname: DefaultGeminiModel, provider_id: 3 }
        : model || { keyname: "", provider_id: 2 };

      const isMultipleFiles = files.length > 1;
      let result;

      if (isMultipleFiles) {
        result = await glossaryService.generateOrReviseMultipleFiles(
          {
            file_content: fileContents,
            documentType,
            target_languages: languages,
            user_id: user!.id,
            file_types: fileTypes,
            file_names: fileNames,
            glossary_id: glossaryId,
            revision_prompt: changeRequest,
            previous_glossary: responseHistory[currentVersionIndex],
            thread_id: threadId,
            source_language: sourceLanguage,
            file_urls: [],
            MODEL: modelParams.keyname,
            provider_id: modelParams.provider_id,
            totalFileSize: totalFileSize,
          },
          { signal },
        );
      } else {
        result = await glossaryService.generateOrRevise(
          {
            content: fileContents[0],
            fileUrl: "",
            documentType,
            target_languages: languages,
            user_id: user!.id,
            file_type: fileTypes[0],
            file_name: fileNames[0],
            glossary_id: glossaryId,
            revision_prompt: changeRequest,
            previous_glossary: responseHistory[currentVersionIndex],
            thread_id: threadId,
            source_language: sourceLanguage,
            MODEL: modelParams.keyname,
            provider_id: modelParams.provider_id,
            totalFileSize: totalFileSize,
          },
          { signal },
        );
      }
      setResponseHistory((prev) => [...prev, result.result]);
      setCurrentVersionIndex((prev) => prev + 1);
      setChangeRequest("");
      setNumberOfRevisions(result.revision_count);
      if (result.thread_id && result.thread_id !== threadId) {
        setThreadId(result.thread_id);
      }
    } catch (error) {
      if ((error as Error | undefined)?.name === "AbortError") return;
      console.error("Error:", error);
      toast(
        error instanceof Error ? error.message : "Failed to update glossary"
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
    handleDownloadCSV(response);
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
                <DropDownSelect
                  label="Source Language"
                  placeholder="Select language"
                  options={languageOptions}
                  value={sourceLanguage}
                  onChange={setSourceLanguage}
                />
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
                <DropDownSelect
                  label="Document Type"
                  placeholder="Select document type"
                  options={documentOptions}
                  value={documentType}
                  onChange={setDocumentType}
                />
              </div>

              <Button
                type="submit"
                className="w-full transition-all hover:brightness-125"
                disabled={
                  isGenerateDisabled ||
                  glossaryId !== "" ||
                  MAX_NUMBER_OF_REVISIONS <= numberOfRevisions ||
                  !hasEnoughCredits
                }
              >
                {isLoading ? "Generating..." : "Generate Glossary"}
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

                            // Set document type if it exists - need to find the exact value from documentOptions
                            if (
                              sampleFile.documentType &&
                              documentOptions.length > 0
                            ) {
                              const matchingDocType = documentOptions.find(
                                (option) =>
                                  option.value.toLowerCase() ===
                                    sampleFile.documentType?.toLowerCase() ||
                                  option.label.toLowerCase() ===
                                    sampleFile.documentType?.toLowerCase()
                              );
                              if (matchingDocType) {
                                setDocumentType(matchingDocType.value);
                              }
                            }

                            setLastLoadedSampleIndex(index);
                            toast.success(
                              `Loaded sample file: ${sampleFile.name}`
                            );
                          } catch (error) {
                            console.error("Error loading sample file:", error);
                            toast.error("Failed to load sample file");
                          } finally {
                            setIsLoading(false);
                          }
                        }}
                        disabled={isLoading || glossaryId !== ""}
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
            message="Generating glossary..."
            isRevision={isRevision}
          />
        )}

        {responseHistory.length > 0 && !isLoading && (
          <div className="w-full max-w-4xl mx-auto">
            <>
              <div className="flex justify-between items-center mb-3">
                <h2 className="font-bold text-lg">Your Glossary is ready!</h2>
                <Button
                  className="transition-all hover:brightness-125"
                  size="sm"
                  onClick={downloadCurrentVersion}
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download .csv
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
                      changes to the glossary.
                    </h3>
                  </div>
                  <div className="relative">
                    <Textarea
                      value={changeRequest}
                      onChange={(e) => setChangeRequest(e.target.value)}
                      placeholder={`Describe what changes you need to the document.
Give a detailed command, including as much information as possible.

e.g. Make the following changes:
  1. Remove all the technical terms.
  2. Add all the acronyms from the document - some are missing.`}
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
                    onClick={() => router.push(`/feedback/2/${glossaryId}`)}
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

export default GlossaryForm;
