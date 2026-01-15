import React, { useState, useEffect } from "react";
import {
  X,
  Eye,
  AlertTriangle,
  AlertCircle,
  Info,
  MessageCircle,
  Calendar,
  Trash2,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { fileBasedChecksApi, type FileBasedQACheck } from "@/lib/api";
import { toast } from "sonner";

interface FileBasedCheckDetailPanelProps {
  isOpen: boolean;
  onClose: () => void;
  selectedCheck: FileBasedQACheck | null;
  onCheckUpdate?: (updatedCheck: FileBasedQACheck) => void;
}

export default function FileBasedCheckDetailPanel({
  isOpen,
  onClose,
  selectedCheck,
  onCheckUpdate,
}: FileBasedCheckDetailPanelProps) {
  const [comments, setComments] = useState<any[]>([]);
  const [newComment, setNewComment] = useState("");
  const [isLoadingComments, setIsLoadingComments] = useState(false);
  const [isAddingComment, setIsAddingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(
    null
  );

  // Load comments when check changes
  useEffect(() => {
    if (selectedCheck?.id) {
      loadComments();
    }
  }, [selectedCheck?.id]);

  const loadComments = async () => {
    if (!selectedCheck?.id) return;

    setIsLoadingComments(true);
    try {
      const checkComments = await fileBasedChecksApi.getCheckComments(
        selectedCheck.id
      );
      setComments(checkComments);
    } catch (error) {
      console.error("Error loading comments:", error);
      toast.error("Failed to load comments");
    } finally {
      setIsLoadingComments(false);
    }
  };

  const handleAddComment = async () => {
    if (!selectedCheck?.id || !newComment.trim()) return;

    setIsAddingComment(true);
    try {
      const comment = await fileBasedChecksApi.addCheckComment(
        selectedCheck.id,
        newComment
      );
      setComments([comment, ...comments]);
      setNewComment("");
      toast.success("Comment added successfully");
    } catch (error) {
      console.error("Error adding comment:", error);
      toast.error("Failed to add comment");
    } finally {
      setIsAddingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    setDeletingCommentId(commentId);
    try {
      await fileBasedChecksApi.deleteCheckComment(commentId);
      setComments(comments.filter((c) => c.id !== commentId));
      toast.success("Comment deleted successfully");
    } catch (error) {
      console.error("Error deleting comment:", error);
      toast.error("Failed to delete comment");
    } finally {
      setDeletingCommentId(null);
    }
  };

  if (!isOpen || !selectedCheck) return null;

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case "error":
        return <X className="h-4 w-4 text-red-500" />;
      case "warning":
        return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
      case "info":
        return <Info className="h-4 w-4 text-blue-500" />;
      default:
        return <AlertCircle className="h-4 w-4" />;
    }
  };

  const getCategoryColor = (category: string) => {
    const colors: Record<string, string> = {
      TAGS: "bg-purple-100 text-purple-800",
      DATES_NUMBERS: "bg-blue-100 text-blue-800",
      PUNCTUATION: "bg-green-100 text-green-800",
      SPELLING: "bg-red-100 text-red-800",
      CONSISTENCY: "bg-yellow-100 text-yellow-800",
      FORMATTING: "bg-indigo-100 text-indigo-800",
      TERMINOLOGY: "bg-orange-100 text-orange-800",
      TRANSLATION_MEMORY: "bg-pink-100 text-pink-800",
      OTHER: "bg-gray-100 text-gray-800",
    };
    return colors[category] || colors.OTHER;
  };

  return (
    <div
      className="fixed bottom-0 right-0 z-40 bg-background border-t shadow-lg"
      style={{
        height: "50vh",
        left: "0px",
      }}
    >
      <div className="h-full flex flex-col">
        {/* Header with close button */}
        <div className="flex items-center justify-between p-4 border-b bg-background">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5" />
            <div>
              <h2 className="text-lg font-semibold">Check Details</h2>
              <p className="text-sm text-muted-foreground">
                Detailed view of QA check issue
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
            {/* Check Header */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold">
                  Segment #{selectedCheck.segmentOrder}
                </h3>
                <Badge
                  className={getCategoryColor(selectedCheck.checkCategory)}
                >
                  {selectedCheck.checkCategory.replace(/_/g, " ")}
                </Badge>
              </div>
            </div>

            {/* Tabs */}
            <Tabs defaultValue="source-target" className="w-full">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="source-target">Source & Target</TabsTrigger>
                <TabsTrigger value="check-details">Check Details</TabsTrigger>
                <TabsTrigger
                  value="comments"
                  className="flex items-center gap-1"
                >
                  <MessageCircle className="h-3 w-3" />
                  Comments {comments.length > 0 && `(${comments.length})`}
                </TabsTrigger>
                <TabsTrigger value="info">Info</TabsTrigger>
              </TabsList>

              {/* Tab 1: Source & Target */}
              <TabsContent value="source-target" className="space-y-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium">
                      Source Text
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm whitespace-pre-wrap">
                      {selectedCheck.sourceText}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium">
                      Target Text
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm whitespace-pre-wrap">
                      {selectedCheck.targetText}
                    </p>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Tab 2: Check Details */}
              <TabsContent value="check-details" className="space-y-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      {getSeverityIcon(selectedCheck.severity)}
                      Issue Identified
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Category
                      </Label>
                      <div className="mt-1">
                        <Badge
                          className={getCategoryColor(
                            selectedCheck.checkCategory
                          )}
                        >
                          {selectedCheck.checkCategory.replace(/_/g, " ")}
                        </Badge>
                      </div>
                    </div>

                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Check Type
                      </Label>
                      <p className="text-sm mt-1">{selectedCheck.checkType}</p>
                    </div>

                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Description
                      </Label>
                      <p className="text-sm mt-1">
                        {selectedCheck.description}
                      </p>
                    </div>

                    {selectedCheck.expectedValue && (
                      <div>
                        <Label className="text-xs text-muted-foreground">
                          Expected Value
                        </Label>
                        <p className="text-sm mt-1 text-green-600 font-mono">
                          {selectedCheck.expectedValue}
                        </p>
                      </div>
                    )}

                    {selectedCheck.actualValue && (
                      <div>
                        <Label className="text-xs text-muted-foreground">
                          Actual Value
                        </Label>
                        <p className="text-sm mt-1 text-red-600 font-mono">
                          {selectedCheck.actualValue}
                        </p>
                      </div>
                    )}

                    {selectedCheck.position !== null &&
                      selectedCheck.position !== undefined && (
                        <div>
                          <Label className="text-xs text-muted-foreground">
                            Position
                          </Label>
                          <p className="text-sm mt-1">
                            Character {selectedCheck.position}
                          </p>
                        </div>
                      )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Tab 3: Comments */}
              <TabsContent value="comments" className="space-y-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <MessageCircle className="h-4 w-4" />
                      Add Comment
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Textarea
                      placeholder="Add a comment about this check..."
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      className="min-h-[80px] resize-none"
                    />
                    <Button
                      onClick={handleAddComment}
                      disabled={!newComment.trim() || isAddingComment}
                      className="mt-3 w-full"
                      size="sm"
                    >
                      {isAddingComment && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      Add Comment
                    </Button>
                  </CardContent>
                </Card>

                {/* Comments List */}
                <div className="space-y-3">
                  {isLoadingComments ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : comments.length > 0 ? (
                    comments.map((comment) => (
                      <Card key={comment.id}>
                        <CardContent className="pt-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">
                              <p className="text-sm whitespace-pre-wrap">
                                {comment.content}
                              </p>
                              <p className="text-xs text-muted-foreground mt-2">
                                {new Date(comment.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteComment(comment.id)}
                              disabled={deletingCommentId === comment.id}
                              className="h-8 w-8 shrink-0"
                            >
                              {deletingCommentId === comment.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4 text-destructive" />
                              )}
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))
                  ) : (
                    <Card>
                      <CardContent className="pt-6 pb-6 text-center">
                        <MessageCircle className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">
                          No comments yet. Be the first to add one!
                        </p>
                      </CardContent>
                    </Card>
                  )}
                </div>
              </TabsContent>

              {/* Tab 4: Info */}
              <TabsContent value="info" className="space-y-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      Metadata
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs text-muted-foreground">
                          Segment Order
                        </Label>
                        <p className="text-sm mt-1">
                          #{selectedCheck.segmentOrder}
                        </p>
                      </div>

                      <div>
                        <Label className="text-xs text-muted-foreground">
                          Check ID
                        </Label>
                        <p
                          className="text-xs mt-1 font-mono truncate"
                          title={selectedCheck.id}
                        >
                          {selectedCheck.id}
                        </p>
                      </div>
                    </div>

                    {selectedCheck.files && (
                      <div>
                        <Label className="text-xs text-muted-foreground">
                          File
                        </Label>
                        <p className="text-sm mt-1">
                          {selectedCheck.files.fileName}
                        </p>
                      </div>
                    )}

                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Created At
                      </Label>
                      <p className="text-sm mt-1">
                        {new Date(selectedCheck.createdAt).toLocaleString()}
                      </p>
                    </div>

                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Updated At
                      </Label>
                      <p className="text-sm mt-1">
                        {new Date(selectedCheck.updatedAt).toLocaleString()}
                      </p>
                    </div>

                    {selectedCheck.reviewedAt && (
                      <div>
                        <Label className="text-xs text-muted-foreground">
                          Reviewed At
                        </Label>
                        <p className="text-sm mt-1">
                          {new Date(selectedCheck.reviewedAt).toLocaleString()}
                        </p>
                      </div>
                    )}

                    {selectedCheck.reviewedBy && (
                      <div>
                        <Label className="text-xs text-muted-foreground">
                          Reviewed By
                        </Label>
                        <p className="text-sm mt-1">
                          {selectedCheck.reviewedBy}
                        </p>
                      </div>
                    )}

                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Status
                      </Label>
                      <Badge variant="outline" className="mt-1 ml-2">
                        {selectedCheck.status}
                      </Badge>
                    </div>

                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Confirmed
                      </Label>
                      <Badge
                        variant={
                          selectedCheck.isConfirmed ? "default" : "outline"
                        }
                        className="mt-1 ml-2"
                      >
                        {selectedCheck.isConfirmed ? "Yes" : "No"}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}
