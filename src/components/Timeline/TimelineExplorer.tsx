import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, Filter, Clock, FileText, Gavel, Users, ChevronDown, Zap, Database, Eye, Edit3, Link as LinkIcon, Image as ImageIcon } from 'lucide-react';
import DocumentInspector from '../DocumentInspector';

interface TimelineEvent {
  id: string;
  timestamp: string;
  description: string;
  eventType: 'factual' | 'procedural' | 'legal';
  topics: string[];
  legalTheories: string[];
  parties: string[];
  citations: Array<{
    documentId: string;
    name: string;
    type: string;
    pageNumber?: number;
  }>;
  source: 'sqlite' | 'neo4j';
  fileId?: string;
}

interface SuggestedTimeline {
  id: string;
  name: string;
  description: string;
  eventCount: number;
  filterType: 'all' | 'topic' | 'legalTheory' | 'party' | 'eventType';
  filterValue?: string;
}

export default function TimelineExplorer() {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [filteredEvents, setFilteredEvents] = useState<TimelineEvent[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestedTimeline[]>([]);
  const [selectedTimeline, setSelectedTimeline] = useState<string>('overview');
  const [loading, setLoading] = useState(true);
  const [expandedTimelines, setExpandedTimelines] = useState<Record<string, boolean>>({});
  const [expandedEvents, setExpandedEvents] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  
  // Citation interaction state
  const [hoveredCitation, setHoveredCitation] = useState<string | null>(null);
  const [inspectorDocId, setInspectorDocId] = useState<string | null>(null);
  const [inspectorMode, setInspectorMode] = useState<'view' | 'edit'>('view');

  useEffect(() => {
    loadTimelineData();
  }, []);

  async function loadTimelineData() {
    try {
      setLoading(true);
      setError(null);
      
      console.log('[TimelineExplorer] Loading timeline data...');
      
      const [eventsRes, suggestionsRes] = await Promise.all([
        fetch('/api/timeline'),
        fetch('/api/timeline/suggested')
      ]);
      
      const eventsData = await eventsRes.json();
      const suggestionsData = await suggestionsRes.json();
      
      console.log('[TimelineExplorer] Events response:', eventsData);
      console.log('[TimelineExplorer] Suggestions response:', suggestionsData);
      console.log('[TimelineExplorer] Event count:', eventsData.events?.length);
      
      if (eventsData.success) {
        const eventsList = eventsData.events || [];
        console.log('[TimelineExplorer] Setting events:', eventsList.length);
        setEvents(eventsList);
        setFilteredEvents(eventsList);
      } else {
        console.error('[TimelineExplorer] Events not successful:', eventsData);
        setError('Failed to load events. Process files first.');
      }
      
      if (suggestionsData.success) {
        setSuggestions(suggestionsData.suggestions || []);
        if (suggestionsData.suggestions?.length > 0 && selectedTimeline === 'overview') {
          applyTimelineFilter(suggestionsData.suggestions[0].id);
        }
      }
    } catch (err) {
      console.error('[TimelineExplorer] Error loading data:', err);
      setError('Failed to load timeline data.');
    } finally {
      setLoading(false);
    }
  }

  function toggleTimelineExpansion(timelineId: string) {
    setExpandedTimelines(prev => ({ ...prev, [timelineId]: !prev[timelineId] }));
    applyTimelineFilter(timelineId);
  }

  function toggleEventExpansion(eventId: string) {
    console.log('[TimelineExplorer] Toggling event:', eventId);
    setExpandedEvents(prev => {
      const newValue = !prev[eventId];
      console.log('[TimelineExplorer] Event', eventId, 'new state:', newValue);
      return { ...prev, [eventId]: newValue };
    });
  }

  function applyTimelineFilter(timelineId: string) {
    setSelectedTimeline(timelineId);
    const timeline = suggestions.find(s => s.id === timelineId);
    if (!timeline) return;
    
    if (timeline.filterType === 'all') {
      setFilteredEvents(events);
    } else if (timeline.filterType === 'eventType' && timeline.filterValue) {
      setFilteredEvents(events.filter(e => e.eventType === timeline.filterValue));
    } else if (timeline.filterType === 'legalTheory' && timeline.filterValue) {
      setFilteredEvents(events.filter(e => e.legalTheories.includes(timeline.filterValue!)));
    } else if (timeline.filterType === 'topic' && timeline.filterValue) {
      setFilteredEvents(events.filter(e => e.topics.includes(timeline.filterValue!)));
    } else if (timeline.filterType === 'party' && timeline.filterValue) {
      setFilteredEvents(events.filter(e => e.parties.includes(timeline.filterValue!)));
    }
  }

  function getEventTypeIcon(eventType: string) {
    switch (eventType) {
      case 'procedural': return <Gavel className="w-4 h-4" />;
      case 'legal': return <FileText className="w-4 h-4" />;
      default: return <Calendar className="w-4 h-4" />;
    }
  }

  function getEventTypeColor(eventType: string) {
    switch (eventType) {
      case 'procedural': return 'bg-blue-500';
      case 'legal': return 'bg-purple-500';
      default: return 'bg-green-500';
    }
  }

  function formatDate(dateString: string) {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'Invalid date';
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function handleCitationClick(citation: any, eventId: string) {
    console.log('[TimelineExplorer] Citation clicked:', citation);
    setInspectorDocId(citation.documentId);
    setInspectorMode('view');
  }

  function openInspector(docId: string, mode: 'view' | 'edit' = 'view') {
    setInspectorDocId(docId);
    setInspectorMode(mode);
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <Clock className="w-12 h-12 mx-auto mb-4 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading timeline...</p>
        </div>
      </div>
    );
  }

  if (error && events.length === 0) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center max-w-md">
          <Database className="w-16 h-16 mx-auto mb-4 text-destructive" />
          <h3 className="text-lg font-semibold mb-2">Timeline Data Unavailable</h3>
          <p className="text-muted-foreground mb-4">{error}</p>
          <button onClick={loadTimelineData} className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90">
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="border-b px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Timeline Explorer</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {filteredEvents.length} events across {suggestions.length} timelines
            </p>
          </div>
          <button onClick={loadTimelineData} className="px-3 py-1.5 text-sm border rounded-md hover:bg-accent">
            Refresh
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className="w-80 border-r overflow-y-auto">
          <div className="p-4">
            <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Zap className="w-4 h-4" />
              Suggested Timelines
            </h2>
            <div className="space-y-2">
              {suggestions.map((suggestion) => {
                const isExpanded = !!expandedTimelines[suggestion.id];
                return (
                  <motion.div key={suggestion.id} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
                    <button
                      onClick={() => toggleTimelineExpansion(suggestion.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-colors ${
                        selectedTimeline === suggestion.id ? 'bg-primary text-primary-foreground border-primary' : 'hover:bg-accent'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-sm">{suggestion.name}</span>
                        <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </div>
                      <p className="text-xs opacity-70 mt-1 line-clamp-1">{suggestion.description}</p>
                      <div className="mt-2 text-xs opacity-60">{suggestion.eventCount} events</div>
                      
                      {isExpanded && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} className="mt-2 pt-2 border-t text-xs space-y-1">
                          <div className="flex items-center gap-1">
                            <Filter className="w-3 h-3" />
                            <span>Filter: {suggestion.filterType}</span>
                          </div>
                          {suggestion.filterValue && <div className="pl-4 text-muted-foreground">Value: {suggestion.filterValue}</div>}
                        </motion.div>
                      )}
                    </button>
                  </motion.div>
                );
              })}
            </div>
            {suggestions.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                <Zap className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No suggested timelines</p>
                <p className="text-xs mt-1">Process files to generate timeline suggestions</p>
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-4xl mx-auto">
            {filteredEvents.length === 0 ? (
              <div className="text-center py-12">
                <Calendar className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
                <h3 className="text-lg font-semibold mb-2">{events.length === 0 ? 'No events available' : 'No matching events'}</h3>
                <p className="text-muted-foreground">
                  {events.length === 0 ? 'Upload documents and run processing to populate the timeline' : 'Try selecting a different timeline filter'}
                </p>
                {events.length === 0 && (
                  <button onClick={loadTimelineData} className="mt-4 px-4 py-2 border rounded-md hover:bg-accent">
                    Check for New Events
                  </button>
                )}
              </div>
            ) : (
              <div className="relative">
                <div className="absolute left-8 top-0 bottom-0 w-0.5 bg-border" />
                <AnimatePresence>
                  {filteredEvents.map((event, index) => {
                    const isEventExpanded = !!expandedEvents[String(event.id)];
                    console.log(`[TimelineExplorer] Event ${event.id} isExpanded:`, isEventExpanded, 'state:', expandedEvents);
                    return (
                      <motion.div
                        key={event.id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        transition={{ delay: index * 0.05 }}
                        className="relative pl-20 pb-8 group"
                      >
                        <div className={`absolute left-6 w-4 h-4 rounded-full ${getEventTypeColor(event.eventType)} border-2 border-background shadow-md group-hover:scale-125 transition-transform`} />
                        <div 
                          className="bg-zinc-800 border border-zinc-700 rounded-lg p-4 hover:shadow-lg hover:border-zinc-600 transition-all cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleEventExpansion(event.id);
                          }}
                        >
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex items-center gap-2">
                              {getEventTypeIcon(event.eventType)}
                              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-accent capitalize">{event.eventType}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm text-muted-foreground flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                {formatDate(event.timestamp)}
                              </span>
                              <ChevronDown className={`w-4 h-4 transition-transform ${isEventExpanded ? 'rotate-180' : ''}`} />
                            </div>
                          </div>
                          <p className="text-base mb-3">{event.description}</p>
                          
                          {/* Expanded Content */}
                          {isEventExpanded && (
                            <div className="space-y-3 mt-3">
                              {(event.topics.length > 0 || event.legalTheories.length > 0) && (
                                <div className="flex flex-wrap gap-2 pt-2 border-t">
                                  {event.topics.map((topic, i) => (
                                    <span key={i} className="text-xs px-2 py-1 rounded bg-secondary">{topic}</span>
                                  ))}
                                  {event.legalTheories.map((theory, i) => (
                                    <span key={i} className="text-xs px-2 py-1 rounded bg-primary/10 text-primary">{theory}</span>
                                  ))}
                                </div>
                              )}
                              
                              {event.parties.length > 0 && (
                                <div className="pt-2 border-t">
                                  <div className="text-xs font-medium text-muted-foreground mb-1">Parties:</div>
                                  <div className="flex flex-wrap gap-2">
                                    {event.parties.map((party, i) => (
                                      <span key={i} className="text-xs px-2 py-1 rounded bg-blue-100 text-blue-800">{party}</span>
                                    ))}
                                  </div>
                                </div>
                              )}
                              
                              {event.citations.length > 0 && (
                                <div className="pt-2 border-t">
                                  <div className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                                    <LinkIcon className="w-3 h-3" />
                                    Citations ({event.citations.length})
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {event.citations.map((citation, i) => (
                                      <div 
                                        key={i}
                                        className="relative group/citation p-2 border rounded-lg hover:border-primary/50 hover:bg-accent/50 transition-all cursor-pointer"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleCitationClick(citation, event.id);
                                        }}
                                        onMouseEnter={() => setHoveredCitation(citation.documentId)}
                                        onMouseLeave={() => setHoveredCitation(null)}
                                      >
                                        <div className="flex items-start gap-2">
                                          <FileText className="w-3 h-3 text-muted-foreground mt-0.5" />
                                          <div className="flex-1 min-w-0">
                                            <div className="font-medium text-xs truncate">{citation.name}</div>
                                            <div className="text-xs text-muted-foreground">{citation.type}</div>
                                            {citation.pageNumber && (
                                              <div className="text-xs text-muted-foreground mt-0.5">Page {citation.pageNumber}</div>
                                            )}
                                          </div>
                                        </div>
                                        
                                        {/* Hover Thumbnail Preview */}
                                        {hoveredCitation === citation.documentId && (
                                          <motion.div
                                            initial={{ opacity: 0, scale: 0.9 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            className="absolute right-full top-0 mr-2 w-40 border rounded-lg overflow-hidden shadow-xl z-50 bg-background"
                                          >
                                            <div className="aspect-[3/4] bg-muted flex items-center justify-center">
                                              <ImageIcon className="w-6 h-6 text-muted-foreground" />
                                            </div>
                                            <div className="p-2 text-xs text-center text-muted-foreground">
                                              Preview unavailable
                                            </div>
                                          </motion.div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                  <p className="text-xs text-muted-foreground mt-2">Click a citation to view the document</p>
                                </div>
                              )}
                              
                              {event.fileId && (
                                <div className="pt-2 border-t flex gap-2">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openInspector(event.fileId!, 'view');
                                    }}
                                    className="px-3 py-1.5 text-xs border rounded-md hover:bg-accent flex items-center gap-1"
                                  >
                                    <Eye className="w-3 h-3" />
                                    View Document
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openInspector(event.fileId!, 'edit');
                                    }}
                                    className="px-3 py-1.5 text-xs border rounded-md hover:bg-accent flex items-center gap-1"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    Edit
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Document Inspector Integration */}
      {inspectorDocId && (
        <DocumentInspector
          isOpen={!!inspectorDocId}
          onClose={() => setInspectorDocId(null)}
          docData={{ 
            id: inspectorDocId,
            name: 'Document',
            summary: 'Document details loading...',
            topics: [],
            webViewLink: `/documents/${inspectorDocId}`,
            thumbnailLink: undefined
          }}
          mode={inspectorMode}
        />
      )}
    </div>
  );
}
