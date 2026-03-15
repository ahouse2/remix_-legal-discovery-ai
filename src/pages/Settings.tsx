import React, { useState, useEffect } from 'react';
import { Settings as SettingsIcon, Save, RefreshCw, Cpu, Cloud, Key, Database, Zap, Activity, Shield } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { useAuth } from '@/context/AuthContext';

interface LLMConfig {
  llmProvider: string;
  ollamaModel: string;
  ollamaBaseUrl: string;
  openRouterModel: string;
  geminiModel: string;
  hasOpenRouterKey: boolean;
  hasGeminiKey: boolean;
  openRouterApiKey?: string | null;
  geminiApiKey?: string | null;
  neo4jUri?: string | null;
  hasNeo4jPassword: boolean;
  neo4jUser: string;
  maxConcurrentWorkers: number;
  workerHeartbeatInterval: number;
  convergenceSweepInterval: number;
  autoRunConvergence: boolean;
  entityResolutionThreshold: number;
  inferenceMinConfidence: number;
}

interface ModelInfo {
  id: string;
  name: string;
  description?: string;
  size?: number;
  family?: string;
}

export default function Settings() {
  const { user } = useAuth();
  const [config, setConfig] = useState<LLMConfig | null>(null);
  const [openRouterModels, setOpenRouterModels] = useState<ModelInfo[]>([]);
  const [ollamaModels, setOllamaModels] = useState<ModelInfo[]>([]);
  const [geminiModels, setGeminiModels] = useState<ModelInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fetchingModels, setFetchingModels] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'llm' | 'neo4j' | 'swarm' | 'convergence'>('llm');

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    try {
      const idToken = await user?.getIdToken();
      const response = await fetch('/api/settings/config', {
        headers: { 'Authorization': `Bearer ${idToken}` }
      });
      const data = await response.json();
      setConfig(data);
      
      // Auto-fetch models if API keys are present
      if (data.hasOpenRouterKey) {
        fetchModels('openrouter');
      }
      if (data.hasGeminiKey) {
        fetchModels('gemini');
      }
      // Always try to fetch Ollama models (local, no key needed)
      fetchModels('ollama');
    } catch (error) {
      console.error('Failed to fetch config:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchModels = async (provider: 'openrouter' | 'ollama' | 'gemini') => {
    setFetchingModels(provider);
    try {
      const response = await fetch(`/api/settings/${provider}/models`);
      const data = await response.json();
      
      if (provider === 'openrouter') {
        setOpenRouterModels(data);
      } else if (provider === 'ollama') {
        setOllamaModels(data);
      } else if (provider === 'gemini') {
        setGeminiModels(data);
      }
    } catch (error) {
      console.error(`Failed to fetch ${provider} models:`, error);
    } finally {
      setFetchingModels(null);
    }
  };

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setMessage(null);
    try {
      const idToken = await user?.getIdToken();
      const response = await fetch('/api/settings/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify(config)
      });
      if (response.ok) {
        setMessage({ type: 'success', text: 'Settings saved successfully!' });
        fetchConfig();
      } else {
        throw new Error('Failed to save settings');
      }
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Failed to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  const updateConfig = (updates: Partial<LLMConfig>) => {
    setConfig(prev => prev ? { ...prev, ...updates } : null);
  };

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
            <SettingsIcon className="w-8 h-8 text-indigo-400" />
            System Configuration
          </h1>
          <p className="text-zinc-400 mt-2">Manage AI providers, database connections, and swarm behavior.</p>
        </div>
        <Button 
          onClick={handleSave} 
          disabled={saving}
          className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-500/20"
        >
          {saving ? <RefreshCw className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
          Save Changes
        </Button>
      </div>

      {message && (
        <div className={`p-4 rounded-lg border ${message.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400' : 'bg-red-500/10 border-red-500/50 text-red-400'}`}>
          {message.text}
        </div>
      )}

      {/* Tab Navigation */}
      <div className="flex gap-2 border-b border-zinc-800">
        {[
          { id: 'llm', label: 'AI Providers', icon: Cpu },
          { id: 'neo4j', label: 'Knowledge Graph', icon: Database },
          { id: 'swarm', label: 'Swarm Processing', icon: Zap },
          { id: 'convergence', label: 'Convergence', icon: Activity }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2 flex items-center gap-2 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'text-indigo-400 border-b-2 border-indigo-400'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* LLM Provider Settings */}
      {activeTab === 'llm' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="bg-zinc-950 border-zinc-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Cpu className="h-5 w-5 text-indigo-400" />
                LLM Provider Selection
              </CardTitle>
              <CardDescription>Choose which AI provider to use for document analysis.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Active Provider</Label>
                <Select 
                  value={config?.llmProvider} 
                  onValueChange={(val) => updateConfig({ llmProvider: val })}
                >
                  <SelectTrigger className="bg-zinc-900 border-zinc-800">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-900 border-zinc-800 text-white">
                    <SelectItem value="gemini">Google Gemini</SelectItem>
                    <SelectItem value="ollama">Ollama (Local)</SelectItem>
                    <SelectItem value="openrouter">OpenRouter</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Model Picker - Provider Specific */}
              {config?.llmProvider === 'ollama' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Ollama Model</Label>
                    <Button 
                      variant="ghost" 
                      size="sm"
                      onClick={() => fetchModels('ollama')}
                      disabled={fetchingModels === 'ollama'}
                      className="h-6 text-xs"
                    >
                      <RefreshCw className={`w-3 h-3 mr-1 ${fetchingModels === 'ollama' ? 'animate-spin' : ''}`} />
                      Refresh
                    </Button>
                  </div>
                  <Select 
                    value={config.ollamaModel} 
                    onValueChange={(val) => updateConfig({ ollamaModel: val })}
                  >
                    <SelectTrigger className="bg-zinc-900 border-zinc-800">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-900 border-zinc-800 text-white max-h-64">
                      {ollamaModels.length > 0 ? (
                        ollamaModels.map(m => (
                          <SelectItem key={m.id} value={m.id}>
                            <div className="flex items-center gap-2">
                              <span>{m.name}</span>
                              {m.family && <span className="text-xs text-zinc-500">({m.family})</span>}
                            </div>
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value={config.ollamaModel}>{config.ollamaModel}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                  {ollamaModels.length === 0 && (
                    <p className="text-xs text-amber-400">⚠️ No models found. Is Ollama running?</p>
                  )}
                </div>
              )}

              {config?.llmProvider === 'openrouter' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>OpenRouter Model</Label>
                    <Button 
                      variant="ghost" 
                      size="sm"
                      onClick={() => fetchModels('openrouter')}
                      disabled={fetchingModels === 'openrouter'}
                      className="h-6 text-xs"
                    >
                      <RefreshCw className={`w-3 h-3 mr-1 ${fetchingModels === 'openrouter' ? 'animate-spin' : ''}`} />
                      Refresh
                    </Button>
                  </div>
                  <Select 
                    value={config.openRouterModel} 
                    onValueChange={(val) => updateConfig({ openRouterModel: val })}
                  >
                    <SelectTrigger className="bg-zinc-900 border-zinc-800">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-900 border-zinc-800 text-white max-h-64">
                      {openRouterModels.length > 0 ? (
                        openRouterModels.map(m => (
                          <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                        ))
                      ) : (
                        <SelectItem value={config.openRouterModel}>{config.openRouterModel}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {config?.llmProvider === 'gemini' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Gemini Model</Label>
                    <Button 
                      variant="ghost" 
                      size="sm"
                      onClick={() => fetchModels('gemini')}
                      disabled={fetchingModels === 'gemini'}
                      className="h-6 text-xs"
                    >
                      <RefreshCw className={`w-3 h-3 mr-1 ${fetchingModels === 'gemini' ? 'animate-spin' : ''}`} />
                      Refresh
                    </Button>
                  </div>
                  <Select 
                    value={config.geminiModel} 
                    onValueChange={(val) => updateConfig({ geminiModel: val })}
                  >
                    <SelectTrigger className="bg-zinc-900 border-zinc-800">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-900 border-zinc-800 text-white max-h-64">
                      {geminiModels.length > 0 ? (
                        geminiModels.map(m => (
                          <SelectItem key={m.id} value={m.id}>
                            <div>
                              <div className="font-medium">{m.name}</div>
                              {m.description && <div className="text-xs text-zinc-500 truncate">{m.description}</div>}
                            </div>
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value={config.geminiModel}>{config.geminiModel}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Ollama Base URL */}
              {config?.llmProvider === 'ollama' && (
                <div className="space-y-2">
                  <Label>Ollama Base URL</Label>
                  <Input 
                    value={config.ollamaBaseUrl} 
                    onChange={(e) => updateConfig({ ollamaBaseUrl: e.target.value })}
                    placeholder="http://localhost:11434"
                    className="bg-zinc-900 border-zinc-800"
                  />
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="bg-zinc-950 border-zinc-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Key className="h-5 w-5 text-indigo-400" />
                API Credentials
              </CardTitle>
              <CardDescription>Secure storage for your API keys.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Gemini API Key</Label>
                <Input 
                  type="password"
                  value={config?.geminiApiKey || ''}
                  onChange={(e) => updateConfig({ geminiApiKey: e.target.value })}
                  placeholder={config?.hasGeminiKey ? '********' : 'Enter your API key'}
                  className="bg-zinc-900 border-zinc-800"
                />
                <div className="flex items-center gap-2">
                  <div className={`h-2 w-2 rounded-full ${config?.hasGeminiKey ? 'bg-emerald-500' : 'bg-zinc-600'}`} />
                  <span className="text-xs text-zinc-500">
                    {config?.hasGeminiKey ? 'Configured' : 'Not configured'}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label>OpenRouter API Key</Label>
                <Input 
                  type="password"
                  value={config?.openRouterApiKey || ''}
                  onChange={(e) => updateConfig({ openRouterApiKey: e.target.value })}
                  placeholder={config?.hasOpenRouterKey ? '********' : 'sk-or-v1-...'}
                  className="bg-zinc-900 border-zinc-800"
                />
                <div className="flex items-center gap-2">
                  <div className={`h-2 w-2 rounded-full ${config?.hasOpenRouterKey ? 'bg-emerald-500' : 'bg-zinc-600'}`} />
                  <span className="text-xs text-zinc-500">
                    {config?.hasOpenRouterKey ? 'Configured' : 'Not configured'}
                  </span>
                </div>
                <p className="text-xs text-zinc-500">
                  Get your key at <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline">openrouter.ai</a>
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Neo4j Settings */}
      {activeTab === 'neo4j' && (
        <Card className="bg-zinc-950 border-zinc-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5 text-indigo-400" />
              Neo4j Graph Database
            </CardTitle>
            <CardDescription>Configure your knowledge graph connection.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Neo4j URI</Label>
                <Input 
                  value={config?.neo4jUri || ''}
                  onChange={(e) => updateConfig({ neo4jUri: e.target.value })}
                  placeholder="bolt://localhost:7687"
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
              <div className="space-y-2">
                <Label>Username</Label>
                <Input 
                  value={config?.neo4jUser || ''}
                  onChange={(e) => updateConfig({ neo4jUser: e.target.value })}
                  placeholder="neo4j"
                  className="bg-zinc-900 border-zinc-800"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Password</Label>
              <Input 
                type="password"
                onChange={(e) => updateConfig({ neo4jPassword: e.target.value })}
                placeholder={config?.hasNeo4jPassword ? '********' : 'Enter Neo4j password'}
                className="bg-zinc-900 border-zinc-800"
              />
              <div className="flex items-center gap-2">
                <div className={`h-2 w-2 rounded-full ${config?.hasNeo4jPassword ? 'bg-emerald-500' : 'bg-zinc-600'}`} />
                <span className="text-xs text-zinc-500">
                  {config?.hasNeo4jPassword ? 'Password configured' : 'Not configured'}
                </span>
              </div>
            </div>
            <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30">
              <div className="flex items-start gap-3">
                <Shield className="w-5 h-5 text-amber-400 mt-0.5" />
                <div className="text-sm text-amber-200">
                  <p className="font-semibold mb-1">Security Notice</p>
                  <p>Credentials are stored encrypted in SQLite and never exposed to the frontend after saving.</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Swarm Settings */}
      {activeTab === 'swarm' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="bg-zinc-950 border-zinc-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-indigo-400" />
                Worker Configuration
              </CardTitle>
              <CardDescription>Control parallel processing behavior.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Max Concurrent Workers</Label>
                  <span className="text-sm font-mono text-indigo-400">{config?.maxConcurrentWorkers}</span>
                </div>
                <Slider
                  value={[config?.maxConcurrentWorkers || 4]}
                  onValueChange={([val]) => updateConfig({ maxConcurrentWorkers: val })}
                  min={1}
                  max={16}
                  step={1}
                  className="py-2"
                />
                <p className="text-xs text-zinc-500">Number of parallel workers for document processing.</p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Heartbeat Interval (seconds)</Label>
                  <span className="text-sm font-mono text-indigo-400">{config?.workerHeartbeatInterval}</span>
                </div>
                <Slider
                  value={[config?.workerHeartbeatInterval || 10]}
                  onValueChange={([val]) => updateConfig({ workerHeartbeatInterval: val })}
                  min={5}
                  max={60}
                  step={5}
                  className="py-2"
                />
                <p className="text-xs text-zinc-500">How often workers report their status.</p>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-zinc-950 border-zinc-900">
            <CardHeader>
              <CardTitle className="text-indigo-400">Performance Tips</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-zinc-400">
              <div className="flex gap-2">
                <span className="text-emerald-400">▸</span>
                <span>Increase workers for faster batch processing (uses more RAM/CPU)</span>
              </div>
              <div className="flex gap-2">
                <span className="text-emerald-400">▸</span>
                <span>Decrease heartbeat for faster dead worker detection</span>
              </div>
              <div className="flex gap-2">
                <span className="text-emerald-400">▸</span>
                <span>Default settings work well for most use cases</span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Convergence Settings */}
      {activeTab === 'convergence' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="bg-zinc-950 border-zinc-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-indigo-400" />
                Graph Refinement
              </CardTitle>
              <CardDescription>Automated knowledge graph optimization.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Auto-Run Convergence</Label>
                  <p className="text-xs text-zinc-500">Automatically refine graph in background</p>
                </div>
                <Switch
                  checked={config?.autoRunConvergence}
                  onCheckedChange={(val) => updateConfig({ autoRunConvergence: val })}
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Sweep Interval (minutes)</Label>
                  <span className="text-sm font-mono text-indigo-400">{config?.convergenceSweepInterval}</span>
                </div>
                <Slider
                  value={[config?.convergenceSweepInterval || 5]}
                  onValueChange={([val]) => updateConfig({ convergenceSweepInterval: val })}
                  min={1}
                  max={60}
                  step={1}
                  disabled={!config?.autoRunConvergence}
                  className="py-2"
                />
                <p className="text-xs text-zinc-500">How often to run entity resolution and inference.</p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Entity Resolution Threshold</Label>
                  <span className="text-sm font-mono text-indigo-400">{(config?.entityResolutionThreshold || 0.85).toFixed(2)}</span>
                </div>
                <Slider
                  value={[config?.entityResolutionThreshold || 0.85]}
                  onValueChange={([val]) => updateConfig({ entityResolutionThreshold: val })}
                  min={0.5}
                  max={0.99}
                  step={0.05}
                  className="py-2"
                />
                <p className="text-xs text-zinc-500">Confidence required to merge duplicate entities.</p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Inference Minimum Confidence</Label>
                  <span className="text-sm font-mono text-indigo-400">{(config?.inferenceMinConfidence || 0.6).toFixed(2)}</span>
                </div>
                <Slider
                  value={[config?.inferenceMinConfidence || 0.6]}
                  onValueChange={([val]) => updateConfig({ inferenceMinConfidence: val })}
                  min={0.3}
                  max={0.95}
                  step={0.05}
                  className="py-2"
                />
                <p className="text-xs text-zinc-500">Confidence required to infer new relationships.</p>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-zinc-950 border-zinc-900">
            <CardHeader>
              <CardTitle className="text-indigo-400">Refinement Behavior</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-zinc-400">
              <div className="flex gap-2">
                <span className="text-emerald-400">▸</span>
                <span>Higher thresholds = fewer changes, more precision</span>
              </div>
              <div className="flex gap-2">
                <span className="text-emerald-400">▸</span>
                <span>Lower thresholds = more aggressive merging/inference</span>
              </div>
              <div className="flex gap-2">
                <span className="text-emerald-400">▸</span>
                <span>Disable auto-run for manual control via API</span>
              </div>
              <div className="pt-3 mt-3 border-t border-zinc-800">
                <p className="text-xs">
                  Current settings will take effect on next convergence sweep.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
