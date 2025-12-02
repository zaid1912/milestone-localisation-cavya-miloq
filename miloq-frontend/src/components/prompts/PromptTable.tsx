import { useState, useEffect } from "react";
import { Edit2, Eye, Search } from "lucide-react";
import { toast } from "@/hooks/use-toast";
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

  useEffect(() => {
    const getPrompts = async () => {
      try {
        const data = await fetchPrompts();
        setPrompts(data);
        setFilteredPrompts(data);
      } catch (error) {
        console.error("Error fetching prompts:", error);
        toast({
          title: "Failed to load prompts",
          description: "Please try again.",
          variant: "destructive",
        });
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
      toast({
        title: "Prompt text cannot be empty",
        description: "Please enter some text for the prompt.",
        variant: "destructive",
      });
      throw new Error("Prompt text cannot be empty");
    }

    // Check if all required variables are present
    const usedVariables = extractVariables(updates.prompt_text);
    const missingVariables = currentPrompt.required_variables.filter(
      (v) => !usedVariables.includes(v)
    );

    if (missingVariables.length > 0) {
      toast({
        title: "Missing required variables",
        description: `Missing required variables: ${missingVariables.join(", ")}`,
        variant: "destructive",
      });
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

      toast({
        title: "Success",
        description: "Prompt updated successfully.",
      });

      // No need to refresh in React Router - state updates handle re-rendering
    } catch (error) {
      console.error("Error updating prompt:", error);
      toast({
        title: "Failed to update prompt",
        description:
          error instanceof Error
            ? error.message
            : "Failed to update prompt. Please try again.",
        variant: "destructive",
      });
      throw error;
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return <TableSkeleton />;
  }

  return (
    <div className="flex flex-col gap-6 h-full px-4 sm:px-6 max-w-full overflow-hidden">
      {filteredPrompts.length === 0 ? (
        <div className="text-center bg-white py-10 text-muted-foreground">
          {searchQuery
            ? "No prompts match your search"
            : "No prompts found. Add some prompts to get started."}
        </div>
      ) : (
        // Scrollable container
        <div className="overflow-y-auto h-[250px] pr-2 min-w-0">
          <div className="grid gap-3 sm:gap-4">
            {filteredPrompts.map((prompt) => (
              <div
                key={prompt.id}
                className="border bg-white rounded-lg p-3 sm:p-4 hover:border-primary/50 transition-colors min-w-0"
              >
                <div className="flex flex-col gap-3 sm:gap-4">
                  {/* Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm sm:text-base truncate">
                        {prompt.description}
                      </p>
                      <div className="mt-1 text-xs inline-flex items-center rounded-full px-2.5 py-0.5 font-medium bg-muted">
                        {prompt.type}
                      </div>
                    </div>
                    {/* Actions */}
                    <div className="flex flex-row gap-2 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 w-8 p-0"
                        onClick={() => handleView(prompt)}
                        disabled={savingId === prompt.id}
                        title="View"
                      >
                        <Eye className="h-3 w-3 sm:h-4 sm:w-4" />
                      </Button>
                      <Button
                        style={{ backgroundColor: "#40426b" }}
                        size="sm"
                        className="h-8 w-8 p-0"
                        onClick={() => handleEdit(prompt)}
                        disabled={savingId === prompt.id}
                        title="Edit"
                      >
                        <Edit2 className="h-3 w-3 sm:h-4 sm:w-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Content */}
                  <div className="border-t pt-3 min-w-0">
                    {savingId === prompt.id ? (
                      <div className="animate-pulse space-y-2">
                        <div className="h-4 bg-muted rounded w-3/4"></div>
                        <div className="h-4 bg-muted rounded w-1/2"></div>
                      </div>
                    ) : (
                      <div className="line-clamp-2 overflow-hidden min-w-0">
                        <PromptText text={prompt.prompt_text} />
                      </div>
                    )}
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
