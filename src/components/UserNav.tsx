import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { LogIn, LogOut, User as UserIcon, HardDrive, AlertCircle } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export default function UserNav() {
  const { user, logout } = useAuth();
  const [isDriveConnected, setIsDriveConnected] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  useEffect(() => {
    checkDriveStatus();
  }, [user]);

  const checkDriveStatus = async () => {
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
          setIsDriveConnected(data.isConnected);
          setDriveError(null);
        } else {
          setIsDriveConnected(false);
        }
      } catch (error) {
        console.error('Error checking Drive status:', error);
        setIsDriveConnected(false);
      }
    } else {
      setIsDriveConnected(false);
    }
  };

  const connectDrive = async () => {
    if (!user) {
      setDriveError('Please sign in first to connect Google Drive');
      return;
    }
    try {
      setDriveError(null);
      const idToken = await user.getIdToken();
      const currentOrigin = window.location.origin;
      const res = await fetch(`/api/auth/url?origin=${encodeURIComponent(currentOrigin)}&token=${encodeURIComponent(idToken)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to get auth URL');
      }
      const { url } = data;
      
      console.log('Opening Drive auth window with URL:', url);
      
      const authWindow = window.open(url, 'google_drive_auth', 'width=600,height=700');
      
      if (!authWindow) {
        setDriveError('Popup blocked! Please allow popups for this site.');
        return;
      }

      // Poll for status
      const checkInterval = setInterval(async () => {
        try {
          const statusRes = await fetch('/api/auth/status', {
            headers: {
              'Authorization': `Bearer ${idToken}`
            }
          });
          if (statusRes.ok) {
            const statusData = await statusRes.json();
            if (statusData.isConnected) {
              clearInterval(checkInterval);
              setIsDriveConnected(true);
              if (authWindow && !authWindow.closed) {
                authWindow.close();
              }
            }
          }
        } catch (err) {
          console.error('Error polling status:', err);
        }
      }, 2000);

      // Stop polling after 5 minutes
      setTimeout(() => {
        clearInterval(checkInterval);
      }, 5 * 60 * 1000);

    } catch (error: any) {
      console.error('Error connecting Drive:', error);
      setDriveError(error.message || 'Failed to start Google Drive connection.');
    }
  };

  const handleSignIn = async () => {
    // Sign in with pre-configured user (zuckervpierce@gmail.com)
    // In production, this would trigger Firebase Google Sign-In
    console.log('Signing in as zuckervpierce@gmail.com');
  };

  const handleSignOut = async () => {
    // Disconnect Drive first if connected
    if (isDriveConnected) {
      try {
        await fetch('/api/auth/disconnect', { method: 'POST' });
      } catch (error) {
        console.error('Error disconnecting Drive:', error);
      }
    }
    logout();
  };

  if (user) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800">
            <UserIcon className="h-4 w-4 mr-2" />
            <span className="hidden md:inline">{user.email}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 bg-zinc-900 border-zinc-800 text-white">
          <DropdownMenuLabel>
            <div className="flex flex-col space-y-1">
              <p className="text-sm font-medium">{user.displayName || 'User'}</p>
              <p className="text-xs text-zinc-400">{user.email}</p>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator className="bg-zinc-800" />
          
          {/* Google Drive Status */}
          <DropdownMenuItem disabled className="flex items-center justify-between py-3">
            <div className="flex items-center gap-2">
              <HardDrive className={`h-4 w-4 ${isDriveConnected ? 'text-emerald-400' : 'text-zinc-500'}`} />
              <span className={isDriveConnected ? 'text-emerald-400' : 'text-zinc-400'}>
                {isDriveConnected ? 'Drive Connected' : 'Drive Not Connected'}
              </span>
            </div>
            {isDriveConnected ? (
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            ) : (
              <span className="h-2 w-2 rounded-full bg-zinc-600" />
            )}
          </DropdownMenuItem>
          
          <DropdownMenuSeparator className="bg-zinc-800" />
          
          {/* Connect Drive Action */}
          {!isDriveConnected && (
            <DropdownMenuItem onSelect={connectDrive} className="cursor-pointer">
              <LogIn className="h-4 w-4 mr-2" />
              Connect Google Drive
            </DropdownMenuItem>
          )}
          
          {isDriveConnected && (
            <DropdownMenuItem onSelect={connectDrive} className="cursor-pointer">
              <HardDrive className="h-4 w-4 mr-2" />
              Manage Drive Connection
            </DropdownMenuItem>
          )}
          
          <DropdownMenuSeparator className="bg-zinc-800" />
          
          {/* Sign Out */}
          <DropdownMenuItem onSelect={handleSignOut} className="cursor-pointer text-red-400 focus:text-red-400 focus:bg-red-950/30">
            <LogOut className="h-4 w-4 mr-2" />
            Sign Out
          </DropdownMenuItem>
          
          {/* Error Display */}
          {driveError && (
            <>
              <DropdownMenuSeparator className="bg-zinc-800" />
              <div className="px-2 py-2">
                <div className="flex items-start gap-2 text-xs text-amber-400 bg-amber-950/30 p-2 rounded">
                  <AlertCircle className="h-3 w-3 mt-0.5 flex-shrink-0" />
                  <span>{driveError}</span>
                </div>
              </div>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <Button variant="outline" size="sm" onClick={handleSignIn} className="bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white">
      <LogIn className="h-4 w-4 mr-2" />
      Sign In
    </Button>
  );
}
