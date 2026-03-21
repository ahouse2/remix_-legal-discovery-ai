import { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FileText, Image, File, CheckCircle, Loader2, Download, Database, Filter, BrainCircuit, Activity, Zap, Pause, Play, XCircle } from 'lucide-react';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ResponsiveContainer, LineChart, Line, YAxis, XAxis, Tooltip } from 'recharts';
import { useCases } from '@/context/CasesContext';
import { useAuth } from '@/context/AuthContext';

interface IndexedFile {
  id: string;
  name: string;
  mimeType: string;
  processed: boolean;
  summary?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  topics?: string[];
  driveId?: string;
  caseId?: string;
}

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EnhancedUploadTracker } from '@/components/EnhancedUploadTracker';

export default function Files() {
  const { activeCase } = useCases();
  const { user } = useAuth();
  const [files, setFiles] = useState<IndexedFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);
  
  const [isFolderDialogOpen, setIsFolderDialogOpen] = useState(false);
  const [folders, setFolders] = useState<{id: string, name: string}[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');

  const fetchFolders = async () => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/files/folders', {
        headers: { 'Authorization': `Bearer ${idToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        setFolders(data.folders || []);
      }
    } catch (err) {
      console.error("Error fetching folders:", err);
    }
  };

  const handleOpenFolderDialog = () => {
    fetchFolders();
    setIsFolderDialogOpen(true);
  };

  // Progress and Throughput tracking
  const [indexingProgress, setIndexingProgress] = useState<{ total: number; current: number; speed: number; unit: string } | null>(null);
  const [throughputData, setThroughputData] = useState<{ time: number; speed: number }[]>([]);
  const throughputInterval = useRef<any>(null);
  
  // Current upload operation for EnhancedUploadTracker
  const [currentUpload, setCurrentUpload] = useState<{ name: string; size: number } | null>(null);

  const fetchFiles = async () => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const url = activeCase ? `/api/files?caseId=${activeCase.id}` : '/api/files';
      const res = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${idToken}`
        }
      });
      if (!res.ok) throw new Error('Failed to fetch files');
      const data = await res.json();
      setFiles(data);
      setError(null);
    } catch (err: any) {
      console.error("Error fetching files:", err);
      setError("Failed to load files.");
    }
  };

  useEffect(() => {
    fetchFiles();
  }, [user, activeCase]);

  const [isPaused, setIsPaused] = useState(false);
  const [isCancelled, setIsCancelled] = useState(false);
  const isPausedRef = useRef(false);
  const isCancelledRef = useRef(false);

  // Sync refs with state for use in async loops
  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    isCancelledRef.current = isCancelled;
  }, [isCancelled]);

  const waitIfPaused = async () => {
    while (isPausedRef.current && !isCancelledRef.current) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  };

  const handleIndex = async () => {
    setIsFolderDialogOpen(false);
    if (!user) return;
    if (!activeCase) {
      alert("Please select or create a case first.");
      return;
    }

    const idToken = await user.getIdToken();
    setLoading(true);
    setError(null);
    setThroughputData([]);
    setIsPaused(false);
    setIsCancelled(false);
    
    let totalBytes = 0;
    let processedBytes = 0;

    try {
      const res = await fetch('/api/files/index', { 
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({
          folderId: selectedFolderId === 'all' ? undefined : selectedFolderId
        })
      });
      
      if (!res.ok) {
        throw new Error(await res.text());
      }
      
      const data = await res.json();
      const filesToIndex = data.files;
      totalBytes = filesToIndex.reduce((acc: number, f: any) => acc + (parseInt(f.size) || 0), 0);
      
      // Set current upload operation for EnhancedUploadTracker
      if (filesToIndex.length > 0) {
        setCurrentUpload({
          name: `Indexing ${filesToIndex.length} file(s)`,
          size: totalBytes
        });
      }
      
      setIndexingProgress({ total: filesToIndex.length, current: 0, speed: 0, unit: 'MB/s' });

      const batchSize = 20;
      for (let i = 0; i < filesToIndex.length; i += batchSize) {
        await waitIfPaused();
        if (isCancelledRef.current) break;

        const batch = filesToIndex.slice(i, i + batchSize);
        const batchStartTime = Date.now();
        let batchBytes = 0;

        const filesToInsert = batch.map((file: any) => {
          batchBytes += parseInt(file.size) || 0;
          return {
            id: file.id,
            name: file.name,
            mimeType: file.mimeType,
            webViewLink: file.webViewLink || '',
            thumbnailLink: file.thumbnailLink || '',
            driveId: file.id,
            processed: false,
            caseId: activeCase.id,
            size: file.size || '0'
          };
        });

        const batchRes = await fetch('/api/files/batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
          },
          body: JSON.stringify({ files: filesToInsert })
        });

        if (!batchRes.ok) {
           console.error("Error adding batch");
        }
        
        const batchEndTime = Date.now();
        const batchDuration = (batchEndTime - batchStartTime) / 1000; // seconds
        const currentSpeed = (batchBytes / 1024 / 1024) / (batchDuration || 1); // MB/s
        
        processedBytes += batchBytes;
        setIndexingProgress(prev => prev ? { ...prev, current: Math.min(i + batch.length, filesToIndex.length), speed: currentSpeed } : null);
        setThroughputData(prev => [...prev.slice(-19), { time: Date.now(), speed: currentSpeed }]);
      }
      
      // Complete the upload tracker
      if (currentUpload) {
        setCurrentUpload(null);
      }
      
      // Refresh files list
      await fetchFiles();
      
    } catch (err: any) {
      console.error('Failed to index files:', err);
      const errorMessage = err.message || 'Unknown error';
      if (errorMessage.includes('permission') || errorMessage.includes('Permission') || errorMessage.includes('invalid authentication credentials')) {
        alert(`Authentication Error: ${errorMessage}. Please sign in again to refresh your Drive permissions.`);
      } else {
        alert(`Failed to index files: ${errorMessage}`);
      }
      // Clear upload tracker on error
      setCurrentUpload(null);
    } finally {
      setLoading(false);
      setIsPaused(false);
      // Removed setTimeout so the progress stays visible until manually dismissed or next operation
    }
  };

  const handleProcessAll = async () => {
    if (!user) return;
    const idToken = await user.getIdToken();

    const unprocessedFiles = files.filter(f => !f.processed && f.driveId);
    if (unprocessedFiles.length === 0) {
      alert("No pending files to process.");
      return;
    }

    setLoading(true);
    setIsPaused(false);
    setIsCancelled(false);
    setThroughputData([]);
    
    // Use parallel processing with batch endpoint
    try {
      const fileIds = unprocessedFiles.map(f => f.id);
      
      // Queue all files for parallel processing
      const batchRes = await fetch('/api/files/batch-process', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({
          fileIds,
          caseId: activeCase?.id
        })
      });
      
      if (!batchRes.ok) {
        throw new Error(await batchRes.text());
      }
      
      const batchData = await batchRes.json();
      const batchId = batchData.batchId;
      
      console.log(`🚀 Queued ${batchData.queued} files for parallel processing (Batch ID: ${batchId})`);
      
      // Set up progress tracking
      setIndexingProgress({ total: unprocessedFiles.length, current: 0, speed: 0, unit: 'files/s' });
      
      // Poll for progress
      const progressInterval = setInterval(async () => {
        try {
          const progressRes = await fetch(`/api/files/batch-progress/${batchId}`);
          const progress = await progressRes.json();
          
          setIndexingProgress(prev => prev ? {
            ...prev,
            current: progress.completed + progress.processing,
            speed: (progress.completed / (progress.total || 1)) * 5 // Estimated files/s
          } : null);
          
          if (progress.percentComplete >= 100) {
            clearInterval(progressInterval);
            await fetchFiles();
            setCurrentUpload(null);
          }
        } catch (progressError) {
          console.error('Error polling progress:', progressError);
        }
      }, 2000);
      
    } catch (err: any) {
      console.error('Failed to queue batch process:', err);
      alert(`Failed to start parallel processing: ${err.message}`);
    } finally {
      setLoading(false);
      setIsPaused(false);
    }
  };

  const handleProcess = async (file: IndexedFile, providedToken?: string) => {
    if (!user) return;
    const idToken = providedToken || await user.getIdToken();
    
    if (!file.driveId) {
      alert("This file is missing a Google Drive ID. Please re-index your files.");
      return;
    }
    setProcessing(file.id);
    try {
      const res = await fetch('/api/files/process', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ 
          fileId: file.id,
          driveId: file.driveId,
          name: file.name,
          mimeType: file.mimeType,
          caseId: activeCase?.id
        })
      });
      
      if (!res.ok) {
        throw new Error(await res.text());
      }
      
      // Refresh files list
      await fetchFiles();

    } catch (err) {
      console.error('Failed to process file', err);
    } finally {
      setProcessing(null);
    }
  };

  const getIcon = (mimeType: string) => {
    if (mimeType.includes('pdf')) return <FileText className="h-4 w-4 text-red-500" />;
    if (mimeType.includes('image')) return <Image className="h-4 w-4 text-blue-500" />;
    return <File className="h-4 w-4 text-zinc-500" />;
  };

  // Get unique topics for filter
  const allTopics = Array.from(new Set(files.flatMap(f => f.topics || []))).sort();

  const filteredFiles = files.filter(file => {
    const matchesType = typeFilter === 'all' || file.mimeType.includes(typeFilter);
    const matchesTopic = topicFilter === 'all' || (file.topics && file.topics.includes(topicFilter));
    return matchesType && matchesTopic;
  });

  return (
    <div className="space-y-8 min-h-screen pb-20">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">File Explorer</h1>
          <p className="text-zinc-400 mt-2">Browse and manage indexed evidence files.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={handleProcessAll} disabled={loading || !user || files.filter(f => !f.processed).length === 0} variant="outline" className="border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white">
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <BrainCircuit className="h-4 w-4 mr-2" />}
            Process All Pending
          </Button>
          <Button onClick={handleOpenFolderDialog} disabled={loading || !user} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-500/20">
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Download className="h-4 w-4 mr-2" />}
            Index Drive Folder
          </Button>
        </div>
      </div>

      <Dialog open={isFolderDialogOpen} onOpenChange={setIsFolderDialogOpen}>
        <DialogContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
          <DialogHeader>
            <DialogTitle>Select Folder to Index</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Choose a specific folder to index, or index your entire Google Drive. This will recursively index all supported files within the selected folder.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Select value={selectedFolderId} onValueChange={setSelectedFolderId}>
              <SelectTrigger className="w-full bg-zinc-800 border-zinc-700 text-zinc-100">
                <SelectValue placeholder="Select a folder" />
              </SelectTrigger>
              <SelectContent className="bg-zinc-800 border-zinc-700 text-zinc-100 max-h-[300px]">
                <SelectItem value="all">Entire Drive</SelectItem>
                {folders.map(folder => (
                  <SelectItem key={folder.id} value={folder.id}>{folder.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsFolderDialogOpen(false)} className="border-zinc-700 text-zinc-300 hover:bg-zinc-800">Cancel</Button>
            <Button onClick={handleIndex} className="bg-indigo-600 hover:bg-indigo-700 text-white">Start Indexing</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {error && (
        <div className="bg-red-500/10 border border-red-500/50 text-red-400 px-4 py-3 rounded-md">
          {error}
        </div>
      )}

      {/* Enhanced Upload Tracker with Sparkline */}
      {currentUpload && indexingProgress && (
        <EnhancedUploadTracker 
          fileName={currentUpload.name}
          fileSize={currentUpload.size}
          uploadedBytes={(indexingProgress.current / indexingProgress.total) * currentUpload.size}
          status={indexingProgress.current >= indexingProgress.total ? 'processing' : 'uploading'}
          speedMbps={indexingProgress.speed}
          onUploadComplete={() => {
            console.log('Upload complete');
          }}
        />
      )}

      <div className="flex gap-4 items-center">
        <div className="flex items-center gap-2 text-zinc-400 text-sm">
          <Filter className="h-4 w-4" />
          Filters:
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-[180px] bg-zinc-900/50 border-zinc-800 text-zinc-300">
            <SelectValue placeholder="File Type" />
          </SelectTrigger>
          <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-300">
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="pdf">PDF Documents</SelectItem>
            <SelectItem value="image">Images</SelectItem>
            <SelectItem value="word">Word Documents</SelectItem>
          </SelectContent>
        </Select>

        <Select value={topicFilter} onValueChange={setTopicFilter}>
          <SelectTrigger className="w-[180px] bg-zinc-900/50 border-zinc-800 text-zinc-300">
            <SelectValue placeholder="Topic" />
          </SelectTrigger>
          <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-300">
            <SelectItem value="all">All Topics</SelectItem>
            {allTopics.map(topic => (
              <SelectItem key={topic} value={topic}>{topic}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {indexingProgress && (
        <Card className="border-indigo-500/30 bg-indigo-500/5 backdrop-blur-sm overflow-hidden">
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-500/20 rounded-lg">
                  <Activity className="h-5 w-5 text-indigo-400 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-sm font-medium text-indigo-100">
                    {isCancelled ? 'Operation Cancelled' : 
                     indexingProgress.current >= indexingProgress.total ? 'Operation Complete' :
                     isPaused ? 'Operation Paused' : 'Processing Content'}
                  </h3>
                  <p className="text-xs text-indigo-400/70">
                    {indexingProgress.current} / {indexingProgress.total} files processed
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex gap-2">
                  {indexingProgress.current < indexingProgress.total && !isCancelled && (
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => setIsPaused(!isPaused)}
                      className="h-8 border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white"
                    >
                      {isPaused ? <Play className="h-4 w-4 mr-1" /> : <Pause className="h-4 w-4 mr-1" />}
                      {isPaused ? 'Resume' : 'Pause'}
                    </Button>
                  )}
                  {indexingProgress.current < indexingProgress.total && !isCancelled && (
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => setIsCancelled(true)}
                      className="h-8 border-red-900/50 bg-red-950/30 text-red-400 hover:bg-red-900/50 hover:text-red-300"
                    >
                      <XCircle className="h-4 w-4 mr-1" />
                      Cancel
                    </Button>
                  )}
                  {(indexingProgress.current >= indexingProgress.total || isCancelled) && (
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={() => setIndexingProgress(null)}
                      className="h-8 text-zinc-400 hover:text-white"
                    >
                      Dismiss
                    </Button>
                  )}
                </div>
                <div className="text-right">
                  <div className="flex items-center justify-end gap-1 text-emerald-400 font-mono text-sm">
                    <Zap className="h-3 w-3" />
                    {indexingProgress.speed.toFixed(2)} {indexingProgress.unit}
                  </div>
                  <p className="text-[10px] text-zinc-500 uppercase tracking-wider">Throughput</p>
                </div>
              </div>
            </div>

            <div className="h-16 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={throughputData}>
                  <Line 
                    type="monotone" 
                    dataKey="speed" 
                    stroke="#818cf8" 
                    strokeWidth={2} 
                    dot={false}
                    isAnimationActive={false}
                  />
                  <YAxis hide domain={[0, 'auto']} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#18181b', border: '1px solid #3f3f46', borderRadius: '8px' }}
                    itemStyle={{ color: '#818cf8' }}
                    labelStyle={{ display: 'none' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            
            <div className="mt-2 w-full bg-zinc-800 h-1 rounded-full overflow-hidden">
              <div 
                className="bg-indigo-500 h-full transition-all duration-300 ease-out"
                style={{ width: `${(indexingProgress.current / indexingProgress.total) * 100}%` }}
              />
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="border-zinc-800 bg-zinc-900/90 backdrop-blur-md">
        <CardHeader>
          <CardTitle className="text-zinc-100">Indexed Files</CardTitle>
        </CardHeader>
        <CardContent>
          {!user ? (
             <div className="text-center py-8 text-zinc-500">
               Please sign in to view files.
             </div>
          ) : filteredFiles.length === 0 ? (
            <div className="text-center py-8 text-zinc-500">
              {files.length === 0 ? 'No files indexed. Click "Index Drive Folder" to start.' : 'No files match your filters.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="border-zinc-800 hover:bg-zinc-900/50">
                  <TableHead className="w-[50px] text-zinc-400"></TableHead>
                  <TableHead className="text-zinc-400">Name</TableHead>
                  <TableHead className="text-zinc-400">Type</TableHead>
                  <TableHead className="text-zinc-400">Topics</TableHead>
                  <TableHead className="text-zinc-400">Status</TableHead>
                  <TableHead className="text-right text-zinc-400">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredFiles.map((file) => (
                  <TableRow key={file.id} className="border-zinc-800 hover:bg-zinc-900/50">
                    <TableCell>{getIcon(file.mimeType)}</TableCell>
                    <TableCell className="font-medium text-zinc-200">{file.name}</TableCell>
                    <TableCell className="text-zinc-500 text-sm">{file.mimeType.split('/')[1]}</TableCell>
                    <TableCell className="text-zinc-500 text-sm">
                      <div className="flex flex-wrap gap-1">
                        {file.topics?.slice(0, 2).map((t, i) => (
                          <span key={i} className="px-1.5 py-0.5 rounded-full bg-zinc-800 text-zinc-400 text-xs border border-zinc-700">
                            {t}
                          </span>
                        ))}
                        {file.topics && file.topics.length > 2 && (
                          <span className="text-xs text-zinc-600">+{file.topics.length - 2}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {file.processed ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-950 text-emerald-400 border border-emerald-900">
                          Processed
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-950 text-yellow-400 border border-yellow-900">
                          Pending
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right space-x-2">
                      {file.processed ? (
                        <Button variant="ghost" size="sm" disabled className="text-emerald-500">
                          <CheckCircle className="h-4 w-4 mr-2" />
                          Done
                        </Button>
                      ) : (
                        <Button 
                          variant="outline" 
                          size="sm" 
                          onClick={() => handleProcess(file)}
                          disabled={processing === file.id}
                          className="border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white"
                        >
                          {processing === file.id ? (
                            <Loader2 className="h-4 w-4 animate-spin mr-2" />
                          ) : null}
                          Process
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
