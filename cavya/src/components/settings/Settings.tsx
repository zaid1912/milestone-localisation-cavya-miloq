"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Bot, Save, Settings } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface AIModel {
  id: number;
  provider_id: number;
  keyname: string;
  label: string;
  is_active: boolean;
  is_primary: boolean;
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
                <Label
                  htmlFor={model.keyname}
                  className={`font-medium cursor-pointer ${
                    !model.is_active ? "text-muted-foreground" : ""
                  }`}
                >
                  {model.label}
                  {model.is_primary && (
                    <span className="ml-2 text-xs bg-primary text-white py-0.5 px-1.5 rounded-lg">
                      Primary
                    </span>
                  )}
                </Label>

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
                            <h3 className="text-sm font-bold mb-4">
                              Available Providers
                            </h3>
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
    </main>
  );
}
