import { useEffect, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { usePageTitle } from "@/hooks/usePageTitle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  DollarSign,
  Zap,
  FileText,
  Activity,
  BarChart3,
  PieChart,
  TrendingUp,
  Download,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { extractErrorMessage } from "@/utils/errorUtils";
import { api } from "@/lib/api";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  PieChart as RechartsPieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Legend,
  Tooltip,
} from "recharts";

interface ProjectUsageMetrics {
  id: string;
  title: string;
  clientName: string;
  status: string;
  creator: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
  metrics: {
    totalCostUSD: number;
    totalTokens: number;
    claudeTokens: number;
    geminiTokens: number;
    qaAnalysesCount: number;
    files: {
      xliff: number;
      termList: number;
      styleGuide: number;
      result: number;
      total: number;
    };
    styleGuideCostUSD?: number;
    styleGuideAutofills?: number;
    /** Analyses whose model has no pricing row; their cost is NOT in totalCostUSD. */
    unpricedAnalyses?: number;
  };
  deleted?: boolean;
  deletedAt?: string;
}

type SortField =
  | "title"
  | "creator"
  | "client"
  | "cost"
  | "styleGuide"
  | "tokens"
  | "files"
  | "analyses"
  | "updated";
type SortDirection = "asc" | "desc";

