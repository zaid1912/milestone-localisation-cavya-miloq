import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertCircle,
  CheckCircle,
  XCircle,
  FileText,
  MessageSquare,
  Loader2,
} from "lucide-react";
import {
  CrossFileConsistencyCheck,
  QACheckStatus,
  Severity,
  consistencyAnalysisApi,
  AffectedFileInfo,
} from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

interface ConsistencyCheckDetailPanelProps {
  check: CrossFileConsistencyCheck;
  isOpen: boolean;
  onClose: () => void;
  onUpdate: () => void;
}

export function ConsistencyCheckDetailPanel({
  check,
  isOpen,
  onClose,
  onUpdate,
}: ConsistencyCheckDetailPanelProps) {
  const { toast } = useToast();
  const [isUpdating, setIsUpdating] = useState(false);
  const [status, setStatus] = useState<QACheckStatus>(check.status);
  const [isConfirmed, setIsConfirmed] = useState(check.isConfirmed);
  const [comment, setComment] = useState("");
  const [isAddingComment, setIsAddingComment] = useState(false);

  const getSeverityIcon = (severity: Severity) => {
    switch (severity) {
      case "error":
        return <XCircle className="h-5 w-5 text-destructive" />;
      case "warning":
        return <AlertCircle className="h-5 w-5 text-yellow-500" />;
      case "info":
        return <CheckCircle className="h-5 w-5 text-blue-500" />;
    }
  };

  const handleUpdateStatus = async () => {
    setIsUpdating(true);
    try {
      await consistencyAnalysisApi.updateCheckStatus(check.id, {
        status,
        isConfirmed,
      });

      toast({
        title: "Success",
        description: "Check status updated",
      });

      onUpdate();
      onClose();
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update check status",
        variant: "destructive",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleAddComment = async () => {
    if (!comment.trim()) {
      return;
    }

    setIsAddingComment(true);
    try {
      await consistencyAnalysisApi.updateCheckStatus(check.id, {
        comment: comment.trim(),
      });

      toast({
        title: "Success",
        description: "Comment added",
      });

      setComment("");
      onUpdate();
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to add comment",
        variant: "destructive",
      });
    } finally {
      setIsAddingComment(false);
    }
  };

  const getCheckTypeLabel = (checkType: string) => {
    switch (checkType) {
      case "cross_file_target_inconsistency":
        return "Cross-File Target Inconsistency";
      case "terms_list_violation":
        return "Terms List Violation";
      case "cross_file_source_inconsistency":
        return "Cross-File Source Inconsistency";
      default:
        return checkType;
    }
  };

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            {getSeverityIcon(check.severity)}
            Check Details
          </SheetTitle>
          <SheetDescription>
            Review and manage this consistency check
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-6 mt-6">
          {/* Check Metadata */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="outline">{getCheckTypeLabel(check.checkType)}</Badge>
              <Badge
                variant={
                  check.severity === "error"
                    ? "destructive"
                    : check.severity === "warning"
                    ? "secondary"
                    : "outline"
                }
              >
                {check.severity}
              </Badge>
              <Badge variant={check.isConfirmed ? "default" : "secondary"}>
                {check.isConfirmed ? "Confirmed" : "Pending"}
              </Badge>
              <Badge variant="outline">{check.status}</Badge>
            </div>
          </div>

          {/* Description */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Description</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm">{check.description}</p>
            </CardContent>
          </Card>

          {/* Source Text */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Source Text</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm font-mono bg-muted p-3 rounded-md">
                {check.sourceText}
              </p>
            </CardContent>
          </Card>

          {/* Target Text (if applicable) */}
          {check.targetText && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Target Text</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm font-mono bg-muted p-3 rounded-md">
                  {check.targetText}
                </p>
              </CardContent>
            </Card>
          )}

          {/* Expected vs Actual (for terms list violations) */}
          {check.expectedValue && check.actualValue && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Expected vs Actual</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div>
                  <Label className="text-xs text-muted-foreground">Expected</Label>
                  <p className="text-sm font-mono bg-green-50 dark:bg-green-950 p-2 rounded-md">
                    {check.expectedValue}
                  </p>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Actual</Label>
                  <p className="text-sm font-mono bg-red-50 dark:bg-red-950 p-2 rounded-md">
                    {check.actualValue}
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Affected Files */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">
                Affected Files ({check.affectedFiles.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {check.affectedFiles.map((file: AffectedFileInfo, index: number) => (
                  <div
                    key={index}
                    className="flex items-start gap-2 p-2 border rounded-md"
                  >
                    <FileText className="h-4 w-4 mt-0.5 text-muted-foreground" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{file.fileName}</p>
                      <p className="text-xs text-muted-foreground">
                        Segment {file.segmentOrder} ({file.segmentId})
                      </p>
                      {file.targetText && (
                        <p className="text-xs font-mono mt-1 text-muted-foreground truncate">
                          {file.targetText}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Additional Context */}
          {check.context && Object.keys(check.context).length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Additional Context</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-1 text-sm">
                  {check.context.allVariants && (
                    <div>
                      <Label className="text-xs text-muted-foreground">All Variants</Label>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {(check.context.allVariants as string[]).map((variant, idx) => (
                          <Badge key={idx} variant="outline" className="text-xs">
                            {variant}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {check.context.fileCount && (
                    <p>
                      <span className="font-medium">Files affected:</span>{" "}
                      {check.context.fileCount as number}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Status Update Section */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Update Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="status">Status</Label>
                <Select
                  value={status}
                  onValueChange={(value) => setStatus(value as QACheckStatus)}
                >
                  <SelectTrigger id="status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="reviewed">Reviewed</SelectItem>
                    <SelectItem value="ignored">Ignored</SelectItem>
                    <SelectItem value="false_positive">False Positive</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="confirmed"
                  checked={isConfirmed}
                  onChange={(e) => setIsConfirmed(e.target.checked)}
                  className="rounded"
                />
                <Label htmlFor="confirmed">Mark as confirmed</Label>
              </div>

              <Button
                onClick={handleUpdateStatus}
                disabled={isUpdating}
                className="w-full"
              >
                {isUpdating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Updating...
                  </>
                ) : (
                  "Update Status"
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Comments Section */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                Comments ({check.comments?.length || 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {check.comments && check.comments.length > 0 && (
                <div className="space-y-2">
                  {check.comments.map((c, idx) => (
                    <div key={idx} className="border-l-2 border-primary pl-3 py-2">
                      <p className="text-sm">{c.content}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {new Date(c.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="comment">Add Comment</Label>
                <Textarea
                  id="comment"
                  placeholder="Enter your comment..."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={3}
                />
                <Button
                  onClick={handleAddComment}
                  disabled={isAddingComment || !comment.trim()}
                  variant="secondary"
                  className="w-full"
                >
                  {isAddingComment ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Adding...
                    </>
                  ) : (
                    "Add Comment"
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Metadata */}
          <div className="text-xs text-muted-foreground space-y-1">
            <p>Created: {new Date(check.createdAt).toLocaleString()}</p>
            {check.reviewedAt && (
              <p>Reviewed: {new Date(check.reviewedAt).toLocaleString()}</p>
            )}
            {check.reviewedBy && (
              <p>
                Reviewed by: {check.reviewedBy.name} ({check.reviewedBy.email})
              </p>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
