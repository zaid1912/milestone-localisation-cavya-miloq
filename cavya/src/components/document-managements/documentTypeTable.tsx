"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Edit2, Eye, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CardTitle } from "@/components/ui/card";
import { type DocumentType } from "@/lib/document-types";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TableSkeleton } from "../prompts/TableSkeleton";
import { DocumentTypeModal } from "./documentTypeModal";
import { glossaryDocumentOptionsService } from "@/app/services/glossary.service";

export default function DocumentTypeTable() {
  const [documentTypes, setDocumentTypes] = useState<DocumentType[]>([]);
  const [filteredDocumentTypes, setFilteredDocumentTypes] = useState<
    DocumentType[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"view" | "edit" | "add">("view");
  const [selectedDocumentType, setSelectedDocumentType] =
    useState<DocumentType | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const fetchDocumentTypes = async () => {
      try {
        const data = await glossaryDocumentOptionsService.getDocumentOptions();
        setDocumentTypes(data);
        setFilteredDocumentTypes(data);
      } catch (error) {
        console.error("Error fetching document types:", error);
        toast.error("Failed to load document types. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    fetchDocumentTypes();
  }, []);

  useEffect(() => {
    if (searchQuery.trim() === "") {
      setFilteredDocumentTypes(documentTypes);
    } else {
      const query = searchQuery.toLowerCase();
      const filtered = documentTypes.filter(
        (docType) =>
          docType.display_label.toLowerCase().includes(query) ||
          docType.value.toLowerCase().includes(query) ||
          (docType.description &&
            docType.description.toLowerCase().includes(query))
      );
      setFilteredDocumentTypes(filtered);
    }
  }, [searchQuery, documentTypes]);

  const handleView = (docType: DocumentType) => {
    setSelectedDocumentType(docType);
    setModalMode("view");
    setModalOpen(true);
  };

  const handleEdit = (docType: DocumentType) => {
    setSelectedDocumentType(docType);
    setModalMode("edit");
    setModalOpen(true);
  };

  const handleAdd = () => {
    setSelectedDocumentType(null);
    setModalMode("add");
    setModalOpen(true);
  };

  const handleDelete = (id: string) => {
    setDeletingId(id);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!deletingId) return;

    try {
      await glossaryDocumentOptionsService.deleteDocumentOptions(deletingId);
      setDocumentTypes(
        documentTypes.filter((dt) => dt.glossary_document_id !== deletingId)
      );
      toast.success("Document type deleted successfully.");
      router.refresh();
    } catch (error) {
      console.error("Error deleting document type:", error);
      toast.error("Failed to delete document type. Please try again.");
    } finally {
      setDeleteDialogOpen(false);
      setDeletingId(null);
    }
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setSelectedDocumentType(null);
  };

  const handleSave = async (data: {
    label: string;
    value: string;
    description: string;
  }) => {
    try {
      if (modalMode === "add") {
        const payload = {
          display_label: data.label,
          value: data.value,
          description: data.description || "",
        };

        const newDocType =
          await glossaryDocumentOptionsService.postDocumentOptions(payload);

        const formattedDocType: DocumentType = {
          glossary_document_id:
            newDocType.id || newDocType.glossary_document_id,
          display_label: newDocType.display_label,
          value: newDocType.value,
          description: data.description,
          createdAt: newDocType.createdAt || new Date().toISOString(),
        };

        setDocumentTypes([...documentTypes, formattedDocType]);
        toast.success("Document type added successfully.");
      } else if (modalMode === "edit" && selectedDocumentType) {
        const payload = {
          display_label: data.label,
          value: data.value,
          glossary_document_id: selectedDocumentType.glossary_document_id,
          description: data.description || "",
        };

        const updatedDocType =
          await glossaryDocumentOptionsService.updateDocumentOptions(payload);

        const formattedDocType: DocumentType = {
          glossary_document_id:
            updatedDocType.id || updatedDocType.glossary_document_id,
          display_label: updatedDocType.display_label,
          value: updatedDocType.value,
          description: data.description,
          createdAt: updatedDocType.createdAt || new Date().toISOString(),
        };

        setDocumentTypes(
          documentTypes.map((dt) =>
            dt.glossary_document_id === formattedDocType.glossary_document_id
              ? formattedDocType
              : dt
          )
        );
        toast.success("Document type updated successfully.");
      }

      handleCloseModal();
      router.refresh();
      return true;
    } catch (error) {
      console.error("Error saving document type:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to save document type. Please try again."
      );
      return false;
    }
  };

  if (loading) {
    return <TableSkeleton />;
  }

  return (
    <div className="flex flex-col h-[calc(100vh-90px)] overflow-hidden">
      <div className="flex items-center justify-between pb-4 shrink-0">
        <CardTitle className="text-2xl font-bold">Document Types</CardTitle>
        <div className="flex items-center gap-4">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search document types..."
              className="w-full pl-8 bg-white"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Button
            style={{ backgroundColor: "#40426b" }}
            className="flex items-center gap-1"
            onClick={handleAdd}
          >
            <Plus className="h-4 w-4 mr-1" /> Add New
          </Button>
        </div>
      </div>
      <div className="overflow-y-auto flex-1 pr-1">
        {filteredDocumentTypes.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground bg-white">
            {searchQuery
              ? "No document types match your search"
              : "No document types found. Add some to get started."}
          </div>
        ) : (
          <div className="grid gap-4 pr-1">
            {filteredDocumentTypes.map((docType) => (
              <div
                key={docType.glossary_document_id}
                className="border bg-white rounded-lg p-4 hover:border-primary/50 transition-colors"
              >
                <div className="flex flex-col md:flex-row gap-4">
                  <div className="md:w-1/4">
                    <h3 className="font-semibold text-base">
                      {docType.display_label}
                    </h3>
                    <div className="mt-1 text-xs inline-flex items-center rounded-full px-2.5 py-0.5 font-medium bg-muted">
                      {docType.value}
                    </div>
                  </div>
                  <div className="md:w-2/3 max-h-[80px] overflow-y-auto border-l pl-4">
                    <p className="line-clamp-2 overflow-hidden whitespace-pre-wrap">
                      {docType.description || "No description available"}
                    </p>
                  </div>
                  <div className="flex flex-row md:flex-row gap-2 justify-end items-center">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 w-9 p-0"
                      onClick={() => handleView(docType)}
                      title="View"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      style={{ backgroundColor: "#40426b" }}
                      size="sm"
                      className="h-9 w-9 p-0"
                      onClick={() => handleEdit(docType)}
                      title="Edit"
                    >
                      <Edit2 className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 w-9 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => handleDelete(docType.glossary_document_id)}
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <DocumentTypeModal
        documentType={selectedDocumentType}
        mode={modalMode}
        isOpen={modalOpen}
        onClose={handleCloseModal}
        onSave={handleSave}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Are you sure you want to delete this document type?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the
              document type.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
