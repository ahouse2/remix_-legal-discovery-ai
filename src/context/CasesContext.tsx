import React, { createContext, useContext, useState, useEffect } from 'react';
import { useAuth } from './AuthContext';

export interface Case {
  id: string;
  name: string;
  description?: string;
  status: 'active' | 'archived';
  ownerId: string;
  createdAt: any;
  updatedAt: any;
}

interface CasesContextType {
  activeCase: Case | null;
  setActiveCase: (c: Case | null) => void;
  cases: Case[];
  loading: boolean;
  error: string | null;
  createCase: (name: string, description?: string) => Promise<void>;
}

const CasesContext = createContext<CasesContextType | undefined>(undefined);

export function CasesProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [cases, setCases] = useState<Case[]>([]);
  const [activeCase, setActiveCase] = useState<Case | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setCases([]);
      setActiveCase(null);
      setLoading(false);
      return;
    }

    const fetchCases = async () => {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/cases', {
          headers: {
            'Authorization': `Bearer ${idToken}`
          }
        });
        
        if (!res.ok) throw new Error('Failed to fetch cases');
        
        const casesData: Case[] = await res.json();
        setCases(casesData);
        setError(null);
        
        // If no active case is selected, select the most recently updated one
        if (!activeCase && casesData.length > 0) {
          // Check local storage first
          const savedCaseId = localStorage.getItem('activeCaseId');
          if (savedCaseId) {
            const found = casesData.find(c => c.id === savedCaseId);
            if (found) {
              setActiveCase(found);
            } else {
              setActiveCase(casesData[0]);
            }
          } else {
            setActiveCase(casesData[0]);
          }
        } else if (activeCase) {
          // Update active case data if it changed
          const updatedActive = casesData.find(c => c.id === activeCase.id);
          if (updatedActive) {
            setActiveCase(updatedActive);
          }
        }
      } catch (err: any) {
        console.error("Error fetching cases:", err);
        setError("Failed to load cases.");
      } finally {
        setLoading(false);
      }
    };

    fetchCases();
  }, [user]);

  // Persist active case to local storage
  useEffect(() => {
    if (activeCase) {
      localStorage.setItem('activeCaseId', activeCase.id);
    }
  }, [activeCase]);

  const createCase = async (name: string, description?: string) => {
    if (!user) return;
    
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/cases', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ name, description })
      });
      
      if (!res.ok) throw new Error('Failed to create case');
      
      const newCase = await res.json();
      setCases(prev => [newCase, ...prev]);
      setActiveCase(newCase);
    } catch (error: any) {
      console.error("Error creating case:", error);
      throw error;
    }
  };

  return (
    <CasesContext.Provider value={{ activeCase, setActiveCase, cases, loading, error, createCase }}>
      {children}
    </CasesContext.Provider>
  );
}

export function useCases() {
  const context = useContext(CasesContext);
  if (context === undefined) {
    throw new Error('useCases must be used within a CasesProvider');
  }
  return context;
}
