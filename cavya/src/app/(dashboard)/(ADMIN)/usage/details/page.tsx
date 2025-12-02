"use client";
import { notFound } from "next/navigation";
import { formatDate } from "@/utils/constants";
import { ArrowLeft, Loader2 } from "lucide-react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getGenerationCost } from "@/../src/utils/constants";
import { getStyleGuideById } from "@/lib/actions/style-guide-actions";
import { getGlossaryById } from "@/lib/actions/glossary-actions";
import { getAnalyserById } from "@/lib/actions/analyser-actions";
import { Fragment, useEffect, useState } from "react";
import { GlossaryRevision, StyleGuideRevision } from "@/types/revision.types";
import FileItem from "@/components/shared/FileItem";
// import { GenerationDetails } from "@/components/usage/GenerationDetails";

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
  revision_count: number;
  input_tokens: number;
  output_tokens: number;
  document_type: string;
  revisions: Revision[];
  feedback?: Feedback;
  email: string;
  hasMultipleFiles: boolean;
  ai_provider: string;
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
  created_at: string;
  hasMultipleFiles: boolean;
  revision_count: number;
  input_tokens: number;
  output_tokens: number;
  revisions: Revision[];
  feedback?: Feedback;
  email: string;
  ai_provider: string;
}

interface Analyser {
  analyser_id: string;
  fileUrl: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  files: any[];
  file_name: string;
  user_id: string;
  generated_text: string;
  created_at: string;
  hasMultipleFiles: boolean;
  file_count: number;
  revision_count: number;
  input_tokens: number;
  output_tokens: number;
  revisions: Revision[];
  feedback?: Feedback;
  email: string;
  ai_provider: string;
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

  useEffect(() => {
    async function fetchItem() {
      try {
        const type = searchParams.get("type");
        const id = searchParams.get("id");

        if (type === "1") {
          const styleGuideData = await getStyleGuideById(id!);
          setItem(styleGuideData);
          setRevisions(styleGuideData.revisions);
          setItemType("Style Guide");
        } else if (type === "2") {
          const glossaryData = await getGlossaryById(id!);
          setItem(glossaryData);
          setRevisions(glossaryData.revisions);
          setItemType("Glossary");

          // Similar setup for multiple files if needed
        } else if (type === "3") {
          const analyserData = await getAnalyserById(id!);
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
          <Link href="/usage" className="flex items-center gap-2">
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
          <CardDescription>
            {itemType} ID:{" "}
            <span className="font-mono text-xs bg-muted px-1 py-0.5 rounded">
              {itemType === "Style Guide"
                ? (item as StyleGuide).style_guide_id
                : itemType === "Analyser"
                ? (item as Analyser).analyser_id
                : (item as Glossary).id}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-1">
                  User
                </h3>
                <p className="truncate">{item.email}</p>
              </div>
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
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-1">
                  AI Provider
                </h3>
                <p>{item.ai_provider}</p>
              </div>
            </div>
          </div>
          <Table className="mt-8">
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Input Tokens</TableHead>
                <TableHead>Output Tokens</TableHead>
                <TableHead>Cost</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow className="group">
                <TableCell>Initial Generation</TableCell>
                <TableCell>
                  {" "}
                  {item.input_tokens?.toLocaleString() || "0"}
                </TableCell>
                <TableCell>
                  {" "}
                  {item.output_tokens?.toLocaleString() || "0"}
                </TableCell>
                <TableCell>
                  $
                  {getGenerationCost(
                    item.input_tokens || 0,
                    item.output_tokens || 0
                  ) || "0"}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {revisions.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Revision History</CardTitle>
            <CardDescription>
              Token usage for each revision of this {itemType?.toLowerCase()}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Revision</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Input Tokens</TableHead>
                  <TableHead>Output Tokens</TableHead>
                  <TableHead>Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...revisions].reverse().map((revision, index: number) => (
                  <Fragment key={revision.id}>
                    <TableRow className="group">
                      <TableCell>{index + 1}</TableCell>
                      <TableCell>{formatDate(revision.created_at)}</TableCell>
                      <TableCell>
                        {revision?.input_tokens?.toLocaleString()}
                      </TableCell>
                      <TableCell>
                        {revision?.output_tokens?.toLocaleString()}
                      </TableCell>
                      <TableCell>
                        $
                        {getGenerationCost(
                          revision.input_tokens,
                          revision.output_tokens
                        ) || "0"}
                      </TableCell>
                    </TableRow>
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {item.feedback && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Feedback</CardTitle>
            <CardDescription>User feedback for this {itemType}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-1">
                  Rating
                </h3>
                <p>{item.feedback.rating} / 5</p>
              </div>
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-1">
                  Feedback
                </h3>
                <p>{item.feedback.feedback || "No additional comments"}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
