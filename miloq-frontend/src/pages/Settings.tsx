import { useState, useEffect, Suspense } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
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
import { toast } from "@/hooks/use-toast";
import {
  Sparkles,
  Check,
  Loader2,
  MessageSquare,
  Users,
  CheckCircle2,
  Contact,
  Plus,
} from "lucide-react";
import { aiProvidersApi, AppSettings, AIProvider } from "@/lib/api";
import PromptTable from "@/components/prompts/PromptTable";
import { TableSkeleton } from "@/components/prompts/TableSkeleton";
import UserManagement from "@/components/users/UserManagement";
import ClientManagement from "@/components/clients/ClientManagement";

// Which vendor a provider row belongs to, inferred the same way the
// backend does (provider_key substring match) — there's no explicit
// vendor column on ai_providers.
function vendorOf(provider: AIProvider): "claude" | "gemini" | null {
  const key = provider.providerKey.toLowerCase();
  if (key.includes("claude")) return "claude";
  if (key.includes("gemini")) return "gemini";
  return null;
}

export default function Settings() {
  usePageTitle("Settings");

  // State
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [providers, setProviders] = useState<AIProvider[]>([]);
  const [isLoadingProviders, setIsLoadingProviders] = useState(true);
  const [isUpdatingSettings, setIsUpdatingSettings] = useState(false);
  const [isAddProviderOpen, setIsAddProviderOpen] = useState(false);
  const [isAddingProvider, setIsAddingProvider] = useState(false);
  const [newProvider, setNewProvider] = useState({
    name: "",
    vendor: "" as "" | "claude" | "gemini",
    modelName: "",
    description: "",
    temperature: 0.1,
  });
  const [providerToDeactivate, setProviderToDeactivate] =
    useState<AIProvider | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);

  // Load data on component mount
  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setIsLoadingProviders(true);
    try {
      const [settings, allProviders] = await Promise.all([
        aiProvidersApi.getAppSettings(),
        aiProvidersApi.getAllProviders(),
      ]);
      setAppSettings(settings);
      setProviders(allProviders);
    } catch (error) {
      console.error("Failed to load app settings:", error);
      toast({
        title: "Failed to load settings",
        description: "Please refresh the page to try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoadingProviders(false);
    }
  };

  const claudeProviders = providers.filter((p) => vendorOf(p) === "claude");
  const geminiProviders = providers.filter((p) => vendorOf(p) === "gemini");

  const handleSetPrimary = async (provider: AIProvider) => {
    const vendor = vendorOf(provider);
    if (!vendor || !appSettings) return;
    setIsUpdatingSettings(true);
    try {
      // Promoting the current fallback straight to primary would otherwise
      // leave it set as both (the fallback field is untouched by default,
      // and it still equals the incoming primary) — the backend rejects
      // that as invalid. Swap it with the outgoing primary in the same
      // request instead, so "Set as primary" on the fallback row behaves
      // like the swap it visually looks like.
      const currentFallbackId =
        vendor === "claude"
          ? appSettings.fallbackClaudeId
          : appSettings.fallbackGeminiId;
      const currentPrimaryId =
        vendor === "claude"
          ? appSettings.selectedClaudeId
          : appSettings.selectedGeminiId;
      const isPromotingFallback = currentFallbackId === provider.id;

      const updated = await aiProvidersApi.updateProviderSelection(
        vendor === "claude"
          ? {
              selectedClaudeId: provider.id,
              ...(isPromotingFallback
                ? { fallbackClaudeId: currentPrimaryId }
                : {}),
            }
          : {
              selectedGeminiId: provider.id,
              ...(isPromotingFallback
                ? { fallbackGeminiId: currentPrimaryId }
                : {}),
            },
      );
      setAppSettings(updated);
      toast({
        title: "Primary provider updated",
        description: isPromotingFallback
          ? `${provider.name} is now primary; the previous primary is now the fallback.`
          : `${provider.name} is now the primary ${vendor === "claude" ? "Claude" : "Gemini"} provider.`,
      });
    } catch (error: any) {
      console.error("Failed to set primary provider:", error);
      toast({
        title: "Failed to set primary provider",
        description:
          error?.response?.data?.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsUpdatingSettings(false);
    }
  };

  const handleSetFallback = async (provider: AIProvider) => {
    const vendor = vendorOf(provider);
    if (!vendor || !appSettings) return;
    setIsUpdatingSettings(true);
    try {
      const updated = await aiProvidersApi.updateProviderSelection(
        vendor === "claude"
          ? { fallbackClaudeId: provider.id }
          : { fallbackGeminiId: provider.id },
      );
      setAppSettings(updated);
      toast({
        title: "Fallback provider updated",
        description: `${provider.name} set as the ${vendor === "claude" ? "Claude" : "Gemini"} fallback.`,
      });
    } catch (error: any) {
      console.error("Failed to set fallback provider:", error);
      toast({
        title: "Failed to set fallback provider",
        description:
          error?.response?.data?.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsUpdatingSettings(false);
    }
  };

  const handleDeactivate = async (provider: AIProvider) => {
    setIsDeactivating(true);
    try {
      await aiProvidersApi.updateProviderStatus(provider.id, false);
      toast({
        title: "Provider deactivated",
        description: `${provider.name} has been deactivated.`,
      });
      setProviderToDeactivate(null);
      await loadSettings();
    } catch (error: any) {
      console.error("Failed to deactivate provider:", error);
      toast({
        title: "Failed to deactivate provider",
        description:
          error?.response?.data?.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsDeactivating(false);
    }
  };

  const handleAddProvider = async () => {
    if (!newProvider.vendor || !newProvider.name.trim() || !newProvider.modelName.trim()) {
      toast({
        title: "Missing fields",
        description: "Vendor, display name, and model ID are required.",
        variant: "destructive",
      });
      return;
    }
    setIsAddingProvider(true);
    try {
      await aiProvidersApi.createProvider({
        name: newProvider.name,
        vendor: newProvider.vendor,
        modelName: newProvider.modelName,
        description: newProvider.description || undefined,
        temperature: newProvider.temperature,
      });
      toast({
        title: "Provider added",
        description: `${newProvider.name} is ready to select as primary or fallback.`,
      });
      setIsAddProviderOpen(false);
      setNewProvider({
        name: "",
        vendor: "",
        modelName: "",
        description: "",
        temperature: 0.1,
      });
      await loadSettings();
    } catch (error: any) {
      console.error("Failed to add provider:", error);
      toast({
        title: "Failed to add provider",
        description:
          error?.response?.data?.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsAddingProvider(false);
    }
  };

  const handleAIModeChange = async (newMode: string) => {
    if (!appSettings) return;

    setIsUpdatingSettings(true);
    try {
      const updatedSettings = await aiProvidersApi.updateAIMode(newMode);
      setAppSettings(updatedSettings);

      const modeLabels: Record<string, string> = {
        dual: "Dual AI Mode",
        claude: "Claude Only",
        gemini: "Gemini Only",
      };

      toast({
        title: "AI Model Updated",
        description: `Successfully switched to ${modeLabels[newMode] || newMode}.`,
      });
    } catch (error) {
      console.error("Failed to update AI mode:", error);
      toast({
        title: "Failed to update AI model",
        description: "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsUpdatingSettings(false);
    }
  };

  const handleAutoRunRulesChecksChange = async (checked: boolean) => {
    if (!appSettings) return;

    setIsUpdatingSettings(true);
    try {
      const updatedSettings =
        await aiProvidersApi.updateAutoRunRulesChecks(checked);
      setAppSettings(updatedSettings);

      toast({
        title: "Auto-Run Rules Checks Updated",
        description: checked
          ? "Rules checks will now run automatically after QA analysis completes."
          : "Rules checks will no longer run automatically. You can manually trigger them when needed.",
      });
    } catch (error) {
      console.error("Failed to update auto-run rules checks:", error);
      toast({
        title: "Failed to update setting",
        description: "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsUpdatingSettings(false);
    }
  };

  if (isLoadingProviders) {
    return (
      <div className="py-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div className="space-y-2">
            <Skeleton className="h-9 w-32" />
            <Skeleton className="h-4 w-full max-w-80" />
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex space-x-1">
            <Skeleton className="h-10 w-32" />
            <Skeleton className="h-10 w-24" />
          </div>

          <Card>
            <CardHeader>
              <div className="space-y-2">
                <Skeleton className="h-6 w-full max-w-48" />
                <Skeleton className="h-4 w-full max-w-96" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-40" />
                </div>

                <div className="space-y-4">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="border rounded-lg p-4">
                      <div className="flex items-center space-x-3">
                        <Skeleton className="h-4 w-4 rounded-full" />
                        <div className="space-y-2 flex-1">
                          <div className="flex items-center gap-2">
                            <Skeleton className="h-5 w-32" />
                            <Skeleton className="h-5 w-20" />
                          </div>
                          <Skeleton className="h-4 w-full max-w-64" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border rounded-lg p-4">
                  <div className="flex items-start gap-2">
                    <Skeleton className="h-4 w-4 mt-1" />
                    <div className="space-y-2">
                      <Skeleton className="h-5 w-full max-w-36" />
                      <Skeleton className="h-4 w-full max-w-80" />
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className=" py-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Settings</h1>
          <p className="text-muted-foreground text-sm sm:text-base">
            Manage AI providers and system configurations
          </p>
        </div>
      </div>

      <Tabs defaultValue="ai-providers" className="space-y-4">
        <div className="overflow-x-auto">
          <TabsList className="grid grid-cols-4">
            <TabsTrigger
              value="ai-providers"
              className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
            >
              <Sparkles className="h-3 w-3 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">AI Providers</span>
              <span className="sm:hidden">AI</span>
            </TabsTrigger>
            <TabsTrigger
              value="prompts"
              className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
            >
              <MessageSquare className="h-3 w-3 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">Prompts</span>
              <span className="sm:hidden">Prompts</span>
            </TabsTrigger>
            <TabsTrigger
              value="users"
              className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
            >
              <Users className="h-3 w-3 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">User Management</span>
              <span className="sm:hidden">Users</span>
            </TabsTrigger>
            <TabsTrigger
              value="clients"
              className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
            >
              <Contact className="h-3 w-3 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">Clients</span>
              <span className="sm:hidden">Clients</span>
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="ai-providers" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <CardTitle className="text-lg sm:text-xl">
                    AI Model Selection
                  </CardTitle>
                  <CardDescription className="text-sm sm:text-base">
                    Choose which AI models to use for QA analysis. You can
                    select dual mode (both Claude and Gemini) or a single
                    provider.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="px-4 sm:px-6 space-y-6">
              <div className="space-y-4">
                <Label className="text-base font-medium">AI Mode</Label>
                <RadioGroup
                  value={
                    appSettings?.aiMode === "dual" ||
                    appSettings?.aiMode === "claude" ||
                    appSettings?.aiMode === "gemini"
                      ? appSettings.aiMode
                      : "dual"
                  }
                  onValueChange={handleAIModeChange}
                  disabled={isUpdatingSettings}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-4"
                >
                  <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                    <RadioGroupItem value="dual" id="mode-dual" className="mt-1" />
                    <div className="space-y-1 min-w-0">
                      <Label htmlFor="mode-dual" className="font-medium cursor-pointer">
                        Dual AI Mode
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Use both Claude and Gemini with consensus logic
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                    <RadioGroupItem value="claude" id="mode-claude" className="mt-1" />
                    <div className="space-y-1 min-w-0">
                      <Label htmlFor="mode-claude" className="font-medium cursor-pointer">
                        Claude Only
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Use only the selected Claude provider below
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                    <RadioGroupItem value="gemini" id="mode-gemini" className="mt-1" />
                    <div className="space-y-1 min-w-0">
                      <Label htmlFor="mode-gemini" className="font-medium cursor-pointer">
                        Gemini Only
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Use only the selected Gemini provider below
                      </p>
                    </div>
                  </div>
                </RadioGroup>

                {isUpdatingSettings && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Updating...
                  </div>
                )}
              </div>

              {appSettings?.aiMode === "dual" && (
                <Alert className="border-success bg-success/10">
                  <Check className="h-4 w-4" />
                  <AlertTitle>Dual AI Mode Active</AlertTitle>
                  <AlertDescription>
                    Both Claude and Gemini will analyze content
                    simultaneously using their selected primary providers
                    below. Consensus logic determines the final result.
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex items-center justify-between">
                <Label className="text-base font-medium">Providers</Label>
                <Dialog open={isAddProviderOpen} onOpenChange={setIsAddProviderOpen}>
                  <DialogTrigger asChild>
                    <Button size="sm" className="flex items-center gap-1">
                      <Plus className="h-4 w-4" />
                      Add Provider
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Add AI Provider</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="new-provider-vendor">Vendor</Label>
                        <Select
                          value={newProvider.vendor}
                          onValueChange={(value) =>
                            setNewProvider((prev) => ({
                              ...prev,
                              vendor: value as "claude" | "gemini",
                            }))
                          }
                        >
                          <SelectTrigger id="new-provider-vendor">
                            <SelectValue placeholder="Select a vendor" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="claude">Claude (Anthropic)</SelectItem>
                            <SelectItem value="gemini">Gemini (Google)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="new-provider-model">Model ID</Label>
                        <Input
                          id="new-provider-model"
                          placeholder="e.g. claude-sonnet-5"
                          value={newProvider.modelName}
                          onChange={(e) =>
                            setNewProvider((prev) => ({ ...prev, modelName: e.target.value }))
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="new-provider-name">Display name</Label>
                        <Input
                          id="new-provider-name"
                          placeholder="e.g. Claude Sonnet 5"
                          value={newProvider.name}
                          onChange={(e) =>
                            setNewProvider((prev) => ({ ...prev, name: e.target.value }))
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="new-provider-description">
                          Description (optional)
                        </Label>
                        <Input
                          id="new-provider-description"
                          value={newProvider.description}
                          onChange={(e) =>
                            setNewProvider((prev) => ({ ...prev, description: e.target.value }))
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="new-provider-temp" className="text-xs">
                          Temperature
                        </Label>
                        <Input
                          id="new-provider-temp"
                          type="number"
                          min="0"
                          max="1"
                          step="0.1"
                          value={newProvider.temperature}
                          onChange={(e) =>
                            setNewProvider((prev) => ({
                              ...prev,
                              temperature: parseFloat(e.target.value),
                            }))
                          }
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button onClick={handleAddProvider} disabled={isAddingProvider}>
                        {isAddingProvider ? "Validating & saving..." : "Add Provider"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>

              {[
                { vendor: "claude" as const, label: "Claude Providers", list: claudeProviders },
                { vendor: "gemini" as const, label: "Gemini Providers", list: geminiProviders },
              ].map(({ vendor, label, list }) => (
                <div key={vendor} className="space-y-3">
                  <h4 className="text-sm font-medium text-muted-foreground">{label}</h4>
                  {list.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No providers configured yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {list.map((provider) => {
                        const isPrimary =
                          vendor === "claude"
                            ? appSettings?.selectedClaudeId === provider.id
                            : appSettings?.selectedGeminiId === provider.id;
                        const isFallback =
                          vendor === "claude"
                            ? appSettings?.fallbackClaudeId === provider.id
                            : appSettings?.fallbackGeminiId === provider.id;
                        return (
                          <div
                            key={provider.id}
                            className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border rounded-lg p-3 sm:p-4 ${
                              isPrimary ? "border-primary/50 bg-primary/5" : ""
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-sm">{provider.name}</span>
                                {isPrimary && (
                                  <Badge className="bg-primary text-primary-foreground text-xs">
                                    Primary
                                  </Badge>
                                )}
                                {isFallback && (
                                  <Badge className="bg-amber-500 text-white text-xs">
                                    Fallback
                                  </Badge>
                                )}
                                {!provider.isActive && (
                                  <Badge variant="secondary" className="text-xs">
                                    Inactive
                                  </Badge>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground mt-1">
                                {provider.modelName}
                                {provider.description ? ` — ${provider.description}` : ""}
                              </p>
                            </div>
                            {provider.isActive && (
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {!isPrimary && (
                                  <Button
                                    size="sm"
                                    className="h-7 px-2.5 text-xs"
                                    disabled={isUpdatingSettings}
                                    onClick={() => handleSetPrimary(provider)}
                                  >
                                    Set as primary
                                  </Button>
                                )}
                                {!isPrimary && !isFallback && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2.5 text-xs"
                                    disabled={isUpdatingSettings}
                                    onClick={() => handleSetFallback(provider)}
                                  >
                                    Set as fallback
                                  </Button>
                                )}
                                {!isPrimary && !isFallback && (
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    className="h-7 px-2.5 text-xs"
                                    onClick={() => setProviderToDeactivate(provider)}
                                  >
                                    Deactivate
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <AlertDialog
            open={providerToDeactivate !== null}
            onOpenChange={(open) => !open && setProviderToDeactivate(null)}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Deactivate {providerToDeactivate?.name}?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  It will be hidden from AI Model Selection and can no
                  longer be selected as primary or fallback. You can
                  reactivate it later directly in the database if needed.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isDeactivating}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  disabled={isDeactivating}
                  onClick={(e) => {
                    e.preventDefault();
                    if (providerToDeactivate) handleDeactivate(providerToDeactivate);
                  }}
                >
                  {isDeactivating ? "Deactivating..." : "Deactivate"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>


          {/* Auto-Run Rules Checks Card */}
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <CardTitle className="text-lg sm:text-xl">
                    Rules Checks Automation
                  </CardTitle>
                  <CardDescription className="text-sm sm:text-base">
                    Control whether rule-based quality checks automatically run
                    after AI analysis completes.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="px-4 sm:px-6">
              <div className="space-y-4 sm:space-y-6">
                {/* Toggle Switch */}
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="space-y-1 flex-1 mr-4">
                    <div className="flex items-center gap-2">
                      <Label
                        htmlFor="auto-run-rules"
                        className="font-medium text-sm sm:text-base cursor-pointer"
                      >
                        Automatically Run Rules Checks
                      </Label>
                      {appSettings?.autoRunRulesChecks && (
                        <Badge variant="success" className="text-xs">
                          Enabled
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      When enabled, rule-based checks (tags, numbers,
                      punctuation, spelling, consistency, formatting) will
                      automatically run after AI analysis completes. You can
                      always manually re-run checks later.
                    </p>
                  </div>
                  <Switch
                    id="auto-run-rules"
                    checked={appSettings?.autoRunRulesChecks ?? true}
                    onCheckedChange={handleAutoRunRulesChecksChange}
                    disabled={isUpdatingSettings}
                  />
                </div>

                {isUpdatingSettings && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Updating setting...
                  </div>
                )}

                {/* Status Info */}
                {appSettings?.autoRunRulesChecks ? (
                  <Alert className="border-success bg-success/10">
                    <CheckCircle2 className="h-4 w-4" />
                    <AlertTitle>Auto-Run Enabled</AlertTitle>
                    <AlertDescription>
                      Rules checks will automatically run after each QA analysis
                      completes. This helps catch common issues like tag
                      mismatches, number inconsistencies, and formatting errors
                      immediately.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <Alert>
                    <CheckCircle2 className="h-4 w-4" />
                    <AlertTitle>Manual Mode</AlertTitle>
                    <AlertDescription>
                      Rules checks will not run automatically. You can manually
                      trigger them from the QA Checks tab whenever needed.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="prompts" className="pb-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg sm:text-xl">
                Prompt Management
              </CardTitle>
              <CardDescription className="text-sm sm:text-base">
                Manage and edit AI prompts used for translation QA analysis.
                These prompts determine how the AI evaluates translation
                quality.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Suspense fallback={<TableSkeleton />}>
                <PromptTable />
              </Suspense>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="users" className="pb-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg sm:text-xl">
                User Management
              </CardTitle>
              <CardDescription className="text-sm sm:text-base">
                Invite new users to the platform and manage user access.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-4 sm:px-6">
              <UserManagement />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="clients" className="pb-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg sm:text-xl">
                Client Management
              </CardTitle>
              <CardDescription className="text-sm sm:text-base">
                Manage clients and view project statistics.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-4 sm:px-6">
              <ClientManagement />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
