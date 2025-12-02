"use client";

import React, { useEffect } from "react";
import { useState } from "react";
import { Text, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getStyleGuideById } from "@/lib/actions/style-guide-actions";
import { getGlossaryById } from "@/lib/actions/glossary-actions";
import { formatDate, getGenerationCost } from "@/utils/constants";
import { Skeleton } from "../ui/skeleton";
import { RevisionDetails } from "./RevisionDetails";
import { GlossaryRevision, StyleGuideRevision } from "@/types/revision.types";
import {useUser} from "@/contexts/UserContext";

export function RevisionModal({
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
  const { user } = useUser();
  const isSuperAdmin = user?.role === "superadmin";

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

  const toggleRow = (id: number) => {
    setOpenRows((prev) => ({
      ...prev,
      [id]: !prev[id],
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
          <DialogDescription>
            Token usage for each revision and generated response
          </DialogDescription>
        </DialogHeader>
        <div className="border rounded-md">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[100px]">Revision</TableHead>
                <TableHead>Created</TableHead>
                {isSuperAdmin ? <><TableHead>Input Tokens</TableHead>
                  <TableHead>Output Tokens</TableHead><TableHead>Cost</TableHead></>  : null }
                <TableHead className="w-[50px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableSkeleton />
              ) : (
                [...revisions].reverse().map((revision, index: number) => (
                  <React.Fragment key={revision?.id}>
                    <TableRow className="group">
                      <TableCell>{index + 1}</TableCell>
                      <TableCell>{formatDate(revision?.created_at)}</TableCell>
                      {isSuperAdmin ? <>
                        <TableCell>
                          {revision?.input_tokens?.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          {revision?.output_tokens?.toLocaleString()}
                        </TableCell>
                        <TableCell>
                        $
                        {getGenerationCost(
                          revision?.input_tokens,
                          revision?.output_tokens
                        ) || "0"}
                      </TableCell></> : null}
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => toggleRow(index)}
                        >
                          {openRows[index] ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                          <span className="sr-only">Toggle details</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                    {openRows[index] && (
                      <TableRow className="bg-muted/50">
                        <TableCell colSpan={6} className="p-4">
                          <RevisionDetails
                            prompt={revision.revision_prompt}
                            generatedText={revision.revision_generated_text}
                            type={type}
                          />
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TableSkeleton() {
  return (
    <>
      {[1, 2, 3, 4].map((i) => (
        <TableRow key={`skeleton-${i}`}>
          <TableCell>
            <Skeleton className="h-4 w-8" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-24" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-16" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-16" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-16" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-8 rounded-full" />
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}
