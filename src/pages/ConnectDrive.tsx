import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { HardDrive, CheckCircle2, AlertCircle, ArrowRight, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

export default function ConnectDrive() {
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const { user } = useAuth();

  useEffect(() => {
    const checkStatus = async () => {
      if (user) {
        try {
          const idToken = await user.getIdToken();
          const res = await fetch('/api/auth/status', {
            headers: {
              'Authorization': `Bearer ${idToken}`
            }
          });
          if (res.ok) {
            const data = await res.json();
            setIsConnected(data.isConnected);
          }
        } catch (error) {
          console.error('Error checking Drive status:', error);
        } finally {
          setIsLoading(false);
        }
      } else {
        setIsConnected(false);
        setIsLoading(false);
      }
    };

    checkStatus();
  }, [user]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-8 min-h-screen pb-20">
      <div>
        <h1 className="text-4xl font-bold tracking-tight bg-gradient-to-r from-white to-zinc-400 bg-clip-text text-transparent">Connect Data Source</h1>
        <p className="text-zinc-400 mt-2 text-lg">Link your Google Drive to import case files.</p>
      </div>

      <Card className="border-zinc-800 bg-zinc-900/90 backdrop-blur-md overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-500" />
        <CardHeader>
          <CardTitle className="flex items-center gap-3 text-white">
            <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400">
              <HardDrive className="h-6 w-6" />
            </div>
            Google Drive Integration
          </CardTitle>
          <CardDescription className="text-zinc-400 text-base">
            Grant read-only access to your case folder. We will index the files and process them securely.
            Original files are never modified.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="p-4 rounded-lg bg-zinc-950/50 border border-zinc-800 text-sm text-zinc-400">
            <h4 className="font-medium text-zinc-300 mb-2">What happens next?</h4>
            <ul className="space-y-2 list-disc list-inside">
              <li>We scan for PDF, Word, and Image files.</li>
              <li>OCR is performed on scanned documents.</li>
              <li>AI extracts entities, events, and summaries.</li>
              <li>Data is encrypted and stored securely.</li>
            </ul>
          </div>

          {!isConnected ? (
            <Alert className="bg-blue-950/30 border-blue-900/50 text-blue-400">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle className="font-medium">Sign In Required</AlertTitle>
              <AlertDescription className="text-blue-400/80">
                Please use the "Sign In" button in the bottom left navigation menu to authenticate with Google and grant Drive permissions.
              </AlertDescription>
            </Alert>
          ) : (
            <div className="space-y-4">
              <Alert className="bg-emerald-950/30 border-emerald-900/50 text-emerald-400">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <AlertTitle className="text-emerald-300 font-medium">Connected Successfully</AlertTitle>
                <AlertDescription className="text-emerald-400/80">
                  Your Google Drive is now linked. You can select folders to index in the Files tab.
                </AlertDescription>
              </Alert>
              <Link to="/files" className="block">
                <Button className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12 text-lg shadow-lg shadow-blue-500/20">
                  Go to Files
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
