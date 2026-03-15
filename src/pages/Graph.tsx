import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Download, Loader2, RefreshCw, Filter, X, Link as LinkIcon, FileText, Sparkles } from 'lucide-react';
import ForceGraph2D from 'react-force-graph-2d';
import { useAuth } from '@/context/AuthContext';
import { useCases } from '@/context/CasesContext';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface Entity {
  id: string;
  name: string;
  type: string;
  description?: string;
  properties?: string; // JSON string
  fileId: string;
}

interface Relationship {
  id: string;
  sourceEntity: string;
  targetEntity: string;
  type: string;
  description?: string;
  fileId: string;
}

interface GraphNode {
  id: string;
  group: number;
  val: number;
  type: string;
  description?: string;
  properties?: any;
  fileIds: string[];
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number;
  fy?: number;
}

interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
  type?: string;
  description?: string;
}

interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export default function Graph() {
  const [entities, setEntities] = useState<Entity[]>([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [graphData, setGraphData] = useState<GraphData>({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);
  const [refining, setRefining] = useState(false);
  const [continuousRefining, setContinuousRefining] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<any>(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const { user } = useAuth();
  const { activeCase } = useCases();
  
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [hoverNode, setHoverNode] = useState<GraphNode | null>(null);

  useEffect(() => {
    if (containerRef.current) {
      setDimensions({
        width: containerRef.current.offsetWidth,
        height: containerRef.current.offsetHeight
      });
    }
    
    const observer = new ResizeObserver(entries => {
      if (entries[0]) {
        setDimensions({
          width: entries[0].contentRect.width,
          height: entries[0].contentRect.height
        });
      }
    });
    
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const checkContinuousStatus = useCallback(async () => {
    if (!user || !activeCase) return;
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/graph/refine/continuous/status?caseId=${activeCase.id}`, {
        headers: { 'Authorization': `Bearer ${idToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        setContinuousRefining(data.isRunning);
      }
    } catch (e) {
      console.error("Failed to check continuous refinement status", e);
    }
  }, [user, activeCase]);

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const headers = { 'Authorization': `Bearer ${idToken}` };
      
      const entitiesUrl = activeCase ? `/api/entities?caseId=${activeCase.id}` : '/api/entities';
      const relsUrl = activeCase ? `/api/relationships?caseId=${activeCase.id}` : '/api/relationships';
      
      const [entitiesRes, relsRes] = await Promise.all([
        fetch(entitiesUrl, { headers }),
        fetch(relsUrl, { headers })
      ]);
      
      if (!entitiesRes.ok) throw new Error('Failed to fetch entities');
      if (!relsRes.ok) throw new Error('Failed to fetch relationships');
      
      const entitiesData = await entitiesRes.json();
      const relsData = await relsRes.json();
      
      setEntities(entitiesData || []);
      setRelationships(relsData || []);
    } catch (error) {
      console.error("Error fetching graph data:", error);
    } finally {
      setLoading(false);
    }
  }, [user, activeCase]);

  useEffect(() => {
    if (user) {
      fetchData();
      checkContinuousStatus();
    } else {
      setLoading(false);
    }
  }, [user, fetchData, checkContinuousStatus]);

  const handleRefineGraph = async () => {
    if (!user || !activeCase) return;
    setRefining(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/graph/refine', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ caseId: activeCase.id })
      });
      if (!res.ok) throw new Error('Failed to refine graph');
      
      // Re-fetch data after refinement
      await fetchData();
    } catch (error) {
      console.error("Error refining graph:", error);
    } finally {
      setRefining(false);
    }
  };

  const toggleContinuousRefinement = async () => {
    if (!user || !activeCase) return;
    try {
      const idToken = await user.getIdToken();
      const endpoint = continuousRefining ? '/api/graph/refine/continuous/stop' : '/api/graph/refine/continuous/start';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ caseId: activeCase.id })
      });
      
      if (res.ok) {
        setContinuousRefining(!continuousRefining);
        if (!continuousRefining) {
          // If we just started it, maybe fetch data after a short delay to see initial results
          setTimeout(fetchData, 5000);
        }
      }
    } catch (error) {
      console.error("Error toggling continuous refinement:", error);
    }
  };

  useEffect(() => {
    if (entities.length > 0) {
      processGraphData(entities, relationships, typeFilter);
    } else {
      setGraphData({ nodes: [], links: [] });
    }
  }, [entities, relationships, typeFilter]);

  const processGraphData = (data: Entity[], rels: Relationship[], filter: string) => {
    const filteredData = filter === 'all' ? data : data.filter(e => e.type === filter);
    
    const nodeMap = new Map<string, GraphNode>();
    
    filteredData.forEach(e => {
      if (!nodeMap.has(e.name)) {
        let parsedProperties = undefined;
        if (e.properties) {
          try {
            parsedProperties = JSON.parse(e.properties);
          } catch (err) {
            console.error("Failed to parse properties for", e.name);
          }
        }
        
        nodeMap.set(e.name, {
          id: e.name,
          group: e.type === 'PERSON' ? 1 : e.type === 'ORGANIZATION' ? 2 : 3,
          val: e.type === 'PERSON' ? 2 : 1.5,
          type: e.type,
          description: e.description,
          properties: parsedProperties,
          fileIds: []
        });
      }
      const node = nodeMap.get(e.name)!;
      if (!node.fileIds.includes(e.fileId)) {
        node.fileIds.push(e.fileId);
      }
    });

    const links: GraphLink[] = [];
    
    // Add explicit relationships
    (rels || []).forEach(r => {
      if (nodeMap.has(r.sourceEntity) && nodeMap.has(r.targetEntity)) {
        links.push({
          source: r.sourceEntity,
          target: r.targetEntity,
          type: r.type,
          description: r.description
        });
      }
    });

    // If no explicit relationships, fallback to co-occurrence
    if (links.length === 0) {
      const entitiesByFile: Record<string, Entity[]> = {};
      
      filteredData.forEach(e => {
        if (!entitiesByFile[e.fileId]) entitiesByFile[e.fileId] = [];
        entitiesByFile[e.fileId].push(e);
      });

      Object.values(entitiesByFile).forEach(fileEntities => {
        for (let i = 0; i < fileEntities.length; i++) {
          for (let j = i + 1; j < fileEntities.length; j++) {
            links.push({
              source: fileEntities[i].name,
              target: fileEntities[j].name,
              type: 'CO_OCCURS'
            });
          }
        }
      });
    }

    const uniqueNodes = Array.from(nodeMap.values());
    
    // Deduplicate links
    const uniqueLinksMap = new Map<string, GraphLink>();
    links.forEach(l => {
      const s = typeof l.source === 'object' ? l.source.id : l.source;
      const t = typeof l.target === 'object' ? l.target.id : l.target;
      const key = `${s}-${t}-${l.type}`;
      if (!uniqueLinksMap.has(key)) {
        uniqueLinksMap.set(key, l);
      }
    });
    
    const uniqueLinks = Array.from(uniqueLinksMap.values());

    setGraphData({ nodes: uniqueNodes, links: uniqueLinks });
    setSelectedNode(null);
  };

  const handleExportCypher = () => {
    let cypher = '// Exported from Legal Discovery AI\n';
    graphData.nodes.forEach(node => {
      const label = node.type === 'PERSON' ? 'Person' : node.type === 'ORGANIZATION' ? 'Organization' : 'Location';
      cypher += `MERGE (:Entity:${label} {name: "${node.id}"});\n`;
    });
    graphData.links.forEach(link => {
      const source = typeof link.source === 'object' ? link.source.id : link.source;
      const target = typeof link.target === 'object' ? link.target.id : link.target;
      const relType = link.type ? link.type.toUpperCase().replace(/[^A-Z0-9_]/g, '_') : 'RELATED_TO';
      cypher += `MATCH (a:Entity {name: "${source}"}), (b:Entity {name: "${target}"}) MERGE (a)-[:${relType}]->(b);\n`;
    });
    
    const blob = new Blob([cypher], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'full_knowledge_graph.cypher';
    a.click();
  };

  const handleExportJSON = () => {
    const exportData = {
      nodes: graphData.nodes.map(n => ({ 
        id: n.id, 
        type: n.type, 
        description: n.description,
        properties: n.properties,
        fileIds: n.fileIds 
      })),
      links: graphData.links.map(l => ({
        source: typeof l.source === 'object' ? l.source.id : l.source,
        target: typeof l.target === 'object' ? l.target.id : l.target,
        type: l.type,
        description: l.description
      }))
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'graph_data.json';
    a.click();
  };

  const handleNodeClick = useCallback((node: GraphNode) => {
    setSelectedNode(node);
    if (graphRef.current) {
      graphRef.current.centerAt(node.x, node.y, 1000);
      graphRef.current.zoom(2, 1000);
    }
  }, []);

  const highlightNodes = useMemo(() => {
    const set = new Set<string>();
    if (hoverNode) {
      set.add(hoverNode.id);
      graphData.links.forEach(link => {
        const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
        const targetId = typeof link.target === 'object' ? link.target.id : link.target;
        if (sourceId === hoverNode.id) set.add(targetId);
        if (targetId === hoverNode.id) set.add(sourceId);
      });
    }
    if (selectedNode) {
      set.add(selectedNode.id);
      graphData.links.forEach(link => {
        const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
        const targetId = typeof link.target === 'object' ? link.target.id : link.target;
        if (sourceId === selectedNode.id) set.add(targetId);
        if (targetId === selectedNode.id) set.add(sourceId);
      });
    }
    return set;
  }, [hoverNode, selectedNode, graphData.links]);

  const highlightLinks = useMemo(() => {
    const set = new Set<GraphLink>();
    if (hoverNode || selectedNode) {
      const focusNodeId = hoverNode?.id || selectedNode?.id;
      graphData.links.forEach(link => {
        const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
        const targetId = typeof link.target === 'object' ? link.target.id : link.target;
        if (sourceId === focusNodeId || targetId === focusNodeId) {
          set.add(link);
        }
      });
    }
    return set;
  }, [hoverNode, selectedNode, graphData.links]);

  return (
    <div className="space-y-8 h-[calc(100vh-12rem)] flex flex-col">
      <div className="flex justify-between items-center shrink-0">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Knowledge Graph</h1>
          <p className="text-zinc-400 mt-2">Interactive visualization of entities and relationships.</p>
        </div>
        <div className="flex gap-2 items-center">
          <div className="flex items-center gap-2 mr-4">
            <Filter className="h-4 w-4 text-zinc-400" />
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-[150px] bg-zinc-900 border-zinc-800 text-zinc-300">
                <SelectValue placeholder="Filter Type" />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-300">
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="PERSON">Person</SelectItem>
                <SelectItem value="ORGANIZATION">Organization</SelectItem>
                <SelectItem value="LOCATION">Location</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" size="sm" onClick={() => processGraphData(entities, relationships, typeFilter)} className="border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white">
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={toggleContinuousRefinement} disabled={loading || entities.length === 0} className={`border-zinc-700 ${continuousRefining ? 'bg-emerald-900/30 text-emerald-300 hover:bg-emerald-900/50 hover:text-emerald-200 border-emerald-700' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white'}`}>
            {continuousRefining ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
            {continuousRefining ? 'Auto-Refining' : 'Auto-Refine'}
          </Button>
          <Button variant="outline" size="sm" onClick={handleRefineGraph} disabled={refining || loading || entities.length === 0} className="border-indigo-700 bg-indigo-900/30 text-indigo-300 hover:bg-indigo-900/50 hover:text-indigo-200">
            {refining ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
            {refining ? 'Refining...' : 'Refine Graph (AI)'}
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportJSON} disabled={loading || graphData.nodes.length === 0} className="border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white">
            <Download className="h-4 w-4 mr-2" />
            Export JSON
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCypher} disabled={loading || graphData.nodes.length === 0} className="border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white">
            <Download className="h-4 w-4 mr-2" />
            Export Cypher
          </Button>
        </div>
      </div>

      <div className="flex-1 flex gap-4 overflow-hidden">
        <Card className="flex-1 overflow-hidden border-zinc-800 bg-zinc-950/90 backdrop-blur-md relative">
          <CardContent className="h-full p-0" ref={containerRef}>
            {loading ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-500">
                <Loader2 className="h-8 w-8 animate-spin mb-4 text-indigo-500" />
                <p>Loading graph data...</p>
              </div>
            ) : !user ? (
              <div className="absolute inset-0 flex items-center justify-center text-zinc-500">
                Please sign in to view knowledge graph.
              </div>
            ) : graphData.nodes.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-500">
                <p className="mb-4">No graph data available.</p>
                <p className="text-sm">Process files to extract entities and build the graph.</p>
              </div>
            ) : (
              <ForceGraph2D
                ref={graphRef}
                width={dimensions.width}
                height={dimensions.height}
                graphData={graphData}
                nodeLabel="id"
                nodeAutoColorBy="group"
                linkDirectionalParticles={link => highlightLinks.has(link as GraphLink) ? 4 : 0}
                linkDirectionalParticleWidth={2}
                linkWidth={link => highlightLinks.has(link as GraphLink) ? 2 : 1}
                backgroundColor="#09090b"
                nodeRelSize={6}
                linkColor={link => highlightLinks.has(link as GraphLink) ? '#818cf8' : '#3f3f46'}
                linkLabel={link => {
                  const l = link as GraphLink;
                  return l.type ? `${l.type}${l.description ? `: ${l.description}` : ''}` : '';
                }}
                onNodeClick={handleNodeClick}
                onNodeHover={(node) => setHoverNode(node as GraphNode | null)}
                onBackgroundClick={() => setSelectedNode(null)}
                nodeCanvasObject={(node, ctx, globalScale) => {
                  const label = node.id as string;
                  const fontSize = 12/globalScale;
                  ctx.font = `${fontSize}px Sans-Serif`;
                  const textWidth = ctx.measureText(label).width;
                  const bckgDimensions = [textWidth, fontSize].map(n => n + fontSize * 0.2);

                  const isHighlighted = highlightNodes.size === 0 || highlightNodes.has(node.id as string);
                  
                  ctx.fillStyle = isHighlighted ? 'rgba(0, 0, 0, 0.8)' : 'rgba(0, 0, 0, 0.2)';
                  ctx.fillRect(node.x! - bckgDimensions[0] / 2, node.y! - bckgDimensions[1] / 2, bckgDimensions[0], bckgDimensions[1]);

                  ctx.textAlign = 'center';
                  ctx.textBaseline = 'middle';
                  
                  if (node.group === 1) ctx.fillStyle = isHighlighted ? '#818cf8' : '#818cf840';
                  else if (node.group === 2) ctx.fillStyle = isHighlighted ? '#34d399' : '#34d39940';
                  else ctx.fillStyle = isHighlighted ? '#fbbf24' : '#fbbf2440';

                  ctx.fillText(label, node.x!, node.y!);
                  (node as any).__bckgDimensions = bckgDimensions;
                }}
                nodePointerAreaPaint={(node, color, ctx) => {
                  ctx.fillStyle = color;
                  const bckgDimensions = (node as any).__bckgDimensions;
                  if (bckgDimensions) {
                    ctx.fillRect(node.x! - bckgDimensions[0] / 2, node.y! - bckgDimensions[1] / 2, bckgDimensions[0], bckgDimensions[1]);
                  }
                }}
              />
            )}
          </CardContent>
        </Card>

        {selectedNode && (
          <Card className="w-80 border-zinc-800 bg-zinc-900/95 backdrop-blur-md shrink-0 flex flex-col overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between pb-2 border-b border-zinc-800">
              <CardTitle className="text-zinc-100 text-lg">Entity Details</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setSelectedNode(null)} className="h-8 w-8 text-zinc-400 hover:text-white">
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="p-4 overflow-y-auto flex-1 space-y-4">
              <div>
                <h3 className="text-sm font-medium text-zinc-500 uppercase tracking-wider mb-1">Name</h3>
                <p className="text-zinc-100 font-medium">{selectedNode.id}</p>
              </div>
              <div>
                <h3 className="text-sm font-medium text-zinc-500 uppercase tracking-wider mb-1">Type</h3>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                  selectedNode.group === 1 ? 'bg-indigo-950 text-indigo-400 border-indigo-900' :
                  selectedNode.group === 2 ? 'bg-emerald-950 text-emerald-400 border-emerald-900' :
                  'bg-amber-950 text-amber-400 border-amber-900'
                }`}>
                  {selectedNode.type}
                </span>
              </div>
              {selectedNode.description && (
                <div>
                  <h3 className="text-sm font-medium text-zinc-500 uppercase tracking-wider mb-1">Description</h3>
                  <p className="text-zinc-300 text-sm">{selectedNode.description}</p>
                </div>
              )}
              {selectedNode.properties && Object.keys(selectedNode.properties).length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-zinc-500 uppercase tracking-wider mb-1">Properties</h3>
                  <div className="space-y-1">
                    {Object.entries(selectedNode.properties).map(([key, value]) => (
                      <div key={key} className="text-sm">
                        <span className="text-zinc-400 font-medium">{key}: </span>
                        <span className="text-zinc-200">{String(value)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <h3 className="text-sm font-medium text-zinc-500 uppercase tracking-wider mb-2 flex items-center gap-2">
                  <LinkIcon className="h-4 w-4" />
                  Linked Files ({selectedNode.fileIds.length})
                </h3>
                <div className="space-y-2">
                  {selectedNode.fileIds.map((fileId, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm text-zinc-300 bg-zinc-800/50 p-2 rounded border border-zinc-800">
                      <FileText className="h-4 w-4 text-zinc-500 shrink-0" />
                      <span className="truncate">{fileId}</span>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
