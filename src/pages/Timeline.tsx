import { useState, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Search, Calendar, FileText, Eye, Zap } from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import DocumentInspector from '@/components/DocumentInspector';
import { useAuth } from '@/context/AuthContext';
import { useCases } from '@/context/CasesContext';
import TimelineExplorer from '@/components/Timeline/TimelineExplorer';

interface Event {
  id: string;
  date: string;
  description: string;
  fileId: string;
  involvedEntities?: string;
}

interface DocumentData {
  id: string;
  name: string;
  summary?: string;
  topics?: string[];
  webViewLink?: string;
  thumbnailLink?: string;
  contentUrl?: string;
  caseId?: string;
}

export default function Timeline() {
  const [searchQuery, setSearchQuery] = useState('');
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const { activeCase } = useCases();
  const [selectedDoc, setSelectedDoc] = useState<DocumentData | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'legacy' | 'explorer'>('explorer');

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const fetchEvents = async () => {
      try {
        const idToken = await user.getIdToken();
        const url = activeCase ? `/api/events?caseId=${activeCase.id}` : '/api/events';
        const res = await fetch(url, {
          headers: {
            'Authorization': `Bearer ${idToken}`
          }
        });
        if (!res.ok) throw new Error('Failed to fetch events');
        const data = await res.json();
        
        const sorted = data.sort((a: Event, b: Event) => 
          new Date(b.date).getTime() - new Date(a.date).getTime()
        );
        
        setEvents(sorted);
      } catch (error) {
        console.error("Error fetching events:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchEvents();
  }, [user, activeCase]);

  const handleInspectDocument = async (fileId: string) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/files/${fileId}`, {
        headers: {
          'Authorization': `Bearer ${idToken}`
        }
      });
      if (res.ok) {
        const docData = await res.json();
        setSelectedDoc(docData);
        setIsInspectorOpen(true);
      }
    } catch (error) {
      console.error("Error fetching document details:", error);
    }
  };

  const filteredEvents = events.filter(event => 
    event.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="h-screen flex flex-col">
      <div className="border-b px-6 py-4 bg-background">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Case Timeline</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Chronological view of all extracted events
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative w-64">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search events..."
                className="pl-10"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="flex border rounded-md overflow-hidden">
              <button
                onClick={() => setViewMode('legacy')}
                className={`px-3 py-1.5 text-sm transition-colors ${
                  viewMode === 'legacy'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-accent hover:bg-accent/80'
                }`}
              >
                Classic
              </button>
              <button
                onClick={() => setViewMode('explorer')}
                className={`px-3 py-1.5 text-sm transition-colors flex items-center gap-1 ${
                  viewMode === 'explorer'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-accent hover:bg-accent/80'
                }`}
              >
                <Zap className="w-3 h-3" />
                Explorer
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        {viewMode === 'explorer' ? (
          <TimelineExplorer />
        ) : (
          <div className="h-full overflow-y-auto p-6">
            <div className="space-y-8 min-h-full pb-20">
              {loading ? (
                <div className="text-center py-20 text-muted-foreground">Loading events...</div>
              ) : !user ? (
                <div className="text-center py-20 text-muted-foreground">Please sign in to view timeline.</div>
              ) : filteredEvents.length === 0 ? (
                <div className="text-center py-20 text-muted-foreground border border-dashed rounded-lg bg-accent/20">
                  No events found. Connect a data source and process files to generate the timeline.
                </div>
              ) : (
                <div className="relative">
                  <div className="absolute left-4 md:left-1/2 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-border to-transparent md:-translate-x-1/2" />

                  <div className="space-y-12">
                    {filteredEvents.map((event, index) => (
                      <div key={event.id} className={`relative flex items-center md:justify-between ${index % 2 === 0 ? 'md:flex-row' : 'md:flex-row-reverse'}`}>
                        <div className="absolute left-4 md:left-1/2 -translate-x-1/2 flex items-center justify-center w-8 h-8 rounded-full bg-card border shadow-xl z-10">
                          <div className="w-2 h-2 rounded-full bg-primary shadow-[0_0_8px_rgba(99,102,241,0.8)]" />
                        </div>

                        <div className={`ml-12 md:ml-0 w-full md:w-[calc(50%-2rem)] group`}>
                          <Card className="border bg-card hover:border-primary/50 transition-all duration-300 hover:translate-y-[-2px] hover:shadow-xl backdrop-blur-md">
                            <div className="p-5">
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2">
                                  <Calendar className="w-4 h-4 text-primary" />
                                  <span className="font-mono text-sm text-primary font-medium">
                                    {format(new Date(event.date), 'MMMM d, yyyy')}
                                  </span>
                                </div>
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  className="h-6 w-6"
                                  onClick={() => handleInspectDocument(event.fileId)}
                                >
                                  <Eye className="w-3 h-3" />
                                </Button>
                              </div>
                              
                              <p className="text-foreground text-sm leading-relaxed mb-4">
                                {event.description}
                              </p>

                              {event.involvedEntities && (() => {
                                try {
                                  const entities = JSON.parse(event.involvedEntities);
                                  if (entities && entities.length > 0) {
                                    return (
                                      <div className="flex flex-wrap gap-2 mb-4">
                                        {entities.map((entity: string, i: number) => (
                                          <span key={i} className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-secondary border">
                                            {entity}
                                          </span>
                                        ))}
                                      </div>
                                    );
                                  }
                                } catch (e) {
                                  return null;
                                }
                                return null;
                              })()}

                              <div className="flex items-center gap-2 pt-3 border-t">
                                <FileText className="w-3 h-3 text-muted-foreground" />
                                <span className="text-xs text-muted-foreground font-mono truncate max-w-[200px]">
                                  Source: {event.fileId}
                                </span>
                              </div>
                            </div>
                          </Card>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <DocumentInspector 
        isOpen={isInspectorOpen} 
        onClose={() => setIsInspectorOpen(false)} 
        docData={selectedDoc} 
      />
    </div>
  );
}
