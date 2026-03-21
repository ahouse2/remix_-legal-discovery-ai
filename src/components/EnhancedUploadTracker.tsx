import { useState, useEffect, useRef } from 'react';
import { UploadProgress } from './UploadProgress';
import { Sparkline } from './Sparkline';
import { Card, CardContent } from '@/components/ui/card';
import { TrendingUp } from 'lucide-react';

interface EnhancedUploadTrackerProps {
  fileName: string;
  fileSize: number;
  uploadedBytes?: number; // Optional: provide actual progress
  status?: 'pending' | 'uploading' | 'processing' | 'complete' | 'error'; // Optional: provide actual status
  speedMbps?: number; // Optional: provide actual speed
  onUploadComplete?: () => void;
}

interface SpeedSample {
  timestamp: number;
  speedMbps: number;
}

export function EnhancedUploadTracker({ 
  fileName, 
  fileSize,
  uploadedBytes: externalUploadedBytes,
  status: externalStatus,
  speedMbps: externalSpeedMbps,
  onUploadComplete 
}: EnhancedUploadTrackerProps) {
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [status, setStatus] = useState<'pending' | 'uploading' | 'processing' | 'complete' | 'error'>('pending');
  const [speedHistory, setSpeedHistory] = useState<number[]>([]);
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const [eta, setEta] = useState(0);
  const lastUpdateRef = useRef<{ bytes: number; time: number } | null>(null);
  const speedSamplesRef = useRef<SpeedSample[]>([]);

  // Use external props if provided, otherwise use internal state
  const finalUploadedBytes = externalUploadedBytes !== undefined ? externalUploadedBytes : uploadedBytes;
  const finalStatus = externalStatus !== undefined ? externalStatus : status;

  // Calculate speed and update sparkline when external progress updates
  useEffect(() => {
    if (externalUploadedBytes !== undefined && externalStatus === 'uploading') {
      const now = Date.now();
      
      // Calculate speed if we have previous data
      if (lastUpdateRef.current) {
        const timeDiff = (now - lastUpdateRef.current.time) / 1000; // seconds
        const bytesDiff = externalUploadedBytes - lastUpdateRef.current.bytes;
        const speedMbps = (bytesDiff / timeDiff) / (1024 * 1024); // MB/s
        
        // Add to speed history (keep last 50 samples for sparkline)
        speedSamplesRef.current.push({ timestamp: now, speed: speedMbps });
        if (speedSamplesRef.current.length > 50) {
          speedSamplesRef.current.shift();
        }
        
        const speeds = speedSamplesRef.current.map(s => s.speed);
        setCurrentSpeed(externalSpeedMbps || speeds[speeds.length - 1] || 0);
        setSpeedHistory(speeds);
        
        // Calculate ETA
        const remainingBytes = fileSize - externalUploadedBytes;
        const avgSpeed = speeds.reduce((a, b) => a + b, 0) / speeds.length;
        setEta(avgSpeed > 0 ? remainingBytes / (avgSpeed * 1024 * 1024) : 0);
      }
      
      lastUpdateRef.current = { bytes: externalUploadedBytes, time: now };
      
      // Check if complete
      if (externalUploadedBytes >= fileSize && externalStatus === 'uploading') {
        setStatus('processing');
        setTimeout(() => {
          setStatus('complete');
          onUploadComplete?.();
        }, 2000);
      }
    }
  }, [externalUploadedBytes, externalStatus, externalSpeedMbps, fileSize, onUploadComplete]);

  return (
    <div className="space-y-4">
      {/* Main Progress Card */}
      <UploadProgress 
        fileName={fileName}
        fileSize={fileSize}
        uploadedBytes={finalUploadedBytes}
        status={finalStatus}
        speedMbps={externalSpeedMbps || currentSpeed}
        etaSeconds={eta}
      />
      
      {/* Sparkline Graph */}
      {finalStatus === 'uploading' && speedHistory.length > 0 && (
        <Card className="bg-zinc-950 border-zinc-900">
          <CardContent className="pt-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <TrendingUp className="w-4 h-4" />
                  <span>Upload Speed History</span>
                </div>
                <div className="text-xs font-mono text-zinc-500">
                  Last 50 samples
                </div>
              </div>
              <Sparkline 
                data={speedHistory}
                width={400}
                height={80}
                color="#10b981"
                fillColor="rgba(16, 185, 129, 0.1)"
                showMinMax
              />
              <div className="flex items-center justify-between text-xs">
                <div className="text-zinc-500">
                  Avg: {(speedHistory.reduce((a, b) => a + b, 0) / speedHistory.length).toFixed(2)} MB/s
                </div>
                <div className="text-zinc-500">
                  Current: {(externalSpeedMbps || currentSpeed).toFixed(2)} MB/s
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
