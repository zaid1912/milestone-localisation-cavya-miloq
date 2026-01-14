import React, { useState } from "react";
import {
  X,
  Eye,
  CheckCircle,
  XCircle,
  AlertCircle,
  Lightbulb,
  MessageCircle,
  Calendar,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

interface SegmentDetailPanelProps {
  isOpen: boolean;
  onClose: () => void;
  selectedSegment: any; // You should replace this with your actual SegmentResult type
  segments?: any[]; // All segments for ID to order mapping
  qaAnalysisStats?: any; // Replace with actual type
  newComment?: string;
  isAddingComment?: boolean;
  isLoadingComments?: boolean;
  deletingCommentId?: string | null;
  confirmingSegmentId?: string | null;
  onAddComment?: () => void;
  onDeleteComment?: (commentId: string) => void;
  onSegmentConfirmation?: (segment: any, isConfirmed: boolean) => void;
  setNewComment?: (text: string) => void;
  setSelectedSegment?: (segment: any) => void;
}

export default function SegmentDetailPanel({
  isOpen,
  onClose,
  selectedSegment,
  segments = [],
  qaAnalysisStats,
  newComment = "",
  isAddingComment,
  isLoadingComments,
  deletingCommentId,
  confirmingSegmentId,
  onAddComment,
  onDeleteComment,
  onSegmentConfirmation,
  setNewComment,
  setSelectedSegment,
}: SegmentDetailPanelProps) {
  if (!isOpen || !selectedSegment) return null;

  // Helper function to replace segment IDs with segment orders in text
  const replaceSegmentIdsWithOrders = (text: string): string => {
    if (!text || !segments || segments.length === 0) return text;

    let replacedText = text;

    // Create a map of segmentId to segmentOrder
    const idToOrderMap = new Map<string, number>();
    segments.forEach((seg) => {
      if (seg.segmentId && seg.segmentOrder) {
        idToOrderMap.set(seg.segmentId, seg.segmentOrder);
      }
    });

    // Replace each segmentId with its corresponding segmentOrder
    idToOrderMap.forEach((order, id) => {
      // Match patterns like "segment 14387550", "segment ID 14387550", etc.
      const patterns = [
        new RegExp(`\\bsegment\\s+${id}\\b`, "gi"),
        new RegExp(`\\bsegment\\s+ID\\s+${id}\\b`, "gi"),
        new RegExp(`\\bsegment\\s+id\\s+${id}\\b`, "gi"),
        new RegExp(`\\bID\\s+${id}\\b`, "gi"),
        new RegExp(`\\bid\\s+${id}\\b`, "gi"),
        // Also match just the number if it appears standalone
        new RegExp(`\\b${id}\\b`, "g"),
      ];

      patterns.forEach((pattern) => {
        replacedText = replacedText.replace(pattern, (match) => {
          // Preserve the original casing and structure
          if (match.toLowerCase().includes("segment id")) {
            return match
              .replace(id, order.toString())
              .replace(/segment id/i, "segment");
          } else if (match.toLowerCase().includes("segment")) {
            return match.replace(id, order.toString());
          } else if (match.toLowerCase().includes("id")) {
            return match.replace(id, order.toString()).replace(/id/i, "");
          }
          return order.toString();
        });
      });
    });

    return replacedText;
  };

  return (
    <div
      className="fixed bottom-0 right-0 z-40 bg-background border-t shadow-lg"
      style={{
        height: "45vh",
        left: "0px", // Sidebar width - adjust if needed
      }}
    >
      <div className="h-full flex flex-col">
        {/* Header with close button */}
        <div className="flex items-center justify-between p-4 border-b bg-background">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5" />
            <div>
              <h2 className="text-lg font-semibold">Segment Details</h2>
              <p className="text-sm text-muted-foreground">
                Detailed view of segment analysis and QA results
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="rounded-full"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Content area with scroll */}
        <ScrollArea className="flex-1">
          <div className="p-4">
            {/* Segment Header */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold">
                  Segment #
                  {selectedSegment.segmentOrder || selectedSegment.segmentId}
                </h3>
                <Badge
                  variant={
                    selectedSegment.result === "YES" ||
                    selectedSegment.isConfirmed
                      ? "default"
                      : selectedSegment.result === "NO"
                        ? "destructive"
                        : selectedSegment.result === "NOT_SURE"
                          ? "secondary"
                          : "outline"
                  }
                >
                  {selectedSegment.result === "YES" ||
                  selectedSegment.isConfirmed
                    ? "Confirmed"
                    : selectedSegment.result === "NO"
                      ? "Issues Found"
                      : selectedSegment.result === "NOT_SURE"
                        ? "Not Sure"
                        : selectedSegment.result === "SKIPPED"
                          ? "Skipped"
                          : "Not Sure"}
                </Badge>
              </div>
              {selectedSegment.isConfirmed && (
                <Badge
                  variant="outline"
                  className="text-green-600 border-green-600"
                >
                  <CheckCircle className="h-3 w-3 mr-1" />
                  Confirmed
                </Badge>
              )}
            </div>

            {/* Tabbed Content */}
            <Tabs defaultValue="source-target" className="w-full">
              <TabsList className="grid w-full grid-cols-5">
                <TabsTrigger value="source-target">Source & Target</TabsTrigger>
                <TabsTrigger value="qa-analysis">QA Analysis</TabsTrigger>
                <TabsTrigger value="ai-details">AI Details</TabsTrigger>
                <TabsTrigger value="comments">Comments</TabsTrigger>
                <TabsTrigger value="info">Info</TabsTrigger>
              </TabsList>

              {/* Source and Target Text Tab */}
              <TabsContent value="source-target" className="space-y-4 mt-4">
                <div className="grid grid-cols-1 gap-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-muted-foreground">
                      Source Text
                      {qaAnalysisStats?.sourceLanguage
                        ? ` (${qaAnalysisStats.sourceLanguage})`
                        : ""}
                    </Label>
                    <Card className="p-4 bg-muted/20">
                      <p className="text-sm whitespace-pre-wrap">
                        {selectedSegment.sourceText}
                      </p>
                    </Card>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-muted-foreground">
                      Target Text
                      {qaAnalysisStats?.targetLanguage
                        ? ` (${qaAnalysisStats.targetLanguage})`
                        : ""}
                    </Label>
                    <Card className="p-4 bg-muted/20">
                      <p className="text-sm whitespace-pre-wrap">
                        {selectedSegment.targetText}
                      </p>
                    </Card>
                  </div>
                </div>
              </TabsContent>

              {/* QA Analysis Tab */}
              <TabsContent value="qa-analysis" className="space-y-4 mt-4">
                {selectedSegment.reasons && (
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 text-red-600" />
                        QA Issues Identified
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-red-700 leading-relaxed">
                        {selectedSegment.reasons}
                      </p>
                      {(qaAnalysisStats?.aiProvider === "claude" ||
                        qaAnalysisStats?.aiProvider === "claude-sonnet" ||
                        qaAnalysisStats?.aiProvider === "claude-sonnet-4.5" ||
                        qaAnalysisStats?.aiProvider === "claude-haiku" ||
                        qaAnalysisStats?.aiProvider === "dual") &&
                        selectedSegment.claudeResult?.details && (
                          <div className="mt-2 p-2 bg-orange-50 border border-orange-200 rounded">
                            {/* <p className="text-xs text-orange-600 font-medium">
                              Claude:
                            </p> */}
                            <p className="text-sm text-orange-700">
                              {replaceSegmentIdsWithOrders(
                                selectedSegment.claudeResult.details
                              )}
                            </p>
                          </div>
                        )}
                      {(qaAnalysisStats?.aiProvider === "gemini" ||
                        qaAnalysisStats?.aiProvider === "gemini-flash" ||
                        qaAnalysisStats?.aiProvider ===
                          "gemini-3-flash-preview" ||
                        qaAnalysisStats?.aiProvider === "dual") &&
                        selectedSegment.geminiResult?.details && (
                          <div className="mt-2 p-2 bg-blue-50 border border-blue-200 rounded">
                            {/* <p className="text-xs text-blue-600 font-medium">
                              Gemini:
                            </p> */}
                            <p className="text-sm text-blue-700">
                              {replaceSegmentIdsWithOrders(
                                selectedSegment.geminiResult.details
                              )}
                            </p>
                          </div>
                        )}
                    </CardContent>
                  </Card>
                )}

                {selectedSegment.suggestedFix && (
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Lightbulb className="h-4 w-4 text-blue-600" />
                        Suggested Fix
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-blue-700 leading-relaxed">
                        {selectedSegment.suggestedFix}
                      </p>
                    </CardContent>
                  </Card>
                )}

                {!selectedSegment.reasons && !selectedSegment.suggestedFix && (
                  <div className="text-center py-8 text-muted-foreground">
                    <AlertCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p>No QA issues found for this segment.</p>
                  </div>
                )}
              </TabsContent>

              {/* AI Details Tab */}
              <TabsContent value="ai-details" className="space-y-4 mt-4">
                {(qaAnalysisStats?.aiProvider === "claude" &&
                  selectedSegment.claudeResult) ||
                (qaAnalysisStats?.aiProvider === "claude-sonnet" &&
                  selectedSegment.claudeResult) ||
                (qaAnalysisStats?.aiProvider === "claude-sonnet-4.5" &&
                  selectedSegment.claudeResult) ||
                (qaAnalysisStats?.aiProvider === "claude-haiku" &&
                  selectedSegment.claudeResult) ||
                (qaAnalysisStats?.aiProvider === "gemini" &&
                  selectedSegment.geminiResult) ||
                (qaAnalysisStats?.aiProvider === "gemini-3-flash-preview" &&
                  selectedSegment.geminiResult) ||
                (qaAnalysisStats?.aiProvider === "gemini-flash" &&
                  selectedSegment.geminiResult) ||
                (qaAnalysisStats?.aiProvider === "dual" &&
                  (selectedSegment.claudeResult ||
                    selectedSegment.geminiResult)) ? (
                  <div className="grid grid-cols-1 gap-4">
                    {(qaAnalysisStats?.aiProvider === "claude" ||
                      qaAnalysisStats?.aiProvider === "claude-sonnet" ||
                      qaAnalysisStats?.aiProvider === "claude-sonnet-4.5" ||
                      qaAnalysisStats?.aiProvider === "claude-haiku" ||
                      qaAnalysisStats?.aiProvider === "dual") &&
                      selectedSegment.claudeResult && (
                        <Card>
                          <CardHeader className="pb-3">
                            <CardTitle className="text-sm flex items-center gap-2">
                              <div className="w-4 h-4 bg-orange-500 rounded"></div>
                              AI Analysis
                            </CardTitle>
                          </CardHeader>
                          <CardContent className="space-y-3">
                            <div>
                              <Label className="text-xs font-medium text-muted-foreground">
                                Result
                                {/* {replaceSegmentIdsWithOrders("Result")} */}
                              </Label>
                              <Badge
                                variant={
                                  selectedSegment.claudeResult.result === "YES"
                                    ? "default"
                                    : "destructive"
                                }
                                className="ml-2"
                              >
                                {/* replaceSegmentIdsWithOrders(
                                {selectedSegment.claudeResult.result}) */}
                                {selectedSegment.claudeResult.result}
                              </Badge>
                            </div>
                            {selectedSegment.claudeResult.details && (
                              <div>
                                <Label className="text-xs font-medium text-muted-foreground">
                                  Details
                                </Label>
                                <p className="text-sm mt-1">
                                  {replaceSegmentIdsWithOrders(
                                    selectedSegment.claudeResult.details
                                  )}
                                </p>
                              </div>
                            )}
                            {selectedSegment.claudeResult.reasons && (
                              <div>
                                <Label className="text-xs font-medium text-muted-foreground">
                                  Reasons
                                </Label>
                                <p className="text-sm mt-1">
                                  {replaceSegmentIdsWithOrders(
                                    selectedSegment.claudeResult.reasons
                                  )}
                                </p>
                              </div>
                            )}
                            {selectedSegment.claudeResult.suggestedFix && (
                              <div>
                                <Label className="text-xs font-medium text-muted-foreground">
                                  Suggested Fix
                                </Label>
                                <p className="text-sm mt-1">
                                  {selectedSegment.claudeResult.suggestedFix}
                                </p>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )}

                    {(qaAnalysisStats?.aiProvider === "gemini" ||
                      qaAnalysisStats?.aiProvider === "gemini-flash" ||
                      qaAnalysisStats?.aiProvider ===
                        "gemini-3-flash-preview" ||
                      qaAnalysisStats?.aiProvider === "dual") &&
                      selectedSegment.geminiResult && (
                        <Card>
                          <CardHeader className="pb-3">
                            <CardTitle className="text-sm flex items-center gap-2">
                              <div className="w-4 h-4 bg-blue-500 rounded"></div>
                              AI Analysis
                            </CardTitle>
                          </CardHeader>
                          <CardContent className="space-y-3">
                            <div>
                              <Label className="text-xs font-medium text-muted-foreground">
                                Result
                              </Label>
                              <Badge
                                variant={
                                  selectedSegment.geminiResult.result === "YES"
                                    ? "default"
                                    : "destructive"
                                }
                                className="ml-2"
                              >
                                {selectedSegment.geminiResult.result}
                              </Badge>
                            </div>
                            {selectedSegment.geminiResult.details && (
                              <div>
                                <Label className="text-xs font-medium text-muted-foreground">
                                  Details
                                </Label>
                                <p className="text-sm mt-1">
                                  {replaceSegmentIdsWithOrders(
                                    selectedSegment.geminiResult.details
                                  )}
                                </p>
                              </div>
                            )}
                            {selectedSegment.geminiResult.reasons && (
                              <div>
                                <Label className="text-xs font-medium text-muted-foreground">
                                  Reasons
                                </Label>
                                <p className="text-sm mt-1">
                                  {replaceSegmentIdsWithOrders(
                                    selectedSegment.geminiResult.reasons
                                  )}
                                </p>
                              </div>
                            )}
                            {selectedSegment.geminiResult.suggestedFix && (
                              <div>
                                <Label className="text-xs font-medium text-muted-foreground">
                                  Suggested Fix
                                </Label>
                                <p className="text-sm mt-1">
                                  {selectedSegment.geminiResult.suggestedFix}
                                </p>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    <AlertCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p>No detailed AI analysis available for this segment.</p>
                  </div>
                )}
              </TabsContent>

              {/* Comments Tab */}
              <TabsContent value="comments" className="space-y-4 mt-4">
                {/* Add Comment Form */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <MessageCircle className="h-4 w-4" />
                      Add Comment
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Textarea
                      value={newComment}
                      onChange={(e) => setNewComment?.(e.target.value)}
                      placeholder="Add a comment for this segment..."
                      className="min-h-[80px] resize-none"
                    />
                    <div className="flex justify-end">
                      <Button
                        onClick={onAddComment}
                        disabled={!newComment?.trim() || isAddingComment}
                        size="sm"
                      >
                        {isAddingComment ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin text-white mr-2" />
                            Adding...
                          </>
                        ) : (
                          "Add Comment"
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {/* Comments List */}
                {isLoadingComments ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-2" />
                    <p>Loading comments...</p>
                  </div>
                ) : Array.isArray(selectedSegment.comments) &&
                  selectedSegment.comments.length > 0 ? (
                  <div className="space-y-4">
                    {selectedSegment.comments.map((comment: any) => (
                      <Card key={comment.id}>
                        <CardHeader className="pb-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Avatar className="h-8 w-8">
                                <AvatarImage
                                  src={comment.user?.avatarUrl || undefined}
                                />
                                <AvatarFallback className="bg-yellow-500 text-white">
                                  {comment.user?.name
                                    ? comment.user.name.charAt(0).toUpperCase()
                                    : comment.user?.email
                                        ?.charAt(0)
                                        .toUpperCase() || "U"}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <p className="text-sm font-medium">
                                  {comment.user?.name || comment.user?.email}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {new Date(comment.createdAt).toLocaleString()}
                                </p>
                              </div>
                            </div>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => onDeleteComment?.(comment.id)}
                              disabled={deletingCommentId === comment.id}
                            >
                              {deletingCommentId === comment.id ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin text-white mr-2" />
                                  Deleting...
                                </>
                              ) : (
                                "Delete"
                              )}
                            </Button>
                          </div>
                        </CardHeader>
                        <CardContent className="pt-0">
                          <p className="text-sm text-foreground">
                            {comment.content}
                          </p>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    <MessageCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p>No comments yet. Be the first to add one!</p>
                  </div>
                )}
              </TabsContent>

              {/* Info Tab */}
              <TabsContent value="info" className="space-y-4 mt-4">
                {/* Metadata */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      Segment Information
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label className="text-xs font-medium text-muted-foreground">
                          Created
                        </Label>
                        <p className="text-sm">
                          {new Date(selectedSegment.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <Label className="text-xs font-medium text-muted-foreground">
                          Last Updated
                        </Label>
                        <p className="text-sm">
                          {new Date(selectedSegment.updatedAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    {selectedSegment.reviewedAt && (
                      <div>
                        <Label className="text-xs font-medium text-muted-foreground">
                          Reviewed
                        </Label>
                        <p className="text-sm">
                          {new Date(
                            selectedSegment.reviewedAt
                          ).toLocaleString()}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Action Buttons */}
                {(selectedSegment.result === "NO" ||
                  selectedSegment.result === "NOT_SURE") && (
                  <div className="pt-4 border-t">
                    <Button
                      onClick={() => {
                        onSegmentConfirmation?.(
                          selectedSegment,
                          !selectedSegment.isConfirmed
                        );
                        // Update the local selectedSegment state to reflect the change
                        setSelectedSegment?.({
                          ...selectedSegment,
                          isConfirmed: !selectedSegment.isConfirmed,
                          reviewedAt: new Date().toISOString(),
                        });
                      }}
                      disabled={confirmingSegmentId === selectedSegment.id}
                      className="w-full"
                      variant={
                        selectedSegment.isConfirmed ? "outline" : "default"
                      }
                    >
                      {confirmingSegmentId === selectedSegment.id ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin text-current mr-2" />
                          {selectedSegment.isConfirmed
                            ? "Unconfirming..."
                            : "Confirming..."}
                        </>
                      ) : selectedSegment.isConfirmed ? (
                        <>
                          <XCircle className="h-4 w-4 mr-2" />
                          Unconfirm Segment
                        </>
                      ) : (
                        <>
                          <CheckCircle className="h-4 w-4 mr-2" />
                          Confirm Segment
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}
