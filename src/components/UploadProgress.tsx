import { useEffect, useState, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Upload, CheckCircle, AlertCircle, Clock } from 'lucide-react';

interface UploadProgressProps {
  fileName: string;
  fileSize: number;
  uploadedBytes: number;
  status: 'pending' | 'uploading' | 'processing' | 'complete' | 'error';
  speedMbps?: number;
  etaSeconds?: number;
  errorMessage?: string;
}

export function UploadProgress({
  fileName,
  fileSize,
  uploadedBytes,
  status,
  speedMbps = 0,
  etaSeconds = 0,
  errorMessage
}: UploadProgressProps) {
  const progress = fileSize > 0 ? (uploadedBytes / fileSize) * 100 : 0;
  
  // Format file size
  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  // Format time
  const formatTime = (seconds: number) => {
    if (seconds < 60) return `${Math.round(seconds)}s`;
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    return `${mins}m ${secs}s`;
  };

  // Get status icon and color
  const getStatusIcon = () => {
    switch (status) {
      case 'complete':
        return <CheckCircle className="w-5 h-5 text-emerald-500" />;
      case 'error':
        return <AlertCircle className="w-5 h-5 text-red-500" />;
      case 'processing':
        return <Clock className="w-5 h-5 text-amber-500 animate-pulse" />;
      default:
        return <Upload className="w-5 h-5 text-indigo-500" />;
    }
  };

  return (
    <Card className="bg-zinc-950 border-zinc-900">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {getStatusIcon()}
            <div className="flex-1 min-w-0">
              <CardTitle className="text-sm font-medium truncate">{fileName}</CardTitle>
              <CardDescription className="text-xs">
                {formatSize(uploadedBytes)} / {formatSize(fileSize)}
              </CardDescription>
            </div>
          </div>
          <Badge variant={status === 'complete' ? 'default' : 'secondary'} className="text-xs">
            {status}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Progress Bar */}
        <Progress value={progress} className="h-2" />
        
        {/* Stats Row */}
        {status === 'uploading' && (
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <div className="flex items-center gap-4">
              {speedMbps > 0 && (
                <div className="flex items-center gap-1">
                  <span className="text-zinc-500">Speed:</span>
                  <span className="font-mono text-emerald-400">{speedMbps.toFixed(2)} MB/s</span>
                </div>
              )}
              {etaSeconds > 0 && (
                <div className="flex items-center gap-1">
                  <span className="text-zinc-500">ETA:</span>
                  <span className="font-mono text-amber-400">{formatTime(etaSeconds)}</span>
                </div>
              )}
            </div>
            <div className="font-mono text-indigo-400">{progress.toFixed(1)}%</div>
          </div>
        )}
        
        {status === 'processing' && (
          <div className="text-xs text-amber-400 text-center">
            Processing file... Extracting entities and building knowledge graph
          </div>
        )}
        
        {status === 'complete' && (
          <div className="text-xs text-emerald-400 text-center">
            ✓ File processed successfully
          </div>
        )}
        
        {status === 'error' && errorMessage && (
          <div className="text-xs text-red-400 text-center">
            ✗ {errorMessage}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
