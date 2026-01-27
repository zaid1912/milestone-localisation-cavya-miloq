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
import { toast } from "@/hooks/use-toast";
import {
  Sparkles,
  Check,
  Loader2,
  MessageSquare,
  Users,
  CheckCircle2,
  Contact,
} from "lucide-react";
import { aiProvidersApi, AppSettings } from "@/lib/api";
import PromptTable from "@/components/prompts/PromptTable";
import { TableSkeleton } from "@/components/prompts/TableSkeleton";
import UserManagement from "@/components/users/UserManagement";
import ClientManagement from "@/components/clients/ClientManagement";

export default function Settings() {
  usePageTitle("Settings");

  // State
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [isLoadingProviders, setIsLoadingProviders] = useState(true);
  const [isUpdatingSettings, setIsUpdatingSettings] = useState(false);

  // Load data on component mount
  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setIsLoadingProviders(true);
    try {
      const settings = await aiProvidersApi.getAppSettings();
      setAppSettings(settings);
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

  const handleAIModeChange = async (newMode: string) => {
    if (!appSettings) return;

    setIsUpdatingSettings(true);
    try {
      const updatedSettings = await aiProvidersApi.updateAIMode(newMode);
      setAppSettings(updatedSettings);

      const modeLabels: Record<string, string> = {
        dual: "Dual AI Mode",
        "claude-sonnet": "Claude Sonnet 4",
        "claude-sonnet-4.5": "Claude Sonnet 4.5",
        "claude-haiku": "Claude 4.5 Haiku",
        "gemini-flash": "Gemini 2.5 Flash",
        "gemini-3-flash-preview": "Gemini Flash 3",
        "gemini-lite": "Gemini 2.5 Flash Lite",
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
            <CardContent className="px-4 sm:px-6">
              <div className="space-y-4 sm:space-y-6">
                {/* AI Mode Selection */}
                <div className="space-y-4">
                  <Label className="text-base font-medium">
                    AI Model Selection
                  </Label>
                  <RadioGroup
                    value={appSettings?.aiMode || "dual"}
                    onValueChange={handleAIModeChange}
                    disabled={isUpdatingSettings}
                    className="grid grid-cols-1 gap-4"
                  >
                    {/* Dual AI Mode */}
                    <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                      <RadioGroupItem value="dual" id="dual" className="mt-1" />
                      <div className="space-y-1 min-w-0 flex-1">
                        <Label
                          htmlFor="dual"
                          className="font-medium cursor-pointer text-sm sm:text-base"
                        >
                          Dual AI Mode
                        </Label>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          Use both Claude and Gemini with consensus logic for
                          highest accuracy
                        </p>
                        {appSettings?.aiMode === "dual" && (
                          <Badge variant="success" className="mt-1 text-xs">
                            Currently Active
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Claude Sonnet 4 */}
                    <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                      <RadioGroupItem
                        value="claude-sonnet"
                        id="claude-sonnet"
                        className="mt-1"
                      />
                      <div className="space-y-1 min-w-0 flex-1">
                        <Label
                          htmlFor="claude-sonnet"
                          className="font-medium cursor-pointer text-sm sm:text-base"
                        >
                          Claude Sonnet 4
                        </Label>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          Advanced reasoning and comprehensive translation
                          analysis
                        </p>
                        {appSettings?.aiMode === "claude-sonnet" && (
                          <Badge variant="success" className="mt-1 text-xs">
                            Currently Active
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Claude Sonnet 4.5 */}
                    <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                      <RadioGroupItem
                        value="claude-sonnet-4.5"
                        id="claude-sonnet-4.5"
                        className="mt-1"
                      />
                      <div className="space-y-1 min-w-0 flex-1">
                        <Label
                          htmlFor="claude-sonnet-4.5"
                          className="font-medium cursor-pointer text-sm sm:text-base"
                        >
                          Claude Sonnet 4.5
                        </Label>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          Latest model with enhanced reasoning and translation
                          analysis capabilities
                        </p>
                        {appSettings?.aiMode === "claude-sonnet-4.5" && (
                          <Badge variant="success" className="mt-1 text-xs">
                            Currently Active
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Claude 4.5 Haiku */}
                    <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                      <RadioGroupItem
                        value="claude-haiku"
                        id="claude-haiku"
                        className="mt-1"
                      />
                      <div className="space-y-1 min-w-0 flex-1">
                        <Label
                          htmlFor="claude-haiku"
                          className="font-medium cursor-pointer text-sm sm:text-base"
                        >
                          Claude 4.5 Haiku
                        </Label>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          Fast and cost-effective for quick QA analysis
                        </p>
                        {appSettings?.aiMode === "claude-haiku" && (
                          <Badge variant="success" className="mt-1 text-xs">
                            Currently Active
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Gemini 2.5 Flash */}
                    <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                      <RadioGroupItem
                        value="gemini-flash"
                        id="gemini-flash"
                        className="mt-1"
                      />
                      <div className="space-y-1 min-w-0 flex-1">
                        <Label
                          htmlFor="gemini-flash"
                          className="font-medium cursor-pointer text-sm sm:text-base"
                        >
                          Gemini 2.5 Flash
                        </Label>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          Fast multi-modal processing with strong performance
                        </p>
                        {appSettings?.aiMode === "gemini-flash" && (
                          <Badge variant="success" className="mt-1 text-xs">
                            Currently Active
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Gemini Flash 3 */}
                    <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                      <RadioGroupItem
                        value="gemini-3-flash-preview"
                        id="gemini-3-flash-preview"
                        className="mt-1"
                      />
                      <div className="space-y-1 min-w-0 flex-1">
                        <Label
                          htmlFor="gemini-3-flash-preview"
                          className="font-medium cursor-pointer text-sm sm:text-base"
                        >
                          Gemini Flash 3
                        </Label>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          Latest Gemini model with enhanced capabilities and
                          performance
                        </p>
                        {appSettings?.aiMode === "gemini-3-flash-preview" && (
                          <Badge variant="success" className="mt-1 text-xs">
                            Currently Active
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Gemini 2.5 Flash Lite */}
                    <div className="flex items-start space-x-3 p-3 sm:p-4 border rounded-lg">
                      <RadioGroupItem
                        value="gemini-lite"
                        id="gemini-lite"
                        className="mt-1"
                      />
                      <div className="space-y-1 min-w-0 flex-1">
                        <Label
                          htmlFor="gemini-lite"
                          className="font-medium cursor-pointer text-sm sm:text-base"
                        >
                          Gemini 2.5 Flash Lite
                        </Label>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          Lightweight model for quick and efficient processing
                        </p>
                        {appSettings?.aiMode === "gemini-lite" && (
                          <Badge variant="success" className="mt-1 text-xs">
                            Currently Active
                          </Badge>
                        )}
                      </div>
                    </div>
                  </RadioGroup>

                  {isUpdatingSettings && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Updating AI mode...
                    </div>
                  )}
                </div>

                {/* Current Mode Info */}
                {appSettings?.aiMode === "dual" && (
                  <Alert className="border-success bg-success/10">
                    <Check className="h-4 w-4" />
                    <AlertTitle>Dual AI Mode Active</AlertTitle>
                    <AlertDescription>
                      Both Claude and Gemini will analyze content
                      simultaneously. Consensus logic will determine final
                      results for maximum accuracy.
                    </AlertDescription>
                  </Alert>
                )}

                {appSettings?.aiMode === "claude-sonnet" && (
                  <Alert className="border-blue-500 bg-blue-50">
                    <Sparkles className="h-4 w-4" />
                    <AlertTitle>Claude Sonnet 4 Active</AlertTitle>
                    <AlertDescription>
                      Using Claude Sonnet 4 for advanced reasoning and
                      comprehensive translation analysis.
                    </AlertDescription>
                  </Alert>
                )}

                {appSettings?.aiMode === "claude-sonnet-4.5" && (
                  <Alert className="border-blue-500 bg-blue-50">
                    <Sparkles className="h-4 w-4" />
                    <AlertTitle>Claude Sonnet 4.5 Active</AlertTitle>
                    <AlertDescription>
                      Using Claude Sonnet 4.5 with enhanced reasoning and
                      translation analysis capabilities for superior quality.
                    </AlertDescription>
                  </Alert>
                )}

                {appSettings?.aiMode === "claude-haiku" && (
                  <Alert className="border-blue-500 bg-blue-50">
                    <Sparkles className="h-4 w-4" />
                    <AlertTitle>Claude 4.5 Haiku Active</AlertTitle>
                    <AlertDescription>
                      Using Claude 4.5 Haiku for fast and cost-effective QA
                      analysis.
                    </AlertDescription>
                  </Alert>
                )}

                {appSettings?.aiMode === "gemini-flash" && (
                  <Alert className="border-green-500 bg-green-50">
                    <Sparkles className="h-4 w-4" />
                    <AlertTitle>Gemini 2.5 Flash Active</AlertTitle>
                    <AlertDescription>
                      Using Gemini 2.5 Flash for fast multi-modal processing
                      with strong performance.
                    </AlertDescription>
                  </Alert>
                )}

                {appSettings?.aiMode === "gemini-3-flash-preview" && (
                  <Alert className="border-green-500 bg-green-50">
                    <Sparkles className="h-4 w-4" />
                    <AlertTitle>Gemini Flash 3 Active</AlertTitle>
                    <AlertDescription>
                      Using Gemini Flash 3 with the latest enhancements for
                      superior multi-modal processing and performance.
                    </AlertDescription>
                  </Alert>
                )}

                {appSettings?.aiMode === "gemini-lite" && (
                  <Alert className="border-green-500 bg-green-50">
                    <Sparkles className="h-4 w-4" />
                    <AlertTitle>Gemini 2.5 Flash Lite Active</AlertTitle>
                    <AlertDescription>
                      Using Gemini 2.5 Flash Lite for lightweight and efficient
                      processing.
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </CardContent>
          </Card>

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
