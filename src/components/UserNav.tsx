import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { LogIn, LogOut, User as UserIcon } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export default function UserNav() {
  const { user, logout } = useAuth();
  const [isDriveConnected, setIsDriveConnected] = useState(false);

  useEffect(() => {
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
          }
        } catch (error) {
          console.error('Error checking Drive status:', error);
        }
      } else {
        setIsDriveConnected(false);
      }
    };
    checkDriveStatus();
  }, [user]);

  const connectDrive = async () => {
    if (!user) {
      console.error('No valid user found for Drive connection');
      return;
    }
    try {
      const idToken = await user.getIdToken();
      // Pass current origin to backend so it can construct the correct redirect URI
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
        alert('Popup blocked! Please allow popups for this site.');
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
              alert('Google Drive connected successfully!');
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

    } catch (error) {
      console.error('Error connecting Drive:', error);
      alert('Failed to start Google Drive connection.');
    }
  };

  const handleSignIn = async () => {
    // Mock sign in not needed as AuthContext provides a mock user automatically
    console.log('Mock sign in');
  };

  const handleSignOut = async () => {
    logout();
  };

  if (user) {
    return (
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <UserIcon className="h-4 w-4" />
          <span className="hidden md:inline">{user.email}</span>
        </div>
        <Button 
          variant="outline" 
          size="sm" 
          onClick={connectDrive} 
          className={`border-slate-700 text-slate-300 hover:text-white ${isDriveConnected ? 'bg-emerald-900/30 border-emerald-800 text-emerald-400 hover:bg-emerald-800' : 'bg-slate-800 hover:bg-slate-700'}`}
        >
          {isDriveConnected ? 'Drive Linked' : 'Connect Drive'}
        </Button>
        <Button variant="ghost" size="sm" onClick={handleSignOut} className="text-slate-400 hover:text-white hover:bg-slate-800">
          <LogOut className="h-4 w-4 mr-2" />
          Sign Out
        </Button>
      </div>
    );
  }

  return (
    <Button variant="outline" size="sm" onClick={handleSignIn} className="bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white">
      <LogIn className="h-4 w-4 mr-2" />
      Sign In
    </Button>
  );
}
