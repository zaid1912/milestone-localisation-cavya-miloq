"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Edit2, Eye, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CardTitle } from "@/components/ui/card";
import { extractVariables, type Prompt } from "@/lib/data";
import { PromptText } from "./PromptText";
import { TableSkeleton } from "./TableSkeleton";
import { PromptModal } from "./PromptModal";
import { fetchPrompts, updatePrompt } from "@/app/services/prompts.service";

export default function PromptTable() {
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [filteredPrompts, setFilteredPrompts] = useState<Prompt[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"view" | "edit">("view");
  const [selectedPrompt, setSelectedPrompt] = useState<Prompt | null>(null);
  const router = useRouter();

  useEffect(() => {
    const getPrompts = async () => {
      try {
        const data = await fetchPrompts();
        setPrompts(data);
        setFilteredPrompts(data);
      } catch (error) {
        console.error("Error fetching prompts:", error);
        toast.error("Failed to load prompts. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    getPrompts();
  }, []);

  useEffect(() => {
    if (searchQuery.trim() === "") {
      setFilteredPrompts(prompts);
    } else {
      const query = searchQuery.toLowerCase();
      const filtered = prompts.filter(
        (prompt) =>
          prompt.description.toLowerCase().includes(query) ||
          prompt.prompt_text.toLowerCase().includes(query) ||
          prompt.type.toLowerCase().includes(query)
      );
      setFilteredPrompts(filtered);
    }
  }, [searchQuery, prompts]);

  const handleView = (prompt: Prompt) => {
    setSelectedPrompt(prompt);
    setModalMode("view");
    setModalOpen(true);
  };

  const handleEdit = (prompt: Prompt) => {
    setSelectedPrompt(prompt);
    setModalMode("edit");
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setSelectedPrompt(null);
  };

  const handleSave = async (
    id: string,
    updates: { prompt_text: string; description: string; ai_summary?: string }
  ) => {
    const currentPrompt = prompts.find((p) => p.id === id);
    if (!currentPrompt) return;

    if (!updates.prompt_text.trim()) {
      toast.error("Prompt text cannot be empty.");
      throw new Error("Prompt text cannot be empty");
    }

    // Check if all required variables are present
    const usedVariables = extractVariables(updates.prompt_text);
    const missingVariables = currentPrompt.required_variables.filter(
      (v) => !usedVariables.includes(v)
    );

    if (missingVariables.length > 0) {
      toast.error(`Missing required variables: ${missingVariables.join(", ")}`);
      throw new Error(
        `Missing required variables: ${missingVariables.join(", ")}`
      );
    }

    setSavingId(id);
    try {
      await updatePrompt(id, updates);

      const updatedPrompts = prompts.map((p) =>
        p.id === id ? { ...p, ...updates } : p
      );

      setPrompts(updatedPrompts);

      toast.success("Prompt updated successfully.");

      router.refresh();
    } catch (error) {
      console.error("Error updating prompt:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to update prompt. Please try again."
      );
      throw error;
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return <TableSkeleton />;
  }

  return (
    <div className="flex flex-col gap-6 h-full">
      <div className="flex items-center justify-between">
        <CardTitle className="text-2xl font-bold">Prompt Management</CardTitle>
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search prompts..."
            className="w-full bg-white pl-8"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {filteredPrompts.length === 0 ? (
        <div className="text-center bg-white py-10 text-muted-foreground">
          {searchQuery
            ? "No prompts match your search"
            : "No prompts found. Add some prompts to get started."}
        </div>
      ) : (
        // Scrollable container
        <div className="overflow-y-auto h-[calc(100vh-150px)] pr-2">
          <div className="grid gap-4">
            {filteredPrompts.map((prompt) => (
              <div
                key={prompt.id}
                className="border bg-white rounded-lg p-4 hover:border-primary/50 transition-colors"
              >
                <div className="flex flex-col md:flex-row gap-4">
                  <div className="md:w-2/12">
                    <p className="font-semibold text-base">
                      {prompt.description}
                    </p>
                    <div className="mt-1 text-xs inline-flex items-center rounded-full px-2.5 py-0.5 font-medium bg-muted">
                      {prompt.type}
                    </div>
                  </div>
                  <div className="md:w-3/4 border-l pl-4">
                    {savingId === prompt.id ? (
                      <div className="animate-pulse space-y-2">
                        <div className="h-4 bg-muted rounded w-3/4"></div>
                        <div className="h-4 bg-muted rounded w-1/2"></div>
                      </div>
                    ) : (
                      <div className="line-clamp-2 overflow-hidden">
                        <PromptText text={prompt.prompt_text} />
                      </div>
                    )}
                  </div>
                  <div className="md:w-1/12 flex flex-row md:flex-row gap-2 justify-end items-center">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 w-9 p-0"
                      onClick={() => handleView(prompt)}
                      disabled={savingId === prompt.id}
                      title="View"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      style={{ backgroundColor: "#40426b" }}
                      size="sm"
                      className="h-9 w-9 p-0"
                      onClick={() => handleEdit(prompt)}
                      disabled={savingId === prompt.id}
                      title="Edit"
                    >
                      <Edit2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <PromptModal
        prompt={selectedPrompt}
        mode={modalMode}
        isOpen={modalOpen}
        onClose={handleCloseModal}
        onSave={handleSave}
      />
    </div>
  );
}
