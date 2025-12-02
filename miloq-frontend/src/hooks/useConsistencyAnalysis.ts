import { useState, useEffect, useCallback } from 'react';
import {
  consistencyAnalysisApi,
  CrossFileConsistencyAnalysis,
  CrossFileConsistencyCheck,
  CreateConsistencyAnalysisRequest,
  ConsistencyAnalysisStats,
  UpdateConsistencyCheckRequest,
  CrossFileCheckType,
  QACheckStatus,
  Severity,
} from '@/lib/api';
import { toast } from './use-toast';

export const useConsistencyAnalyses = (projectId: string | undefined) => {
  const [analyses, setAnalyses] = useState<CrossFileConsistencyAnalysis[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const fetchAnalyses = useCallback(async () => {
    if (!projectId) return;

    setIsLoading(true);
    setError(null);

    try {
      const data = await consistencyAnalysisApi.getConsistencyAnalyses(projectId);
      setAnalyses(data);
    } catch (err) {
      const error = err as Error;
      setError(error);
      toast({
        title: 'Error',
        description: 'Failed to load consistency analyses',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchAnalyses();
  }, [fetchAnalyses]);

  const createAnalysis = async (data: CreateConsistencyAnalysisRequest) => {
    if (!projectId) return null;

    try {
      const analysis = await consistencyAnalysisApi.createConsistencyAnalysis(
        projectId,
        data
      );
      toast({
        title: 'Success',
        description: 'Consistency analysis started',
      });
      await fetchAnalyses(); // Refresh the list
      return analysis;
    } catch (err) {
      const error = err as Error;
      toast({
        title: 'Error',
        description: error.message || 'Failed to create consistency analysis',
        variant: 'destructive',
      });
      return null;
    }
  };

  return {
    analyses,
    isLoading,
    error,
    refresh: fetchAnalyses,
    createAnalysis,
  };
};

export const useConsistencyAnalysis = (analysisId: string | undefined) => {
  const [analysis, setAnalysis] = useState<CrossFileConsistencyAnalysis | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const fetchAnalysis = useCallback(async () => {
    if (!analysisId) return;

    setIsLoading(true);
    setError(null);

    try {
      const data = await consistencyAnalysisApi.getConsistencyAnalysis(analysisId);
      setAnalysis(data);
    } catch (err) {
      const error = err as Error;
      setError(error);
      toast({
        title: 'Error',
        description: 'Failed to load consistency analysis',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }, [analysisId]);

  useEffect(() => {
    fetchAnalysis();
  }, [fetchAnalysis]);

  return {
    analysis,
    isLoading,
    error,
    refresh: fetchAnalysis,
  };
};

export const useConsistencyChecks = (
  analysisId: string | undefined,
  filters?: {
    checkType?: CrossFileCheckType;
    status?: QACheckStatus;
    severity?: Severity;
    isConfirmed?: boolean;
    search?: string;
  }
) => {
  const [checks, setChecks] = useState<CrossFileConsistencyCheck[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const fetchChecks = useCallback(async () => {
    if (!analysisId) return;

    setIsLoading(true);
    setError(null);

    try {
      const data = await consistencyAnalysisApi.getConsistencyChecks(
        analysisId,
        filters
      );
      setChecks(data);
    } catch (err) {
      const error = err as Error;
      setError(error);
      toast({
        title: 'Error',
        description: 'Failed to load consistency checks',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }, [analysisId, filters]);

  useEffect(() => {
    fetchChecks();
  }, [fetchChecks]);

  const updateCheckStatus = async (
    checkId: string,
    data: UpdateConsistencyCheckRequest
  ) => {
    try {
      await consistencyAnalysisApi.updateCheckStatus(checkId, data);
      toast({
        title: 'Success',
        description: 'Check status updated',
      });
      await fetchChecks(); // Refresh the list
    } catch (err) {
      const error = err as Error;
      toast({
        title: 'Error',
        description: error.message || 'Failed to update check status',
        variant: 'destructive',
      });
    }
  };

  return {
    checks,
    isLoading,
    error,
    refresh: fetchChecks,
    updateCheckStatus,
  };
};

export const useConsistencyStats = (analysisId: string | undefined) => {
  const [stats, setStats] = useState<ConsistencyAnalysisStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const fetchStats = useCallback(async () => {
    if (!analysisId) return;

    setIsLoading(true);
    setError(null);

    try {
      const data = await consistencyAnalysisApi.getStatistics(analysisId);
      setStats(data);
    } catch (err) {
      const error = err as Error;
      setError(error);
      toast({
        title: 'Error',
        description: 'Failed to load statistics',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }, [analysisId]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  return {
    stats,
    isLoading,
    error,
    refresh: fetchStats,
  };
};