export default function Usage() {
  usePageTitle("Usage Overview");

  const [projects, setProjects] = useState<ProjectUsageMetrics[]>([]);
  const [deletedProjects, setDeletedProjects] = useState<ProjectUsageMetrics[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<SortField>("cost");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(20);

  useEffect(() => {
    loadUsageData();
  }, []);

  const loadUsageData = async () => {
    setIsLoading(true);
    try {
      const response = await api.get<ProjectUsageMetrics[]>(
        "/projects/admin/usage-overview",
      );
      const items = Array.isArray(response.data) ? response.data : [];
      setProjects(items.filter((p) => !p.deleted));
      setDeletedProjects(items.filter((p) => p.deleted));
    } catch (error: unknown) {
      const errorMessage = extractErrorMessage(
        error,
        "Failed to load usage data",
      );
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Filter, sort, and paginate projects
  const filteredAndSortedProjects = useMemo(() => {
    // Create a copy of the array to avoid mutating the original
    let filtered = [...projects];

    // Apply search filter
    if (searchTerm) {
      const lowerSearch = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (project) =>
          project.title.toLowerCase().includes(lowerSearch) ||
          (project.clientName ?? "").toLowerCase().includes(lowerSearch) ||
          project.creator.toLowerCase().includes(lowerSearch),
      );
    }

    // Apply sorting
    filtered.sort((a, b) => {
      let aValue: string | number;
      let bValue: string | number;

      switch (sortField) {
        case "title":
          aValue = a.title;
          bValue = b.title;
          break;
        case "creator":
          aValue = a.creator;
          bValue = b.creator;
          break;
        case "client":
          aValue = a.clientName ?? "";
          bValue = b.clientName ?? "";
          break;
        case "cost":
          aValue = a.metrics.totalCostUSD;
          bValue = b.metrics.totalCostUSD;
          break;
        case "styleGuide":
          aValue = a.metrics.styleGuideCostUSD ?? 0;
          bValue = b.metrics.styleGuideCostUSD ?? 0;
          break;
        case "tokens":
          aValue = a.metrics.totalTokens;
          bValue = b.metrics.totalTokens;
          break;
        case "files":
          aValue = a.metrics.files.total;
          bValue = b.metrics.files.total;
          break;
        case "analyses":
          aValue = a.metrics.qaAnalysesCount;
          bValue = b.metrics.qaAnalysesCount;
          break;
        case "updated":
          aValue = new Date(a.updatedAt).getTime();
          bValue = new Date(b.updatedAt).getTime();
          break;
        default:
          aValue = a.updatedAt;
          bValue = b.updatedAt;
      }

      if (typeof aValue === "string" && typeof bValue === "string") {
        const comparison = aValue.localeCompare(bValue);
        return sortDirection === "asc" ? comparison : -comparison;
      } else if (typeof aValue === "number" && typeof bValue === "number") {
        return sortDirection === "asc" ? aValue - bValue : bValue - aValue;
      }
      return 0;
    });

    return filtered;
  }, [projects, searchTerm, sortField, sortDirection]);

  // Pagination
  const paginatedProjects = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    return filteredAndSortedProjects.slice(startIndex, endIndex);
  }, [filteredAndSortedProjects, currentPage, pageSize]);

  const totalPages = Math.ceil(filteredAndSortedProjects.length / pageSize);

  // Reset to page 1 when search or filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, sortField, sortDirection]);

  // Calculate totals
  const totals = useMemo(() => {
    return projects.reduce(
      (acc, project) => ({
        cost:
          acc.cost +
          project.metrics.totalCostUSD +
          (project.metrics.styleGuideCostUSD ?? 0),
        tokens: acc.tokens + project.metrics.totalTokens,
        files: acc.files + project.metrics.files.total,
        analyses: acc.analyses + project.metrics.qaAnalysesCount,
        styleGuideCost:
          acc.styleGuideCost + (project.metrics.styleGuideCostUSD ?? 0),
      }),
      { cost: 0, tokens: 0, files: 0, analyses: 0, styleGuideCost: 0 },
    );
  }, [projects]);

  // Prepare chart data
  const chartData = useMemo(() => {
    // Top 10 projects by cost for bar chart
    const topProjectsByCost = [...projects]
      .sort((a, b) => b.metrics.totalCostUSD - a.metrics.totalCostUSD)
      .slice(0, 10)
      .map((p) => ({
        name: p.title.length > 20 ? p.title.substring(0, 20) + "..." : p.title,
        fullName: p.title,
        cost: Number(p.metrics.totalCostUSD.toFixed(6)),
        files: p.metrics.files.total,
        analyses: p.metrics.qaAnalysesCount,
      }));

    // Cost distribution for pie chart (top 8 + others)
    const sortedByCost = [...projects].sort(
      (a, b) => b.metrics.totalCostUSD - a.metrics.totalCostUSD,
    );
    const top8 = sortedByCost.slice(0, 8);
    const others = sortedByCost.slice(8);
    const othersTotal = others.reduce(
      (sum, p) => sum + p.metrics.totalCostUSD,
      0,
    );

    const costDistribution = [
      ...top8.map((p) => ({
        name: p.title.length > 15 ? p.title.substring(0, 15) + "..." : p.title,
        value: Number(p.metrics.totalCostUSD.toFixed(6)),
        fullName: p.title,
      })),
      ...(othersTotal > 0
        ? [
            {
              name: "Others",
              value: Number(othersTotal.toFixed(6)),
              fullName: "Others",
            },
          ]
        : []),
    ];

    // Token usage comparison (Claude vs Gemini)
    const tokenBreakdown = projects
      .filter((p) => p.metrics.claudeTokens > 0 || p.metrics.geminiTokens > 0)
      .sort((a, b) => b.metrics.totalTokens - a.metrics.totalTokens)
      .slice(0, 10)
      .map((p) => ({
        name: p.title.length > 15 ? p.title.substring(0, 15) + "..." : p.title,
        fullName: p.title,
        claude: p.metrics.claudeTokens,
        gemini: p.metrics.geminiTokens,
      }));

    // File types analysis
    const fileTypesData = projects.reduce(
      (acc, p) => ({
        xliff: acc.xliff + p.metrics.files.xliff,
        termList: acc.termList + p.metrics.files.termList,
        styleGuide: acc.styleGuide + p.metrics.files.styleGuide,
        result: acc.result + p.metrics.files.result,
      }),
      { xliff: 0, termList: 0, styleGuide: 0, result: 0 },
    );

    const fileTypesChart = [
      {
        name: "XLIFF Files",
        value: fileTypesData.xliff,
        color: "hsl(var(--chart-1))",
      },
      {
        name: "Term Lists",
        value: fileTypesData.termList,
        color: "hsl(var(--chart-2))",
      },
      {
        name: "Style Guides",
        value: fileTypesData.styleGuide,
        color: "hsl(var(--chart-3))",
      },
      {
        name: "Result Files",
        value: fileTypesData.result,
        color: "hsl(var(--chart-4))",
      },
    ].filter((item) => item.value > 0);

    // Cost drivers analysis (files vs analyses impact)
    const costDrivers = [...projects]
      .sort((a, b) => b.metrics.totalCostUSD - a.metrics.totalCostUSD)
      .slice(0, 10)
      .map((p) => {
        const costPerFile =
          p.metrics.files.total > 0
            ? p.metrics.totalCostUSD / p.metrics.files.total
            : 0;
        const costPerAnalysis =
          p.metrics.qaAnalysesCount > 0
            ? p.metrics.totalCostUSD / p.metrics.qaAnalysesCount
            : 0;

        return {
          name:
            p.title.length > 15 ? p.title.substring(0, 15) + "..." : p.title,
          fullName: p.title,
          totalCost: Number(p.metrics.totalCostUSD.toFixed(6)),
          files: p.metrics.files.total,
          analyses: p.metrics.qaAnalysesCount,
          costPerFile: Number(costPerFile.toFixed(6)),
          costPerAnalysis: Number(costPerAnalysis.toFixed(6)),
        };
      });

    return {
      topProjectsByCost,
      costDistribution,
      tokenBreakdown,
      fileTypesChart,
      costDrivers,
    };
  }, [projects]);

  // Colors for pie chart
  const PIE_COLORS = [
    "hsl(var(--chart-1))",
    "hsl(var(--chart-2))",
    "hsl(var(--chart-3))",
    "hsl(var(--chart-4))",
    "hsl(var(--chart-5))",
    "hsl(220, 70%, 50%)",
    "hsl(280, 70%, 50%)",
    "hsl(340, 70%, 50%)",
    "hsl(30, 70%, 50%)",
  ];

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
  };

  const getSortIcon = (
    field: SortField,
    position: "left" | "right" = "right",
  ) => {
    const marginClass = position === "left" ? "mr-2" : "ml-2";
    if (sortField !== field) {
      return <ArrowUpDown className={`${marginClass} h-4 w-4`} />;
    }
    return sortDirection === "asc" ? (
      <ArrowUp className={`${marginClass} h-4 w-4`} />
    ) : (
      <ArrowDown className={`${marginClass} h-4 w-4`} />
    );
  };

  const formatCost = (cost: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(cost);
  };

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat("en-US").format(num);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const getStatusBadgeVariant = (status: string) => {
    switch (status.toLowerCase()) {
      case "completed":
        return "default";
      case "inprogress":
        return "secondary";
      case "draft":
        return "outline";
      default:
        return "outline";
    }
  };

  const exportCSV = () => {
    const headers = [
      "Project",
      "Creator",
      "Email",
      "Client",
      "Estimated Cost (USD)",
      "Estimated Style Guide Cost (USD)",
      "Tokens",
      "Files",
      "Analyses",
      "Updated",
    ];

    const rows = filteredAndSortedProjects.map((p) => [
      `"${p.title.replace(/"/g, '""')}"`,
      `"${p.creator.replace(/"/g, '""')}"`,
      `"${p.user?.email || ""}"`,
      `"${(p.clientName ?? "").replace(/"/g, '""')}"`,
      p.metrics.totalCostUSD.toFixed(6),
      (p.metrics.styleGuideCostUSD ?? 0).toFixed(6),
      p.metrics.totalTokens,
      p.metrics.files.total,
      p.metrics.qaAnalysesCount,
      formatDate(p.updatedAt),
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `usage-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="py-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Usage Overview</h1>
        <p className="text-muted-foreground mt-2">
          Monitor project costs, token usage, and resource consumption across
          all projects
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium" title="Estimated from list prices at the time of each run. Excludes any account-level discounts, and excludes analyses whose model has no pricing configured.">
              Estimated Cost
            </CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCost(totals.cost)}</div>
            <p className="text-xs text-muted-foreground">
              Across {projects.length} projects
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Tokens</CardTitle>
            <Zap className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatNumber(totals.tokens)}
            </div>
            <p className="text-xs text-muted-foreground">
              Input + output tokens
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Files</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatNumber(totals.files)}
            </div>
            <p className="text-xs text-muted-foreground">
              XLIFF, term lists, guides
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">QA Analyses</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatNumber(totals.analyses)}
            </div>
            <p className="text-xs text-muted-foreground">Total analysis runs</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs for Table and Analytics */}
      <Tabs defaultValue="table" className="space-y-4">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="table" className="flex items-center gap-2">
            <FileText className="h-4 w-4" />
            Project Details
          </TabsTrigger>
          <TabsTrigger value="analytics" className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            Analytics
          </TabsTrigger>
        </TabsList>

        {/* Table View */}
        <TabsContent value="table" className="space-y-4">
          <Card className="bg-transparent">
            <CardHeader>
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <CardTitle>Project Usage Details</CardTitle>
                  <CardDescription>
                    Detailed breakdown of usage metrics per project
                  </CardDescription>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 w-full sm:w-auto">
                  {/* Search */}
                  <div className="relative w-full sm:w-auto">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search projects..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-9 w-full sm:w-[300px]"
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportCSV}
                    disabled={filteredAndSortedProjects.length === 0}
                    className="gap-2"
                  >
                    <Download className="h-4 w-4" />
                    Export CSV
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="space-y-3">
                  {[...Array(5)].map((_, i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : filteredAndSortedProjects.length === 0 ? (
                <div className="text-center py-12">
                  <p className="text-muted-foreground">
                    {searchTerm
                      ? "No projects match your search"
                      : "No projects found"}
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-col rounded-md border overflow-hidden">
                    <Table className="table-fixed w-full">
                      <TableHeader className="sticky top-0 bg-background z-10">
                        <TableRow>
                          <TableHead className="w-[17%] px-4">
                            <Button
                              variant="ghost"
                              onClick={() => toggleSort("title")}
                              className="h-8 p-0 hover:bg-transparent hover:text-foreground font-medium"
                            >
                              Project
                              {getSortIcon("title")}
                            </Button>
                          </TableHead>
                          <TableHead className="w-[12%] px-4 hidden sm:table-cell">
                            <Button
                              variant="ghost"
                              onClick={() => toggleSort("creator")}
                              className="h-8 p-0 hover:bg-transparent hover:text-foreground font-medium"
                            >
                              Creator
                              {getSortIcon("creator")}
                            </Button>
                          </TableHead>
                          <TableHead className="w-[10%] px-4 hidden sm:table-cell">
                            <Button
                              variant="ghost"
                              onClick={() => toggleSort("client")}
                              className="h-8 p-0 hover:bg-transparent hover:text-foreground font-medium"
                            >
                              Client
                              {getSortIcon("client")}
                            </Button>
                          </TableHead>
                          <TableHead className="w-[11%] px-4 hidden sm:table-cell">
                            <Button
                              variant="ghost"
                              onClick={() => toggleSort("cost")}
                              className="h-8 p-0 hover:bg-transparent hover:text-foreground font-medium w-full justify-end"
                            >
                              <span title="Estimated from list prices at the time of each run. Excludes any account-level discounts, and excludes analyses whose model has no pricing configured.">Est. Cost (USD)</span>
                              {getSortIcon("cost")}
                            </Button>
                          </TableHead>
                          <TableHead className="w-[11%] px-4 hidden lg:table-cell">
                            <Button
                              variant="ghost"
                              onClick={() => toggleSort("styleGuide")}
                              className="h-8 p-0 hover:bg-transparent hover:text-foreground font-medium w-full justify-end"
                            >
                              Style guide
                              {getSortIcon("styleGuide")}
                            </Button>
                          </TableHead>
                          <TableHead className="w-[10%] px-4 hidden lg:table-cell">
                            <Button
                              variant="ghost"
                              onClick={() => toggleSort("tokens")}
                              className="h-8 p-0 hover:bg-transparent hover:text-foreground font-medium w-full justify-end"
                            >
                              Tokens
                              {getSortIcon("tokens")}
                            </Button>
                          </TableHead>
                          <TableHead className="w-[7%] px-4 hidden md:table-cell">
                            <Button
                              variant="ghost"
                              onClick={() => toggleSort("files")}
                              className="h-8 p-0 hover:bg-transparent hover:text-foreground font-medium w-full justify-end"
                            >
                              Files
                              {getSortIcon("files")}
                            </Button>
                          </TableHead>
                          <TableHead className="w-[9%] px-4 hidden md:table-cell">
                            <Button
                              variant="ghost"
                              onClick={() => toggleSort("analyses")}
                              className="h-8 p-0 hover:bg-transparent hover:text-foreground font-medium w-full justify-end"
                            >
                              Analyses
                              {getSortIcon("analyses")}
                            </Button>
                          </TableHead>
                          <TableHead className="w-[13%] px-4 hidden lg:table-cell">
                            <Button
                              variant="ghost"
                              onClick={() => toggleSort("updated")}
                              className="h-8 p-0 hover:bg-transparent hover:text-foreground font-medium"
                            >
                              Updated
                              {getSortIcon("updated")}
                            </Button>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedProjects.map((project) => (
                          <TableRow key={project.id}>
                            <TableCell className="px-4">
                              <div className="flex flex-col truncate">
                                <Link
                                  to={`/projects/${project.id}`}
                                  className="font-medium hover:underline text-primary truncate"
                                  title={project.title}
                                >
                                  {project.title}
                                </Link>
                                <div className="flex flex-col gap-1 mt-1 sm:hidden">
                                  <span className="text-xs text-muted-foreground">
                                    Client: {project.clientName ?? "—"}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <Badge
                                      variant={getStatusBadgeVariant(
                                        project.status,
                                      )}
                                    >
                                      {project.status}
                                    </Badge>
                                    <span className="text-xs font-mono">
                                      {formatCost(project.metrics.totalCostUSD)}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-2 text-xs text-muted-foreground md:hidden">
                                    <span>
                                      {project.metrics.files.total} files
                                    </span>
                                    <span>
                                      {project.metrics.qaAnalysesCount} analyses
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="px-4 hidden sm:table-cell">
                              <span
                                className="truncate block"
                                title={project.creator}
                              >
                                {project.creator}
                              </span>
                            </TableCell>
                            <TableCell className="px-4 hidden sm:table-cell">
                              <span
                                className="truncate block"
                                title={project.clientName ?? "—"}
                              >
                                {project.clientName ?? "—"}
                              </span>
                            </TableCell>
                            <TableCell className="px-4 text-right font-mono text-sm hidden sm:table-cell">
                              {formatCost(project.metrics.totalCostUSD)}
                              {!!project.metrics.unpricedAnalyses && (
                                <span
                                  className="ml-1 text-amber-600"
                                  title={`${project.metrics.unpricedAnalyses} analysis/analyses ran on a model with no pricing configured, so their cost is not included in this figure.`}
                                >
                                  *
                                </span>
                              )}
                            </TableCell>
                            <TableCell
                              className="px-4 text-right font-mono text-sm hidden lg:table-cell"
                              title={
                                project.metrics.styleGuideAutofills
                                  ? `${project.metrics.styleGuideAutofills} auto-fill(s)`
                                  : undefined
                              }
                            >
                              {project.metrics.styleGuideCostUSD
                                ? formatCost(project.metrics.styleGuideCostUSD)
                                : "—"}
                            </TableCell>
                            <TableCell className="px-4 text-right font-mono text-sm hidden lg:table-cell">
                              {formatNumber(project.metrics.totalTokens)}
                            </TableCell>
                            <TableCell className="px-4 text-right hidden md:table-cell">
                              {project.metrics.files.total}
                            </TableCell>
                            <TableCell className="px-4 text-right hidden md:table-cell">
                              {project.metrics.qaAnalysesCount}
                            </TableCell>
                            <TableCell className="px-4 text-sm text-muted-foreground whitespace-nowrap hidden lg:table-cell">
                              {formatDate(project.updatedAt)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>

                    {/* Pagination */}
                    {totalPages > 1 && (
                      <div className="border-t bg-background p-4">
                        <Pagination
                          currentPage={currentPage}
                          totalPages={totalPages}
                          total={filteredAndSortedProjects.length}
                          limit={pageSize}
                          onPageChange={setCurrentPage}
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {deletedProjects.length > 0 && (
            <Card className="mt-6">
              <CardHeader>
                <CardTitle>Deleted Projects</CardTitle>
                <CardDescription>
                  Projects deleted by users. Files and analyses have been removed; only this billing breadcrumb remains.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Project</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead>Creator</TableHead>
                      <TableHead>Deleted</TableHead>
                      <TableHead className="text-right" title="Estimated from list prices at the time of each run. Excludes any account-level discounts, and excludes analyses whose model has no pricing configured.">
                        Est. Cost
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {deletedProjects.map((p) => (
                      <TableRow key={`deleted-${p.id}`} className="opacity-70">
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{p.title}</span>
                            <Badge variant="secondary">Deleted</Badge>
                          </div>
                        </TableCell>
                        <TableCell>{p.clientName ?? "—"}</TableCell>
                        <TableCell>{p.creator}</TableCell>
                        <TableCell>
                          {p.deletedAt
                            ? new Date(p.deletedAt).toLocaleDateString()
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatCost(p.metrics.totalCostUSD)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Analytics View */}
        <TabsContent value="analytics" className="space-y-6">
          {isLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[...Array(4)].map((_, i) => (
                <Skeleton key={i} className="h-[400px] w-full" />
              ))}
            </div>
          ) : projects.length === 0 ? (
            <Card>
              <CardContent className="flex items-center justify-center h-[400px]">
                <p className="text-muted-foreground">
                  No data available for analytics
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Top Projects by Cost */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-primary" />
                    Top Projects by Cost
                  </CardTitle>
                  <CardDescription>
                    Projects with highest costs - showing top 10
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ChartContainer
                    config={{
                      cost: {
                        label: "Est. Cost (USD)",
                        color: "hsl(var(--chart-1))",
                      },
                    }}
                    className="h-[400px]"
                  >
                    <BarChart data={chartData.topProjectsByCost}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="name"
                        angle={-45}
                        textAnchor="end"
                        height={100}
                        interval={0}
                        tick={{ fontSize: 12 }}
                      />
                      <YAxis
                        tick={{ fontSize: 12 }}
                        tickFormatter={(value) => `$${value.toFixed(4)}`}
                      />
                      <ChartTooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const data = payload[0].payload;
                          return (
                            <div className="rounded-lg border bg-background p-3 shadow-md">
                              <p className="font-semibold">{data.fullName}</p>
                              <p className="text-sm text-muted-foreground mt-1">
                                Cost:{" "}
                                <span className="font-mono">
                                  ${data.cost.toFixed(6)}
                                </span>
                              </p>
                              <p className="text-sm text-muted-foreground">
                                Files: {data.files}
                              </p>
                              <p className="text-sm text-muted-foreground">
                                Analyses: {data.analyses}
                              </p>
                            </div>
                          );
                        }}
                      />
                      <Bar
                        dataKey="cost"
                        fill="hsl(var(--chart-1))"
                        radius={[8, 8, 0, 0]}
                      />
                    </BarChart>
                  </ChartContainer>
                </CardContent>
              </Card>

              {/* Two column layout for pie and token charts */}
              <div className="grid gap-4 md:grid-cols-2">
                {/* Cost Distribution Pie Chart */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <PieChart className="h-5 w-5 text-primary" />
                      Cost Distribution
                    </CardTitle>
                    <CardDescription>
                      Percentage breakdown of costs across projects
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="h-[400px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <RechartsPieChart>
                          <Pie
                            data={chartData.costDistribution}
                            cx="50%"
                            cy="50%"
                            labelLine={false}
                            label={({ name, percent }) =>
                              `${name}: ${(percent * 100).toFixed(1)}%`
                            }
                            outerRadius={120}
                            fill="#8884d8"
                            dataKey="value"
                          >
                            {chartData.costDistribution.map((_, index) => (
                              <Cell
                                key={`cell-${index}`}
                                fill={PIE_COLORS[index % PIE_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const data = payload[0].payload;
                              return (
                                <div className="rounded-lg border bg-background p-3 shadow-md">
                                  <p className="font-semibold">
                                    {data.fullName}
                                  </p>
                                  <p className="text-sm text-muted-foreground mt-1">
                                    Cost:{" "}
                                    <span className="font-mono">
                                      ${data.value.toFixed(6)}
                                    </span>
                                  </p>
                                </div>
                              );
                            }}
                          />
                        </RechartsPieChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>

                {/* File Types Distribution */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <FileText className="h-5 w-5 text-primary" />
                      File Types Distribution
                    </CardTitle>
                    <CardDescription>
                      Breakdown of file types across all projects
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="h-[400px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <RechartsPieChart>
                          <Pie
                            data={chartData.fileTypesChart}
                            cx="50%"
                            cy="50%"
                            labelLine={false}
                            label={({ name, percent }) =>
                              `${name}: ${(percent * 100).toFixed(1)}%`
                            }
                            outerRadius={120}
                            fill="#8884d8"
                            dataKey="value"
                          >
                            {chartData.fileTypesChart.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const data = payload[0].payload;
                              return (
                                <div className="rounded-lg border bg-background p-3 shadow-md">
                                  <p className="font-semibold">{data.name}</p>
                                  <p className="text-sm text-muted-foreground mt-1">
                                    Count: {data.value}
                                  </p>
                                </div>
                              );
                            }}
                          />
                        </RechartsPieChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Token Usage Comparison */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Zap className="h-5 w-5 text-primary" />
                    AI Model Token Usage Comparison
                  </CardTitle>
                  <CardDescription>
                    Claude vs Gemini token consumption across top projects
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ChartContainer
                    config={{
                      claude: {
                        label: "Claude Tokens",
                        color: "hsl(var(--chart-1))",
                      },
                      gemini: {
                        label: "Gemini Tokens",
                        color: "hsl(var(--chart-2))",
                      },
                    }}
                    className="h-[400px]"
                  >
                    <BarChart data={chartData.tokenBreakdown}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="name"
                        angle={-45}
                        textAnchor="end"
                        height={100}
                        interval={0}
                        tick={{ fontSize: 12 }}
                      />
                      <YAxis
                        tick={{ fontSize: 12 }}
                        tickFormatter={(value) =>
                          value >= 1000
                            ? `${(value / 1000).toFixed(1)}k`
                            : value
                        }
                      />
                      <ChartTooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const data = payload[0].payload;
                          return (
                            <div className="rounded-lg border bg-background p-3 shadow-md">
                              <p className="font-semibold">{data.fullName}</p>
                              <p className="text-sm mt-1">
                                <span className="inline-block w-3 h-3 rounded mr-2 bg-[hsl(var(--chart-1))]"></span>
                                Claude: {data.claude.toLocaleString()}
                              </p>
                              <p className="text-sm">
                                <span className="inline-block w-3 h-3 rounded mr-2 bg-[hsl(var(--chart-2))]"></span>
                                Gemini: {data.gemini.toLocaleString()}
                              </p>
                              <p className="text-sm font-semibold mt-1">
                                Total:{" "}
                                {(data.claude + data.gemini).toLocaleString()}
                              </p>
                            </div>
                          );
                        }}
                      />
                      <Bar
                        dataKey="claude"
                        stackId="tokens"
                        fill="hsl(var(--chart-1))"
                      />
                      <Bar
                        dataKey="gemini"
                        stackId="tokens"
                        fill="hsl(var(--chart-2))"
                      />
                      <Legend />
                    </BarChart>
                  </ChartContainer>
                </CardContent>
              </Card>

              {/* Cost Drivers Analysis */}
              <Card className="bg-transparent">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Activity className="h-5 w-5 text-primary" />
                    Cost Drivers Analysis
                  </CardTitle>
                  <CardDescription>
                    Understanding which factors contribute to project costs -
                    comparing files vs analyses impact
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="min-w-[150px]">
                            Project
                          </TableHead>
                          <TableHead className="text-right">
                            Total Cost
                          </TableHead>
                          <TableHead className="text-right">Files</TableHead>
                          <TableHead className="text-right">Analyses</TableHead>
                          <TableHead className="text-right">
                            Cost/File
                          </TableHead>
                          <TableHead className="text-right">
                            Cost/Analysis
                          </TableHead>
                          <TableHead className="min-w-[150px]">
                            Primary Driver
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {chartData.costDrivers.map((item, index) => {
                          const fileImpact = item.files * item.costPerFile;
                          const analysisImpact =
                            item.analyses * item.costPerAnalysis;
                          const primaryDriver =
                            fileImpact > analysisImpact ? "Files" : "Analyses";
                          const driverPercentage =
                            primaryDriver === "Files"
                              ? ((fileImpact / item.totalCost) * 100).toFixed(1)
                              : (
                                  (analysisImpact / item.totalCost) *
                                  100
                                ).toFixed(1);

                          return (
                            <TableRow key={index}>
                              <TableCell className="font-medium">
                                {item.fullName}
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                ${item.totalCost.toFixed(6)}
                              </TableCell>
                              <TableCell className="text-right">
                                {item.files}
                              </TableCell>
                              <TableCell className="text-right">
                                {item.analyses}
                              </TableCell>
                              <TableCell className="text-right font-mono text-sm">
                                ${item.costPerFile.toFixed(6)}
                              </TableCell>
                              <TableCell className="text-right font-mono text-sm">
                                ${item.costPerAnalysis.toFixed(6)}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    primaryDriver === "Files"
                                      ? "default"
                                      : "secondary"
                                  }
                                >
                                  {primaryDriver} ({driverPercentage}%)
                                </Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
