import React, { useEffect, useState } from "react";
import { Text, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getStyleGuideById } from "@/lib/actions/style-guide-actions";
import { getGlossaryById } from "@/lib/actions/glossary-actions";
import { formatDate } from "@/utils/constants";
import { Skeleton } from "../ui/skeleton";
import { GlossaryRevision, StyleGuideRevision } from "@/types/revision.types";
import { RevisionDetails } from "../usage/RevisionDetails";
import { Card, CardContent } from "../ui/card";

export function HistoryRevisionModal({
  type,
  count,
  styleGuideId,
  isOpen,
  onOpen,
  onClose,
}: {
  type: number;
  count: number;
  styleGuideId: string;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [openRows, setOpenRows] = useState<Record<number, boolean>>({});
  const [revisions, setRevisions] = useState<
    (StyleGuideRevision | GlossaryRevision)[]
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isOpen && styleGuideId) {
      fetchRevisions(styleGuideId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, styleGuideId]);

  const fetchRevisions = async (id: string) => {
    setLoading(true);
    try {
      if (type === 1) {
        const styleGuideData = await getStyleGuideById(id);
        setRevisions(styleGuideData.revisions);
      } else if (type === 2) {
        const glossaryData = await getGlossaryById(id);
        setRevisions(glossaryData.revisions);
      }
    } catch (error) {
      console.error("Error fetching revisions:", error);
    } finally {
      setLoading(false);
    }
  };

  const toggleRow = (index: number) => {
    setOpenRows((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => (open ? onOpen() : onClose())}
    >
      <DialogTrigger asChild>
        <Button
          className="px-3"
          variant="outline"
          onClick={(e) => e.stopPropagation()}
        >
          <Text size={16} className="text-primary" /> {count}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Revision History</DialogTitle>
        </DialogHeader>

        <Card className="w-full">
          {loading ? (
            <div className="p-4 space-y-2">
              {[...Array(2)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-md" />
              ))}
            </div>
          ) : (
            <>
              <CardContent>
                {[...revisions].reverse().map((revision, index) => (
                  <div key={revision.id} className="border-b rounded-md mb-2">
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
                          type={type}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </>
          )}
        </Card>
      </DialogContent>
    </Dialog>
  );
}
