"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Bot, Save, Settings, Plus } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface AIModel {
  id: number;
  provider_id: number;
  keyname: string;
  label: string;
  is_active: boolean;
  is_primary: boolean;
  is_fallback: boolean;
  description: string | null;
  temperature: number;
  temperature_glossary: number | null;
  temperature_analyser: number | null;
}

interface Settings {
  selectedModelKey: string;
}

interface TemperatureUpdate {
  modelId: number;
  temperature?: number;
  temperatureGlossary?: number;
  temperatureAnalyser?: number;
}

// Function to save settings to backend
const saveSettings = async (
  settings: Settings & { temperatureUpdates?: TemperatureUpdate[] }
): Promise<void> => {
  return apiRequest<
    void,
    Settings & { temperatureUpdates?: TemperatureUpdate[] }
  >({
    method: "POST",
    url: "/api/settings",
    body: settings,
  });
};

// Function to get settings from backend
const getSettings = async (): Promise<Settings> => {
  return apiRequest<Settings>({
    method: "GET",
    url: "/api/settings",
  });
};

// Function to fetch available AI models
const getAIModels = async (): Promise<AIModel[]> => {
  return apiRequest<AIModel[]>({
    method: "GET",
    url: "/api/ai-models",
  });
};

export default function SettingsPage() {
  const [selectedModelKey, setSelectedModelKey] = useState<string>("");
  const [aiModels, setAiModels] = useState<AIModel[]>([]);
  const [temperatureValues, setTemperatureValues] = useState<{
    [key: number]: {
      temperature: number;
      temperatureGlossary: number | null;
      temperatureAnalyser: number | null;
    };
  }>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("ai");
  const [isAddModelOpen, setIsAddModelOpen] = useState(false);
  const [isAddingModel, setIsAddingModel] = useState(false);
  const [newModel, setNewModel] = useState({
    provider_id: 0,
    keyname: "",
    label: "",
    temperature: 0.7,
    temperature_glossary: 1,
    temperature_analyser: 0.1,
  });
  const [modelToDeactivate, setModelToDeactivate] = useState<AIModel | null>(
    null
  );
  const [isDeactivating, setIsDeactivating] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const loadData = async () => {
      try {
        setIsLoading(true);
        // Fetch settings and models in parallel
        const [settings, models] = await Promise.all([
          getSettings(),
          getAIModels(),
        ]);

        setSelectedModelKey(settings.selectedModelKey);
        setAiModels(models);

        // Initialize temperature values
        const tempValues: {
          [key: number]: {
            temperature: number;
            temperatureGlossary: number | null;
            temperatureAnalyser: number | null;
          };
        } = {};
        models.forEach((model) => {
          tempValues[model.id] = {
            temperature: model.temperature,
            temperatureGlossary: model.temperature_glossary,
            temperatureAnalyser: model.temperature_analyser,
          };
        });
        setTemperatureValues(tempValues);
      } catch (error) {
        console.error("Error loading data:", error);
        toast.error("Failed to load settings or AI models");
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, []);

  const handleTemperatureChange = (
    modelId: number,
    field: "temperature" | "temperatureGlossary" | "temperatureAnalyser",
    value: string
  ) => {
    const numValue = parseFloat(value);
    if (isNaN(numValue) || numValue < 0 || numValue >= 1) return;

    setTemperatureValues((prev) => ({
      ...prev,
      [modelId]: {
        ...prev[modelId],
        [field]: numValue,
      },
    }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // Prepare temperature updates
      const temperatureUpdates: TemperatureUpdate[] = [];

      aiModels.forEach((model) => {
        const currentTemp = temperatureValues[model.id];
        if (
          currentTemp &&
          (currentTemp.temperature !== model.temperature ||
            currentTemp.temperatureGlossary !== model.temperature_glossary ||
            currentTemp.temperatureAnalyser !== model.temperature_analyser)
        ) {
          temperatureUpdates.push({
            modelId: model.id,
            temperature: currentTemp.temperature,
            temperatureGlossary: currentTemp.temperatureGlossary ?? undefined,
            temperatureAnalyser: currentTemp.temperatureAnalyser ?? undefined,
          });
        }
      });

      // Determine if primary model changed
      const currentPrimaryModel = aiModels.find((m) => m.is_primary);
      const primaryModelChanged =
        currentPrimaryModel?.keyname !== selectedModelKey;

      await saveSettings({
        selectedModelKey: primaryModelChanged ? selectedModelKey : "",
        temperatureUpdates:
          temperatureUpdates.length > 0 ? temperatureUpdates : undefined,
      });

      toast.success("Settings updated successfully");

      // Update local state
      if (primaryModelChanged) {
        setAiModels((prevModels) =>
          prevModels.map((model) => ({
            ...model,
            is_primary: model.keyname === selectedModelKey,
          }))
        );
      }

      // Update temperature values in local state
      setAiModels((prevModels) =>
        prevModels.map((model) => ({
          ...model,
          temperature:
            temperatureValues[model.id]?.temperature ?? model.temperature,
          temperature_glossary:
            temperatureValues[model.id]?.temperatureGlossary ??
            model.temperature_glossary,
          temperature_analyser:
            temperatureValues[model.id]?.temperatureAnalyser ??
            model.temperature_analyser,
        }))
      );

      router.refresh();
    } catch (error) {
      console.error("Error saving settings:", error);
      toast.error("Failed to save settings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetFallback = async (model: AIModel) => {
    try {
      await apiRequest({
        method: "POST",
        url: "/api/settings",
        body: {
          selectedFallbackModelKey: model.keyname,
          fallbackProviderId: model.provider_id,
        },
      });
      toast.success(`${model.label} set as fallback`);
      const models = await getAIModels();
      setAiModels(models);
    } catch (error) {
      console.error("Error setting fallback model:", error);
      toast.error(
        error instanceof Error ? error.message : "Failed to set fallback model",
      );
    }
  };

  const handleAddModel = async () => {
    if (!newModel.provider_id || !newModel.keyname.trim() || !newModel.label.trim()) {
      toast.error("Provider, model ID, and label are required");
      return;
    }
    setIsAddingModel(true);
    try {
      await apiRequest({
        method: "POST",
        url: "/api/ai-models",
        body: newModel,
      });
      toast.success(`${newModel.label} added successfully`);
      setIsAddModelOpen(false);
      setNewModel({
        provider_id: 0,
        keyname: "",
        label: "",
        temperature: 0.7,
        temperature_glossary: 1,
        temperature_analyser: 0.1,
      });
      const models = await getAIModels();
      setAiModels(models);
    } catch (error) {
      console.error("Error adding model:", error);
      toast.error(error instanceof Error ? error.message : "Failed to add model");
    } finally {
      setIsAddingModel(false);
    }
  };

  const handleDeactivate = async (model: AIModel) => {
    setIsDeactivating(true);
    try {
      await apiRequest({
        method: "POST",
        url: `/api/ai-models/${model.id}/deactivate`,
      });
      toast.success(`${model.label} deactivated`);
      setModelToDeactivate(null);
      const models = await getAIModels();
      setAiModels(models);
    } catch (error) {
      console.error("Error deactivating model:", error);
      toast.error(
        error instanceof Error ? error.message : "Failed to deactivate model"
      );
    } finally {
      setIsDeactivating(false);
    }
  };

  // Check if there are any changes to save
  const hasChanges = () => {
    const currentPrimaryModel = aiModels.find((m) => m.is_primary);
    const primaryModelChanged =
      currentPrimaryModel?.keyname !== selectedModelKey;

    const temperatureChanged = aiModels.some((model) => {
      const currentTemp = temperatureValues[model.id];
      return (
        currentTemp &&
        (currentTemp.temperature !== model.temperature ||
          currentTemp.temperatureGlossary !== model.temperature_glossary ||
          currentTemp.temperatureAnalyser !== model.temperature_analyser)
      );
    });

    return primaryModelChanged || temperatureChanged;
  };

  // Separate models by provider
  const claudeModels = aiModels.filter(
    (model) =>
      model.keyname.toLowerCase().includes("claude") ||
      model.label.toLowerCase().includes("claude")
  );

  const geminiModels = aiModels.filter(
    (model) =>
      model.keyname.toLowerCase().includes("gemini") ||
      model.label.toLowerCase().includes("gemini")
  );

  // Provider options for the Add Model form, derived from whatever
  // provider_ids already exist among the fetched models — avoids needing a
  // dedicated ai_provider lookup endpoint. Uses the same substring
  // heuristic the claudeModels/geminiModels filters above already rely on.
  const providerOptions = Array.from(
    new Map(
      aiModels.map((m) => {
        const isGemini =
          m.keyname.toLowerCase().includes("gemini") ||
          m.label.toLowerCase().includes("gemini");
        const isClaude =
          m.keyname.toLowerCase().includes("claude") ||
          m.label.toLowerCase().includes("claude");
        const name = isGemini ? "Gemini" : isClaude ? "Claude" : `Provider ${m.provider_id}`;
        return [m.provider_id, { provider_id: m.provider_id, name }];
      }),
    ).values(),
  );

  const renderModelSection = (models: AIModel[], title: string) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium text-foreground">{title}</h4>
      </div>

      <div className="space-y-4">
        {models.map((model) => (
          <div
            key={model.id}
            className={`border rounded-lg p-4 hover:bg-muted/50 transition-colors ${
              model.is_primary ? "bg-muted/20 border-primary/50" : ""
            }`}
          >
            <div className="flex items-start space-x-3 mb-4">
              <RadioGroupItem
                value={model.keyname}
                id={model.keyname}
                disabled={!model.is_active}
              />
              <div className="grid gap-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Label
                    htmlFor={model.keyname}
                    className={`font-medium cursor-pointer ${
                      !model.is_active ? "text-muted-foreground" : ""
                    }`}
                  >
                    {model.label}
                  </Label>
                  {model.is_primary && (
                    <span className="text-xs bg-primary text-white py-0.5 px-1.5 rounded-lg">
                      Primary
                    </span>
                  )}
                  {model.is_fallback && (
                    <span className="text-xs bg-amber-500 text-white py-0.5 px-1.5 rounded-lg">
                      Fallback
                    </span>
                  )}
                  {!model.is_primary && !model.is_fallback && model.is_active && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={(e) => {
                          e.preventDefault();
                          handleSetFallback(model);
                        }}
                      >
                        Set as fallback
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={(e) => {
                          e.preventDefault();
                          setModelToDeactivate(model);
                        }}
                      >
                        Deactivate
                      </Button>
                    </>
                  )}
                </div>

                {!model.is_active && (
                  <p className="text-xs text-muted-foreground">
                    This model is currently disabled
                  </p>
                )}
              </div>
            </div>

            {/* Temperature Controls */}
            <div className="pl-7 space-y-3 border-t pt-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label
                    htmlFor={`temp-${model.id}`}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Style Guide Temperature (0.0 - 1.0)
                  </Label>
                  <Input
                    id={`temp-${model.id}`}
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    value={
                      temperatureValues[model.id]?.temperature ??
                      model.temperature
                    }
                    onChange={(e) =>
                      handleTemperatureChange(
                        model.id,
                        "temperature",
                        e.target.value
                      )
                    }
                    className="h-8 text-sm"
                    disabled={!model.is_active}
                  />
                </div>

                <div className="space-y-2">
                  <Label
                    htmlFor={`temp-glossary-${model.id}`}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Glossary Temperature (0.0 - 1.0)
                  </Label>
                  <Input
                    id={`temp-glossary-${model.id}`}
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    value={
                      temperatureValues[model.id]?.temperatureGlossary ??
                      model.temperature_glossary ??
                      1
                    }
                    onChange={(e) =>
                      handleTemperatureChange(
                        model.id,
                        "temperatureGlossary",
                        e.target.value
                      )
                    }
                    className="h-8 text-sm"
                    disabled={!model.is_active}
                  />
                </div>

                <div className="space-y-2">
                  <Label
                    htmlFor={`temp-analyser-${model.id}`}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Analyser Temperature (0.0 - 1.0)
                  </Label>
                  <Input
                    id={`temp-analyser-${model.id}`}
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    value={
                      temperatureValues[model.id]?.temperatureAnalyser ??
                      model.temperature_analyser ??
                      0.1
                    }
                    onChange={(e) =>
                      handleTemperatureChange(
                        model.id,
                        "temperatureAnalyser",
                        e.target.value
                      )
                    }
                    className="h-8 text-sm"
                    disabled={!model.is_active}
                  />
                </div>
              </div>

              <div className="text-xs text-muted-foreground">
                <p>
                  • Lower values (0.0-0.3): More focused and deterministic
                  responses
                </p>
                <p>
                  • Higher values (0.7-1.0): More creative and varied responses
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <main className="container mx-auto pt-0">
      <div className="flex flex-col md:flex-row gap-6">
        <div className="md:w-full">
          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}
            className="w-full"
          >
            <CardTitle className="text-2xl font-bold pb-5">
              AI Providers
            </CardTitle>
            <Card>
              <CardContent className="p-0">
                <TabsContent value="general" className="p-6">
                  <div>
                    <h2 className="text-lg font-medium mb-2">
                      General Settings
                    </h2>
                    <p className="text-muted-foreground">
                      No general settings available yet.
                    </p>
                  </div>
                </TabsContent>

                <TabsContent value="ai" className="p-6">
                  <div>
                    <h2 className="text-lg font-medium mb-2 flex items-center gap-2">
                      <Bot className="h-5 w-5" />
                      AI Model Configuration
                    </h2>
                    <p className="text-sm text-muted-foreground mb-6">
                      Choose the primary language model for content generation
                      and configure temperature settings. Temperature controls
                      the randomness of the AI responses.
                    </p>

                    {isLoading ? (
                      <div className="flex items-center space-x-4">
                        <div className="h-6 w-6 animate-spin rounded-full border-b-2 border-primary"></div>
                        <p>Loading settings...</p>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        <div className="space-y-6">
                          <div>
                            <div className="flex items-center justify-between mb-4">
                              <h3 className="text-sm font-bold">
                                Available Providers
                              </h3>
                              <Dialog open={isAddModelOpen} onOpenChange={setIsAddModelOpen}>
                                <DialogTrigger asChild>
                                  <Button size="sm" className="flex items-center gap-1">
                                    <Plus className="h-4 w-4" />
                                    Add Model
                                  </Button>
                                </DialogTrigger>
                                <DialogContent>
                                  <DialogHeader>
                                    <DialogTitle>Add AI Model</DialogTitle>
                                  </DialogHeader>
                                  <div className="space-y-4">
                                    <div className="space-y-2">
                                      <Label htmlFor="new-model-provider">Provider</Label>
                                      <Select
                                        value={newModel.provider_id ? String(newModel.provider_id) : undefined}
                                        onValueChange={(value) =>
                                          setNewModel((prev) => ({ ...prev, provider_id: Number(value) }))
                                        }
                                      >
                                        <SelectTrigger id="new-model-provider">
                                          <SelectValue placeholder="Select a provider" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {providerOptions.map((p) => (
                                            <SelectItem key={p.provider_id} value={String(p.provider_id)}>
                                              {p.name}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                    <div className="space-y-2">
                                      <Label htmlFor="new-model-keyname">Model ID (keyname)</Label>
                                      <Input
                                        id="new-model-keyname"
                                        placeholder="e.g. claude-sonnet-5"
                                        value={newModel.keyname}
                                        onChange={(e) =>
                                          setNewModel((prev) => ({ ...prev, keyname: e.target.value }))
                                        }
                                      />
                                    </div>
                                    <div className="space-y-2">
                                      <Label htmlFor="new-model-label">Display label</Label>
                                      <Input
                                        id="new-model-label"
                                        placeholder="e.g. Claude Sonnet 5"
                                        value={newModel.label}
                                        onChange={(e) =>
                                          setNewModel((prev) => ({ ...prev, label: e.target.value }))
                                        }
                                      />
                                    </div>
                                    <div className="grid grid-cols-3 gap-3">
                                      <div className="space-y-2">
                                        <Label htmlFor="new-model-temp" className="text-xs">Style Guide Temp</Label>
                                        <Input
                                          id="new-model-temp"
                                          type="number"
                                          min="0"
                                          max="1"
                                          step="0.1"
                                          value={newModel.temperature}
                                          onChange={(e) =>
                                            setNewModel((prev) => ({ ...prev, temperature: parseFloat(e.target.value) }))
                                          }
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label htmlFor="new-model-temp-glossary" className="text-xs">Glossary Temp</Label>
                                        <Input
                                          id="new-model-temp-glossary"
                                          type="number"
                                          min="0"
                                          max="1"
                                          step="0.1"
                                          value={newModel.temperature_glossary}
                                          onChange={(e) =>
                                            setNewModel((prev) => ({ ...prev, temperature_glossary: parseFloat(e.target.value) }))
                                          }
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label htmlFor="new-model-temp-analyser" className="text-xs">Analyser Temp</Label>
                                        <Input
                                          id="new-model-temp-analyser"
                                          type="number"
                                          min="0"
                                          max="1"
                                          step="0.1"
                                          value={newModel.temperature_analyser}
                                          onChange={(e) =>
                                            setNewModel((prev) => ({ ...prev, temperature_analyser: parseFloat(e.target.value) }))
                                          }
                                        />
                                      </div>
                                    </div>
                                  </div>
                                  <DialogFooter>
                                    <Button
                                      onClick={handleAddModel}
                                      disabled={isAddingModel}
                                    >
                                      {isAddingModel ? "Validating & saving..." : "Add Model"}
                                    </Button>
                                  </DialogFooter>
                                </DialogContent>
                              </Dialog>
                            </div>
                            <RadioGroup
                              value={selectedModelKey}
                              onValueChange={setSelectedModelKey}
                              className="space-y-6"
                            >
                              {/* Claude Models Section */}
                              {claudeModels.length > 0 && (
                                <>
                                  {renderModelSection(
                                    claudeModels,
                                    "Claude Models"
                                  )}

                                  {geminiModels.length > 0 && (
                                    <div className="flex items-center my-6">
                                      <div className="flex-1 border-t border-border"></div>
                                      <div className="px-4 text-xs text-muted-foreground font-medium">
                                        OR
                                      </div>
                                      <div className="flex-1 border-t border-border"></div>
                                    </div>
                                  )}
                                </>
                              )}

                              {/* Gemini Models Section */}
                              {geminiModels.length > 0 &&
                                renderModelSection(
                                  geminiModels,
                                  "Gemini Models"
                                )}
                            </RadioGroup>
                          </div>

                          <div className="pt-4 border-t border-border">
                            <Button
                              onClick={handleSave}
                              disabled={
                                isSaving ||
                                isLoading ||
                                aiModels.length === 0 ||
                                !hasChanges()
                              }
                              style={{ backgroundColor: "#40426b" }}
                              className="flex items-center gap-2"
                            >
                              {isSaving ? (
                                <>
                                  <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-white"></div>
                                  Saving...
                                </>
                              ) : (
                                <>
                                  <Save className="h-4 w-4" />
                                  Save Changes
                                </>
                              )}
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </TabsContent>
              </CardContent>
            </Card>
          </Tabs>
        </div>
      </div>

      <AlertDialog
        open={modelToDeactivate !== null}
        onOpenChange={(open) => !open && setModelToDeactivate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Deactivate {modelToDeactivate?.label}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              It&apos;ll be hidden from AI Providers and can no longer be
              selected as primary or fallback for this provider. You can
              reactivate it later via Supabase if needed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeactivating}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeactivating}
              onClick={(e) => {
                e.preventDefault();
                if (modelToDeactivate) handleDeactivate(modelToDeactivate);
              }}
            >
              {isDeactivating ? "Deactivating..." : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
