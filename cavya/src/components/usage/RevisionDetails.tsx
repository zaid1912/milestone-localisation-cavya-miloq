'use client';

import { useEffect, useState } from 'react';
import {handleDownload, handleDownloadCSV, sanitizeResponse} from "@/utils/constants";
import { Card, CardContent } from "../ui/card";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "../ui/button";
import { Download } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { decryptGlossaryOrStyleguide } from "@/utils/encryption"; // ✅ make sure this path is correct

interface RevisionDetailsProps {
  prompt: string;
  generatedText: string;
  type: number;
}

export function RevisionDetails({
  prompt,
  generatedText,
  type,
}: RevisionDetailsProps) {
  const [decryptedText, setDecryptedText] = useState<string>(generatedText);

  useEffect(() => {
    const decryptIfNeeded = async () => {
      try {
          const supabase = createClient(); // ✅ correct for client components
          const {
            data: { user },
            error,
          } = await supabase.auth.getUser();

          if (error || !user?.id) {
            console.error('User not found or error occurred:', error);
            return;
          }

          const userId = user.id;
          console.log('User ID:', userId);
          const text = decryptGlossaryOrStyleguide(generatedText, userId);
          setDecryptedText(text);
      } catch (err) {
        console.error('Decryption failed in useEffect:', err);
        setDecryptedText(generatedText); // fallback to raw text
      }
    };

    decryptIfNeeded();
  }, [generatedText, type]);

  const downloadCSV = () => {
    handleDownloadCSV(decryptedText);
  };

  const downloadDoc = () => {
    const filename = type === 3 ? "document_analysis" : "style_guide";
    handleDownload(decryptedText, filename);
  };

  return (
    <div className="flex gap-4">
      <Card className="w-[300px]">
        <CardContent className="p-4">
          <h3 className="text-sm font-medium mb-2">Revision Prompt</h3>
          <p className="text-sm text-muted-foreground">{prompt}</p>
        </CardContent>
      </Card>
      <Card className="flex-1">
        <CardContent className="p-4">
          <div className="flex flex-1 justify-between mr-3 my-3 align-middle items-center">
            <h3 className="text-sm font-medium mb-2">Generated Text</h3>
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
          <div className="markdown-body prose prose-sm leading-relaxed break-words text-sm text-muted-foreground overflow-auto max-h-[300px] prose prose-sm dark:prose-invert">
            <Markdown remarkPlugins={[remarkGfm]}>
              {sanitizeResponse(decryptedText)}
            </Markdown>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
