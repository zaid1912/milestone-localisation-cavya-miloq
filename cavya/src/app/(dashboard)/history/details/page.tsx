"use client";
import { notFound } from "next/navigation";
import { formatDate } from "@/utils/constants";
import { ArrowLeft, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { getStyleGuideById } from "@/lib/actions/style-guide-actions";
import { getGlossaryById } from "@/lib/actions/glossary-actions";
import { getAnalyserById } from "@/lib/actions/analyser-actions";
import { useEffect, useState } from "react";
import { RevisionDetails } from "@/components/usage/RevisionDetails";
import { GlossaryRevision, StyleGuideRevision } from "@/types/revision.types";
import FileItem from "@/components/shared/FileItem";
import { GenerationDetails } from "@/components/usage/GenerationDetails";
import { safeDecryptGlossary } from "@/utils/encryption";

interface Feedback {
  rating: number;
  feedback?: string;
}

interface Revision {
  created_at: string;
  input_tokens?: number;
  output_tokens?: number;
}

interface StyleGuide {
  style_guide_id: string;
  fileUrl: string;
  id?: string;
  file_name: string;
  user_id: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  files: any[];
  target_audience: string;
  client: string;
  source_language: string;
  target_languages: string[];
  generated_text: string;
  created_at: string;
  decryptedData?: string;
  revision_count: number;
  input_tokens: number;
  output_tokens: number;
  document_type: string;
  revisions: Revision[];
  feedback?: Feedback;
  email: string;
  is_multiple_files: boolean;
}

interface Glossary {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  files: any;
  id?: string;
  fileUrl: string;
  source_language: string;
  target_languages: string[];
  document_type: string;
  file_name: string;
  user_id: string;
  generated_glossary: string;
  generated_text: string;
  decryptedData?: string;
  created_at: string;
  // hasMultipleFiles: boolean;
  is_multiple_files: boolean;
  revision_count: number;
  input_tokens: number;
  output_tokens: number;
  revisions: Revision[];
  feedback?: Feedback;
  email: string;
}

interface Analyser {
  analyser_id: string;
  fileUrl: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  files: any[];
  file_name: string;
  user_id: string;
  generated_text: string;
  decryptedData?: string;
  created_at: string;
  is_multiple_files: boolean;
  file_count: number;
  revision_count: number;
  input_tokens: number;
  output_tokens: number;
  revisions: Revision[];
  feedback?: Feedback;
  email: string;
}

type ItemType = "Style Guide" | "Glossary" | "Analyser";
type Item = StyleGuide | Glossary | Analyser;

export default function UserItemPage() {
  const searchParams = useSearchParams();
  const [item, setItem] = useState<Item | null>(null);
  const [itemType, setItemType] = useState<ItemType | null>(null);
  const [revisions, setRevisions] = useState<
    (StyleGuideRevision | GlossaryRevision)[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [openRows, setOpenRows] = useState<Record<number, boolean>>({});

  const [showGenerationDetails, setShowGenerationDetails] = useState(false);

  const getStyleGuidePromptDetails = (
    styleGuide: StyleGuide
  ): { title: string; details: { label: string; value: string | null }[] } => {
    const details = [
      { label: "File", value: styleGuide.file_name },
      { label: "Source Language", value: styleGuide.source_language },
      {
        label: "Target Languages",
        value: styleGuide.target_languages?.length
          ? styleGuide.target_languages.join(", ")
          : null,
      },
      { label: "Document Type", value: styleGuide.document_type },
      { label: "Client", value: styleGuide.client },
      { label: "Target Audience", value: styleGuide.target_audience },
      {
        label: "Multiple Files",
        value: styleGuide.is_multiple_files
          ? `Yes`
          : "No",
      },
    ].filter((detail) => detail.value);

    return {
      title: "Style Guide Generation Parameters",
      details,
    };
  };

  const getGlossaryPromptDetails = (
    glossary: Glossary
  ): { title: string; details: { label: string; value: string | null }[] } => {
    const details = [
      { label: "File", value: glossary.file_name },
      { label: "Source Language", value: glossary.source_language },
      {
        label: "Target Languages",
        value: glossary.target_languages?.length
          ? glossary.target_languages.join(", ")
          : null,
      },
      { label: "Document Type", value: glossary.document_type },
      {
        label: "Multiple Files",
        value: glossary.is_multiple_files
          ? `Yes`
          : "No",
      },
    ].filter((detail) => detail.value);

    return {
      title: "Glossary Generation Parameters",
      details,
    };
  };

  const getAnalyserPromptDetails = (
    analyser: Analyser
  ): { title: string; details: { label: string; value: string | null }[] } => {
    const details = [
      { label: "File", value: analyser.file_name },
      {
        label: "Multiple Files",
        value: analyser.is_multiple_files
          ? `Yes (${analyser.file_count} files)`
          : "No",
      },
    ].filter((detail) => detail.value);

    return {
      title: "Document Analysis Parameters",
      details,
    };
  };
  
  const toggleRow = (id: number) => {
    setOpenRows((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Helper function to get the display text for glossary
  const getGlossaryDisplayText = (glossary: Glossary): string => {
    // Return decrypted data if available, otherwise fall back
    return glossary.decryptedData || glossary.generated_glossary || glossary.generated_text || '';
  };
  const getStyleguideDisplayText = (styleguide: StyleGuide): string => {
    // Return decrypted data if available, otherwise fall back
    return styleguide.decryptedData || styleguide.generated_text || styleguide.generated_text || '';
  };

  const getAnalyserDisplayText = (analyser: Analyser): string => {
    // Return decrypted data if available, otherwise fall back
    return analyser.decryptedData || analyser.generated_text || '';
  };

  useEffect(() => {
    async function fetchItem() {
      try {
        const type = searchParams.get("type");
        const id = searchParams.get("id");

        if (type === "1") {
          const styleGuideData = await getStyleGuideById(id!);
          // Decrypt the style guide
          try {
            const decryptedText = safeDecryptGlossary(styleGuideData.generated_text, styleGuideData.user_id);
            styleGuideData.decryptedData = decryptedText;
          }
          catch (error) {
            console.error('Failed to decrypt style guide:', error);
            styleGuideData.decryptedData = styleGuideData.generated_text; // Fallback
          }
          setItem(styleGuideData);
          setRevisions(styleGuideData.revisions);
          setItemType("Style Guide");
        } else if (type === "2") {
          const glossaryData = await getGlossaryById(id!);
          // console.log("Glossary Data:", glossaryData);
          // Decrypt the glossary
          try {
            const decryptedText = safeDecryptGlossary(glossaryData.generated_glossary, glossaryData.user_id);
            glossaryData.decryptedData = decryptedText;
          } catch (error) {
            console.error('Failed to decrypt glossary:', error);
            glossaryData.decryptedData = glossaryData.generated_glossary; // Fallback
          }
          
          setItem(glossaryData);
          setRevisions(glossaryData.revisions);
          setItemType("Glossary");
        } else if (type === "3") {
          const analyserData = await getAnalyserById(id!);
          // Decrypt the analyser text
          try {
            const decryptedText = safeDecryptGlossary(analyserData.generated_text, analyserData.user_id);
            analyserData.decryptedData = decryptedText;
          } catch (error) {
            console.error('Failed to decrypt analyser:', error);
            analyserData.decryptedData = analyserData.generated_text; // Fallback
          }
          
          setItem(analyserData);
          setRevisions(analyserData.revisions);
          setItemType("Analyser");
        } else {
          notFound();
        }
      } catch (error) {
        console.error("Error fetching item:", error);
        notFound();
      } finally {
        setIsLoading(false);
      }
    }

    fetchItem();
  }, [searchParams]);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-96">
        <Loader2 className="animate-spin h-8 w-8 text-primary" />
      </div>
    );
  }

  if (!item) {
    return notFound();
  }

  return (
    <main className="container mx-auto">
      <div className="mb-6">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/history" className="flex items-center gap-2">
            <ArrowLeft className="h-4 w-4" />
            <span className="text-base">Back</span>
          </Link>
        </Button>
      </div>

      <h1 className="text-2xl font-bold mb-6">{itemType} Details</h1>

      <Card className="mb-6">
        <CardHeader className="pb-2">
          <CardTitle className="text-xl">
            <FileItem fileName={item.file_name} length={70} />
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-1">
                  Created At
                </h3>
                <p>{formatDate(item.created_at)}</p>
              </div>
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-1">
                  Revision Count
                </h3>
                <p className="flex items-center gap-2">
                  <span>{item.revision_count} / 2</span>
                  {item.revision_count >= 2 && (
                    <span className="text-xs px-2 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200 rounded-full">
                      Max reached
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>
          <div className="mt-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-medium">Initial Generation</h3>
              <Button
                variant="ghost"
                size="sm"
                className="flex items-center gap-1"
                onClick={() => setShowGenerationDetails(!showGenerationDetails)}
              >
                {showGenerationDetails ? "Hide details" : "Show details"}
                {showGenerationDetails ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </div>

            {showGenerationDetails && (
              <div className="bg-muted/50 p-4 rounded-md mt-2">
                {itemType === "Glossary" ? (
                  <GenerationDetails
                    promptTitle={
                      getGlossaryPromptDetails(item as Glossary).title
                    }
                    promptDetails={
                      getGlossaryPromptDetails(item as Glossary).details
                    }
                    generatedText={getGlossaryDisplayText(item as Glossary)}
                    type={2}
                  />
                ) : itemType === "Analyser" ? (
                  <GenerationDetails
                    promptTitle={
                      getAnalyserPromptDetails(item as Analyser).title
                    }
                    promptDetails={
                      getAnalyserPromptDetails(item as Analyser).details
                    }
                    generatedText={getAnalyserDisplayText(item as Analyser)}
                    type={3}
                  />
                ) : (
                  <GenerationDetails
                    promptTitle={
                      getStyleGuidePromptDetails(item as StyleGuide).title
                    }
                    promptDetails={
                      getStyleGuidePromptDetails(item as StyleGuide).details
                    }
                    generatedText={getStyleguideDisplayText(item as StyleGuide)}
                    type={1}
                  />
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
      {revisions.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Revision History</CardTitle>
            <CardDescription>
              History of revisions for this {itemType?.toLowerCase()}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[...revisions].reverse().map((revision, index: number) => (
                <div key={revision.id} className="border rounded-md">
                  <div className="flex items-center justify-between p-4">
                    <div className="flex flex-col">
                      <div className="font-medium">Revision {index + 1}</div>
                      <div className="text-sm text-muted-foreground">
                        {formatDate(revision.created_at)}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="flex items-center gap-1"
                      onClick={() => toggleRow(index)}
                    >
                      {openRows[index] ? "Hide details" : "Show details"}
                      {openRows[index] ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                  {openRows[index] && (
                    <div className="bg-muted/50 p-4 border-t">
                      <RevisionDetails
                        prompt={revision.revision_prompt}
                        generatedText={revision.revision_generated_text}
                        type={itemType === "Glossary" ? 2 : itemType === "Analyser" ? 3 : 1}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </main>
  );
}