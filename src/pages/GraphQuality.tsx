import { useState, useEffect } from 'react';
import { Activity, TrendingUp, Database, Zap, RefreshCw, Target, Link as LinkIcon, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';

interface GraphQualityMetrics {
  totalEntities: number;
  totalRelationships: number;
  avgRelationshipsPerEntity: number;
  isolatedEntities: number;
  lowConfidenceNodes: number;
  temporalInconsistencies: number;
  overallQualityScore: number;
}

interface RefinementResult {
  success: boolean;
  method: string;
  refined: number;
  newRelationships: number;
  opportunitiesFound: number;
}

interface RefinementHistoryItem {
  id: number;
  timestamp: string;
  method: string;
  entitiesRefined: number;
  relationshipsCreated: number;
  qualityScoreBefore?: number;
  qualityScoreAfter?: number;
  durationMs: number;
  status: string;
}

export default function GraphQuality() {
  const [metrics, setMetrics] = useState<GraphQualityMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refining, setRefining] = useState(false);
  const [lastRefinement, setLastRefinement] = useState<Date | null>(null);
  const [refinementHistory, setRefinementHistory] = useState<RefinementHistoryItem[]>([]);

  useEffect(() => {
    fetchQualityMetrics();
    fetchRefinementHistory();
  }, []);

  async function fetchQualityMetrics() {
    try {
      setLoading(true);
      const response = await fetch('/api/graph/quality');
      const data = await response.json();
      
      if (data.success) {
        setMetrics(data.metrics);
      }
    } catch (error) {
      console.error('Failed to fetch quality metrics:', error);
    } finally {
      setLoading(false);
    }
  }

  async function fetchRefinementHistory() {
    try {
      const response = await fetch('/api/graph/refinement/history?limit=10');
      const data = await response.json();
      
      if (data.success) {
        setRefinementHistory(data.history);
      }
    } catch (error) {
      console.error('Failed to fetch refinement history:', error);
    }
  }

  async function triggerRefinement() {
    try {
      setRefining(true);
      const response = await fetch('/api/graph/refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      
      const result: RefinementResult = await response.json();
      
      if (result.success) {
        setLastRefinement(new Date());
        // Refresh metrics after refinement
        setTimeout(fetchQualityMetrics, 2000);
      }
    } catch (error) {
      console.error('Refinement failed:', error);
    } finally {
      setRefining(false);
    }
  }

  function getQualityLabel(score: number): string {
    if (score >= 0.8) return 'Excellent';
    if (score >= 0.6) return 'Good';
    if (score >= 0.4) return 'Fair';
    if (score >= 0.2) return 'Poor';
    return 'Critical';
  }

  function getQualityColor(score: number): string {
    if (score >= 0.8) return 'text-emerald-500';
    if (score >= 0.6) return 'text-green-500';
    if (score >= 0.4) return 'text-yellow-500';
    if (score >= 0.2) return 'text-orange-500';
    return 'text-red-500';
  }

  function getProgressColor(score: number): string {
    if (score >= 0.8) return 'bg-emerald-500';
    if (score >= 0.6) return 'bg-green-500';
    if (score >= 0.4) return 'bg-yellow-500';
    if (score >= 0.2) return 'bg-orange-500';
    return 'bg-red-500';
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="animate-spin text-indigo-500 w-8 h-8" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white flex items-center gap-3">
            <Activity className="w-8 h-8 text-indigo-400" />
            Graph Quality Dashboard
          </h1>
          <p className="text-zinc-400 mt-2">
            Monitor and improve your knowledge graph's intelligence
          </p>
        </div>
        <Button 
          onClick={triggerRefinement} 
          disabled={refining}
          className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-500/20"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${refining ? 'animate-spin' : ''}`} />
          {refining ? 'Refining...' : 'Run Refinement'}
        </Button>
      </div>

      {lastRefinement && (
        <div className="text-sm text-zinc-400">
          Last refinement: {lastRefinement.toLocaleTimeString()}
        </div>
      )}

      {/* Overall Quality Score */}
      {metrics && (
        <Card className="bg-zinc-900/50 border-zinc-800">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Target className="w-5 h-5 text-indigo-400" />
              Overall Quality Score
            </CardTitle>
            <CardDescription>
              AI-powered assessment of graph connectivity and confidence
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-end justify-between">
                <div className={`text-5xl font-bold ${getQualityColor(metrics.overallQualityScore)}`}>
                  {Math.round(metrics.overallQualityScore * 100)}%
                </div>
                <div className={`text-xl font-medium ${getQualityColor(metrics.overallQualityScore)}`}>
                  {getQualityLabel(metrics.overallQualityScore)}
                </div>
              </div>
              
              <Progress 
                value={metrics.overallQualityScore * 100} 
                className={`h-3 ${getProgressColor(metrics.overallQualityScore)}`}
              />
              
              {metrics.overallQualityScore < 0.8 && (
                <div className="flex items-start gap-2 p-3 bg-yellow-500/10 border border-yellow-500/50 rounded-lg text-yellow-400">
                  <AlertCircle className="w-5 h-5 mt-0.5" />
                  <div>
                    <p className="font-medium">Improvement Recommended</p>
                    <p className="text-sm mt-1">
                      {metrics.overallQualityScore < 0.4 
                        ? 'Graph needs significant refinement. Run the refinement sweep to improve entity connections.'
                        : 'Consider running refinement to enhance relationship extraction.'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Key Metrics Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {metrics && (
          <>
            <Card className="bg-zinc-900/50 border-zinc-800">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-zinc-400 flex items-center gap-2">
                  <Database className="w-4 h-4" />
                  Total Entities
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-white">{metrics.totalEntities}</div>
                <p className="text-xs text-zinc-500 mt-1">Extracted from documents</p>
              </CardContent>
            </Card>

            <Card className="bg-zinc-900/50 border-zinc-800">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-zinc-400 flex items-center gap-2">
                  <LinkIcon className="w-4 h-4" />
                  Relationships
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-white">{metrics.totalRelationships}</div>
                <p className="text-xs text-zinc-500 mt-1">Connections between entities</p>
              </CardContent>
            </Card>

            <Card className="bg-zinc-900/50 border-zinc-800">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-zinc-400 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4" />
                  Avg Relationships
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-white">{metrics.avgRelationshipsPerEntity}</div>
                <p className="text-xs text-zinc-500 mt-1">Per entity (target: 3+)</p>
              </CardContent>
            </Card>

            <Card className="bg-zinc-900/50 border-zinc-800">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-zinc-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  Isolated Entities
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className={`text-3xl font-bold ${metrics.isolatedEntities > metrics.totalEntities * 0.5 ? 'text-red-500' : 'text-white'}`}>
                  {metrics.isolatedEntities}
                </div>
                <p className="text-xs text-zinc-500 mt-1">
                  {Math.round((metrics.isolatedEntities / metrics.totalEntities) * 100)}% of total
                </p>
              </CardContent>
            </Card>

            <Card className="bg-zinc-900/50 border-zinc-800">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-zinc-400 flex items-center gap-2">
                  <Zap className="w-4 h-4" />
                  Low Confidence
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className={`text-3xl font-bold ${metrics.lowConfidenceNodes > metrics.totalEntities * 0.5 ? 'text-orange-500' : 'text-white'}`}>
                  {metrics.lowConfidenceNodes}
                </div>
                <p className="text-xs text-zinc-500 mt-1">Confidence &lt; 0.7</p>
              </CardContent>
            </Card>

            <Card className="bg-zinc-900/50 border-zinc-800">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-zinc-400 flex items-center gap-2">
                  <Activity className="w-4 h-4" />
                  Quality Factors
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-zinc-400">Density</span>
                  <span className="text-white font-medium">
                    {Math.min(100, Math.round((metrics.avgRelationshipsPerEntity / 3) * 100))}%
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-zinc-400">Connectivity</span>
                  <span className="text-white font-medium">
                    {Math.round((1 - (metrics.isolatedEntities / metrics.totalEntities)) * 100)}%
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-zinc-400">Confidence</span>
                  <span className="text-white font-medium">
                    {Math.round((1 - (metrics.lowConfidenceNodes / metrics.totalEntities)) * 100)}%
                  </span>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Refinement Tips */}
      <Card className="bg-zinc-900/50 border-zinc-800">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-indigo-400" />
            How Iterative Refinement Works
          </CardTitle>
          <CardDescription>
            Automatic improvement cycles for your knowledge graph
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-indigo-500/20 flex items-center justify-center text-indigo-400 font-bold">1</div>
                <h3 className="font-medium text-white">Analysis</h3>
              </div>
              <p className="text-sm text-zinc-400">
                System analyzes graph quality every 5 minutes, identifying isolated entities and low-confidence nodes.
              </p>
            </div>
            
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-indigo-500/20 flex items-center justify-center text-indigo-400 font-bold">2</div>
                <h3 className="font-medium text-white">Re-processing</h3>
              </div>
              <p className="text-sm text-zinc-400">
                Source documents are re-analyzed with enhanced context from existing graph knowledge.
              </p>
            </div>
            
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-indigo-500/20 flex items-center justify-center text-indigo-400 font-bold">3</div>
                <h3 className="font-medium text-white">Integration</h3>
              </div>
              <p className="text-sm text-zinc-400">
                New relationships are inferred and added, confidence scores updated, convergence triggered.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Refinement History */}
      <Card className="bg-zinc-900/50 border-zinc-800">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-indigo-400" />
            Refinement History
          </CardTitle>
          <CardDescription>
            Recent automated improvement operations
          </CardDescription>
        </CardHeader>
        <CardContent>
          {refinementHistory.length === 0 ? (
            <p className="text-sm text-zinc-400 text-center py-4">
              No refinement operations yet. Automatic refinement runs every 5 minutes when quality is below 80%.
            </p>
          ) : (
            <div className="space-y-2">
              {refinementHistory.map((item) => (
                <div key={item.id} className="flex items-center justify-between p-3 border rounded-lg bg-zinc-800/50">
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full ${item.status === 'completed' ? 'bg-green-500' : 'bg-red-500'}`} />
                    <div>
                      <p className="text-sm font-medium text-white">{item.method.replace('_', ' ').toUpperCase()}</p>
                      <p className="text-xs text-zinc-400">
                        {new Date(item.timestamp).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <div className="text-right">
                      <p className="text-xs text-zinc-400">Entities</p>
                      <p className="font-medium text-white">{item.entitiesRefined}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-zinc-400">Relationships</p>
                      <p className="font-medium text-white">{item.relationshipsCreated}</p>
                    </div>
                    {item.qualityScoreBefore && item.qualityScoreAfter && (
                      <div className="text-right">
                        <p className="text-xs text-zinc-400">Quality Change</p>
                        <p className={`font-medium ${item.qualityScoreAfter > item.qualityScoreBefore ? 'text-green-500' : 'text-zinc-400'}`}>
                          {Math.round(item.qualityScoreBefore * 100)}% → {Math.round(item.qualityScoreAfter * 100)}%
                        </p>
                      </div>
                    )}
                    <div className="text-right">
                      <p className="text-xs text-zinc-400">Duration</p>
                      <p className="font-medium text-white">{Math.round(item.durationMs / 1000)}s</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
