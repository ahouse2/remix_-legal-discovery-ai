import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/context/AuthContext';

export default function ConnectDrive() {
  const { signInWithGoogle } = useAuth();
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const checkStatus = async () => {
      const urlParams = new URLSearchParams(window.location.search);
      const driveConnected = urlParams.get('driveConnected');
      const error = urlParams.get('error');

      if (driveConnected === 'true') {
        setIsConnected(true);
      } else if (error) {
        console.error('Google Drive connection failed:', error);
        setIsConnected(false);
      } else {
        // If no status params, check backend status
        try {
          const response = await fetch('/api/auth/status');
          const data = await response.json();
          setIsConnected(data.isConnected);
        } catch (fetchError) {
          console.error('Failed to check Drive connection status:', fetchError);
          setIsConnected(false);
        }
      }
      setIsLoading(false);
    };
    checkStatus();
  }, []);

  return (
    <div className="container mx-auto p-4">
      <Card>
        <CardHeader>
          <CardTitle>Connect to Google Drive</CardTitle>
          <CardDescription>
            Connect your Google Drive account to begin importing and analyzing your case files.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p>Checking connection status...</p>
          ) : isConnected ? (
            <div className="text-green-600 font-bold">
              <p>Successfully connected to Google Drive.</p>
              <p>You can now sync your files from the "Files" page.</p>
            </div>
          ) : (
            <Button onClick={signInWithGoogle}>
              Sign in with Google
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
