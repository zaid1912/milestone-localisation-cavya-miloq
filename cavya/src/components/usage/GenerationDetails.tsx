import {handleDownload, handleDownloadCSV, sanitizeResponse} from "@/utils/constants";
import { Card, CardContent } from "../ui/card";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "../ui/button";
import { Download } from "lucide-react";

interface PromptDetail {
  label: string;
  value: string | null;
}

interface GenerationDetailsProps {
  promptTitle: string;
  promptDetails: PromptDetail[];
  generatedText: string;
  type: number;
}

export function GenerationDetails({
  promptTitle,
  promptDetails,
  generatedText,
  type,
}: GenerationDetailsProps) {
  const downloadCSV = () => {
    handleDownloadCSV(generatedText);
  };
  const downloadDoc = () => {
    const filename = type === 3 ? "document_analysis" : "style_guide";
    handleDownload(generatedText, filename);
  };

  return (
    <div className="flex flex-col md:flex-row gap-4">
      <Card className="w-full md:w-[300px]">
        <CardContent className="p-4">
          <h3 className="text-sm font-medium mb-2">Generation Prompt</h3>
          <div className="text-sm text-muted-foreground">
            <div className="font-bold mb-2">{promptTitle}</div>
            {promptDetails.map((detail, index) => (
              <div key={index} className="mb-1">
                <span className="font-semibold">{detail.label}:</span>{" "}
                <span>{detail.value}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card className="flex-1">
        <CardContent className="p-4">
          <div className="flex flex-1 justify-between mr-3 my-3 align-middle items-center">
            <h3 className="text-sm font-medium">Generated Text</h3>
            {type === 2 && (
              <Button
                className="transition-all hover:brightness-125"
                size="sm"
                onClick={downloadCSV}
              >
                <Download className="w-4 h-4 mr-2" />
                Download .csv
              </Button>
            )}
            {type === 1 && (
              <Button
                className="transition-all hover:brightness-125"
                size="sm"
                onClick={downloadDoc}
              >
                <Download className="w-4 h-4 mr-2" />
                Download .docx
              </Button>
            )}
            {type === 3 && (
              <Button
                className="transition-all hover:brightness-125"
                size="sm"
                onClick={downloadDoc}
              >
                <Download className="w-4 h-4 mr-2" />
                Download .docx
              </Button>
            )}
          </div>
          <div className="markdown-body prose prose-sm leading-relaxed break-words text-sm text-muted-foreground overflow-auto max-h-[300px] prose-sm dark:prose-invert">
            <Markdown remarkPlugins={[remarkGfm]}>{sanitizeResponse(generatedText)}</Markdown>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
