import { useState, useEffect } from "react";
import { usePageTitle } from "@/hooks/usePageTitle";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  Sparkles,
  FileText,
  Plus,
  Edit2,
  Trash2,
  Copy,
  Save,
  AlertCircle,
  Check,
} from "lucide-react";
import { aiProvidersApi, AIProvider as APIAIProvider, AppSettings } from "@/lib/api";

// Use APIAIProvider as the main interface

interface Prompt {
  id: string;
  name: string;
  description: string;
  content: string;
  category: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export default function Settings() {
  usePageTitle("Settings");

  // AI Provider Management State - Loaded from API
  const [aiProviders, setAiProviders] = useState<APIAIProvider[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [isLoadingProviders, setIsLoadingProviders] = useState(true);
  const [autoSwitchEnabled, setAutoSwitchEnabled] = useState(true);
  const [isAddProviderOpen, setIsAddProviderOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<APIAIProvider | null>(
    null,
  );
  const [providerForm, setProviderForm] = useState({
    name: "",
    provider: "",
    description: "",
    apiKey: "",
    endpoint: "",
    model: "",
    temperature: 0.7,
    maxTokens: 4096,
    topP: 1,
  });

  // Prompt Management State
  const [prompts, setPrompts] = useState<Prompt[]>([
    {
      id: "1",
      name: "QA Analysis Prompt",
      description: "Main prompt for analyzing translation quality",
      content:
        "Analyze the following translation for quality issues:\n\nSource: {source}\nTarget: {target}\n\nCheck for:\n1. Accuracy\n2. Completeness\n3. Terminology consistency\n4. Grammar and style\n5. Cultural appropriateness",
      category: "Quality Assurance",
      isActive: true,
      createdAt: "2024-01-15",
      updatedAt: "2024-01-20",
    },
    {
      id: "2",
      name: "Terminology Check",
      description: "Focused prompt for terminology validation",
      content:
        "Validate terminology consistency in the translation:\n\nSource: {source}\nTarget: {target}\nGlossary: {glossary}\n\nEnsure all technical terms match the provided glossary.",
      category: "Terminology",
      isActive: true,
      createdAt: "2024-01-10",
      updatedAt: "2024-01-18",
    },
    {
      id: "3",
      name: "Style Guide Compliance",
      description: "Check translation against style guide requirements",
      content:
        "Review the translation for style guide compliance:\n\nSource: {source}\nTarget: {target}\nStyle Guide: {styleGuide}\n\nVerify tone, formatting, and brand voice consistency.",
      category: "Style",
      isActive: false,
      createdAt: "2024-01-12",
      updatedAt: "2024-01-12",
    },
  ]);

  const [isAddPromptOpen, setIsAddPromptOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<Prompt | null>(null);
  const [promptForm, setPromptForm] = useState({
    name: "",
    description: "",
    content: "",
    category: "Quality Assurance",
  });

  // AI Provider Management Functions
  const handleAddProvider = () => {
    const newProvider: AIProvider = {
      id: Date.now().toString(),
      name: providerForm.name,
      provider: providerForm.provider.toLowerCase(),
      description: providerForm.description,
      apiKey: providerForm.apiKey,
      endpoint: providerForm.endpoint,
      model: providerForm.model,
      isActive: false,
      isDefault: false,
      config: {
        temperature: providerForm.temperature,
        maxTokens: providerForm.maxTokens,
        topP: providerForm.topP,
      },
    };

    setAiProviders([...aiProviders, newProvider]);
    setProviderForm({
      name: "",
      provider: "",
      description: "",
      apiKey: "",
      endpoint: "",
      model: "",
      temperature: 0.7,
      maxTokens: 4096,
      topP: 1,
    });
    setIsAddProviderOpen(false);

    toast({
      title: "Provider Added",
      description: `${newProvider.name} has been added successfully.`,
    });
  };

  const handleUpdateProvider = () => {
    if (!editingProvider) return;

    setAiProviders(
      aiProviders.map((p) =>
        p.id === editingProvider.id ? editingProvider : p,
      ),
    );

    toast({
      title: "Provider Updated",
      description: `${editingProvider.name} has been updated successfully.`,
    });

    setEditingProvider(null);
  };

  const handleDeleteProvider = (id: string) => {
    const provider = aiProviders.find((p) => p.id === id);

    setAiProviders(aiProviders.filter((p) => p.id !== id));

    toast({
      title: "Provider Deleted",
      description: `${provider?.name} has been deleted.`,
      variant: "destructive",
    });
  };

  const handleToggleProvider = (id: string) => {
    setAiProviders(
      aiProviders.map((p) =>
        p.id === id ? { ...p, isActive: !p.isActive } : p,
      ),
    );
  };

  const handleSaveAISettings = () => {
    toast({
      title: "AI Settings Saved",
      description:
        "Your AI provider preferences have been updated successfully.",
    });
  };

  // Prompt Management Functions
  const handleAddPrompt = () => {
    const newPrompt: Prompt = {
      id: Date.now().toString(),
      name: promptForm.name,
      description: promptForm.description,
      content: promptForm.content,
      category: promptForm.category,
      isActive: true,
      createdAt: new Date().toISOString().split("T")[0],
      updatedAt: new Date().toISOString().split("T")[0],
    };

    setPrompts([...prompts, newPrompt]);
    setPromptForm({
      name: "",
      description: "",
      content: "",
      category: "Quality Assurance",
    });
    setIsAddPromptOpen(false);

    toast({
      title: "Prompt Added",
      description: `"${newPrompt.name}" has been added successfully.`,
    });
  };

  const handleUpdatePrompt = () => {
    if (!editingPrompt) return;

    setPrompts(
      prompts.map((p) =>
        p.id === editingPrompt.id
          ? {
              ...editingPrompt,
              updatedAt: new Date().toISOString().split("T")[0],
            }
          : p,
      ),
    );

    toast({
      title: "Prompt Updated",
      description: `"${editingPrompt.name}" has been updated successfully.`,
    });

    setEditingPrompt(null);
  };

  const handleDeletePrompt = (id: string) => {
    const prompt = prompts.find((p) => p.id === id);
    setPrompts(prompts.filter((p) => p.id !== id));

    toast({
      title: "Prompt Deleted",
      description: `"${prompt?.name}" has been deleted.`,
      variant: "destructive",
    });
  };

  const handleTogglePrompt = (id: string) => {
    setPrompts(
      prompts.map((p) => (p.id === id ? { ...p, isActive: !p.isActive } : p)),
    );
  };

  const handleDuplicatePrompt = (prompt: Prompt) => {
    const newPrompt: Prompt = {
      ...prompt,
      id: Date.now().toString(),
      name: `${prompt.name} (Copy)`,
      createdAt: new Date().toISOString().split("T")[0],
      updatedAt: new Date().toISOString().split("T")[0],
    };

    setPrompts([...prompts, newPrompt]);

    toast({
      title: "Prompt Duplicated",
      description: `"${newPrompt.name}" has been created.`,
    });
  };

  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold">Settings</h1>
          <p className="text-muted-foreground">
            Manage AI providers and prompt templates
          </p>
        </div>
      </div>

      <Tabs defaultValue="ai-providers" className="space-y-4">
        <TabsList>
          <TabsTrigger value="ai-providers" className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            AI Providers
          </TabsTrigger>
          <TabsTrigger value="prompts" className="flex items-center gap-2">
            <FileText className="h-4 w-4" />
            Prompt Management
          </TabsTrigger>
        </TabsList>

        <TabsContent value="ai-providers" className="space-y-4">
          {/* Static Data Warning Banner */}
          <Alert className="border-warning bg-warning/10">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Demo Mode</AlertTitle>
            <AlertDescription>
              This settings page is currently in demo mode. All changes are
              saved locally and will not affect actual API configurations.
            </AlertDescription>
          </Alert>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>AI Provider Configuration</CardTitle>
                  <CardDescription>
                    Manage your AI providers for QA analysis. By default, we use
                    both Claude and Gemini for best accuracy.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-2 px-3 py-1 bg-muted rounded-md">
                    <Switch
                      checked={dualModeEnabled}
                      onCheckedChange={setDualModeEnabled}
                    />
                    <Label className="text-sm cursor-pointer">
                      Dual AI Mode
                    </Label>
                    {dualModeEnabled && (
                      <Badge variant="success" className="ml-2">
                        Active
                      </Badge>
                    )}
                  </div>
                  <Dialog
                    open={isAddProviderOpen}
                    onOpenChange={setIsAddProviderOpen}
                  >
                    <DialogTrigger asChild>
                      <Button>
                        <Plus className="h-4 w-4 mr-2" />
                        Add Provider
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-2xl">
                      <DialogHeader>
                        <DialogTitle>Add AI Provider</DialogTitle>
                        <DialogDescription>
                          Configure a new AI provider for QA analysis
                        </DialogDescription>
                      </DialogHeader>
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label htmlFor="provider-name">Provider Name</Label>
                            <Input
                              id="provider-name"
                              value={providerForm.name}
                              onChange={(e) =>
                                setProviderForm({
                                  ...providerForm,
                                  name: e.target.value,
                                })
                              }
                              placeholder="e.g., Custom GPT-4"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="provider-type">Provider Type</Label>
                            <Input
                              id="provider-type"
                              value={providerForm.provider}
                              onChange={(e) =>
                                setProviderForm({
                                  ...providerForm,
                                  provider: e.target.value,
                                })
                              }
                              placeholder="e.g., openai, anthropic"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="provider-desc">Description</Label>
                          <Input
                            id="provider-desc"
                            value={providerForm.description}
                            onChange={(e) =>
                              setProviderForm({
                                ...providerForm,
                                description: e.target.value,
                              })
                            }
                            placeholder="Brief description of the provider"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label htmlFor="api-key">API Key</Label>
                            <Input
                              id="api-key"
                              type="password"
                              value={providerForm.apiKey}
                              onChange={(e) =>
                                setProviderForm({
                                  ...providerForm,
                                  apiKey: e.target.value,
                                })
                              }
                              placeholder="Your API key"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="model">Model</Label>
                            <Input
                              id="model"
                              value={providerForm.model}
                              onChange={(e) =>
                                setProviderForm({
                                  ...providerForm,
                                  model: e.target.value,
                                })
                              }
                              placeholder="e.g., gpt-4-turbo"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="endpoint">
                            API Endpoint (Optional)
                          </Label>
                          <Input
                            id="endpoint"
                            value={providerForm.endpoint}
                            onChange={(e) =>
                              setProviderForm({
                                ...providerForm,
                                endpoint: e.target.value,
                              })
                            }
                            placeholder="https://api.example.com/v1"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Model Configuration</Label>
                          <div className="grid grid-cols-3 gap-4">
                            <div className="space-y-2">
                              <Label htmlFor="temperature" className="text-sm">
                                Temperature
                              </Label>
                              <Input
                                id="temperature"
                                type="number"
                                step="0.1"
                                min="0"
                                max="2"
                                value={providerForm.temperature}
                                onChange={(e) =>
                                  setProviderForm({
                                    ...providerForm,
                                    temperature: parseFloat(e.target.value),
                                  })
                                }
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="max-tokens" className="text-sm">
                                Max Tokens
                              </Label>
                              <Input
                                id="max-tokens"
                                type="number"
                                value={providerForm.maxTokens}
                                onChange={(e) =>
                                  setProviderForm({
                                    ...providerForm,
                                    maxTokens: parseInt(e.target.value),
                                  })
                                }
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="top-p" className="text-sm">
                                Top P
                              </Label>
                              <Input
                                id="top-p"
                                type="number"
                                step="0.1"
                                min="0"
                                max="1"
                                value={providerForm.topP}
                                onChange={(e) =>
                                  setProviderForm({
                                    ...providerForm,
                                    topP: parseFloat(e.target.value),
                                  })
                                }
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                      <DialogFooter>
                        <Button
                          variant="outline"
                          onClick={() => setIsAddProviderOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button onClick={handleAddProvider}>
                          Add Provider
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {dualModeEnabled && (
                  <Alert className="border-success bg-success/10">
                    <Check className="h-4 w-4" />
                    <AlertTitle>Dual AI Mode Active</AlertTitle>
                    <AlertDescription>
                      Using both Claude and Gemini for enhanced accuracy. Both
                      providers will analyze content simultaneously for best
                      results.
                    </AlertDescription>
                  </Alert>
                )}

                {aiProviders.map((provider) => (
                  <div
                    key={provider.id}
                    className={`border rounded-lg p-4 ${dualModeEnabled && (provider.id === "1" || provider.id === "2") ? "border-success bg-success/5" : ""}`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold">{provider.name}</h3>
                          {dualModeEnabled &&
                            (provider.id === "1" || provider.id === "2") && (
                              <Badge variant="success">In Use</Badge>
                            )}
                          <Badge
                            variant={
                              provider.isActive ? "success" : "secondary"
                            }
                          >
                            {provider.isActive ? "Active" : "Inactive"}
                          </Badge>
                          <Badge variant="outline">{provider.provider}</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {provider.description}
                        </p>
                        <div className="grid grid-cols-2 gap-4 mt-3">
                          <div className="space-y-1">
                            <Label className="text-xs">API Key</Label>
                            <div className="flex items-center gap-2">
                              <Input
                                type="password"
                                value={provider.apiKey}
                                readOnly
                                className="text-xs"
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Model</Label>
                            <Input
                              value={provider.model || "Default"}
                              readOnly
                              className="text-xs"
                            />
                          </div>
                        </div>
                        {provider.config && (
                          <div className="flex items-center gap-4 text-xs text-muted-foreground mt-2">
                            <span>
                              Temperature: {provider.config.temperature}
                            </span>
                            <span>Max Tokens: {provider.config.maxTokens}</span>
                            <span>Top P: {provider.config.topP}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggleProvider(provider.id)}
                        >
                          <Switch checked={provider.isActive} />
                        </Button>
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingProvider(provider)}
                            >
                              <Edit2 className="h-4 w-4" />
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="max-w-2xl">
                            <DialogHeader>
                              <DialogTitle>Edit Provider</DialogTitle>
                            </DialogHeader>
                            {editingProvider && (
                              <div className="space-y-4">
                                <div className="grid grid-cols-2 gap-4">
                                  <div className="space-y-2">
                                    <Label>Provider Name</Label>
                                    <Input
                                      value={editingProvider.name}
                                      onChange={(e) =>
                                        setEditingProvider({
                                          ...editingProvider,
                                          name: e.target.value,
                                        })
                                      }
                                    />
                                  </div>
                                  <div className="space-y-2">
                                    <Label>Model</Label>
                                    <Input
                                      value={editingProvider.model}
                                      onChange={(e) =>
                                        setEditingProvider({
                                          ...editingProvider,
                                          model: e.target.value,
                                        })
                                      }
                                    />
                                  </div>
                                </div>
                                <div className="space-y-2">
                                  <Label>Description</Label>
                                  <Input
                                    value={editingProvider.description}
                                    onChange={(e) =>
                                      setEditingProvider({
                                        ...editingProvider,
                                        description: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>API Key</Label>
                                  <Input
                                    type="password"
                                    value={editingProvider.apiKey}
                                    onChange={(e) =>
                                      setEditingProvider({
                                        ...editingProvider,
                                        apiKey: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                              </div>
                            )}
                            <DialogFooter>
                              <Button
                                variant="outline"
                                onClick={() => setEditingProvider(null)}
                              >
                                Cancel
                              </Button>
                              <Button onClick={handleUpdateProvider}>
                                Save Changes
                              </Button>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteProvider(provider.id)}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex items-center justify-between p-4 border rounded-lg bg-muted/50">
                <div className="space-y-0.5">
                  <Label htmlFor="auto-switch">Automatic Failover</Label>
                  <div className="text-sm text-muted-foreground">
                    Automatically switch to backup provider if primary fails
                  </div>
                </div>
                <Switch
                  id="auto-switch"
                  checked={autoSwitchEnabled}
                  onCheckedChange={setAutoSwitchEnabled}
                />
              </div>

              <div className="flex justify-end mt-4">
                <Button onClick={handleSaveAISettings}>
                  <Save className="h-4 w-4 mr-2" />
                  Save Configuration
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="prompts" className="space-y-4">
          {/* Static Data Warning Banner */}
          <Alert className="border-warning bg-warning/10">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Demo Mode</AlertTitle>
            <AlertDescription>
              Prompt templates are currently in demo mode. Changes are saved
              locally for demonstration purposes.
            </AlertDescription>
          </Alert>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Prompt Templates</CardTitle>
                  <CardDescription>
                    Manage and customize your QA analysis prompts
                  </CardDescription>
                </div>
                <Dialog
                  open={isAddPromptOpen}
                  onOpenChange={setIsAddPromptOpen}
                >
                  <DialogTrigger asChild>
                    <Button>
                      <Plus className="h-4 w-4 mr-2" />
                      Add Prompt
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl">
                    <DialogHeader>
                      <DialogTitle>Add New Prompt</DialogTitle>
                      <DialogDescription>
                        Create a new prompt template for QA analysis
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="prompt-name">Name</Label>
                        <Input
                          id="prompt-name"
                          value={promptForm.name}
                          onChange={(e) =>
                            setPromptForm({
                              ...promptForm,
                              name: e.target.value,
                            })
                          }
                          placeholder="Enter prompt name"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="prompt-desc">Description</Label>
                        <Input
                          id="prompt-desc"
                          value={promptForm.description}
                          onChange={(e) =>
                            setPromptForm({
                              ...promptForm,
                              description: e.target.value,
                            })
                          }
                          placeholder="Brief description of the prompt"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="prompt-category">Category</Label>
                        <select
                          id="prompt-category"
                          className="w-full px-3 py-2 border rounded-md"
                          value={promptForm.category}
                          onChange={(e) =>
                            setPromptForm({
                              ...promptForm,
                              category: e.target.value,
                            })
                          }
                        >
                          <option value="Quality Assurance">
                            Quality Assurance
                          </option>
                          <option value="Terminology">Terminology</option>
                          <option value="Style">Style</option>
                          <option value="Custom">Custom</option>
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="prompt-content">Prompt Content</Label>
                        <Textarea
                          id="prompt-content"
                          value={promptForm.content}
                          onChange={(e) =>
                            setPromptForm({
                              ...promptForm,
                              content: e.target.value,
                            })
                          }
                          placeholder="Enter your prompt template..."
                          rows={8}
                        />
                        <p className="text-xs text-muted-foreground">
                          Use variables like {"{source}"}, {"{target}"},{" "}
                          {"{glossary}"} for dynamic content
                        </p>
                      </div>
                    </div>
                    <DialogFooter>
                      <Button
                        variant="outline"
                        onClick={() => setIsAddPromptOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button onClick={handleAddPrompt}>Add Prompt</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {prompts.map((prompt) => (
                  <div key={prompt.id} className="border rounded-lg p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold">{prompt.name}</h3>
                          <Badge
                            variant={prompt.isActive ? "success" : "secondary"}
                          >
                            {prompt.isActive ? "Active" : "Inactive"}
                          </Badge>
                          <Badge variant="outline">{prompt.category}</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {prompt.description}
                        </p>
                        <div className="bg-muted p-3 rounded-md">
                          <pre className="text-xs whitespace-pre-wrap">
                            {prompt.content.substring(0, 150)}...
                          </pre>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          <span>Created: {prompt.createdAt}</span>
                          <span>Updated: {prompt.updatedAt}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleTogglePrompt(prompt.id)}
                        >
                          <Switch checked={prompt.isActive} />
                        </Button>
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingPrompt(prompt)}
                            >
                              <Edit2 className="h-4 w-4" />
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="max-w-2xl">
                            <DialogHeader>
                              <DialogTitle>Edit Prompt</DialogTitle>
                            </DialogHeader>
                            {editingPrompt && (
                              <div className="space-y-4">
                                <div className="space-y-2">
                                  <Label>Name</Label>
                                  <Input
                                    value={editingPrompt.name}
                                    onChange={(e) =>
                                      setEditingPrompt({
                                        ...editingPrompt,
                                        name: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>Description</Label>
                                  <Input
                                    value={editingPrompt.description}
                                    onChange={(e) =>
                                      setEditingPrompt({
                                        ...editingPrompt,
                                        description: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>Content</Label>
                                  <Textarea
                                    value={editingPrompt.content}
                                    onChange={(e) =>
                                      setEditingPrompt({
                                        ...editingPrompt,
                                        content: e.target.value,
                                      })
                                    }
                                    rows={8}
                                  />
                                </div>
                              </div>
                            )}
                            <DialogFooter>
                              <Button
                                variant="outline"
                                onClick={() => setEditingPrompt(null)}
                              >
                                Cancel
                              </Button>
                              <Button onClick={handleUpdatePrompt}>
                                Save Changes
                              </Button>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDuplicatePrompt(prompt)}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeletePrompt(prompt.id)}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
