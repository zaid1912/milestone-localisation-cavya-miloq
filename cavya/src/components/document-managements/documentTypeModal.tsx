"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { FileText, Code, AlertCircle } from "lucide-react";
import type { DocumentType } from "@/lib/document-types";

interface DocumentTypeModalProps {
  documentType: DocumentType | null;
  mode: "view" | "edit" | "add";
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: {
    label: string;
    value: string;
    description: string;
  }) => Promise<boolean>;
}

export function DocumentTypeModal({
  documentType,
  mode,
  isOpen,
  onClose,
  onSave,
}: DocumentTypeModalProps) {
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const [description, setDescription] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<{ label?: string; value?: string }>({});

  // Function to generate value from label
  const generateValueFromLabel = (inputLabel: string) => {
    // Convert to uppercase, replace spaces with underscores, remove special characters
    return inputLabel
      .toUpperCase()
      .replace(/\s+/g, "_")
      .replace(/[^A-Z0-9_]/g, "");
  };

  // Update the label and automatically generate value
  const handleLabelChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newLabel = e.target.value;
    setLabel(newLabel);
    setValue(generateValueFromLabel(newLabel));
  };

  useEffect(() => {
    if (documentType) {
      setLabel(documentType.display_label);
      setValue(documentType.value);
      setDescription(documentType.description || "");
    } else {
      setLabel("");
      setValue("");
      setDescription("");
    }
    setErrors({});
  }, [documentType, isOpen]);

  const validateForm = () => {
    const newErrors: { label?: string; value?: string } = {};

    if (!label.trim()) {
      newErrors.label = "Label is required";
    }

    if (!value.trim()) {
      newErrors.value = "Value is required";
    } else if (!/^[A-Z0-9_]+$/.test(value)) {
      newErrors.value =
        "Value must contain only uppercase letters, numbers, and underscores";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validateForm()) return;

    setIsSaving(true);
    try {
      const success = await onSave({
        label,
        value,
        description: description,
      });
      if (success) {
        onClose();
      }
    } catch (error) {
      console.error("Error saving document type:", error);
    } finally {
      setIsSaving(false);
    }
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return "Not available";

    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] ">
        <DialogHeader>
          <DialogTitle className="text-xl flex items-center gap-2">
            {mode === "view" ? (
              <FileText className="h-5 w-5 text-primary" />
            ) : (
              <Code className="h-5 w-5 text-primary" />
            )}
            {mode === "view"
              ? "View Document Type"
              : mode === "edit"
              ? "Edit Document Type"
              : "Add Document Type"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="label" className="text-sm font-medium leading-none">
              Label
            </Label>
            {mode === "view" ? (
              <div className="text-sm rounded-md bg-popover shadow-xs px-3 py-2">
                {documentType?.display_label}
              </div>
            ) : (
              <div className="space-y-1">
                <Input
                  id="label"
                  value={label}
                  onChange={handleLabelChange}
                  placeholder="Enter document type label"
                  className={errors.label ? "border-destructive" : ""}
                />
                {errors.label && (
                  <div className="text-xs text-destructive flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" />
                    {errors.label}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="value" className="text-sm font-medium leading-none">
              Value
            </Label>
            {mode === "view" ? (
              <>
                <div className="text-sm rounded-md bg-popover shadow-xs px-3 py-2 font-mono">
                  {documentType?.value}
                </div>
              </>
            ) : (
              <div className="space-y-1">
                <Input
                  id="value"
                  value={value}
                  readOnly
                  disabled
                  className="font-mono uppercase bg-popover shadow-xs cursor-not-allowed"
                />
                <div className="text-xs text-muted-foreground">
                  Value is automatically generated from label
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label
              htmlFor="description"
              className="text-sm font-medium leading-none"
            >
              Description
            </Label>
            {mode === "view" ? (
              <div className="text-sm rounded-md bg-popover shadow-xs px-3 py-2 min-h-[20vh] whitespace-pre-wrap">
                {documentType?.description || "No description available"}
              </div>
            ) : (
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Enter document type description (optional)"
                className="min-h-[20vh] resize-none"
              />
            )}
          </div>

          {mode === "view" && documentType && documentType.createdAt && (
            <div className="space-y-2">
              <Label className="text-sm font-medium leading-none">
                Created At
              </Label>
              <div className="text-sm rounded-md bg-popover shadow-xs px-3 py-2">
                {formatDate(documentType.createdAt)}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {mode === "view" ? "Close" : "Cancel"}
          </Button>
          {mode !== "view" && (
            <Button
              style={{ backgroundColor: "#40426b" }}
              onClick={handleSave}
              disabled={isSaving}
            >
              {isSaving ? "Saving..." : "Save"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
